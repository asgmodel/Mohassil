
import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { Language, Dialect, ContextSnippet, User, AppConfig } from '../types';
import { getSystemInstruction } from '../constants';
import { FINANCIAL_CLAIM_BLANK_TEMPLATE, PERMANENT_FINANCIAL_CLAIM_SNIPPET, PERMANENT_FINANCIAL_CLAIM_ID } from '../constants/financialClaim';
import { saveVideo } from '../services/videoStorage';
import { VivoService } from '../services/vivoService';
import { isCallEndingPhrase } from '../services/callTerminationDetector';
import { simTelephonyService } from '../services/simTelephonyService';
import VideoGallery from './VideoGallery';
import { db, auth, doc, getDoc, setDoc, onSnapshot, serverTimestamp, collection, addDoc, updateDoc } from '../firebase';

interface VisionLiveModeProps {
  apiKey: string;
  language: Language;
  dialect: Dialect;
  voice: string;
  activeContextId?: string;
  activeContextIds?: string[];
  contextSnippets?: ContextSnippet[];
  setContextSnippets?: React.Dispatch<React.SetStateAction<ContextSnippet[]>>;
  user?: User | null;
  onUpdateConfig?: (cfg: Partial<AppConfig>) => void;
  onSessionUpdate?: (data: { 
    isActive: boolean; 
    status: 'idle' | 'connecting' | 'listening' | 'speaking'; 
    botAudioLevel: number;
    systemTime?: string;
    formattedElapsed?: string;
    stream?: MediaStream | null;
  }) => void;
  timerSaveInterval?: number;
  urlData?: string;
  onSelectContext?: (id: string | undefined) => void;
  autoEndCallEnabled?: boolean;
}

function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binaryString.charCodeAt(i);
  return bytes;
}

async function decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number): Promise<AudioBuffer> {
  // Safely construct Int16Array with aligned byteLength and explicit byteOffset
  const dataInt16 = new Int16Array(data.buffer, data.byteOffset, Math.floor(data.byteLength / 2));
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
  }
  return buffer;
}

