import { SimTelephonyStatus, SimCallState } from '../types';

export interface SimTelephonyConfig {
  autoAnswer: boolean;
  preferredInputPort?: string;
  preferredOutputPort?: string;
  telephonyPortName?: string; // e.g. /dev/ttyUSB0, COM3, or SIM_AUDIO_LINE
  carrier?: string;
}

export type SimCallEventCallback = (event: {
  type: 'RINGING' | 'CONNECTED' | 'DISCONNECTED' | 'AUDIO_FRAME' | 'STATUS_CHANGE';
  callerNumber?: string;
  callerName?: string;
  status: SimTelephonyStatus;
  audioChunk?: Uint8Array;
}) => void;

class SimTelephonyService {
  private static instance: SimTelephonyService;
  
  private status: SimTelephonyStatus = {
    simInserted: true,
    carrier: 'STC / Mobily / Zain (Cellular Network)',
    signalQuality: 92,
    towerConnected: true,
    callState: 'IDLE',
    autoAnswerEnabled: true
  };

  private config: SimTelephonyConfig = {
    autoAnswer: true,
    telephonyPortName: 'GSM_SIM_AUDIO_PORT_1'
  };

  private listeners: Set<SimCallEventCallback> = new Set();
  private pollInterval: number | null = null;
  private sseSource: EventSource | null = null;
  private audioContext: AudioContext | null = null;
  private audioOutputDestination: MediaStreamAudioDestinationNode | null = null;
  private isBridgeActive: boolean = false;

  private constructor() {
    this.initStatusListener();
  }

  public static getInstance(): SimTelephonyService {
    if (!SimTelephonyService.instance) {
      SimTelephonyService.instance = new SimTelephonyService();
    }
    return SimTelephonyService.instance;
  }