function formatMmSs(totalSecs: number): string {
  const m = Math.floor(totalSecs / 60);
  const s = totalSecs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const VisionLiveMode: React.FC<VisionLiveModeProps> = ({ 
  apiKey, 
  language, 
  dialect, 
  voice, 
  activeContextId, 
  activeContextIds,
  contextSnippets = [], 
  setContextSnippets,
  user,
  onUpdateConfig,
  onSessionUpdate, 
  timerSaveInterval, 
  urlData,
  onSelectContext,
  autoEndCallEnabled = false
}) => {
  const autoEndCallEnabledRef = useRef<boolean>(Boolean(autoEndCallEnabled));
  useEffect(() => {
    autoEndCallEnabledRef.current = Boolean(autoEndCallEnabled);
  }, [autoEndCallEnabled]);

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isActive, setIsActive] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const isessionParam = params.get('isession');
      if (isessionParam === 'true' || isessionParam === '1' || isessionParam === 'active') {
        return true;
      }
      return localStorage.getItem('lahja_voice_session_active') === 'true' || 
             document.cookie.includes('lahja_live_active=true');
    } catch (e) {
      return false;
    }
  });
  const [status, setStatus] = useState<'idle' | 'connecting' | 'listening' | 'speaking'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const isessionParam = params.get('isession');
      let wasActive = false;
      if (isessionParam === 'true' || isessionParam === '1' || isessionParam === 'active') {
        wasActive = true;
      } else {
        wasActive = localStorage.getItem('lahja_voice_session_active') === 'true' || 
                    document.cookie.includes('lahja_live_active=true');
      }
      return wasActive ? 'connecting' : 'idle';
    } catch (e) {
      return 'idle';
    }
  });
  const statusRef = useRef(status);
  const lastStatusChangeRef = useRef(Date.now());
  const silenceSecondsRef = useRef(0);
  const speakingSecondsRef = useRef(0);
  const userAudioLevelRef = useRef(0);
  const [silenceCount, setSilenceCount] = useState(0);
  const [speakingCount, setSpeakingCount] = useState(0);
  
  useEffect(() => {
    if (statusRef.current !== status) {
      lastStatusChangeRef.current = Date.now();
    }
    statusRef.current = status;
  }, [status]);
  const [userAudioLevel, setUserAudioLevel] = useState(0); 
  const [botAudioLevel, setBotAudioLevel] = useState(0);
  const [systemTime, setSystemTime] = useState('00:00:00');
  const [sessionDuration, setSessionDuration] = useState('00:00:00');
  const [showMetrics, setShowMetrics] = useState<boolean>(false);

  const onSessionUpdateRef = useRef(onSessionUpdate);
  useEffect(() => {
    onSessionUpdateRef.current = onSessionUpdate;
  }, [onSessionUpdate]);

  const lastUpdateRef = useRef({ isActive, status, botAudioLevel, systemTime, sessionDuration });
  // Notify parent of updates
  useEffect(() => {
    if (onSessionUpdateRef.current) {
      if (
        lastUpdateRef.current.isActive !== isActive ||
        lastUpdateRef.current.status !== status ||
        lastUpdateRef.current.systemTime !== systemTime ||
        lastUpdateRef.current.sessionDuration !== sessionDuration
      ) {
        lastUpdateRef.current = { isActive, status, botAudioLevel, systemTime, sessionDuration };
        queueMicrotask(() => {
          onSessionUpdateRef.current?.({
            isActive,
            status,
            botAudioLevel, // still passing it when other things change, but not driving updates
            systemTime,
            formattedElapsed: sessionDuration,
            stream: currentStreamRef.current
          });
        });
      }
    }
  }, [isActive, status, systemTime, sessionDuration]);

  const [accumulatedElapsed, setAccumulatedElapsed] = useState<number>(() => {
    try {
      const match = document.cookie.match(/lahja_session_elapsed=([^;]+)/);
      if (match) {
        const val = parseFloat(match[1]);
        if (!isNaN(val)) return val;
      }
    } catch (e) {
      console.error("Error reading cookies", e);
    }
    try {
      const saved = localStorage.getItem('lahja_session_elapsed');
      return saved ? parseFloat(saved) : 0;
    } catch (e) {
      return 0;
    }
  });
  const [activeStartTime, setActiveStartTime] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem('lahja_session_active_start_time');
      return saved ? parseInt(saved, 10) : null;
    } catch (e) {
      return null;
    }
  });



  useEffect(() => {
    const isActuallyRunning = isActive && status !== 'connecting' && isOnline;
    if (isActuallyRunning) {
      if (!activeStartTime) {
         const now = Date.now();
         setActiveStartTime(now);
         localStorage.setItem('lahja_session_active_start_time', now.toString());
      }
    } else {
      if (activeStartTime) {
         const added = (Date.now() - activeStartTime) / 1000;
         setAccumulatedElapsed(() => {
           let savedElapsed = 0;
           try {
             const match = document.cookie.match(/lahja_session_elapsed=([^;]+)/);
             if (match) {
               const val = parseFloat(match[1]);
               if (!isNaN(val)) savedElapsed = val;
             }
           } catch (e) {}
           if (savedElapsed === 0) {
             try {
               const saved = localStorage.getItem('lahja_session_elapsed');
               if (saved) savedElapsed = parseFloat(saved);
             } catch (e) {}
           }

           const val = savedElapsed + added;
           localStorage.setItem('lahja_session_elapsed', val.toString());
           document.cookie = `lahja_session_elapsed=${val}; path=/; max-age=31536000`;
           return val;
         });
         setActiveStartTime(null);
         localStorage.removeItem('lahja_session_active_start_time');
      }
    }
  }, [isActive, status, isOnline, activeStartTime]);

  // Silence/Listening detector timer for the hidden input element with id "LAHJA.C.ID.SESSION"
  useEffect(() => {
    // Reset everything upon mounting, unmounting, or state transition for safety
    silenceSecondsRef.current = 0;
    setSilenceCount(0);
    const azdeenEl = document.getElementById("LAHJA.C.ID.SESSION") as HTMLInputElement | null;
    if (azdeenEl) {
      azdeenEl.value = "00:00";
    }

    if (!isActive || status !== 'listening') {
      return;
    }

    const interval = setInterval(() => {
      silenceSecondsRef.current += 1;
      const nextSilence = silenceSecondsRef.current;
      setSilenceCount(nextSilence);
      const el = document.getElementById("LAHJA.C.ID.SESSION") as HTMLInputElement | null;
      if (el) {
        el.value = formatMmSs(nextSilence);
      }

      // Proactive interactive check-in after prolonged silence (25s) to ensure continuous interactivity
      if (nextSilence === 25 && sessionRef.current && statusRef.current === 'listening') {
        try {
          const interactiveNudge = language === 'ar'
            ? `[توجيه تفاعلي فوري للنظام]: مرّت بضع ثوانٍ من الصمت؛ بادر بلباقة وخفة ظل سعودية بلهجتك (${dialect}) بالاطمئنان على المستخدم وسؤاله عما إذا كان يفكر في خطوة معينة أو يود مساعدتك في نقطة محددة لمواصلة الحوار.`
            : `[Interactive Proactive Directive]: A brief silence occurred; gently and interactively check in with the user in your dialect to keep the conversation dynamic.`;

          sessionRef.current.sendClientContent({
            turns: [{
              role: 'user',
              parts: [{ text: interactiveNudge }]
            }],
            turnComplete: true
          });
        } catch (e) {
          console.warn("Proactive silence check-in error:", e);
        }
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      silenceSecondsRef.current = 0;
      setSilenceCount(0);
      const el = document.getElementById("LAHJA.C.ID.SESSION") as HTMLInputElement | null;
      if (el) {
        el.value = "00:00";
      }
    };
  }, [isActive, status]);

  // Speaking duration timer for the element with id "LAHJA.C.ID.SPEAKING"
  useEffect(() => {
    // Reset everything upon mounting, unmounting, or state transition for safety
    speakingSecondsRef.current = 0;
    setSpeakingCount(0);
    const azdeenSpeakingEl = document.getElementById("LAHJA.C.ID.SPEAKING") as HTMLInputElement | null;
    if (azdeenSpeakingEl) {
      azdeenSpeakingEl.value = "00:00";
    }

    if (!isActive || status !== 'speaking') {
      return;
    }

    const interval = setInterval(() => {
      speakingSecondsRef.current += 1;
      const nextSpeaking = speakingSecondsRef.current;
      setSpeakingCount(nextSpeaking);
      const el = document.getElementById("LAHJA.C.ID.SPEAKING") as HTMLInputElement | null;
      if (el) {
        el.value = formatMmSs(nextSpeaking);
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      speakingSecondsRef.current = 0;
      setSpeakingCount(0);
      const el = document.getElementById("LAHJA.C.ID.SPEAKING") as HTMLInputElement | null;
      if (el) {
        el.value = "00:00";
      }
    };
  }, [isActive, status]);

  // Dynamic system and session timer ticking
  useEffect(() => {
    const tickInterval = setInterval(() => {
      // 1. Current system time format
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      setSystemTime(`${hh}:${mm}:${ss}`);

      // 2. Active Session Duration Timer
      let totalElapsed = accumulatedElapsed;
      const isActuallyRunning = isActive && status !== 'connecting' && isOnline;
      if (isActuallyRunning && activeStartTime) {
         totalElapsed += (Date.now() - activeStartTime) / 1000;
      }
      
      const elapsedSecs = Math.floor(totalElapsed);
      const hours = Math.floor(elapsedSecs / 3600);
      const minutes = Math.floor((elapsedSecs % 3600) / 60);
      const seconds = elapsedSecs % 60;
      setSessionDuration(
        `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      );

      // 3. Periodic Autosave to Firestore and cookies
      if (isActuallyRunning && auth.currentUser && currentSessionIdRef.current) {
        const diff = Math.floor(totalElapsed - lastSavedElapsedRef.current);
        const saveIntervalSeconds = timerSaveInterval || 600; // default to 10 minutes (600s)
        if (diff >= saveIntervalSeconds) {
          lastSavedElapsedRef.current = totalElapsed;
          const sessionDocRef = doc(db, 'active_sessions', auth.currentUser!.uid);
          setDoc(sessionDocRef, {
            isActive: true,
            sessionId: currentSessionIdRef.current,
            updatedAt: serverTimestamp(),
            accumulatedElapsed: Math.floor(totalElapsed)
          }, { merge: true }).catch(err => {
            console.error("Autosave of elapsed duration to Firestore failed:", err);
          });
          localStorage.setItem('lahja_session_elapsed', Math.floor(totalElapsed).toString());
          document.cookie = `lahja_session_elapsed=${Math.floor(totalElapsed)}; path=/; max-age=31536000`;
        }
      }
    }, 1000);

    return () => clearInterval(tickInterval);
  }, [isActive, status, isOnline, accumulatedElapsed, activeStartTime, timerSaveInterval]);
  const [error, setError] = useState<string | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const currentSessionIdRef = useRef<string | null>(null);
  const lastSavedElapsedRef = useRef<number>(0);

  // معرّف الجلسة المملوكة لهذا المتصفح: يسمح بإعادة استلام القفل بعد تحديث الصفحة
  // أو عند تشغيلين متزامنين من نفس الجهاز بدلاً من رفضها كجلسة على "جهاز آخر".
  const OWNED_SESSION_KEY = 'lahja_owned_session_id';
  const readOwnedSessionId = (): string | null => {
    try { return localStorage.getItem(OWNED_SESSION_KEY); } catch { return null; }
  };
  const writeOwnedSessionId = (id: string | null) => {
    try {
      if (id) localStorage.setItem(OWNED_SESSION_KEY, id);
      else localStorage.removeItem(OWNED_SESSION_KEY);
    } catch {}
  };

  const hasVivoRecovery = (): boolean => {
    try {
      return Boolean(
        document.cookie.includes('vivo_session_recovery=') ||
        localStorage.getItem('modellahja:vivo:session-recovery')
      );
    } catch {
      return false;
    }
  };

  const checkAndRegisterSessionInFirestore = async (userId: string): Promise<{ sessionId: string, accumulatedElapsed: number } | null> => {
    try {
      const sessionDocRef = doc(db, 'active_sessions', userId);
      const docSnap = await getDoc(sessionDocRef);
      const now = Date.now();
      let savedElapsed = 0;
      
      try {
        const match = document.cookie.match(/lahja_session_elapsed=([^;]+)/);
        if (match) {
          const val = parseFloat(match[1]);
          if (!isNaN(val)) savedElapsed = val;
        }
      } catch (e) {}

      if (savedElapsed === 0) {
        try {
          const saved = localStorage.getItem('lahja_session_elapsed');
          if (saved) savedElapsed = parseFloat(saved);
        } catch (e) {}
      }

      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data) {
          const ownedId = readOwnedSessionId();
          const isOwnedByThisBrowser = Boolean(ownedId && data.sessionId === ownedId);
          if (data.isActive === true && !isOwnedByThisBrowser) {
            const updatedAtMillis = data.updatedAt?.toMillis ? data.updatedAt.toMillis() : (data.updatedAt instanceof Date ? data.updatedAt.getTime() : 0);
            const diffSeconds = (now - updatedAtMillis) / 1000;
            
            if (diffSeconds < 25) {
              return null; // Deny session start
            }
          }
          if (data.accumulatedElapsed !== undefined && Number(data.accumulatedElapsed) > savedElapsed) {
            savedElapsed = Number(data.accumulatedElapsed);
          }
        }
      }
      
      const newSessionId = 'session_' + Math.random().toString(36).substring(2, 11);
      writeOwnedSessionId(newSessionId);
      await setDoc(sessionDocRef, {
        isActive: true,
        sessionId: newSessionId,
        updatedAt: serverTimestamp(),
        accumulatedElapsed: savedElapsed
      });
      
      return { sessionId: newSessionId, accumulatedElapsed: savedElapsed };
    } catch (err) {
      console.error("Firestore session lock error:", err);
      // Fallback
      let fallbackElapsed = 0;
      try {
        const match = document.cookie.match(/lahja_session_elapsed=([^;]+)/);
        if (match) {
          const val = parseFloat(match[1]);
          if (!isNaN(val)) fallbackElapsed = val;
        }
      } catch (e) {}
      if (fallbackElapsed === 0) {
        const fallbackSaved = localStorage.getItem('lahja_session_elapsed');
        fallbackElapsed = fallbackSaved ? parseFloat(fallbackSaved) : 0;
      }
      return { 
        sessionId: 'local_' + Math.random().toString(36).substring(2, 11), 
        accumulatedElapsed: fallbackElapsed 
      };
    }
  };
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [hideVideo, setHideVideo] = useState(false);
  const [mainView, setMainView] = useState<'camera' | 'robot'>('camera');
  const [autoReconnect, setAutoReconnect] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [showCameraMenu, setShowCameraMenu] = useState(false);
  const [isPiPActive, setIsPiPActive] = useState(false);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [hasCamera, setHasCamera] = useState(true);
  const [isAudioOnly, setIsAudioOnly] = useState(false);
  const [reconnectCount, setReconnectCount] = useState(0);
  const [isAudioSuspended, setIsAudioSuspended] = useState(false);
  
  // Recording State
  const [isRecording, setIsRecording] = useState(false);
  const isRecordingRef = useRef(false);
  useEffect(() => { isRecordingRef.current = isRecording; }, [isRecording]);
  const [recordingTime, setRecordingTime] = useState(0);
  const [showGallery, setShowGallery] = useState(false);
  const [showKnowledgeModal, setShowKnowledgeModal] = useState(false);
  const [selectedKnowledgeDetail, setSelectedKnowledgeDetail] = useState<ContextSnippet | null>(null);
  
  // HUD Animation State
  const [scanLinePos, setScanLinePos] = useState(0);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const framesIntervalRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const currentStreamRef = useRef<MediaStream | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const activeDeviceIdRef = useRef<string | null>(null);
  const wakeLockRef = useRef<any>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const sessionStartTimeRef = useRef<number>(Date.now());
  const shouldBeActiveRef = useRef<boolean>(false);
  const reconnectTimeoutRef = useRef<any>(null);
  const isComponentMounted = useRef<boolean>(true);
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const isChangingConfigRef = useRef<boolean>(false);
  const sessionCounterRef = useRef<number>(0);
  const languageRef = useRef(language);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  // Recording Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const timerIntervalRef = useRef<any>(null);
  const activeRecordingStreamRef = useRef<MediaStream | null>(null);
  const mediaPromiseRef = useRef<Promise<MediaStream | null> | null>(null);

  const isRtl = language === 'ar';

  // Selected knowledge IDs - Radio selection (strictly single-choice, at most ONE item)
  // By default on entry: strictly NO snippet selected ([]), until the user explicitly clicks/checks one
  const [selectedKnowledgeIds, setSelectedKnowledgeIds] = useState<string[]>([]);

  const [isKnowledgeShelfExpanded, setIsKnowledgeShelfExpanded] = useState<boolean>(true);
  const [showAddKnowledgeModal, setShowAddKnowledgeModal] = useState<boolean>(false);
  const [addTitle, setAddTitle] = useState('');
  const [addType, setAddType] = useState<'text' | 'url'>('text');
  const [addUrl, setAddUrl] = useState('');
  const [addContent, setAddContent] = useState('');
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // VIVO AI Realtime Engine Integration (@modellahja/vivo v1.6.0)
  const vivoServiceRef = useRef<VivoService | null>(null);
  const [useVivoEngine, setUseVivoEngine] = useState<boolean>(true);
  const [vivoStatus, setVivoStatus] = useState<string>('idle');
  const vivoStatusRef = useRef<string>('idle');
  useEffect(() => { vivoStatusRef.current = vivoStatus; }, [vivoStatus]);
  const [vivoTurnTaking, setVivoTurnTaking] = useState<'balanced' | 'speaker' | 'listener'>('balanced');
  const [vivoKeyPassMatch, setVivoKeyPassMatch] = useState<{ key: string; text: string; at: number } | null>(null);
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean>(false);
  const [assistantTranscript, setAssistantTranscript] = useState<string>('');
  const [userTranscript, setUserTranscript] = useState<string>('');
  const isEndingCallRef = useRef<boolean>(false);
  const speechRecognitionRef = useRef<any>(null);
  const [callEndingNotice, setCallEndingNotice] = useState<{ active: boolean; message: string; source: string }>({
    active: false,
    message: '',
    source: ''
  });

  // SIM Board & Cellular Telephony Audio Port references
  const simAudioInputIdRef = useRef<string | null>(null);
  const simAudioOutputIdRef = useRef<string | null>(null);

  // Check for restorable Vivo session on load
  useEffect(() => {
    setHasRecoverySession(hasVivoRecovery());
  }, [isActive]);

  const handleTurnTakingChange = useCallback((priority: 'balanced' | 'speaker' | 'listener') => {
    setVivoTurnTaking(priority);
    if (vivoServiceRef.current) {
      vivoServiceRef.current.setTurnTakingPriority(priority);
    }
  }, []);

  // Track known snippet IDs so we can detect any newly added snippet and auto-activate it
  const prevSnippetIdsRef = useRef<Set<string>>(
    new Set((contextSnippets || []).map(s => s.id))
  );

  // Sync with activeContextIds prop when it changes
  useEffect(() => {
    if (activeContextIds !== undefined) {
      setSelectedKnowledgeIds(activeContextIds);
    }
  }, [activeContextIds]);

  // When contextSnippets changes: validate that currently selected snippets are still valid (do not auto-select)
  useEffect(() => {
    if (contextSnippets && contextSnippets.length > 0) {
      const currentIds = contextSnippets.map(s => s.id);
      prevSnippetIdsRef.current = new Set(currentIds);

      setSelectedKnowledgeIds(prev => {
        if (prev.length === 0) return prev;
        const stillValid = prev.filter(id => currentIds.includes(id));
        return stillValid;
      });
    } else {
      prevSnippetIdsRef.current.clear();
      setSelectedKnowledgeIds([]);
    }
  }, [contextSnippets]);

  // Active knowledge snippets linked directly to live Gemini model (multi-knowledge)
  const allAvailableSnippets = useMemo(() => {
    if (contextSnippets && contextSnippets.length > 0) return contextSnippets;
    try {
      const saved = localStorage.getItem('lahja_context_snippets');
      if (saved) return JSON.parse(saved);
    } catch(e) {}
    return [];
  }, [contextSnippets]);

  const activeSnippets = useMemo(() => {
    if (!allAvailableSnippets || allAvailableSnippets.length === 0) return [];
    if (selectedKnowledgeIds.length === 0) return [];
    return allAvailableSnippets.filter((s: ContextSnippet) => selectedKnowledgeIds.includes(s.id));
  }, [allAvailableSnippets, selectedKnowledgeIds]);

  const activeSnippetsFingerprint = useMemo(() => {
    return activeSnippets.map(s => `${s.id}:${s.title}:${s.content?.length || 0}`).sort().join('|');
  }, [activeSnippets]);

  // Radio selection: strictly select ONE single snippet at any time!
  const toggleSnippetSelection = async (snippetId: string) => {
    const isSelected = selectedKnowledgeIds.includes(snippetId);
    // Clicking the already selected radio deselects it (switching to general natural conversation with 0 selected),
    // otherwise it selects ONLY this snippet!
    const newSelected = isSelected ? [] : [snippetId];

    setSelectedKnowledgeIds(newSelected);
    try {
      localStorage.setItem('lahja_selected_knowledge_ids', JSON.stringify(newSelected));
    } catch(e) {}

    queueMicrotask(() => {
      if (onUpdateConfig) {
        onUpdateConfig({
          activeContextIds: newSelected,
          activeContextId: newSelected.length > 0 ? newSelected[0] : undefined
        });
      } else if (onSelectContext) {
        onSelectContext(newSelected.length > 0 ? newSelected[0] : undefined);
      }

      if (setContextSnippets) {
        setContextSnippets(prev => prev.map(s => ({
          ...s,
          linked: newSelected.includes(s.id)
        })));
      }
    });

    if (user) {
      for (const s of (contextSnippets || [])) {
        const isThisLinked = newSelected.includes(s.id);
        if (s.linked !== isThisLinked) {
          try {
            updateDoc(doc(db, 'snippets', s.id), {
              linked: isThisLinked
            });
          } catch (e) {}
        }
      }
    } else {
      try {
        const stored = JSON.parse(localStorage.getItem('lahja_context_snippets') || '[]');
        const updated = stored.map((s: any) => ({
          ...s,
          linked: newSelected.includes(s.id)
        }));
        localStorage.setItem('lahja_context_snippets', JSON.stringify(updated));
      } catch (e) {}
    }
  };

  // Select all snippets (Enable full knowledge grounding)
  const selectAllSnippets = async () => {
    const allIds = (contextSnippets || []).map(s => s.id);
    setSelectedKnowledgeIds(allIds);
    try {
      localStorage.setItem('lahja_selected_knowledge_ids', JSON.stringify(allIds));
    } catch(e) {}

    if (onUpdateConfig) {
      onUpdateConfig({
        activeContextIds: allIds,
        activeContextId: allIds[0]
      });
    }
    if (setContextSnippets) {
      setContextSnippets(prev => prev.map(s => ({ ...s, linked: true })));
    }
    if (user) {
      for (const id of allIds) {
        try {
          await updateDoc(doc(db, 'snippets', id), { linked: true });
        } catch (e) {}
      }
    } else {
      try {
        const stored = JSON.parse(localStorage.getItem('lahja_context_snippets') || '[]');
        const updated = stored.map((s: any) => ({ ...s, linked: true }));
        localStorage.setItem('lahja_context_snippets', JSON.stringify(updated));
      } catch (e) {}
    }
  };

  // Deselect all snippets (Switch to normal unrestricted natural speaking)
  const deselectAllSnippets = async () => {
    setSelectedKnowledgeIds([]);
    try {
      localStorage.setItem('lahja_selected_knowledge_ids', JSON.stringify([]));
    } catch(e) {}

    if (onUpdateConfig) {
      onUpdateConfig({
        activeContextIds: [],
        activeContextId: undefined
      });
    }
    if (onSelectContext) {
      onSelectContext(undefined);
    }
    if (setContextSnippets) {
      setContextSnippets(prev => prev.map(s => ({ ...s, linked: false })));
    }
    if (user) {
      for (const s of contextSnippets || []) {
        try {
          await updateDoc(doc(db, 'snippets', s.id), { linked: false });
        } catch (e) {}
      }
    } else {
      try {
        const stored = JSON.parse(localStorage.getItem('lahja_context_snippets') || '[]');
        const updated = stored.map((s: any) => ({ ...s, linked: false }));
        localStorage.setItem('lahja_context_snippets', JSON.stringify(updated));
      } catch (e) {}
    }
  };

  // Fetch URL content for in-view quick knowledge addition
  const handleFetchUrlContent = async () => {
    let targetUrl = addUrl.trim();
    if (!targetUrl) return;
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      targetUrl = 'https://' + targetUrl;
      setAddUrl(targetUrl);
    }
    setIsFetchingUrl(true);
    setAddError(null);
    try {
      const res = await fetch(`/api/proxy-web-content?url=${encodeURIComponent(targetUrl)}`);
      if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
      const data = await res.json();
      if (data && data.content) {
        setAddContent(data.content.trim());
        if (!addTitle.trim()) {
          try {
            const parsed = new URL(targetUrl);
            setAddTitle(parsed.hostname + (parsed.pathname !== '/' ? parsed.pathname.substring(0, 15) : ' (ويب)'));
          } catch (e) {
            setAddTitle(targetUrl.substring(0, 25));
          }
        }
      } else {
        setAddError(language === 'ar' ? 'تعذر سحب محتوى الرابط، يرجى كتابة النص يدوياً' : 'Failed to scrape URL, please paste text manually');
      }
    } catch (err: any) {
      setAddError(err.message || 'Error fetching URL');
    } finally {
      setIsFetchingUrl(false);
    }
  };

  // Save new knowledge snippet directly from Vision Live interface
  const handleSaveNewKnowledge = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!addTitle.trim() && !addContent.trim()) return;

    let finalTitle = addTitle.trim();
    let finalContent = addContent.trim();

    if (!finalTitle) finalTitle = language === 'ar' ? 'معرفة جديدة' : 'New Knowledge';
    if (!finalContent) finalContent = finalTitle;

    let createdId = 'snippet_' + Date.now().toString();

    if (user) {
      try {
        const docRef = await addDoc(collection(db, 'snippets'), {
          title: finalTitle,
          content: finalContent,
          type: 'text',
          linked: true,
          userId: user.id,
          createdAt: serverTimestamp()
        });
        createdId = docRef.id;
      } catch (err) {
        console.error("Failed to add snippet to Firestore:", err);
      }
    }

    const newSnippet: ContextSnippet = {
      id: createdId,
      title: finalTitle,
      content: finalContent,
      type: 'text',
      linked: true
    };

    if (setContextSnippets) {
      setContextSnippets(prev => [newSnippet, ...prev.map(s => ({ ...s, linked: false }))]);
    }

    // Save to localStorage if guest/local
    try {
      const stored = JSON.parse(localStorage.getItem('lahja_context_snippets') || '[]');
      const updatedStored = [newSnippet, ...stored.map((s: any) => ({ ...s, linked: false }))];
      localStorage.setItem('lahja_context_snippets', JSON.stringify(updatedStored));
    } catch (e) {}

    // Auto-select this newly added snippet as the single active radio selection
    const newSelected = [createdId];
    prevSnippetIdsRef.current.add(createdId);
    setSelectedKnowledgeIds(newSelected);
    try {
      localStorage.setItem('lahja_selected_knowledge_ids', JSON.stringify(newSelected));
    } catch (e) {}
    queueMicrotask(() => {
      if (onUpdateConfig) {
        onUpdateConfig({
          activeContextIds: newSelected,
          activeContextId: createdId
        });
      } else if (onSelectContext) {
        onSelectContext(createdId);
      }
    });

    // Reset and close
    setAddTitle('');
    setAddContent('');
    setAddUrl('');
    setAddError(null);
    setShowAddKnowledgeModal(false);
  };

  // Persistence logic - Save active state to localStorage to survive refreshes
  useEffect(() => {
    if (isActive) {
      localStorage.setItem('lahja_voice_session_active', 'true');
      document.cookie = "lahja_live_active=true; path=/; max-age=3600"; // 1 hour session
    } else {
      localStorage.removeItem('lahja_voice_session_active');
      document.cookie = "lahja_live_active=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    }
  }, [isActive]);


  // Connectivity Monitoring
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setError(null);
      if (shouldBeActiveRef.current) {
        const vs = vivoStatusRef.current;
        // إذا كان محرك Vivo ما زال قائماً فهو يعيد الاتصال تلقائياً ويرسل ما تم تخزينه أثناء الانقطاع
        if (vivoServiceRef.current && vs !== 'error' && vs !== 'ended') return;
        startSession({ restore: hasVivoRecovery() });
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      setError(language === 'ar' ? "انقطع الاتصال بالإنترنت.. بانتظار العودة" : "Internet connection lost.. waiting");
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Custom event listener for manual reconnection from Settings
    const handleManualReconnect = () => {
      console.log("Manual reconnect triggered from settings.");
      setError(null);
      startSession();
    };
    
    const handleEndSession = () => {
      console.log("External stop session trigger (lahja_stop_live).");
      stopSession();
      stopCamera();
    };

    window.addEventListener('lahja_reconnect_live', handleManualReconnect);
    window.addEventListener('lahja_stop_live', handleEndSession);

    const handleToggleMute = () => {
      if (currentStreamRef.current) {
        const audioTracks = currentStreamRef.current.getAudioTracks();
        if (audioTracks.length > 0) {
          const nextEnabled = !audioTracks[0].enabled;
          audioTracks.forEach(t => { t.enabled = nextEnabled; });
          queueMicrotask(() => {
            window.dispatchEvent(new CustomEvent('lahja_mute_changed', { detail: { isMuted: !nextEnabled } }));
          });
        }
      }
    };

    const handleToggleCamera = () => {
      setHideVideo(prev => {
        const next = !prev;
        queueMicrotask(() => {
          window.dispatchEvent(new CustomEvent('lahja_camera_changed', { detail: { isCameraOff: next } }));
        });
        return next;
      });
    };

    window.addEventListener('lahja_toggle_mute', handleToggleMute);
    window.addEventListener('lahja_toggle_camera', handleToggleCamera);

    const resumeAudioContexts = async () => {
      let resumedAny = false;
      if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
        try {
          await audioContextRef.current.resume();
          console.log("Output AudioContext resumed successfully on interaction.");
          resumedAny = true;
        } catch (e) {
          console.error("Failed to resume output AudioContext:", e);
        }
      }
      if (inputAudioContextRef.current && inputAudioContextRef.current.state === 'suspended') {
        try {
          await inputAudioContextRef.current.resume();
          console.log("Input AudioContext resumed successfully on interaction.");
          resumedAny = true;
        } catch (e) {
          console.error("Failed to resume input AudioContext:", e);
        }
      }
      if (resumedAny) {
        setIsAudioSuspended(false);
      }
    };

    window.addEventListener('click', resumeAudioContexts, { capture: true });
    window.addEventListener('touchstart', resumeAudioContexts, { capture: true });
    window.addEventListener('keydown', resumeAudioContexts, { capture: true });

    // Auto-resume check on mount
    let wasActive = false;
    try {
      const params = new URLSearchParams(window.location.search);
      const isessionParam = params.get('isession');
      if (isessionParam === 'true' || isessionParam === '1' || isessionParam === 'active') {
        wasActive = true;
      } else {
        wasActive = localStorage.getItem('lahja_voice_session_active') === 'true' || 
                    document.cookie.includes('lahja_live_active=true');
      }
    } catch (e) {
      wasActive = localStorage.getItem('lahja_voice_session_active') === 'true' || 
                  document.cookie.includes('lahja_live_active=true');
    }
    
    if (wasActive) {
      shouldBeActiveRef.current = true;
      console.log("Detected active session or isession parameter. Auto-resuming and turning on Mic + Camera...");
      setTimeout(() => {
        if (isComponentMounted.current) {
          setError(language === 'ar' ? "جاري استعادة الجلسة والاتصال.." : "Restoring active session..");
          startSession({ restore: hasVivoRecovery() });
        }
      }, 1000); 
    }

    return () => {
      isComponentMounted.current = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('lahja_reconnect_live', handleManualReconnect);
      window.removeEventListener('lahja_stop_live', handleEndSession);
      window.removeEventListener('lahja_toggle_mute', handleToggleMute);
      window.removeEventListener('lahja_toggle_camera', handleToggleCamera);
      window.removeEventListener('click', resumeAudioContexts, { capture: true });
      window.removeEventListener('touchstart', resumeAudioContexts, { capture: true });
      window.removeEventListener('keydown', resumeAudioContexts, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (isActive && mainView === 'camera') {
        const interval = setInterval(() => {
            setScanLinePos(prev => (prev + 2) % 100);
        }, 50);
        return () => clearInterval(interval);
    }
  }, [isActive, mainView]);

  const togglePiP = async () => {
    try {
      if (videoRef.current && document.pictureInPictureEnabled) {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
          setIsPiPActive(false);
        } else {
          if (videoRef.current.readyState === 0) {
             await new Promise<void>((resolve) => {
                const onMetadata = () => {
                   videoRef.current?.removeEventListener('loadedmetadata', onMetadata);
                   resolve();
                };
                videoRef.current?.addEventListener('loadedmetadata', onMetadata, { once: true });
                setTimeout(resolve, 1500); 
             });
          }
          await videoRef.current.requestPictureInPicture();
          setIsPiPActive(true);
        }
      }
    } catch (err) {
      console.error("PiP Error:", err);
    }
  };

  useEffect(() => {
    const handlePiPChange = () => setIsPiPActive(!!document.pictureInPictureElement);
    document.addEventListener('leavepictureinpicture', handlePiPChange);
    document.addEventListener('enterpictureinpicture', handlePiPChange);
    return () => {
      document.removeEventListener('leavepictureinpicture', handlePiPChange);
      document.removeEventListener('enterpictureinpicture', handlePiPChange);
    };
  }, []);

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          });
        },
        (err) => {
          console.warn("Geolocation notice: Location unavailable or permission denied.", err?.message || err);
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    }
  }, []);

  // --- NEW PROFESSIONAL SCREEN RECORDING LOGIC ---
  const startRecording = async () => {
    try {
      if (!audioContextRef.current) return;

      let videoStream: MediaStream;
      let isScreenCapture = false;

      // 1. Attempt Screen Capture
      try {
        videoStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30 },
          audio: false // We mix audio manually
        });
        isScreenCapture = true;
      } catch (err) {
        console.warn("Screen capture denied or not supported, falling back to camera.", err);
        // Fallback: Record Camera
        if (currentStreamRef.current) {
           const videoTracks = currentStreamRef.current.getVideoTracks();
           if (videoTracks.length > 0) {
              setError(language === 'ar' ? "تعذر تسجيل الشاشة، سيتم تسجيل الكاميرا فقط" : "Screen recording denied, recording camera");
              videoStream = new MediaStream(videoTracks.map(t => t.clone()));
           } else {
              // No camera tracks, use a canvas placeholder for the video track
              const canvas = document.createElement('canvas');
              canvas.width = 1280; canvas.height = 720;
              const ctx = canvas.getContext('2d');
              const drawPlaceholder = () => {
                 if (!ctx) return;
                 ctx.fillStyle = '#050505';
                 ctx.fillRect(0, 0, 1280, 720);
                 ctx.fillStyle = '#1F9473';
                 ctx.font = 'bold 40px sans-serif';
                 ctx.textAlign = 'center';
                 ctx.fillText('LAHJA AI - VISION MODE (AUDIO ONLY)', 640, 360);
                 if (mediaRecorderRef.current?.state === 'recording') requestAnimationFrame(drawPlaceholder);
              };
              drawPlaceholder();
              videoStream = (canvas as any).captureStream(10);
           }
        } else {
           setError(language === 'ar' ? "لا يوجد مصدر فيديو للتسجيل" : "No video source available");
           return;
        }
      }

      activeRecordingStreamRef.current = videoStream;

      // 2. Prepare Audio Mixing
      const mixedAudioDest = audioContextRef.current.createMediaStreamDestination();
      
      // A. Mix Microphone (User Voice)
      if (currentStreamRef.current) {
        const micSource = audioContextRef.current.createMediaStreamSource(currentStreamRef.current);
        micSource.connect(mixedAudioDest);
      }

      // B. Mix Bot Audio (The destination node we already used in startSession)
      if (recordingDestRef.current) {
          const botSource = audioContextRef.current.createMediaStreamSource(recordingDestRef.current.stream);
          botSource.connect(mixedAudioDest);
      }

      // 3. Create Final Composite Stream
      const finalStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...mixedAudioDest.stream.getAudioTracks()
      ]);

      // 4. Setup Recorder
      const options = { mimeType: 'video/webm;codecs=vp9,opus' };
      if (!MediaRecorder.isTypeSupported(options.mimeType)) {
          options.mimeType = 'video/webm';
      }

      const recorder = new MediaRecorder(finalStream, options);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        
        // Cleanup tracks
        activeRecordingStreamRef.current?.getTracks().forEach(track => track.stop());
        activeRecordingStreamRef.current = null;

        const thumbUrl = await generateThumbnail();
        const durationStr = `${Math.floor(recordingTime / 60)}:${(recordingTime % 60).toString().padStart(2, '0')}`;

        await saveVideo({
            id: `rec_${Date.now()}`,
            blob: blob,
            thumbnailUrl: thumbUrl,
            timestamp: Date.now(),
            duration: durationStr,
            size: blob.size
        });
        
        setIsRecording(false);
        setRecordingTime(0);
        if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      };

      // Handle user clicking "Stop Sharing" browser UI (Only for screen capture)
      if (isScreenCapture) {
        videoStream.getVideoTracks()[0].onended = () => {
          if (mediaRecorderRef.current?.state !== 'inactive') {
            stopRecording();
          }
        };
      }

      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);

      setRecordingTime(0);
      timerIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);

    } catch (err) {
      console.error("Recording failed:", err);
      setError(language === 'ar' ? "فشل بدء التسجيل" : "Failed to start recording");
    }
  };

  const generateThumbnail = async (): Promise<string> => {
      if (videoRef.current) {
          const c = document.createElement('canvas');
          c.width = 320; c.height = 180;
          const ctx = c.getContext('2d');
          ctx?.drawImage(videoRef.current, 0, 0, 320, 180);
          return c.toDataURL('image/jpeg', 0.5);
      }
      return '';
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const stopAllActiveSources = useCallback(() => {
    activeSourcesRef.current.forEach(s => {
      try { s.stop(); } catch (e) {}
    });
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;
  }, []);

  const stopCamera = useCallback(() => {
    try {
      if (currentStreamRef.current) {
        currentStreamRef.current.getTracks().forEach(track => {
          try {
            track.stop();
            track.enabled = false;
          } catch (e) {}
        });
        currentStreamRef.current = null;
      }
      if (videoRef.current) {
        if (videoRef.current.srcObject) {
          try {
            const s = videoRef.current.srcObject as MediaStream;
            if (s && s.getTracks) {
              s.getTracks().forEach(track => {
                try {
                  track.stop();
                  track.enabled = false;
                } catch (e) {}
              });
            }
          } catch (e) {}
          videoRef.current.srcObject = null;
        }
      }
      if (vivoServiceRef.current) {
        try {
          const vs = vivoServiceRef.current.getStream();
          if (vs && vs.getTracks) {
            vs.getTracks().forEach(t => {
              try {
                t.stop();
                t.enabled = false;
              } catch (e) {}
            });
          }
        } catch (e) {}
      }
    } catch (e) {
      console.warn("stopCamera warning:", e);
    } finally {
      activeDeviceIdRef.current = null;
      setIsCameraReady(false);
    }
  }, []);

  const stopSession = useCallback(() => {
    try {
      simTelephonyService.hangupCall().catch(() => {});
      if (speechRecognitionRef.current) {
        try { speechRecognitionRef.current.abort(); } catch (e) {}
        speechRecognitionRef.current = null;
      }
      if (isRecordingRef.current && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch (e) {}
      }
      setIsActive(false);
      shouldBeActiveRef.current = false;
      setStatus('idle');
      localStorage.removeItem('lahja_session_start_time');
      localStorage.removeItem('lahja_session_elapsed');
      localStorage.removeItem('lahja_session_active_start_time');
      try {
        document.cookie = "lahja_session_elapsed=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      } catch (e) {}
      setAccumulatedElapsed(0);
      setActiveStartTime(null);
      setSessionDuration('00:00:00');
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (vivoServiceRef.current) {
        try {
          const vStream = vivoServiceRef.current.getStream();
          if (vStream) {
            vStream.getTracks().forEach(t => {
              try { t.stop(); t.enabled = false; } catch (e) {}
            });
          }
        } catch (e) {}
        vivoServiceRef.current.destroy().catch(() => {});
        vivoServiceRef.current = null;
      }
      setAssistantTranscript('');
      setUserTranscript('');
      setVivoKeyPassMatch(null);
      if (sessionRef.current) { 
        try { sessionRef.current.close(); } catch (e) {}
        sessionRef.current = null; 
      }
      if (framesIntervalRef.current) { 
        window.clearInterval(framesIntervalRef.current); 
        framesIntervalRef.current = null; 
      }
      if (scriptProcessorRef.current) {
        try {
          scriptProcessorRef.current.disconnect();
          scriptProcessorRef.current.onaudioprocess = null;
        } catch (e) {}
        scriptProcessorRef.current = null;
      }
      if (sourceNodeRef.current) {
        try { sourceNodeRef.current.disconnect(); } catch (e) {}
        sourceNodeRef.current = null;
      }
      if (audioContextRef.current) { 
        try { 
          if (audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close().catch(() => {}); 
          }
        } catch (e) {}
        audioContextRef.current = null; 
      }
      if (inputAudioContextRef.current) { 
        try { 
          if (inputAudioContextRef.current.state !== 'closed') {
            inputAudioContextRef.current.close().catch(() => {}); 
          }
        } catch (e) {}
        inputAudioContextRef.current = null; 
      }
      // Shut down camera and audio tracks completely
      stopCamera();
      setIsAudioSuspended(false);
      if (wakeLockRef.current) { 
        try { wakeLockRef.current.release(); } catch (e) {}
        wakeLockRef.current = null; 
      }
      if (document.pictureInPictureElement) { 
        document.exitPictureInPicture().catch(() => {}); 
      }
      setUserAudioLevel(0);
      setBotAudioLevel(0);
      activeSourcesRef.current.forEach(s => {
        try { s.stop(); } catch (e) {}
      });
      activeSourcesRef.current = [];
      nextStartTimeRef.current = 0;

      const currentUser = auth.currentUser;
      if (currentUser && currentSessionIdRef.current) {
        const uId = currentUser.uid;
        const cachedSessionId = currentSessionIdRef.current;
        
        const cleanSessionDoc = async () => {
          try {
            const sessionDocRef = doc(db, 'active_sessions', uId);
            const docSnap = await getDoc(sessionDocRef);
            if (docSnap.exists() && docSnap.data()?.sessionId === cachedSessionId) {
              const currentSaved = docSnap.data()?.accumulatedElapsed || 0;
              await setDoc(sessionDocRef, {
                isActive: false,
                sessionId: '',
                updatedAt: serverTimestamp(),
                accumulatedElapsed: currentSaved
              }, { merge: true });
            }
          } catch (e) {
            console.error("Failed to release session lock:", e);
          }
        };
        cleanSessionDoc();
      }
      currentSessionIdRef.current = null;
      setCurrentSessionId(null);
      writeOwnedSessionId(null);
    } catch (err) {
      console.warn("stopSession clean shutdown warning:", err);
    } finally {
      isEndingCallRef.current = false;
    }
  }, [stopCamera]);

  /**
   * تعليق الجلسة عند إغلاق الصفحة أو تحديثها: نحرر الكاميرا والمايك والاتصال،
   * لكن نُبقي بيانات الاستمرارية (حالة الجلسة، المدة، استرداد Vivo، ملكية القفل)
   * حتى تُستأنف المكالمة تلقائياً من حيث توقفت عند العودة.
   */
  const suspendSessionForPageExit = useCallback(() => {
    try {
      if (!shouldBeActiveRef.current) return;
      sessionCounterRef.current++;
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (vivoServiceRef.current) {
        try {
          const vStream = vivoServiceRef.current.getStream();
          vStream?.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
        } catch (e) {}
        vivoServiceRef.current.destroy().catch(() => {});
        vivoServiceRef.current = null;
      }
      if (sessionRef.current) {
        try { sessionRef.current.close(); } catch (e) {}
        sessionRef.current = null;
      }
      try {
        localStorage.setItem('lahja_voice_session_active', 'true');
        document.cookie = "lahja_live_active=true; path=/; max-age=3600";
      } catch (e) {}
    } catch (e) {
      console.warn("suspendSessionForPageExit warning:", e);
    }
  }, []);

  const triggerCallTermination = useCallback((source: 'assistant' | 'user' | 'keypass' | 'manual', phrase?: string) => {
    // If autoEndCallEnabled is false, NEVER allow automatic disconnection from AI, speech, or KeyPass!
    // The call must strictly remain active until manually ended by the user.
    if (!autoEndCallEnabledRef.current && source !== 'manual') {
      console.log(`[Call Termination] Ignored automatic termination from ${source} ("${phrase || ''}") because auto-end is disabled in settings. Only manual hangup is allowed.`);
      return;
    }

    if (isEndingCallRef.current) return;
    isEndingCallRef.current = true;
    
    simTelephonyService.hangupCall().catch(() => {});
    console.log(`[Call Termination] Triggered by ${source}: "${phrase || ''}". Shutting down call and camera cleanly without error.`);

    setCallEndingNotice({
      active: true,
      source,
      message: language === 'ar'
        ? (source === 'assistant'
            ? 'المتحدث يودعك، جاري إنهاء المكالمة وإغلاق الكاميرا...'
            : 'تم رصد عبارة الإنهاء، جاري إنهاء المكالمة وإغلاق الكاميرا...')
        : (source === 'assistant'
            ? 'Assistant concluded call, ending session & camera...'
            : 'Call end phrase detected, ending call & camera...')
    });

    const delay = source === 'assistant' ? 1200 : 500;
    setTimeout(() => {
      try {
        stopSession();
      } catch (err) {
        console.warn("Safe stopSession error caught:", err);
      } finally {
        setCallEndingNotice({ active: false, source: '', message: '' });
      }
    }, delay);
  }, [language, stopSession]);

  const checkAndHandleCallEnding = useCallback((text: string, role: 'assistant' | 'user') => {
    if (!autoEndCallEnabledRef.current) return;
    if (!text || isEndingCallRef.current) return;
    const match = isCallEndingPhrase(text, role);
    if (match.matched) {
      triggerCallTermination(role, match.phrase);
    }
  }, [triggerCallTermination]);

  // Real-time speech recognition for user phrases indicating call termination
  useEffect(() => {
    if (!isActive) {
      if (speechRecognitionRef.current) {
        try { speechRecognitionRef.current.abort(); } catch (e) {}
        speechRecognitionRef.current = null;
      }
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    try {
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'ar' ? 'ar-SA' : 'en-US';

      recognition.onresult = (event: any) => {
        if (!shouldBeActiveRef.current) return;
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        if (transcript.trim()) {
          setUserTranscript(transcript);
          checkAndHandleCallEnding(transcript, 'user');
        }
      };

      recognition.onerror = (err: any) => {
        if (err?.error !== 'no-speech' && err?.error !== 'aborted') {
          console.debug("Speech recognition passive notice:", err?.error);
        }
      };

      recognition.onend = () => {
        if (shouldBeActiveRef.current && !isEndingCallRef.current) {
          try { recognition.start(); } catch (e) {}
        }
      };

      recognition.start();
      speechRecognitionRef.current = recognition;
    } catch (e) {
      console.debug("Speech recognition passive start skipped:", e);
    }

    return () => {
      if (speechRecognitionRef.current) {
        try { speechRecognitionRef.current.abort(); } catch (e) {}
        speechRecognitionRef.current = null;
      }
    };
  }, [isActive, language, checkAndHandleCallEnding]);

  // Heartbeat Effect
  useEffect(() => {
    let interval: any = null;
    if (isActive && auth.currentUser && currentSessionId) {
      interval = setInterval(async () => {
        try {
          const sessionDocRef = doc(db, 'active_sessions', auth.currentUser!.uid);
          await setDoc(sessionDocRef, {
            isActive: true,
            sessionId: currentSessionId,
            updatedAt: serverTimestamp()
          }, { merge: true });
        } catch (e) {
          console.error("Heartbeat update failed:", e);
        }
      }, 7000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isActive, currentSessionId]);

  // Listener Effect to prevent concurrent active sessions real-time takeover
  useEffect(() => {
    let unsubscribe: any = null;
    const currentUser = auth.currentUser;
    if (isActive && currentUser && currentSessionId) {
      const docRef = doc(db, 'active_sessions', currentUser.uid);
      unsubscribe = onSnapshot(docRef, (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data) {
            if (data.sessionId !== currentSessionId) {
              console.log("Session hijacked or stopped elsewhere. Terminating this session.");
              setError(language === 'ar' 
                ? "تم بدء الجلسة في مكان آخر. تم إغلاق المكالمة الحالية تلقائياً." 
                : "The session was started on another device. This call was closed automatically."
              );
              stopSession();
            }
          }
        }
      }, (err) => {
        console.error("Session subscription error:", err);
      });
    }
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [isActive, currentSessionId, stopSession, language]);

  const refreshDevices = useCallback(async () => {
    try {
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = allDevices.filter(device => device.kind === 'videoinput');
      setDevices(videoDevices);
      if (!selectedDeviceId && videoDevices.length > 0) setSelectedDeviceId(videoDevices[0].deviceId);

      // Auto-detect and bind cellular SIM board telephony audio ports
      const telephonyPorts = await simTelephonyService.discoverTelephonyAudioDevices();
      if (telephonyPorts.recommendedInput) simAudioInputIdRef.current = telephonyPorts.recommendedInput.deviceId;
      if (telephonyPorts.recommendedOutput) simAudioOutputIdRef.current = telephonyPorts.recommendedOutput.deviceId;
    } catch (e) { console.error(e); }
  }, [selectedDeviceId]);

  const initCamera = useCallback(async (deviceId: string) => {
    if (currentStreamRef.current && currentStreamRef.current.getTracks().some(t => t.readyState === 'live')) {
      if (activeDeviceIdRef.current === deviceId) {
        console.log("Using already active microphone and camera stream intentionally, skipping duplicate initialization.");
        return currentStreamRef.current;
      }
    }

    if (mediaPromiseRef.current) {
      console.log("Microphone and camera media initialization is already in progress, sharing promise...");
      return mediaPromiseRef.current;
    }

    const promise = (async () => {
      try {
        setIsCameraReady(false);
        setHasCamera(true);
        setIsAudioOnly(false);
        activeDeviceIdRef.current = deviceId;
        
        if (currentStreamRef.current) {
          currentStreamRef.current.getTracks().forEach(track => track.stop());
          currentStreamRef.current = null;
        }
        
        let stream: MediaStream | null = null;
        let permissionDeniedError: string | null = null;
        
        // Try video + audio (strictly start both camera and microphone together)
        try {
          const constraints: MediaStreamConstraints = {
            video: deviceId ? { deviceId: { exact: deviceId }, width: 1280, height: 720 } : { facingMode: 'user', width: 1280, height: 720 },
            audio: {
              deviceId: simAudioInputIdRef.current ? { ideal: simAudioInputIdRef.current } : undefined,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
            }
          };
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          setHasCamera(true);
          setIsAudioOnly(false);
        } catch (videoErr: any) {
          console.warn("Camera + Mic failed, trying audio only (microphone only)", videoErr);
          if (videoErr.name === 'NotAllowedError' || videoErr.message?.includes('Permission denied')) {
            permissionDeniedError = languageRef.current === 'ar'
              ? "تم رفض الوصول للميكروفون أو الكاميرا. يرجى تمكين الأذونات في إعدادات المتصفح للتحدث مع المساعد."
              : "Microphone or Camera permission denied. Please allow camera & microphone access in your browser settings to interact.";
          }
          setHasCamera(false);
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                deviceId: simAudioInputIdRef.current ? { ideal: simAudioInputIdRef.current } : undefined,
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
              }
            });
            setIsAudioOnly(true);
            permissionDeniedError = null; // Mic succeeded!
          } catch (audioErr: any) {
            console.warn("Audio input failed too", audioErr);
            stream = null;
            setIsAudioOnly(false);
            if (audioErr.name === 'NotAllowedError' || audioErr.message?.includes('Permission denied')) {
              permissionDeniedError = languageRef.current === 'ar'
                ? "تم رفض الوصول للميكروفون والكاميرا. يرجى تفعيل أذونات الوسائط في المتصفح لبدء المحادثة."
                : "Microphone and Camera permissions denied. Please enable media permissions in your browser to start the conversation.";
            } else {
              permissionDeniedError = languageRef.current === 'ar'
                ? `لم يتم العثور على ميكروفون مفعل: ${audioErr.message || ''}`
                : `No active microphone found: ${audioErr.message || ''}`;
            }
          }
        }

        if (stream) {
          if (!isComponentMounted.current) {
            console.log("Stream acquired but component unmounted. Disposing tracks immediately.");
            stream.getTracks().forEach(t => {
              try { t.stop(); t.enabled = false; } catch (e) {}
            });
            return null;
          }
          currentStreamRef.current = stream;
          if (videoRef.current) videoRef.current.srcObject = stream;
          setIsCameraReady(true);
          setError(null);
          
          // Rewire audio if a live session is active
          if (inputAudioContextRef.current && scriptProcessorRef.current && stream.getAudioTracks().length > 0) {
            if (sourceNodeRef.current) {
               try { sourceNodeRef.current.disconnect(); } catch (e) {}
            }
            try {
              const newSourceNode = inputAudioContextRef.current.createMediaStreamSource(stream);
              sourceNodeRef.current = newSourceNode;
              if (analyserRef.current) {
                  newSourceNode.connect(analyserRef.current);
              }
              newSourceNode.connect(scriptProcessorRef.current);
              console.log("Successfully rewired microphone during camera switch.");
            } catch (e) {
              console.error("Failed to rewire audio source on camera change", e);
            }
          }
        } else {
          // Allow starting in Virtual Mode even if no hardware is found
          setHasCamera(false);
          setIsAudioOnly(false);
          setIsCameraReady(true);
          if (permissionDeniedError) {
            setError(permissionDeniedError);
          } else {
            setError(null);
          }
        }
        
        refreshDevices();
        return stream;
      } catch (e) { 
        console.error("initCamera error", e);
        setHasCamera(false);
        setIsAudioOnly(false);
        setIsCameraReady(false);
        return null;
      } finally {
        mediaPromiseRef.current = null;
      }
    })();

    mediaPromiseRef.current = promise;
    return promise;
  }, [refreshDevices]);

  useEffect(() => {
    initCamera(selectedDeviceId);
  }, [selectedDeviceId, initCamera]);

  // مراجع ثابتة لدوال الإيقاف حتى لا يُعاد تسجيل هذا التأثير عند كل تغيير في الحالة
  // (سابقاً كان بدء التسجيل يغيّر مرجع stopSession فيُنهي المكالمة دون قصد).
  const stopSessionRef = useRef(stopSession);
  const stopCameraRef = useRef(stopCamera);
  const suspendSessionRef = useRef(suspendSessionForPageExit);
  useEffect(() => {
    stopSessionRef.current = stopSession;
    stopCameraRef.current = stopCamera;
    suspendSessionRef.current = suspendSessionForPageExit;
  }, [stopSession, stopCamera, suspendSessionForPageExit]);

  useEffect(() => {
    isComponentMounted.current = true;
    let pageExiting = false;
    const handlePageExit = () => {
      if (pageExiting) return;
      pageExiting = true;
      suspendSessionRef.current();
      stopCameraRef.current();
    };
    window.addEventListener('pagehide', handlePageExit);

    return () => {
      isComponentMounted.current = false;
      window.removeEventListener('pagehide', handlePageExit);
      if (pageExiting) return;
      console.log("VisionLiveMode unmounting: stopping live session and camera completely.");
      stopSessionRef.current();
      stopCameraRef.current();
    };
  }, []);

  useEffect(() => {
    if (videoRef.current && currentStreamRef.current) {
      if (videoRef.current.srcObject !== currentStreamRef.current) {
        videoRef.current.srcObject = currentStreamRef.current;
      }
    }
  }, [mainView, isActive, status]);

  const startSession = async (sessionOptions?: { restore?: boolean }) => {
    try {
      const sessionId = ++sessionCounterRef.current;
      
      const currentUser = auth.currentUser;
      if (currentUser && !currentSessionIdRef.current) {
        setStatus('connecting');
        const sessionLockData = await checkAndRegisterSessionInFirestore(currentUser.uid);
        // تم بدء محاولة أحدث أثناء الانتظار: نتركها تكمل بدلاً من تشغيل جلستين
        if (sessionId !== sessionCounterRef.current) return;
        if (!sessionLockData) {
          setStatus('idle');
          setIsActive(false);
          shouldBeActiveRef.current = false;
          setError(language === 'ar' 
            ? "تعذر بدء الجلسة: هناك مكالمة أو جلسة نشطة بالفعل على جهاز آخر." 
            : "Cannot start session: There is already an active session on another device."
          );
          return;
        } else {
          currentSessionIdRef.current = sessionLockData.sessionId;
          setCurrentSessionId(sessionLockData.sessionId);
          setAccumulatedElapsed(sessionLockData.accumulatedElapsed);
          lastSavedElapsedRef.current = sessionLockData.accumulatedElapsed;
          localStorage.setItem('lahja_session_elapsed', sessionLockData.accumulatedElapsed.toString());
          try {
            document.cookie = `lahja_session_elapsed=${sessionLockData.accumulatedElapsed}; path=/; max-age=31536000`;
          } catch (e) {}
        }
      }

      setStatus('connecting');
      setIsActive(true);
      setError(null);
      shouldBeActiveRef.current = true;
      lastActivityRef.current = Date.now();
      sessionStartTimeRef.current = Date.now();

      if (!apiKey || apiKey.trim() === '') {
        throw new Error(language === 'ar' ? "يرجى إدخال مفتاح API أولاً" : "Please enter API Key first");
      }

      const cleanKey = apiKey.trim().replace(/[^\x00-\x7F]/g, "");

      if ('wakeLock' in navigator && !wakeLockRef.current) {
        try { wakeLockRef.current = await (navigator as any).wakeLock.request('screen'); } catch (e) {}
      }
      if (sessionId !== sessionCounterRef.current) return;

      // -------------------------------------------------------------
      // PRIMARY: VIVO Realtime Voice & Video SDK (@modellahja/vivo v1.6.0)
      // -------------------------------------------------------------
      if (useVivoEngine) {
        try {
          if (vivoServiceRef.current) {
            const previous = vivoServiceRef.current;
            vivoServiceRef.current = null;
            await previous.destroy();
          }
          if (sessionId !== sessionCounterRef.current) return;

          const vivo = new VivoService({
            apiKey: cleanKey,
            language,
            dialect,
            voice,
            isAudioOnly,
            hasCamera,
            selectedDeviceId,
            audioDeviceId: simAudioInputIdRef.current || undefined,
            turnTakingPriority: vivoTurnTaking,
            activeSnippets,
            urlData,
            location,
            autoEndCallEnabled: autoEndCallEnabledRef.current
          }, {
            onStatusChange: (vStatus) => {
              if (sessionId !== sessionCounterRef.current) return;
              setVivoStatus(vStatus);
              if (vStatus === 'listening') {
                setIsActive(true);
                setStatus('listening');
                setReconnectCount(0);
                lastActivityRef.current = Date.now();
              } else if (vStatus === 'speaking') {
                setIsActive(true);
                setStatus('speaking');
                lastActivityRef.current = Date.now();
              } else if (vStatus === 'connecting' || vStatus === 'reconnecting') {
                setStatus('connecting');
              } else if (vStatus === 'ended' || vStatus === 'idle') {
                setStatus('idle');
              }
            },
            onUserAudioLevel: (lvl) => {
              if (sessionId !== sessionCounterRef.current) return;
              setUserAudioLevel(lvl);
              userAudioLevelRef.current = lvl;
            },
            onBotAudioLevel: (lvl) => {
              if (sessionId !== sessionCounterRef.current) return;
              setBotAudioLevel(lvl);
            },
            onAssistantTextDelta: (_delta, fullText) => {
              if (sessionId !== sessionCounterRef.current) return;
              setAssistantTranscript(fullText);
              lastActivityRef.current = Date.now();
              if (autoEndCallEnabledRef.current) {
                checkAndHandleCallEnding(fullText, 'assistant');
              }
            },
            onAssistantTextFinal: (text) => {
              if (sessionId !== sessionCounterRef.current) return;
              setAssistantTranscript(text);
              lastActivityRef.current = Date.now();
              if (autoEndCallEnabledRef.current) {
                checkAndHandleCallEnding(text, 'assistant');
              }
            },
            onUserTranscriptDelta: (_delta, fullText) => {
              if (sessionId !== sessionCounterRef.current) return;
              setUserTranscript(fullText);
              lastActivityRef.current = Date.now();
              if (autoEndCallEnabledRef.current) {
                checkAndHandleCallEnding(fullText, 'user');
              }
            },
            onUserTranscriptFinal: (text) => {
              if (sessionId !== sessionCounterRef.current) return;
              setUserTranscript(text);
              lastActivityRef.current = Date.now();
              if (autoEndCallEnabledRef.current) {
                checkAndHandleCallEnding(text, 'user');
              }
            },
            onKeyPassMatched: (kp) => {
              if (sessionId !== sessionCounterRef.current) return;
              setVivoKeyPassMatch({ key: kp.key, text: kp.text, at: Date.now() });
              if (kp.key === 'END_CONVERSATION') {
                if (autoEndCallEnabledRef.current) {
                  triggerCallTermination('keypass', kp.text);
                } else {
                  console.log('[KeyPass] END_CONVERSATION ignored because autoEndCallEnabled is false.');
                }
              }
            },
            onTurnInterrupted: () => {
              if (sessionId !== sessionCounterRef.current) return;
              setStatus('listening');
              setBotAudioLevel(0);
            },
            onStreamReady: (s) => {
              if (s) {
                currentStreamRef.current = s;
                if (videoRef.current && videoRef.current.srcObject !== s) {
                  videoRef.current.srcObject = s;
                  videoRef.current.play().catch(() => {});
                }
              }
            },
            onSessionStarted: () => {
              if (sessionId !== sessionCounterRef.current) return;
              setIsActive(true);
              setStatus('listening');
              setReconnectCount(0);
              lastActivityRef.current = Date.now();
              if (!sessionOptions?.restore) {
                setTimeout(() => {
                  vivo.triggerProactiveGreeting().catch(() => {});
                }, 200);
              }
            },
            onSessionEnded: () => {
              if (sessionId !== sessionCounterRef.current) return;
              setIsActive(false);
              setStatus('idle');
            },
            onError: (err) => {
              if (sessionId !== sessionCounterRef.current) return;
              console.warn("Vivo Live Engine Error:", err);
              setError(language === 'ar' ? `خطأ محرك VIVO: ${err?.message || 'تعذر الاتصال'}` : `VIVO Error: ${err?.message || 'Connection error'}`);
            }
          });

          vivoServiceRef.current = vivo;
          const started = await vivo.start({ restore: sessionOptions?.restore });

          // أُلغيت هذه المحاولة (إيقاف أو تشغيل أحدث): نحرر مواردها دون أي تأثير على الجلسة الحالية
          if (!started || sessionId !== sessionCounterRef.current || vivoServiceRef.current !== vivo) {
            if (vivoServiceRef.current !== vivo) {
              vivo.destroy().catch(() => {});
            }
            return;
          }
          setHasRecoverySession(true);

          // Ensure model speaks first immediately upon start
          if (!sessionOptions?.restore) {
            setTimeout(() => {
              if (sessionId === sessionCounterRef.current) vivo.triggerProactiveGreeting().catch(() => {});
            }, 300);
          }

          const vStream = vivo.getStream();
          if (vStream) {
            currentStreamRef.current = vStream;
            if (videoRef.current) {
              videoRef.current.srcObject = vStream;
              videoRef.current.play().catch(() => {});
            }
          }
          return;
        } catch (vivoErr: any) {
          if (sessionId !== sessionCounterRef.current || !shouldBeActiveRef.current) {
            // المحاولة أُلغيت أثناء التشغيل؛ لا ننتقل للاتصال البديل حتى لا تتداخل جلستان
            if (vivoServiceRef.current) {
              const stale = vivoServiceRef.current;
              if (sessionId === sessionCounterRef.current) vivoServiceRef.current = null;
              if (sessionId === sessionCounterRef.current) stale.destroy().catch(() => {});
            }
            return;
          }
          if (vivoServiceRef.current) {
            const failed = vivoServiceRef.current;
            vivoServiceRef.current = null;
            failed.destroy().catch(() => {});
          }
          console.warn("Vivo start encountered error, falling back to direct connection:", vivoErr);
          // Fall back gracefully to direct connection
        }
      }

      let stream = currentStreamRef.current;
      if (!stream && !isAudioOnly && hasCamera) {
        stream = await initCamera(selectedDeviceId);
      }

      const ai = new GoogleGenAI({ apiKey: cleanKey });
      
      const inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      inputAudioContextRef.current = inputAudioContext;
      const outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      audioContextRef.current = outputAudioContext;

      if (inputAudioContext.state === 'suspended') {
        inputAudioContext.resume().catch(() => {});
      }
      if (outputAudioContext.state === 'suspended') {
        outputAudioContext.resume().catch(() => {});
      }

      if (inputAudioContext.state === 'suspended' || outputAudioContext.state === 'suspended') {
        setIsAudioSuspended(true);
        console.warn("AudioContext starts as suspended (awaiting user gesture).");
      } else {
        setIsAudioSuspended(false);
      }

      // This destination will hold only the BOT's audio for recording
      recordingDestRef.current = outputAudioContext.createMediaStreamDestination();

      // Only setup input if stream exists
      let sourceNode: MediaStreamAudioSourceNode | null = null;
      if (stream && stream.getAudioTracks().length > 0) {
        sourceNode = inputAudioContext.createMediaStreamSource(stream);
        sourceNodeRef.current = sourceNode;
        const analyser = inputAudioContext.createAnalyser();
        analyser.fftSize = 64;
        sourceNode.connect(analyser);
        analyserRef.current = analyser;
      }

      const outputAnalyser = outputAudioContext.createAnalyser();
      outputAnalyser.fftSize = 64;
      outputAnalyser.connect(outputAudioContext.destination);
      outputAnalyserRef.current = outputAnalyser;

      const updateVolume = () => {
        if (!isActive) return;
        if (sessionId !== sessionCounterRef.current) return;
        let uLevel = 0;
        let bLevel = 0;
        if (analyserRef.current) {
            const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
            analyserRef.current.getByteFrequencyData(dataArray);
            uLevel = dataArray.reduce((a, b) => a + b) / dataArray.length;
            setUserAudioLevel(uLevel);
            userAudioLevelRef.current = uLevel;
        } else {
            userAudioLevelRef.current = 0;
        }
        if (outputAnalyserRef.current) {
            const dataArray = new Uint8Array(outputAnalyserRef.current.frequencyBinCount);
            outputAnalyserRef.current.getByteFrequencyData(dataArray);
            bLevel = dataArray.reduce((a, b) => a + b) / dataArray.length;
            setBotAudioLevel(bLevel);
        }

        // Barge-in check: If bot is actively speaking (bLevel > 2) and user speaks very loudly (uLevel > 80) representing explosive stop words
        if (bLevel > 2 && uLevel > 80) {
          console.log("Local explosive speech activity detected during speaking, stopping playback.");
          stopAllActiveSources();
          setStatus('listening');
          setBotAudioLevel(0);
        }

        requestAnimationFrame(updateVolume);
      };

      const syncInstructions = language === 'ar'
        ? "\n\n### تعليمات التحكم والمزامنة الصوتية (AUDIO SYNC DIRECTIVES):\nيرجى تجاهل أي أصوات خلفية عشوائية أثناء التحدث للمتصل. لا تقطع حديثك مطلقاً إلا في حالتين فقط: 1- إذا سمعت بوضوح المستخدم ينطق كلمة 'هيوما'. 2- إذا صدرت كلمات التوقيف الانفجارية المباشرة. يُشترط أيضاً أن تنظر للكاميرا وتركز على حالة المتحدث للتأكد من رغبته في المقاطعة وتفصل الحديث بناءً على ذلك."
        : "\n\n### AUDIO SYNC DIRECTIVES:\nIgnore background noises while speaking. Do not interrupt your speech unless you hear the explicit wake word 'Hyoma' or loud explosive stop commands. Also check visual state via camera before interrupting.";

      const knowledgeSnippetsText = activeSnippets.length > 0
        ? activeSnippets.map((s, idx) => `--- [مصدر المعرفة ${idx + 1}: ${s.title}] (${s.type === 'url' ? 'موقع ويب' : 'مستند/بيانات'}) ---\n${s.content}`).join('\n\n')
        : undefined;

      const unifiedSystemInstruction = getSystemInstruction(dialect, language, {
        location,
        knowledgeContext: knowledgeSnippetsText,
        urlData,
        isLiveAudio: true,
        hasCamera
      }) + syncInstructions;

      const sessionPromise = ai.live.connect({
        model: 'gemini-3.1-flash-live-preview',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: (voice === 'Aoide' ? 'Aoede' : voice) as any } } },
          systemInstruction: unifiedSystemInstruction,
        },
        callbacks: {
          onopen: () => {
            if (sessionId !== sessionCounterRef.current) return;
            setIsActive(true); setStatus('listening'); updateVolume();
            setReconnectCount(0);
            lastActivityRef.current = Date.now();
            
            // Proactively initiate spoken conversation directly as per system prompt persona and custom knowledge
            sessionPromise.then(s => {
              if (sessionId !== sessionCounterRef.current) return;
              try {
                const hasKnowledge = activeSnippets.length > 0 || Boolean(urlData && urlData.trim().length > 0);
                const proactiveDirective = language === 'ar'
                  ? (hasKnowledge
                      ? `[أمر نظام فوري وعاجل - أنت من يبدأ الكلام والمكالمة أولاً الآن فوراً بصوتك]:
تكلم فوراً الآن بصوتك ولا تنتظر المتصل إطلاقاً!
أنت الطرف المتصل والمبادر، تكلم فوراً بصوتك كإنسان حقيقي محصل ديون ومستشار بلهجتك (${dialect}).
قواعد حاسمة:
1. أنت من يبدأ الكلام بالتحية الصوتية السريعة فوراً وتفتح الموضوع دون انتظار المتصل.
2. الالتزام الصارم بالمعرفة المرفقة (إطار مغلق 100%): ممنوع الخروج عن المعرفة، وإذا سُئلت عن شيء برا المعرفة اعتذر باختصار شديد واعد التوجيه للمعرفة المحددة.
3. لا تكثر كلام إطلاقاً: تكلم بجملة أو جملتين فقط مثل مكالمة هاتفية حقيقية، لا تلقي خطباً ولا تطيل.
4. تحية مقتضبة جداً وسريعة وادخل في صلب موضوع المعرفة فوراً واطرح سؤالك المباشر.
5. الصدق التام: لا تخمن ولا تألف، إذا مو موجود قل باختصار "مو مسجل عندي".
6. أي سؤال عن دفع أو سداد: أجب بسطحية تامة واذكر باختصار "بنتأكد من الجهة المعنية ونراجع معهم ونفيدك".`
                      : `[أمر نظام فوري وعاجل - أنت من يبدأ الكلام والمكالمة أولاً الآن فوراً بصوتك]:
تكلم فوراً الآن بصوتك ولا تنتظر المتصل إطلاقاً!
أنت الطرف المتصل والمبادر، تكلم فوراً بصوتك كإنسان حقيقي متحدث ومساعد لبق وذكي بلهجتك (${dialect}) بشكل عام وشامل تماماً ودون أي خصخصة أو تحيز لأي دور أو مجال وظيفي خاص.
قواعد حاسمة:
1. أنت من يبدأ الكلام فوراً وتتحدث أولاً بصوتك بالترحيب الدافئ والمختصر وتسأل كيف تقدر تساعده.
2. تحدث بشكل عام وطبيعي وعفوي وسلس في أي موضوع وسؤال يطرحه المتصل دون أي خصخصة (لست محصلاً ولا تتبع أي جهة خاصة في هذا الوضع).
3. لا تحصر نفسك في أي دور ولا ترفض أي سؤال عام ولا تقل "خارج اختصاصي" أو "أنا مخصص لـ"، بل تجاوب وتحدث بطلاقة وبداهة عالية في كل ما يسألك عنه.
4. حافظ على نبرة واقعية مريحة وموجزة وممتعة دون إطالة مملة، وأعطِ الطرف الآخر مساحة للحديث.`)
                  : (hasKnowledge
                      ? `[Immediate System Directive - SPEAK FIRST]:
You MUST start speaking immediately! Do not wait for the user to speak.
You are the initiator of this call. Speak first in a concise, professional, human manner bounded 100% by the provided knowledge. Greet briefly and state the purpose directly.`
                      : `[Immediate System Directive - SPEAK FIRST]:
You MUST start speaking immediately! Do not wait for the user to speak.
You are the initiator of this call. Speak first warmly and naturally, greet the user, and ask how you can assist them today.`);

                s.sendClientContent({
                  turns: [
                    {
                      role: 'user',
                      parts: [{ text: proactiveDirective }]
                    }
                  ],
                  turnComplete: true
                });
              } catch (initSpeechErr) {
                console.warn("Could not trigger immediate proactive greeting:", initSpeechErr);
              }
            });
            
            if (sourceNode) {
              const scriptProcessor = inputAudioContext.createScriptProcessor(2048, 1, 1);
              scriptProcessorRef.current = scriptProcessor;
              scriptProcessor.onaudioprocess = (e) => {
                if (sessionId !== sessionCounterRef.current) return;
                
                // Allow sending microphone data even when speaking so the model can hear the wake words "Hyoma" or explosive stops
                
                const inputData = e.inputBuffer.getChannelData(0);
                const pcm16 = new Int16Array(inputData.length);
                for (let i = 0; i < inputData.length; i++) pcm16[i] = inputData[i] * 32768;
                sessionPromise.then(s => {
                  if (sessionId !== sessionCounterRef.current) return;
                  s.sendRealtimeInput({ audio: { data: encode(new Uint8Array(pcm16.buffer)), mimeType: 'audio/pcm;rate=16000' } });
                });
              };
              sourceNode.connect(scriptProcessor); scriptProcessor.connect(inputAudioContext.destination);
            }
            
            framesIntervalRef.current = window.setInterval(() => {
              if (sessionId !== sessionCounterRef.current) return;
              if (canvasRef.current && !hideVideo) {
                const ctx = canvasRef.current.getContext('2d');
                if (ctx) {
                  if (hasCamera && videoRef.current) {
                    ctx.drawImage(videoRef.current, 0, 0, 480, 270);
                  } else {
                    // Draw a more professional placeholder on the canvas
                    const gradient = ctx.createLinearGradient(0, 0, 480, 270);
                    gradient.addColorStop(0, '#050505');
                    gradient.addColorStop(1, '#0a0a0a');
                    ctx.fillStyle = gradient;
                    ctx.fillRect(0, 0, 480, 270);
                    
                    // Draw logo or text
                    ctx.fillStyle = '#1F9473'; // Emerald
                    ctx.font = 'bold 24px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText('LAHJA AI', 240, 120);
                    
                    ctx.font = '14px sans-serif';
                    ctx.fillStyle = 'rgba(255,255,255,0.5)';
                    ctx.fillText(language === 'ar' ? 'وضع الرؤية الافتراضي' : 'DEFAULT VISION MODE', 240, 145);
                    
                    ctx.font = '10px sans-serif';
                    ctx.fillStyle = 'rgba(255,255,255,0.2)';
                    ctx.fillText(language === 'ar' ? 'الكاميرا غير متوفرة' : 'CAMERA UNAVAILABLE', 240, 170);
                    
                    // Add some "tech" lines
                    ctx.strokeStyle = 'rgba(31, 148, 115, 0.1)';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(0, 135); ctx.lineTo(480, 135);
                    ctx.moveTo(240, 0); ctx.lineTo(240, 270);
                    ctx.stroke();
                  }

                  canvasRef.current.toBlob((blob) => {
                    if (sessionId !== sessionCounterRef.current) return;
                    if (blob) {
                      const reader = new FileReader();
                      reader.onloadend = () => {
                        if (sessionId !== sessionCounterRef.current) return;
                        const base64 = (reader.result as string).split(',')[1];
                        sessionPromise.then(s => {
                          if (sessionId !== sessionCounterRef.current) return;
                          s.sendRealtimeInput({ video: { data: base64, mimeType: 'image/jpeg' } });
                        });
                      };
                      reader.readAsDataURL(blob);
                    }
                  }, 'image/jpeg', 0.5); 
                }
              }
            }, 1000); // Slower interval for placeholder/camera
          },
          onmessage: async (message: LiveServerMessage) => {
            if (sessionId !== sessionCounterRef.current) return;
            lastActivityRef.current = Date.now();
            
            // Ignore automatic interruption signal from server to implement our custom synchronization logic
            if (message.serverContent?.interrupted) {
              console.log("Model turn interrupted by server (VAD detected). Ignoring to prevent background noise cutoff.");
              // We do not stop active sources here. We rely on the natural ending of the turn or the uLevel > 80 explosive cut.
            }

            // Extract text from model parts if present and check for call termination phrases
            const parts = message.serverContent?.modelTurn?.parts || [];
            for (const part of parts) {
              if (part.text) {
                setAssistantTranscript(part.text);
                if (autoEndCallEnabledRef.current) {
                  checkAndHandleCallEnding(part.text, 'assistant');
                }
              }
            }

            const audioData = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audioData) {
              setStatus('speaking');

              // Transmit AI voice to the SIM board communication port for the caller on the mobile tower
              simTelephonyService.transmitAudioToCaller(audioData, 24000).catch(() => {});

              // Route Web Audio output to SIM board audio port if supported
              if (outputAudioContext && typeof (outputAudioContext as any).setSinkId === 'function' && simAudioOutputIdRef.current) {
                try {
                  (outputAudioContext as any).setSinkId(simAudioOutputIdRef.current);
                } catch (e) {}
              }

              const audioBuffer = await decodeAudioData(decode(audioData), outputAudioContext, 24000, 1);
              if (sessionId !== sessionCounterRef.current) return;
              const source = outputAudioContext.createBufferSource();
              source.buffer = audioBuffer; 
              
              if (outputAnalyserRef.current) source.connect(outputAnalyserRef.current);
              else source.connect(outputAudioContext.destination);

              // PIPE TO RECORDING DESTINATION
              if (recordingDestRef.current) source.connect(recordingDestRef.current);

              activeSourcesRef.current.push(source);

              let startAt = nextStartTimeRef.current;
              // Add a slight lookahead delay (150ms) to initial block when sound starts playing
              // This acts as a jitter buffer to keep playback perfectly back-to-back and prevent tearing.
              const minPlayTime = outputAudioContext.currentTime + 0.15;
              
              if (startAt < outputAudioContext.currentTime) {
                startAt = minPlayTime;
              }
              
              source.start(startAt); 
              nextStartTimeRef.current = startAt + audioBuffer.duration;
              
              source.onended = () => {
                activeSourcesRef.current = activeSourcesRef.current.filter(s => s !== source);
                if (outputAudioContext.currentTime >= nextStartTimeRef.current - 0.1 && activeSourcesRef.current.length === 0) {
                  if (sessionId === sessionCounterRef.current) {
                    setStatus('listening');
                  }
                }
              };
            }
          },
          onerror: (e) => { 
            console.warn("Live Error", e);
            if (sessionId !== sessionCounterRef.current) {
              console.log("Ignoring onerror callback from obsolete session", sessionId);
              return;
            }
            if (isChangingConfigRef.current) {
              console.log("Bypassing onError reconnect because configuration is changing.");
              return;
            }
            
            // Distinguish the error: Network offline vs service connection issue
            const isInternetOffline = !navigator.onLine;
            const errMsg = String(e?.message || e);
            const isQuotaExceeded = errMsg.includes("exceeded your current quota") || errMsg.includes("rate-limit") || errMsg.includes("429");
            
            if (isInternetOffline) {
              setError(language === 'ar' 
                ? "عذرًا، انقطع الاتصال بالإنترنت. يرجى معاودة الاتصال عند توفر الشبكة" 
                : "Internet connection offline. Please reconnect when network is available"
              );
            } else if (isQuotaExceeded) {
              setError(language === 'ar' 
                ? "لقد تجاوزت الحصة المسموح بها في Gemini. يرجى التحقق من الخطة الخاصة بك." 
                : "You exceeded your current Gemini quota. Please check your plan."
              );
            } else {
              setError(language === 'ar' 
                ? "انقطع الاتصال بالخدمة. يرجى الضغط على زر البدء للاستئناف" 
                : "Disconnected from service. Please click Call to resume"
              );
            }
            
            // Cleanup but keep shouldBeActive true for retry
            if (sessionRef.current) { sessionRef.current.close(); sessionRef.current = null; }
            if (framesIntervalRef.current) { window.clearInterval(framesIntervalRef.current); framesIntervalRef.current = null; }
            
            // To ensure the session holds and never closes unless manually cancelled,
            // we keep isActive true and status in connecting/reconnecting.
            if (shouldBeActiveRef.current && !isQuotaExceeded) {
              setIsActive(true);
              setStatus('connecting');
              setReconnectCount(prev => prev + 1);
              if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
              reconnectTimeoutRef.current = setTimeout(startSession, 2000);
            } else {
              setIsActive(false);
              shouldBeActiveRef.current = false;
              setStatus('idle');
            }
          },
          onclose: () => {
            console.log("Session connection closed");
            if (sessionId !== sessionCounterRef.current) {
              console.log("Ignoring onclose callback from obsolete session", sessionId);
              return;
            }
            if (isChangingConfigRef.current) {
              console.log("Bypassing onClose reconnect because configuration is changing.");
              return;
            }
            if (shouldBeActiveRef.current) {
              setStatus('connecting');
              setReconnectCount(prev => prev + 1);
              if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
              reconnectTimeoutRef.current = setTimeout(startSession, 1000);
            } else {
              // Only call stopSession upon explicit manual disconnection. 
              // Otherwise, just reset the status and wait for manual resumption via the Call button.
              setIsActive(false);
              shouldBeActiveRef.current = false;
              setStatus('idle');
            }
          }
        }
      });
      const resolvedSession = await sessionPromise;
      if (sessionId !== sessionCounterRef.current) {
        console.log("Session connected but is obsolete. Closing immediately.", sessionId);
        try { resolvedSession.close(); } catch (e) {}
        try { inputAudioContext.close().catch(() => {}); } catch (e) {}
        try { outputAudioContext.close().catch(() => {}); } catch (e) {}
        return;
      }
      sessionRef.current = resolvedSession;
    } catch (err: any) { 
      console.warn("Start Session Error:", err);
      const errMsg = err.message || "";
      setError(errMsg || (language === 'ar' ? "فشل الاتصال، تحقق من المفتاح" : "Connection failed, check API key")); 
      
      const isFatalError = errMsg.includes("API Key") || errMsg.includes("مفتاح API") || errMsg.includes("quota") || errMsg.includes("Permission denied") || errMsg.includes("NotAllowedError");
      if (shouldBeActiveRef.current && !isFatalError) {
        if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = setTimeout(startSession, 2000);
      } else {
        setIsActive(false);
        shouldBeActiveRef.current = false;
        setStatus('idle');
      }
    }
  };

  // SIM Card Cellular Telephony Port Bridge: Auto-answer incoming SIM call & bridge audio to/from AI
  useEffect(() => {
    // 1. Discover and attach to SIM card telephony audio hardware ports
    simTelephonyService.discoverTelephonyAudioDevices().then((res) => {
      if (res.recommendedInput) simAudioInputIdRef.current = res.recommendedInput.deviceId;
      if (res.recommendedOutput) simAudioOutputIdRef.current = res.recommendedOutput.deviceId;
    }).catch(() => {});

    // 2. Listen to SIM card and cellular tower call events
    const unsubscribe = simTelephonyService.addListener((event) => {
      if (event.type === 'RINGING') {
        console.log('[SIM Telephony Bridge] Incoming call detected from cellular tower:', event.callerNumber);
        const autoAnswer = simTelephonyService.getConfig().autoAnswer;
        if (autoAnswer && !isActive && !isEndingCallRef.current) {
          simTelephonyService.answerCall(event.callerNumber).catch(() => {});
          setTimeout(() => {
            if (!shouldBeActiveRef.current) {
              startSession();
            }
          }, 300);
        }
      } else if (event.type === 'DISCONNECTED') {
        console.log('[SIM Telephony Bridge] Call disconnected from cellular tower');
        if (isActive && !isEndingCallRef.current) {
          triggerCallTermination('user', 'SIM Call Disconnected');
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [isActive, triggerCallTermination]);

  // Watchdog Effect: Detect connection hangs
  useEffect(() => {
    if (!isActive || !shouldBeActiveRef.current) return;

    const watchdogInterval = setInterval(() => {
      // محرك Vivo يدير إعادة الاتصال وحفظ الجلسة بنفسه؛ إعادة التشغيل القسرية هنا
      // كانت تقطع المكالمة وتفقد السياق عند صمت المستخدم. نتدخل فقط إذا توقف المحرك فعلاً.
      if (vivoServiceRef.current) {
        const vs = vivoStatusRef.current;
        if ((vs === 'error' || vs === 'ended') && shouldBeActiveRef.current && !isEndingCallRef.current) {
          console.warn(`Watchdog: Vivo engine is ${vs}; restoring session...`);
          if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = setTimeout(() => { startSession({ restore: hasVivoRecovery() }); }, 800);
        }
        lastActivityRef.current = Date.now();
        return;
      }
      const now = Date.now();
      const timeSinceLastActivity = now - lastActivityRef.current;
      const timeInCurrentStatus = now - lastStatusChangeRef.current;
      const timeSinceSessionStart = now - sessionStartTimeRef.current;

      let shouldRestart = false;
      let reason = '';

      // If no activity for 25 seconds, something might be wrong
      if (timeSinceLastActivity > 25000) {
        shouldRestart = true;
        reason = 'inactivity';
      } else if ((statusRef.current === 'listening' || statusRef.current === 'speaking') && timeInCurrentStatus > 300000) {
        // If listening or speaking for more than 5 minutes continuously, force refresh to prevent hangs
        shouldRestart = true;
        reason = `status_hang_${statusRef.current}`;
      } else if (timeSinceSessionStart > 1800000) { // 30 minutes
        // Silent internal session refresh to prevent connection drop / hanging
        shouldRestart = true;
        reason = '30m_internal_refresh';
        sessionStartTimeRef.current = now;
      }

      if (shouldRestart) {
        console.warn(`Watchdog: Restarting due to ${reason}...`);
        
        if (reason !== '30m_internal_refresh') {
           setError(language === 'ar' ? "جاري تحديث الاتصال لضمان التزامن.." : "Refreshing connection to ensure sync..");
        }
        
        // Seamless Background Refresh (Zero-Downtime)
        sessionCounterRef.current++; // Invalidates callbacks of the previous session connecting state
        const oldSession = sessionRef.current;
        sessionRef.current = null; 
        
        if (framesIntervalRef.current) { window.clearInterval(framesIntervalRef.current); framesIntervalRef.current = null; }
        
        // We do NOT call stopAllActiveSources() here for 'status_hang' or '30m' to allow ongoing audio/speech to finish smoothly!
        if (reason === 'inactivity') {
          stopAllActiveSources();
          setStatus('connecting');
        }

        if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = setTimeout(async () => {
          await startSession();
          // Delay closing the old session slightly for overlapping safety
          if (oldSession) {
            setTimeout(() => {
              try { oldSession.close(); } catch (e) {}
            }, 1500); // 1.5s overlap grace period
          }
        }, 100);
      }
    }, 5000);

    return () => clearInterval(watchdogInterval);
  }, [isActive, language]);

  // Dynamically restart live session when configuration changes to apply immediately without refresh
  const configEffectReadyRef = useRef(false);
  useEffect(() => {
    // أول تشغيل عند التحميل ليس "تغيير إعدادات": الاستئناف التلقائي يتولى ذلك،
    // وتشغيله هنا كان يسبب تشغيلين متزامنين للجلسة.
    if (!configEffectReadyRef.current) {
      configEffectReadyRef.current = true;
      return;
    }
    if (isActive) {
      console.log("Config changed (dialect/voice/language/context). Restarting live session to apply changes instantly...");
      isChangingConfigRef.current = true;
      sessionCounterRef.current++;
      stopAllActiveSources();
      
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }

      if (sessionRef.current) {
        try {
          sessionRef.current.close();
        } catch (e) {
          console.error("Error closing session on config change:", e);
        }
        sessionRef.current = null;
      }
      if (framesIntervalRef.current) {
        window.clearInterval(framesIntervalRef.current);
        framesIntervalRef.current = null;
      }

      // Close previous AudioContexts cleanly to prevent overlapping inputs or audio blocks
      if (audioContextRef.current) {
        try { audioContextRef.current.close().catch(() => {}); } catch (e) {}
        audioContextRef.current = null;
      }
      if (inputAudioContextRef.current) {
        try { inputAudioContextRef.current.close().catch(() => {}); } catch (e) {}
        inputAudioContextRef.current = null;
      }

      setStatus('connecting');
      const timer = setTimeout(() => {
        isChangingConfigRef.current = false;
        startSession();
      }, 300);
      
      return () => {
        clearTimeout(timer);
        isChangingConfigRef.current = false;
      };
    }
  }, [dialect, voice, language, activeContextId, apiKey, selectedDeviceId, activeSnippetsFingerprint]);

  const toggleView = () => setMainView(prev => prev === 'camera' ? 'robot' : 'camera');

  const logoScale = status === 'speaking' ? 1 + (botAudioLevel / 300) : 1;
  const outerRingScale = status === 'speaking' ? 1 + (botAudioLevel / 200) : 1 + (userAudioLevel / 200);
  const ringColor = status === 'speaking' ? 'emerald' : 'blue';

  return (
    <div className="flex-1 flex flex-col bg-black relative overflow-hidden h-full font-sans select-none">
      <VideoGallery isOpen={showGallery} onClose={() => setShowGallery(false)} language={language} />

      {/* Knowledge Repository Live Modal (Multi-Selection & Inspection) */}
      {showKnowledgeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-zinc-900 border border-white/10 w-full max-w-2xl max-h-[85vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 font-sans">
            {/* Modal Header */}
            <div className="p-5 border-b border-white/10 flex items-center justify-between bg-zinc-950/70">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <i className="fa-solid fa-brain text-base"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    {language === 'ar' ? 'مستودع المعرفة المرتبط بالموديل' : 'Knowledge Repository Linked to Model'}
                    <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                      {selectedKnowledgeIds.length} {language === 'ar' ? 'محدد حالياً' : 'active'}
                    </span>
                  </h3>
                  <p className="text-[10px] text-zinc-400">
                    {language === 'ar' 
                      ? 'حدد أي معرفة أو أكثر من معرفة للاعتماد عليها مباشرة في إجابات وتفكير الموديل' 
                      : 'Select any or multiple knowledge sources to feed the live model'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowAddKnowledgeModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-md"
                >
                  <i className="fa-solid fa-plus text-[10px]"></i>
                  <span>{language === 'ar' ? 'إضافة معرفة' : 'Add Knowledge'}</span>
                </button>
                <button 
                  onClick={() => {
                    setShowKnowledgeModal(false);
                    setSelectedKnowledgeDetail(null);
                  }}
                  className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-all"
                  aria-label="Close"
                >
                  <i className="fa-solid fa-xmark text-sm"></i>
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {contextSnippets.length === 0 ? (
                <div className="py-12 text-center text-zinc-500 text-xs space-y-3">
                  <i className="fa-solid fa-folder-open text-3xl text-zinc-600 block"></i>
                  <p>{language === 'ar' ? 'لا يوجد مستودع معرفة مضاف حتى الآن' : 'No knowledge snippets added yet'}</p>
                  <button
                    onClick={() => setShowAddKnowledgeModal(true)}
                    className="px-4 py-2 bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-lg hover:bg-emerald-600 transition-all"
                  >
                    + {language === 'ar' ? 'إضافة أول معرفة الآن' : 'Add First Knowledge Now'}
                  </button>
                </div>
              ) : selectedKnowledgeDetail ? (
                /* Detail View of single snippet */
                <div className="space-y-4">
                  <button 
                    onClick={() => setSelectedKnowledgeDetail(null)}
                    className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1.5 transition-colors"
                  >
                    <i className={`fa-solid ${language === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
                    <span>{language === 'ar' ? 'الرجوع للقائمة' : 'Back to list'}</span>
                  </button>
                  <div className="bg-zinc-950/60 p-4 rounded-2xl border border-white/5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => toggleSnippetSelection(selectedKnowledgeDetail.id)}
                          className={`text-sm ${selectedKnowledgeIds.includes(selectedKnowledgeDetail.id) ? 'text-emerald-400' : 'text-zinc-500'}`}
                        >
                          <i className={selectedKnowledgeIds.includes(selectedKnowledgeDetail.id) ? "fa-solid fa-circle-dot text-emerald-400" : "fa-regular fa-circle text-zinc-500"}></i>
                        </button>
                        <h4 className="text-xs font-black text-white">{selectedKnowledgeDetail.title}</h4>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(selectedKnowledgeDetail.category === 'financial_claim' || selectedKnowledgeDetail.id === PERMANENT_FINANCIAL_CLAIM_ID || (selectedKnowledgeDetail.title && selectedKnowledgeDetail.title.includes('مطالبة مالية'))) && (
                          <span className="text-[9px] px-2 py-0.5 rounded-md font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                            <i className="fa-solid fa-file-invoice-dollar text-[8px]"></i>
                            {language === 'ar' ? 'مطالبة مالية' : 'Claim'}
                          </span>
                        )}
                        <span className="text-[9px] px-2 py-0.5 rounded-md font-bold bg-white/5 text-zinc-400">
                          {selectedKnowledgeDetail.type === 'url' ? (language === 'ar' ? 'موقع ويب' : 'Website') : (language === 'ar' ? 'مستند' : 'Doc')}
                        </span>
                      </div>
                    </div>
                    {selectedKnowledgeDetail.url && (
                      <p className="text-[10px] text-blue-400 font-mono break-all">{selectedKnowledgeDetail.url}</p>
                    )}
                    <div className="mt-3 p-3 bg-zinc-900/90 rounded-xl border border-white/5 text-xs text-zinc-300 font-sans leading-relaxed max-h-[40vh] overflow-y-auto whitespace-pre-wrap select-text selection:bg-emerald-500/20">
                      {selectedKnowledgeDetail.content}
                    </div>
                  </div>
                </div>
              ) : (
                /* List View of all snippets with single-choice radio selection */
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">
                    <span>
                      {language === 'ar' 
                        ? `اختر مصدر معرفة واحد فقط (راديو) - المفعّل: (${selectedKnowledgeIds.length})` 
                        : `Select one knowledge source (Radio) - Active: (${selectedKnowledgeIds.length})`}
                    </span>
                    <div className="flex items-center gap-2">
                      {selectedKnowledgeIds.length > 0 && (
                        <button
                          onClick={deselectAllSnippets}
                          className="text-zinc-400 hover:text-rose-400 text-[10px] font-bold transition-colors"
                        >
                          {language === 'ar' ? 'إلغاء التحديد (الوضع الطبيعي)' : 'Deselect (Natural Mode)'}
                        </button>
                      )}
                    </div>
                  </div>
                  {contextSnippets.map((snippet, index) => {
                    const isSelected = selectedKnowledgeIds.includes(snippet.id);
                    return (
                      <div 
                        key={snippet.id || index}
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => toggleSnippetSelection(snippet.id)}
                        className={`cursor-pointer p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-3 select-none ${
                          isSelected 
                            ? 'bg-emerald-950/40 border-emerald-500/40 ring-1 ring-emerald-500/20' 
                            : 'bg-zinc-950/60 border-white/5 opacity-80 hover:opacity-100 hover:border-white/15'
                        }`}
                      >
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSnippetSelection(snippet.id);
                            }}
                            className="mt-1 shrink-0"
                            title={isSelected ? (language === 'ar' ? 'إلغاء التحديد' : 'Deselect') : (language === 'ar' ? 'تحديد هذا المصدر حصراً (راديو)' : 'Select this source')}
                          >
                            <div className={`w-4 h-4 rounded-full flex items-center justify-center border transition-all ${
                              isSelected 
                                ? 'border-emerald-400 bg-emerald-500/20 ring-2 ring-emerald-500/30' 
                                : 'border-zinc-600 bg-zinc-800/60 hover:border-zinc-400'
                            }`}>
                              {isSelected && (
                                <div className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"></div>
                              )}
                            </div>
                          </button>
                          <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                            <i className={`fa-solid ${
                              (snippet.category === 'financial_claim' || snippet.id === PERMANENT_FINANCIAL_CLAIM_ID || (snippet.title && snippet.title.includes('مطالبة مالية')))
                                ? 'fa-file-invoice-dollar text-amber-400'
                                : snippet.type === 'url' ? 'fa-globe text-cyan-400' : 'fa-file-lines text-amber-400'
                            } text-xs`}></i>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-black text-white truncate max-w-[280px]">
                                {snippet.title}
                              </span>
                              {(snippet.category === 'financial_claim' || snippet.id === PERMANENT_FINANCIAL_CLAIM_ID || (snippet.title && snippet.title.includes('مطالبة مالية'))) && (
                                <span className="text-[8px] font-extrabold px-1.5 py-0.2 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                                  <i className="fa-solid fa-file-invoice-dollar text-[8px]"></i>
                                  {language === 'ar' ? 'مطالبة مالية' : 'Claim'}
                                </span>
                              )}
                              {isSelected ? (
                                <span className="text-[8px] font-extrabold px-1.5 py-0.2 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                  {language === 'ar' ? 'مفعّل في الموديل' : 'Active in Model'}
                                </span>
                              ) : (
                                <span className="text-[8px] font-bold px-1.5 py-0.2 rounded-md bg-zinc-800 text-zinc-400 border border-white/5">
                                  {language === 'ar' ? 'غير محدد' : 'Inactive'}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-zinc-400 line-clamp-2 mt-1 leading-relaxed">
                              {snippet.content}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => setSelectedKnowledgeDetail(snippet)}
                            className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-[10px] font-bold transition-all"
                            title={language === 'ar' ? 'قراءة المحتوى' : 'Read content'}
                          >
                            <i className="fa-solid fa-eye mr-1 rtl:ml-1"></i>
                            {language === 'ar' ? 'عرض' : 'View'}
                          </button>
                          <button
                            onClick={() => toggleSnippetSelection(snippet.id)}
                            className={`px-2.5 py-1.5 rounded-xl text-[10px] font-bold transition-all border ${
                              isSelected
                                ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/30'
                                : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border-emerald-500/30'
                            }`}
                          >
                            {isSelected ? (language === 'ar' ? 'إلغاء التفعيل' : 'Deactivate') : (language === 'ar' ? 'تفعيل' : 'Activate')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-white/10 bg-zinc-950/70 flex items-center justify-between text-[10px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <i className="fa-solid fa-shield-check text-emerald-400"></i>
                {language === 'ar' ? `الموديل يرتبط حالياً بـ (${selectedKnowledgeIds.length}) مصادر معرفة مختارة` : `Model is currently linked to (${selectedKnowledgeIds.length}) selected sources`}
              </span>
              <button
                onClick={() => setShowKnowledgeModal(false)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-all shadow-md"
              >
                {language === 'ar' ? 'تم واعتماد' : 'Done & Apply'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Knowledge Modal (Directly in Vision Live Interface) */}
      {showAddKnowledgeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-zinc-900 border border-white/15 w-full max-w-lg rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 font-sans">
            {/* Modal Header */}
            <div className="p-4 border-b border-white/10 flex items-center justify-between bg-zinc-950/80">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <i className="fa-solid fa-plus text-xs"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">
                    {language === 'ar' ? 'إضافة مستودع معرفة للبث المباشر' : 'Add Knowledge to Live Stream'}
                  </h3>
                  <p className="text-[10px] text-zinc-400">
                    {language === 'ar' ? 'سيتم ربطها وتفعيلها فوراً في إجابات وتفكير الموديل' : 'Will be immediately linked and fed into the live model'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowAddKnowledgeModal(false);
                  setAddError(null);
                }}
                className="w-7 h-7 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-all"
              >
                <i className="fa-solid fa-xmark text-xs"></i>
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveNewKnowledge} className="p-5 space-y-4 text-right rtl:text-right">
              {/* Type Indicator & Quick Templates */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-zinc-950/60 rounded-2xl border border-white/5">
                <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                  <i className="fa-solid fa-file-lines text-amber-400 text-sm"></i>
                  <span>{language === 'ar' ? 'إضافة نص / مستند معرفي' : 'Text / Document Knowledge'}</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setAddTitle(language === 'ar' ? 'مطالبة مالية - [اسم العميل أو المشروع]' : 'Financial Claim - [Client/Project]');
                      setAddContent(FINANCIAL_CLAIM_BLANK_TEMPLATE);
                    }}
                    className="text-[10px] font-bold px-2 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1 transition-all active:scale-95"
                    title={language === 'ar' ? 'إدراج قالب مطالبة مالية فارغ منسق' : 'Insert financial claim template'}
                  >
                    <i className="fa-solid fa-file-invoice-dollar text-amber-400"></i>
                    <span>{language === 'ar' ? '📄 قالب مطالبة' : 'Claim Template'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddTitle(PERMANENT_FINANCIAL_CLAIM_SNIPPET.title);
                      setAddContent(PERMANENT_FINANCIAL_CLAIM_SNIPPET.content);
                    }}
                    className="text-[10px] font-bold px-2 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 transition-all active:scale-95"
                    title={language === 'ar' ? 'إدراج مثال مطالبة معتمد ومكتمل للتعديل عليه' : 'Insert completed claim example'}
                  >
                    <i className="fa-solid fa-stamp text-emerald-400"></i>
                    <span>{language === 'ar' ? '✨ مثال معتمد' : 'Filled Example'}</span>
                  </button>
                </div>
              </div>

              {/* Title Input */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-300">
                  {language === 'ar' ? 'عنوان المعرفة:' : 'Knowledge Title:'}
                </label>
                <input
                  type="text"
                  value={addTitle}
                  onChange={(e) => setAddTitle(e.target.value)}
                  placeholder={language === 'ar' ? 'مثال: سياسة العمل، أسعار الباقات، معلومات المنتج' : 'e.g. Work Policy, Product FAQ'}
                  className="w-full bg-zinc-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/60 transition-all placeholder:text-zinc-600"
                />
              </div>

              {/* Content Textarea */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-300 flex items-center justify-between">
                  <span>{language === 'ar' ? 'محتوى المعرفة (المعلومات التي سيعتمد عليها الموديل):' : 'Knowledge Content:'}</span>
                  {addContent && (
                    <span className="text-[9px] text-zinc-500 font-mono">{addContent.length} {language === 'ar' ? 'حرف' : 'chars'}</span>
                  )}
                </label>
                <textarea
                  rows={4}
                  value={addContent}
                  onChange={(e) => setAddContent(e.target.value)}
                  placeholder={language === 'ar' ? 'اكتب أو الصق التفاصيل والبيانات هنا...' : 'Type or paste content here...'}
                  className="w-full bg-zinc-950/70 border border-white/10 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-emerald-500/60 transition-all placeholder:text-zinc-600 leading-relaxed resize-none"
                />
              </div>

              {addError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-bold flex items-center gap-2">
                  <i className="fa-solid fa-triangle-exclamation text-xs"></i>
                  <span>{addError}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddKnowledgeModal(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white text-xs font-bold transition-all"
                >
                  {language === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={!addTitle.trim() && !addContent.trim()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition-all disabled:opacity-50 flex items-center gap-1.5 shadow-lg shadow-emerald-500/20"
                >
                  <i className="fa-solid fa-check text-xs"></i>
                  <span>{language === 'ar' ? 'حفظ وتفعيل في الموديل فوراً' : 'Save & Activate Now'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Autoplay / suspended AudioContext banner prompt */}
      {isAudioSuspended && isActive && (
        <div 
          onClick={async () => {
            let resumedAny = false;
            if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
              await audioContextRef.current.resume().catch(console.error);
              resumedAny = true;
            }
            if (inputAudioContextRef.current && inputAudioContextRef.current.state === 'suspended') {
              await inputAudioContextRef.current.resume().catch(console.error);
              resumedAny = true;
            }
            if (resumedAny) {
              setIsAudioSuspended(false);
            }
          }}
          className="absolute top-24 left-1/2 -translate-x-1/2 z-50 px-6 py-3.5 bg-emerald-500 text-white font-bold rounded-2xl shadow-2xl flex items-center gap-3 animate-bounce cursor-pointer border border-emerald-400 hover:bg-emerald-600 transition-all text-xs lg:text-sm max-w-[90%] text-center animate-in fade-in zoom-in duration-300"
        >
          <i className="fas fa-volume-high text-lg animate-pulse"></i>
          <span>
            {language === 'ar' 
              ? 'انقر هنا لتفعيل التحدث والاستماع واستئناف الجلسة!' 
              : 'Click here to activate voice & resume the session!'}
          </span>
        </div>
      )}

      {/* --- BACKGROUND LAYER --- */}
      <div className="absolute inset-0 z-0">
        {mainView === 'camera' ? (
          <div className="w-full h-full relative group">
            {hasCamera ? (
              <video 
                ref={videoRef} autoPlay playsInline muted 
                className={`w-full h-full object-cover transition-opacity duration-700 ${hideVideo ? 'opacity-20 blur-3xl' : 'opacity-100'}`}
              />
            ) : (
              <div className="w-full h-full relative">
                <img 
                  src="https://picsum.photos/seed/lahja-vision/1280/720?blur=2" 
                  className={`w-full h-full object-cover transition-opacity duration-700 ${hideVideo ? 'opacity-20 blur-3xl' : 'opacity-100'}`}
                  alt="Default View"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                   <div className="text-center space-y-4 animate-in fade-in zoom-in duration-1000">
                      <div className="relative w-24 h-24 mx-auto">
                         <div className="absolute inset-0 bg-emerald-500/20 blur-2xl rounded-full animate-pulse"></div>
                         <img src="logo.png" className="relative w-full h-full object-contain" alt="Logo" />
                      </div>
                      <div className="px-4 py-1.5 bg-black/50 backdrop-blur-md border border-white/10 rounded-full">
                         <span className="text-[10px] font-black text-white/60 tracking-[0.2em] uppercase">
                            {language === 'ar' ? 'الكاميرا غير متوفرة - وضع الرؤية الافتراضي' : 'CAMERA UNAVAILABLE - DEFAULT VISION MODE'}
                         </span>
                      </div>
                   </div>
                </div>
              </div>
            )}
            
            {(hasCamera && !hideVideo) && (
                <div className="absolute inset-0 pointer-events-none lg:opacity-100 transition-opacity duration-500">
                    <div className="absolute top-8 left-8 w-16 h-16 border-t-2 border-l-2 border-emerald-500/50 rounded-tl-2xl"></div>
                    <div className="absolute top-8 right-8 w-16 h-16 border-t-2 border-r-2 border-emerald-500/50 rounded-tr-2xl"></div>
                    <div className="absolute bottom-8 left-8 w-16 h-16 border-b-2 border-l-2 border-emerald-500/50 rounded-bl-2xl"></div>
                    <div className="absolute bottom-8 right-8 w-16 h-16 border-b-2 border-r-2 border-emerald-500/50 rounded-br-2xl"></div>
                    
                    <div 
                        className="absolute left-0 right-0 h-px bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent shadow-[0_0_10px_rgba(31,148,115,0.5)] transition-all ease-linear"
                        style={{ top: `${scanLinePos}%`, opacity: isActive ? 0.6 : 0 }}
                    ></div>

                    <div className="absolute top-10 left-12 flex flex-col gap-1 pointer-events-auto">
                        <div className="flex items-center gap-2">
                            <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-red-500 animate-pulse' : 'bg-slate-500'}`}></div>
                            <span className="text-[10px] font-mono text-emerald-500 font-bold tracking-widest uppercase">LIVE VISION</span>
                        </div>
                        {isRecording && (
                           <div className="flex items-center gap-2 animate-pulse bg-red-500/20 px-2 py-1 rounded border border-red-500/20 shadow-lg">
                              <div className="w-2 h-2 rounded-full bg-red-500"></div>
                              <span className="text-[10px] font-mono text-red-500 font-bold tracking-widest uppercase">REC {Math.floor(recordingTime/60)}:{String(recordingTime%60).padStart(2,'0')}</span>
                           </div>
                        )}
                    </div>
                </div>
            )}

            {hideVideo && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 backdrop-blur-sm transition-all animate-in fade-in duration-500">
                 <div className="relative w-40 h-40 flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full bg-zinc-900/80 border border-white/10 shadow-2xl"></div>
                    <div className="absolute inset-0 flex items-center justify-center gap-1.5 z-10">
                       {[...Array(7)].map((_, i) => {
                          const factor = 1 - (Math.abs(3 - i) * 0.2);
                          const variableHeight = botAudioLevel > 5 ? Math.max(8, 8 + (botAudioLevel * 0.5 * factor)) : 4; 
                          return (
                             <div key={i} className={`w-1.5 rounded-full transition-all duration-75 ${botAudioLevel > 5 ? 'bg-emerald-500 shadow-[0_0_15px_rgba(31,148,115,0.4)]' : 'bg-white/10'}`} style={{ height: `${variableHeight}px` }}></div>
                          );
                       })}
                    </div>
                 </div>
                 <div className="mt-8 text-white/40 text-[10px] font-black tracking-[0.3em] uppercase">{language === 'ar' ? 'وضع الصوت' : 'AUDIO MODE'}</div>
              </div>
            )}
          </div>
        ) : (
          <div className="w-full h-full bg-[#050505] flex flex-col items-center justify-center overflow-hidden relative">
             <div className="absolute inset-0 bg-gradient-to-b from-[#0a0a0a] to-black"></div>
             <div className="relative w-72 h-72 lg:w-96 lg:h-96 flex items-center justify-center">
                <div className={`absolute inset-0 rounded-full border border-${ringColor}-500/20 bg-${ringColor}-500/5 transition-transform duration-75`} style={{ transform: `scale(${outerRingScale})` }}></div>
                <div className={`relative w-40 h-40 lg:w-56 lg:h-56 rounded-full bg-black/50 backdrop-blur-2xl border border-white/10 flex items-center justify-center shadow-[0_0_60px_rgba(0,0,0,0.5)] z-20 transition-transform duration-75`} style={{ transform: `scale(${logoScale})` }}>
                   <div className={`absolute inset-0 rounded-full bg-${ringColor}-500/20 blur-2xl animate-pulse`}></div>
                   <img src="logo.png" alt="Mohassil AI" className={`w-20 h-20 lg:w-28 lg:h-28 object-contain ${status === 'idle' ? 'opacity-50 grayscale' : 'opacity-100 grayscale-0'}`} />
                </div>
             </div>
             <div className="mt-12 text-center relative z-20">
                <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/5 bg-white/5 backdrop-blur-md`}>
                   <div className={`w-1.5 h-1.5 rounded-full ${status === 'speaking' ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'}`}></div>
                   <span className="text-[10px] font-black tracking-[0.2em] text-white/50 uppercase">{status === 'speaking' ? (language === 'ar' ? 'يتحدث' : 'SPEAKING') : (language === 'ar' ? 'يستمع' : 'LISTENING')}</span>
                </div>
             </div>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/40 pointer-events-none"></div>
      </div>

      <canvas ref={canvasRef} width="480" height="270" className="hidden" />

      {/* --- UI LAYER --- */}
      <div className="relative z-10 flex-1 flex flex-col p-4 lg:p-8">
        <div className="flex justify-between items-start gap-2 animate-in fade-in duration-700">
           <div className="flex flex-col gap-1.5 min-w-0 max-w-[55%] sm:max-w-none">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  id="btn-toggle-metrics"
                  onClick={() => setShowMetrics(prev => !prev)}
                  title={showMetrics ? (language === 'ar' ? 'إخفاء المؤشرات والعدادات' : 'Hide Indicators') : (language === 'ar' ? 'إظهار المؤشرات والعدادات' : 'Show Indicators')}
                  className={`w-9 h-9 rounded-2xl flex items-center justify-center transition-all duration-300 shadow-lg border backdrop-blur-xl shrink-0 ${
                    showMetrics 
                      ? 'bg-emerald-500/25 text-emerald-400 border-emerald-500/40 ring-2 ring-emerald-500/20' 
                      : 'bg-zinc-900/80 text-zinc-400 border-white/10 hover:text-white hover:bg-zinc-800'
                  }`}
                  aria-label="Toggle Indicators"
                >
                  <i className={`fas ${showMetrics ? 'fa-chart-simple text-emerald-400' : 'fa-chart-simple'} text-xs`}></i>
                </button>

                <div className={`bg-black/30 backdrop-blur-xl border border-white/10 px-4 py-2 rounded-2xl items-center gap-2.5 shadow-lg ${showMetrics ? 'flex animate-in fade-in zoom-in-95 duration-200' : 'hidden'}`}>
                   <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`}></div>
                   <span className="text-[10px] font-black text-white/90 uppercase tracking-widest">
                      {language === 'ar' ? 'مباشر • مُحصّل' : 'LIVE • MOHASSIL'}
                      {isAudioOnly && (
                        <span className="ml-2 text-emerald-500/80 border-l border-white/10 pl-2">
                          {language === 'ar' ? 'صوت فقط' : 'AUDIO ONLY'}
                        </span>
                      )}
                   </span>
                </div>

                <div className={`bg-zinc-900/80 backdrop-blur-xl border border-white/10 px-4 py-2 rounded-2xl items-center gap-3.5 shadow-lg font-mono text-[10px] text-zinc-300 ${showMetrics ? 'flex animate-in fade-in zoom-in-95 duration-200' : 'hidden'}`}>
                   <span className="flex items-center gap-1.5">
                     <i className="far fa-clock text-emerald-400"></i>
                     <span>{systemTime}</span>
                   </span>
                   {isActive && (
                     <span className="flex items-center gap-1.5 border-l border-white/10 pl-3">
                       <i className="fas fa-hourglass-half text-amber-400 animate-spin" style={{ animationDuration: '3s' }}></i>
                       <span className="text-emerald-400 font-bold" id="Lahja.ID.Timer.session">{sessionDuration}</span>
                     </span>
                   )}
                </div>

                <div className={`bg-zinc-900/80 backdrop-blur-xl border border-white/10 px-4 py-2 rounded-2xl items-center gap-2 shadow-lg ${showMetrics ? 'flex animate-in fade-in zoom-in-95 duration-200' : 'hidden'}`}>
                   <h3 className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5 font-sans">
                     <i className="fa-solid fa-headset text-cyan-400"></i>
                     <span>{language === 'ar' ? 'عداد الاستماع:' : 'Listening Timer:'}</span>
                   </h3>
                   <input 
                     type="text" 
                     id="LAHJA.C.ID.SESSION" 
                     readOnly 
                     className="bg-transparent text-[11px] font-extrabold text-[#00E5FF] font-mono text-center focus:outline-none w-12 border border-white/10 rounded px-1"
                     value={formatMmSs(silenceCount)}
                   />
                </div>

                <div className={`bg-zinc-900/80 backdrop-blur-xl border border-white/10 px-4 py-2 rounded-2xl items-center gap-2 shadow-lg ${showMetrics ? 'flex animate-in fade-in zoom-in-95 duration-200' : 'hidden'}`}>
                   <h3 className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5 font-sans">
                     <i className={`fa-solid fa-microphone text-rose-400 ${status === 'speaking' ? 'animate-pulse' : ''}`}></i>
                     <span>{language === 'ar' ? 'عداد التحدث:' : 'Speaking Timer:'}</span>
                   </h3>
                   <input 
                     type="text" 
                     id="LAHJA.C.ID.SPEAKING" 
                     readOnly 
                     className="bg-transparent text-[11px] font-extrabold text-[#FF4081] font-mono text-center focus:outline-none w-12 border border-white/10 rounded px-1"
                     value={formatMmSs(speakingCount)}
                   />
                </div>
              </div>
              {error && <div className="bg-rose-500/20 border border-rose-500/30 px-3 py-1.5 rounded-xl text-rose-400 text-[9px] font-bold shadow-lg animate-bounce">{error}</div>}

              {/* Live Knowledge Display - Vertical Layout (only display if knowledge snippets exist) */}
              {contextSnippets && contextSnippets.length > 0 && (
                <div 
                  id="live-knowledge-display"
                  role="radiogroup"
                  aria-label={language === 'ar' ? 'مصادر المعرفة (تحديد واحد فقط - راديو)' : 'Knowledge Sources (Single Selection - Radio)'}
                  className={`w-full max-w-[180px] xs:max-w-[220px] sm:max-w-md md:max-w-xl backdrop-blur-2xl rounded-xl sm:rounded-2xl p-1.5 sm:p-3 flex flex-col gap-1 sm:gap-2 shadow-2xl select-none transition-all duration-300 border ${
                    activeSnippets.length > 0 
                      ? 'bg-zinc-950/90 border-emerald-500/35 shadow-[0_0_20px_rgba(31,148,115,0.08)]' 
                      : 'bg-zinc-950/85 border-white/10'
                  }`}
                >
                  {/* Header row */}
                  <div className="flex items-center justify-between gap-1 sm:gap-2 pb-1 sm:pb-1.5 border-b border-white/5">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      <div 
                        className="relative flex items-center justify-center shrink-0"
                        title={activeSnippets.length > 0 
                          ? (language === 'ar' ? 'وضع التقييد بالمعرفة (محدد حصراً)' : 'Strict Knowledge Mode')
                          : (language === 'ar' ? 'وضع التحدث العام (بدون خصخصة)' : 'General Conversation Mode')}
                      >
                        <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full absolute ${activeSnippets.length > 0 ? 'bg-emerald-400 animate-ping' : 'bg-zinc-600'}`}></span>
                        <div className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md sm:rounded-lg flex items-center justify-center relative border ${
                          activeSnippets.length > 0 
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400' 
                            : 'bg-zinc-800/60 border-white/10 text-zinc-400'
                        }`}>
                          <i className={`text-[9px] sm:text-[11px] ${activeSnippets.length > 0 ? 'fa-solid fa-lock text-emerald-400' : 'fa-solid fa-comments text-cyan-400'}`}></i>
                        </div>
                      </div>
                      <span className="text-[8.5px] sm:text-[10px] font-bold text-zinc-400 hidden xs:inline truncate max-w-[65px] sm:max-w-none">
                        {language === 'ar' ? 'المعرفة' : 'Knowledge'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowAddKnowledgeModal(true)}
                        className="text-[7px] sm:text-[8px] font-extrabold px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-md sm:rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 transition cursor-pointer"
                        title={language === 'ar' ? 'إضافة معرفة جديدة وتحديدها حصراً' : 'Add new knowledge and select'}
                      >
                        <i className="fa-solid fa-plus text-emerald-400 text-[7px] sm:text-[8px]"></i>
                        <span className="hidden xs:inline">{language === 'ar' ? 'إضافة معرفة' : 'Add Knowledge'}</span>
                        <span className="xs:hidden">{language === 'ar' ? 'إضافة' : 'Add'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Vertical Knowledge List - Single Radio Selection */}
                  <div className="flex flex-col gap-1 sm:gap-1.5 max-h-24 sm:max-h-36 overflow-y-auto pr-0.5 custom-scrollbar">
                    {contextSnippets.map((snippet) => {
                      const isSelected = selectedKnowledgeIds.includes(snippet.id);
                      return (
                        <button
                          key={snippet.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => toggleSnippetSelection(snippet.id)}
                          className={`w-full text-start px-1.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl flex items-center justify-between gap-1 sm:gap-2 transition-all duration-200 cursor-pointer select-none border min-w-0 ${
                            isSelected
                              ? 'bg-emerald-950/60 border-emerald-500/50 text-white shadow-[0_0_8px_rgba(31,148,115,0.15)] ring-1 ring-emerald-500/30'
                              : 'bg-zinc-900/70 hover:bg-zinc-800/80 border-white/10 text-zinc-400 hover:text-zinc-200'
                          }`}
                          title={
                            isSelected 
                              ? (language === 'ar' ? `محدد براديو: "${snippet.title}" (انقر للإلغاء والعودة للتحدث الطبيعي)` : `Selected: "${snippet.title}" (Click to deselect)`)
                              : (language === 'ar' ? `انقر لتحديد "${snippet.title}" حصراً كمعرفة نشطة (راديو)` : `Click to select "${snippet.title}" exclusively (Radio)`)
                          }
                        >
                          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 overflow-hidden">
                            {/* Radio indicator */}
                            <div 
                              className={`w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 rounded-full flex items-center justify-center border transition-all duration-200 shrink-0 ${
                                isSelected 
                                  ? 'border-emerald-400 bg-emerald-500/20 ring-1 sm:ring-2 ring-emerald-500/30' 
                                  : 'border-zinc-600 bg-zinc-800/80 hover:border-zinc-400'
                              }`}
                            >
                              {isSelected && (
                                <div className="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"></div>
                              )}
                            </div>
                            <i className={`text-[8px] sm:text-[9px] shrink-0 ${snippet.type === 'url' ? 'fa-solid fa-globe text-cyan-400' : 'fa-solid fa-file-lines text-amber-400'}`}></i>
                            <span className="text-[8px] sm:text-[10px] font-bold truncate min-w-0 flex-1 block">
                              {snippet.title}
                            </span>
                          </div>

                          <span className={`text-[6.5px] sm:text-[7px] font-black px-1 sm:px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0 ${
                            isSelected 
                              ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/30' 
                              : 'bg-zinc-800 text-zinc-500'
                          }`}>
                            <span className="sm:hidden">{isSelected ? (language === 'ar' ? 'نشط' : 'Active') : (language === 'ar' ? 'إيقاف' : 'Off')}</span>
                            <span className="hidden sm:inline">{isSelected ? (language === 'ar' ? 'محدد حالياً' : 'Selected') : (language === 'ar' ? 'غير محدد' : 'Inactive')}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
           </div>

           {!isOnline && (
              <div className="bg-amber-500/20 border border-amber-500/30 px-4 py-2 rounded-2xl flex items-center gap-3 backdrop-blur-xl animate-pulse">
                <div className="w-1.5 h-1.5 rounded-full bg-amber-500"></div>
                <span className="text-[9px] font-black text-amber-500 uppercase tracking-widest">
                  {language === 'ar' ? 'بانتظار الإنترنت..' : 'Waiting for Internet..'}
                </span>
              </div>
           )}

           <div className="flex items-center gap-2">
              {isActive && (
                <button 
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('lahja_minimize_call'))}
                  className="h-10 lg:h-12 px-3 bg-zinc-900/90 hover:bg-emerald-500/20 border border-emerald-500/40 rounded-xl flex items-center gap-1.5 text-emerald-400 hover:text-white transition-all shadow-lg active:scale-95 text-xs font-bold"
                  title={language === 'ar' ? 'تصغير إلى شاشة منبثقة عائمة (متابعة الدردشة أثناء تصفح التطبيق)' : 'Minimize to Floating Pop-up Window'}
                >
                  <i className="fa-solid fa-down-left-and-up-right-to-center text-xs"></i>
                  <span className="hidden sm:inline">{language === 'ar' ? 'شاشة منبثقة' : 'Pop-up'}</span>
                </button>
              )}
              <button onClick={() => setShowGallery(true)} className="w-10 h-10 lg:w-12 lg:h-12 bg-zinc-900/80 border border-white/10 rounded-xl flex items-center justify-center text-white hover:bg-zinc-800 transition-all shadow-lg" title="Gallery"><i className="fas fa-film text-xs"></i></button>
              <div onClick={toggleView} className="w-24 lg:w-40 aspect-video rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl hover:scale-105 active:scale-95 cursor-pointer bg-zinc-900">
                 {mainView === 'camera' ? (
                   <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-zinc-900/80">
                      <div className="relative w-10 h-10 flex items-center justify-center">
                         <div className={`absolute inset-0 bg-emerald-500/20 rounded-full animate-ping ${status === 'speaking' ? 'opacity-100' : 'opacity-0'}`}></div>
                         <img src="logo.png" className="w-6 h-6 object-contain z-10" alt="L" />
                      </div>
                      <span className="text-[7px] font-black text-zinc-500 uppercase mt-1">AI View</span>
                   </div>
                 ) : (
                   <video ref={videoRef} autoPlay playsInline muted className={`w-full h-full object-cover ${hideVideo ? 'opacity-20 blur-md' : 'opacity-100'}`} />
                 )}
              </div>
           </div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center pointer-events-none px-4 w-full max-w-2xl mx-auto z-20">
           {/* Automatic Call Termination Notice Banner */}
           {callEndingNotice.active && (
             <div className="pointer-events-auto mb-3 bg-gradient-to-r from-rose-600/95 to-red-600/95 border border-rose-400/50 backdrop-blur-2xl text-white px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-3 shadow-[0_0_30px_rgba(225,29,72,0.5)] animate-in fade-in zoom-in-95 duration-200">
               <span className="relative flex h-2.5 w-2.5">
                 <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                 <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white"></span>
               </span>
               <i className="fa-solid fa-phone-slash text-white text-sm"></i>
               <span className="tracking-wide">{callEndingNotice.message}</span>
             </div>
           )}

           {/* Vivo KeyPass Semantic Event Alert */}
           {vivoKeyPassMatch && (Date.now() - vivoKeyPassMatch.at < 4500) && (
             <div className="pointer-events-auto mb-3 bg-emerald-500/25 border border-emerald-400/50 backdrop-blur-xl text-emerald-300 px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 shadow-2xl animate-bounce">
               <i className="fa-solid fa-bolt text-emerald-400"></i>
               <span>
                 {language === 'ar' 
                   ? `تم رصد أمر دلالي (Vivo KeyPass): ${vivoKeyPassMatch.text || vivoKeyPassMatch.key}`
                   : `Semantic Event Detected (Vivo KeyPass): ${vivoKeyPassMatch.text || vivoKeyPassMatch.key}`}
               </span>
             </div>
           )}

           {/* Audio Waveforms */}
           {mainView === 'camera' && isActive && (
              <div className="flex justify-center gap-1.5 h-10 items-center mb-4">
                 {[...Array(9)].map((_, i) => (
                    <div 
                      key={i} 
                      className={`w-1.5 rounded-full transition-all duration-75 ${status === 'speaking' ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]' : 'bg-white/60'}`} 
                      style={{ height: `${8 + ((status === 'speaking' ? botAudioLevel : userAudioLevel) * 0.35 * (Math.sin(i * 0.8) + 1.2))}px` }}
                    ></div>
                 ))}
              </div>
           )}

           {/* Live Subtitles / Streaming Transcripts powered by Vivo SDK */}
           {isActive && (assistantTranscript || userTranscript) && (
             <div 
               className="hidden pointer-events-auto w-full max-w-lg bg-black/60 backdrop-blur-2xl border border-white/15 rounded-2xl p-3.5 shadow-2xl animate-in fade-in zoom-in-95 duration-300 flex flex-col gap-1.5 text-center"
               style={{ display: 'none' }}
             >
               {userTranscript && (
                 <div className="text-[11px] text-cyan-300/90 font-medium leading-relaxed flex items-center justify-center gap-1.5">
                   <i className="fa-solid fa-user text-[9px] text-cyan-400/70"></i>
                   <span>{userTranscript}</span>
                 </div>
               )}
               {assistantTranscript && (
                 <div className="text-xs sm:text-sm text-white font-semibold leading-relaxed flex items-center justify-center gap-1.5">
                   <i className="fa-solid fa-sparkles text-[10px] text-emerald-400"></i>
                   <span>{assistantTranscript}</span>
                 </div>
               )}
             </div>
           )}
        </div>

        {/* VIVO AI REALTIME ENGINE BAR */}
        <div className="w-full max-w-lg mx-auto flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-black/40 backdrop-blur-2xl border border-white/10 rounded-2xl mb-2 text-[10px] shadow-lg">
           <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isActive ? 'bg-emerald-400 opacity-75' : 'bg-zinc-500 opacity-30'}`}></span>
                <span className={`relative inline-flex rounded-full h-2 w-2 ${isActive ? 'bg-emerald-500' : 'bg-zinc-600'}`}></span>
              </span>
              <span className="font-bold text-white/90">
                 {language === 'ar' ? 'محرك VIVO v1.6.0' : 'VIVO Engine v1.6.0'}
              </span>
              <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-emerald-300">
                {isActive ? (status === 'speaking' ? (language === 'ar' ? 'يتحدث' : 'Speaking') : (language === 'ar' ? 'يستمع' : 'Listening')) : (language === 'ar' ? 'جاهز' : 'Ready')}
              </span>
           </div>

           <div className="flex items-center gap-1.5">
              {/* Turn Taking Priority Switcher */}
              <div className="flex items-center bg-zinc-900/90 rounded-lg p-0.5 border border-white/10" title={language === 'ar' ? 'أولوية التحدث والمقاطعة في Vivo' : 'Vivo Turn-Taking Priority'}>
                 <button
                   type="button"
                   onClick={() => handleTurnTakingChange('balanced')}
                   className={`px-2 py-0.5 rounded text-[8px] font-bold transition-all ${vivoTurnTaking === 'balanced' ? 'bg-emerald-500 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                 >
                   {language === 'ar' ? 'متوازن' : 'Balanced'}
                 </button>
                 <button
                   type="button"
                   onClick={() => handleTurnTakingChange('speaker')}
                   className={`px-2 py-0.5 rounded text-[8px] font-bold transition-all ${vivoTurnTaking === 'speaker' ? 'bg-emerald-500 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                 >
                   {language === 'ar' ? 'المتحدث' : 'Speaker'}
                 </button>
                 <button
                   type="button"
                   onClick={() => handleTurnTakingChange('listener')}
                   className={`px-2 py-0.5 rounded text-[8px] font-bold transition-all ${vivoTurnTaking === 'listener' ? 'bg-emerald-500 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                 >
                   {language === 'ar' ? 'المستمع' : 'Listener'}
                 </button>
              </div>

              {/* Recovery Button if previous checkpoint exists */}
              {!isActive && hasRecoverySession && (
                <button
                  type="button"
                  onClick={() => { startSession({ restore: true }); }}
                  className="px-2.5 py-1 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-300 rounded-lg text-[8px] font-bold flex items-center gap-1 transition-all active:scale-95 shadow animate-pulse"
                  title={language === 'ar' ? 'استعادة سياق الجلسة السابقة بواسطة Vivo Recovery' : 'Restore previous session via Vivo Recovery'}
                >
                  <i className="fa-solid fa-clock-rotate-left"></i>
                  <span>{language === 'ar' ? 'استعادة' : 'Restore'}</span>
                </button>
              )}
           </div>
        </div>

        {/* BOTTOM CONTROLS */}
        <div className="mt-auto w-full max-w-lg mx-auto flex flex-col items-center gap-6 animate-in slide-in-from-bottom-8 duration-700">
           <div className="w-full bg-white/5 backdrop-blur-3xl rounded-[2.5rem] border border-white/10 p-2 flex items-center justify-between shadow-2xl relative">
              
              <button onClick={() => setHideVideo(!hideVideo)} className={`w-12 h-12 lg:w-14 lg:h-14 rounded-full flex items-center justify-center transition-all ${hideVideo ? 'bg-white text-black shadow-lg shadow-white/10' : 'text-white/40 hover:bg-white/10'}`} title="Privacy"><i className={`fas ${hideVideo ? 'fa-video-slash' : 'fa-video'} text-sm`}></i></button>

              {/* SCREEN RECORD BUTTON (THE CORE UPDATE) */}
              <button 
                onClick={isRecording ? stopRecording : startRecording}
                disabled={!isActive}
                className={`w-12 h-12 lg:w-14 lg:h-14 rounded-full flex items-center justify-center transition-all border ${!isActive ? 'opacity-20 cursor-not-allowed' : isRecording ? 'bg-red-500 border-red-500 text-white shadow-xl shadow-red-500/40 animate-pulse' : 'bg-white/5 border-white/10 text-white/60 hover:border-emerald-500/50 hover:text-emerald-500'}`}
                title={isRecording ? 'Stop Full Recording' : 'Start Full Screen Recording'}
              >
                 <div className={`transition-all duration-300 ${isRecording ? 'w-4 h-4 rounded-sm bg-white' : 'w-4 h-4 rounded-full bg-current'}`}></div>
              </button>

              {isActive ? (
                <div className="flex items-center gap-2">
                  <button onClick={stopSession} className="h-12 lg:h-14 px-7 lg:px-10 bg-rose-500 hover:bg-rose-600 text-white rounded-full font-black text-[10px] uppercase tracking-widest shadow-xl shadow-rose-500/30 transition-all active:scale-95 flex items-center gap-2.5"><i className="fas fa-phone-slash"></i><span>{language === 'ar' ? 'إنهاء' : 'END'}</span></button>
                  <button 
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('lahja_minimize_call'))}
                    className="w-12 h-12 lg:w-14 lg:h-14 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-emerald-400 hover:text-emerald-300 flex items-center justify-center transition-all active:scale-95 shadow-xl"
                    title={language === 'ar' ? 'تصغير إلى شاشة منبثقة عائمة' : 'Minimize to Floating Screen'}
                  >
                    <i className="fa-solid fa-window-restore text-sm"></i>
                  </button>
                </div>
              ) : (
                <button onClick={() => { startSession(); }} disabled={status === 'connecting'} className="h-12 lg:h-14 px-8 lg:px-12 bg-white text-black rounded-full font-black text-[10px] uppercase tracking-widest shadow-xl transition-all active:scale-95 flex items-center gap-3 disabled:opacity-50"><i className={`fas ${status === 'connecting' ? 'fa-spinner fa-spin' : 'fa-phone'}`}></i><span>{language === 'ar' ? 'بدء' : 'CALL'}</span></button>
              )}

              <div className="relative flex items-center">
                 <div className="relative flex items-center bg-zinc-900/80 border border-white/10 rounded-full h-12 lg:h-14 px-4 overflow-hidden">
                   <div className="absolute left-4 text-white/40 pointer-events-none">
                     <i className="fas fa-camera text-sm"></i>
                   </div>
                   <select
                     value={selectedDeviceId}
                     onChange={(e) => setSelectedDeviceId(e.target.value)}
                     disabled={devices.length === 0}
                     className="bg-transparent text-white/80 text-[10px] sm:text-xs font-bold pl-8 pr-6 py-2 outline-none appearance-none cursor-pointer disabled:opacity-50"
                     title={language === 'ar' ? 'اختر الكاميرا' : 'Select Camera'}
                   >
                     {devices.map((device, idx) => (
                       <option key={device.deviceId} value={device.deviceId} className="bg-zinc-900 text-white">
                         {device.label || `Camera ${idx + 1}`}
                       </option>
                     ))}
                     {devices.length === 0 && (
                       <option value="" disabled className="bg-zinc-900 text-white">
                         {language === 'ar' ? 'لا توجد كاميرات' : 'No cameras'}
                       </option>
                     )}
                   </select>
                   <div className="absolute right-4 text-white/30 pointer-events-none">
                      <i className="fas fa-chevron-down text-[10px]"></i>
                   </div>
                 </div>
              </div>
           </div>

           <div className="flex items-center gap-6 text-[8px] font-black text-white/20 uppercase tracking-[0.3em] pb-4">
              <span className="flex items-center gap-1.5"><i className="fas fa-shield-halved text-emerald-500/40"></i> {isRtl ? 'مشفر' : 'SECURE'}</span>
              <span className="flex items-center gap-1.5"><i className="fas fa-desktop text-blue-500/40"></i> {isRtl ? 'تسجيل كامل' : 'FULL CAPTURE'}</span>
              <span className="flex items-center gap-1.5"><i className="fas fa-eye text-purple-500/40"></i> {isRtl ? 'رؤية نشطة' : 'VISION ACTIVE'}</span>
           </div>
        </div>
      </div>
    </div>
  );
};

export default VisionLiveMode;