  /**
   * Initializes real-time listener for SIM board & Cellular tower events
   */
  private initStatusListener() {
    // Attempt Server-Sent Events first for real-time latency
    if (typeof window !== 'undefined' && 'EventSource' in window) {
      try {
        const source = new EventSource('/api/v1/telephony/events');
        source.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data && data.status) {
              this.updateStatus(data.status);
              if (data.event) {
                this.notifyListeners({
                  type: data.event,
                  callerNumber: data.callerNumber,
                  callerName: data.callerName,
                  status: this.status
                });
              }
            }
          } catch (e) {
            // Ignore parse errors
          }
        };
        source.onerror = () => {
          source.close();
          this.sseSource = null;
          this.startPollingFallback();
        };
        this.sseSource = source;
      } catch (e) {
        this.startPollingFallback();
      }
    } else {
      this.startPollingFallback();
    }
  }

  private startPollingFallback() {
    if (this.pollInterval || typeof window === 'undefined') return;
    this.pollInterval = window.setInterval(async () => {
      try {
        const res = await fetch('/api/v1/telephony/status');
        if (res.ok) {
          const data = await res.json();
          if (data && data.status) {
            const prevCallState = this.status.callState;
            this.updateStatus(data.status);
            
            if (prevCallState !== data.status.callState) {
              let eventType: 'RINGING' | 'CONNECTED' | 'DISCONNECTED' | 'STATUS_CHANGE' = 'STATUS_CHANGE';
              if (data.status.callState === 'RINGING') eventType = 'RINGING';
              else if (data.status.callState === 'ACTIVE') eventType = 'CONNECTED';
              else if (data.status.callState === 'ENDED' || data.status.callState === 'IDLE') eventType = 'DISCONNECTED';

              this.notifyListeners({
                type: eventType,
                callerNumber: data.status.callerNumber,
                callerName: data.status.callerName,
                status: this.status
              });
            }
          }
        }
      } catch (e) {
        // Silently handle offline/network issues
      }
    }, 2500);
  }

  public getStatus(): SimTelephonyStatus {
    return { ...this.status };
  }

  public getConfig(): SimTelephonyConfig {
    return { ...this.config };
  }

  public setConfig(newConfig: Partial<SimTelephonyConfig>) {
    this.config = { ...this.config, ...newConfig };
    if (typeof window !== 'undefined') {
      fetch('/api/v1/telephony/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.config)
      }).catch(() => {});
    }
  }

  public updateStatus(partial: Partial<SimTelephonyStatus>) {
    this.status = { ...this.status, ...partial };
    this.notifyListeners({
      type: 'STATUS_CHANGE',
      status: this.status,
      callerNumber: this.status.callerNumber,
      callerName: this.status.callerName
    });
  }

  public addListener(callback: SimCallEventCallback): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  private notifyListeners(payload: Parameters<SimCallEventCallback>[0]) {
    this.listeners.forEach((cb) => {
      try {
        cb(payload);
      } catch (err) {
        console.warn('[SimTelephonyService] Listener error:', err);
      }
    });
  }

  /**
   * Scan system media devices to auto-discover SIM board / Telephony audio ports
   */
  public async discoverTelephonyAudioDevices(): Promise<{
    inputDevices: MediaDeviceInfo[];
    outputDevices: MediaDeviceInfo[];
    recommendedInput?: MediaDeviceInfo;
    recommendedOutput?: MediaDeviceInfo;
  }> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return { inputDevices: [], outputDevices: [] };
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputDevices = devices.filter((d) => d.kind === 'audioinput');
      const outputDevices = devices.filter((d) => d.kind === 'audiooutput');

      const isTelephonyKeyword = (label: string) => {
        const l = label.toLowerCase();
        return (
          l.includes('sim') ||
          l.includes('gsm') ||
          l.includes('cellular') ||
          l.includes('modem') ||
          l.includes('telephony') ||
          l.includes('phone') ||
          l.includes('call') ||
          l.includes('line') ||
          l.includes('usb audio') ||
          l.includes('cable') ||
          l.includes('virtual') ||
          l.includes('com')
        );
      };

      const recommendedInput = inputDevices.find((d) => isTelephonyKeyword(d.label)) || inputDevices[0];
      const recommendedOutput = outputDevices.find((d) => isTelephonyKeyword(d.label)) || outputDevices[0];

      if (recommendedInput && !this.config.preferredInputPort) {
        this.config.preferredInputPort = recommendedInput.deviceId;
      }
      if (recommendedOutput && !this.config.preferredOutputPort) {
        this.config.preferredOutputPort = recommendedOutput.deviceId;
      }

      return {
        inputDevices,
        outputDevices,
        recommendedInput,
        recommendedOutput
      };
    } catch (e) {
      console.warn('[SimTelephonyService] Failed to enumerate devices:', e);
      return { inputDevices: [], outputDevices: [] };
    }
  }

  /**
   * Sends AI synthesized voice output back through the SIM board's TX / Communication port
   * to the caller on the mobile phone via the cellular network tower.
   */
  public async transmitAudioToCaller(audioPcmBase64: string, sampleRate = 24000): Promise<void> {
    if (!audioPcmBase64) return;

    try {
      await fetch('/api/v1/telephony/send-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioData: audioPcmBase64,
          mimeType: `audio/pcm;rate=${sampleRate}`,
          port: this.config.telephonyPortName,
          timestamp: Date.now()
        })
      });
    } catch (e) {
      // Fire-and-forget; avoid interrupting real-time audio pipeline
    }
  }

  /**
   * Dispatches a call answered event to the GSM board to open the audio path
   */
  public async answerCall(callerNumber?: string): Promise<boolean> {
    try {
      this.updateStatus({ callState: 'ACTIVE', callerNumber: callerNumber || this.status.callerNumber });
      const res = await fetch('/api/v1/telephony/call-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'answer',
          callerNumber: callerNumber || this.status.callerNumber,
          timestamp: Date.now()
        })
      });
      return res.ok;
    } catch (e) {
      console.warn('[SimTelephonyService] Answer call request failed:', e);
      return false;
    }
  }

  /**
   * Dispatches a call hangup event to the SIM board and cell tower
   */
  public async hangupCall(reason = 'completed'): Promise<boolean> {
    try {
      this.updateStatus({ callState: 'ENDED' });
      const res = await fetch('/api/v1/telephony/call-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'hangup',
          reason,
          timestamp: Date.now()
        })
      });
      setTimeout(() => {
        this.updateStatus({ callState: 'IDLE', callerNumber: undefined });
      }, 1000);
      return res.ok;
    } catch (e) {
      console.warn('[SimTelephonyService] Hangup call request failed:', e);
      return false;
    }
  }

  /**
   * Attaches an AudioContext output element to the specific audiooutput device ID (SIM board speaker/TX line)
   */
  public async attachSinkIdToAudio(audioElement: HTMLAudioElement, deviceId?: string): Promise<boolean> {
    const targetId = deviceId || this.config.preferredOutputPort;
    if (!targetId || typeof (audioElement as any).setSinkId !== 'function') {
      return false;
    }

    try {
      await (audioElement as any).setSinkId(targetId);
      console.log(`[SimTelephonyService] Successfully routed AI voice output to SIM board audio port: ${targetId}`);
      return true;
    } catch (err) {
      console.warn('[SimTelephonyService] setSinkId not permitted or failed:', err);
      return false;
    }
  }

  public destroy() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    if (this.sseSource) {
      this.sseSource.close();
      this.sseSource = null;
    }
    this.listeners.clear();
  }
}

export const simTelephonyService = SimTelephonyService.getInstance();
