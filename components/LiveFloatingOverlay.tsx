import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Language } from '../types';

interface LiveFloatingOverlayProps {
  isActive: boolean;
  status: 'idle' | 'connecting' | 'listening' | 'speaking';
  onReturn: () => void;
  onEnd: () => void;
  language: Language;
  botAudioLevel: number;
  formattedElapsed?: string;
  systemTime?: string;
  isMuted?: boolean;
  onToggleMute?: () => void;
  isCameraOff?: boolean;
  onToggleCamera?: () => void;
  mediaStream?: MediaStream | null;
}

const LiveFloatingOverlay: React.FC<LiveFloatingOverlayProps> = ({ 
  isActive, 
  status, 
  onReturn, 
  onEnd, 
  language,
  botAudioLevel,
  formattedElapsed = '00:00:00',
  systemTime = '00:00:00',
  isMuted = false,
  onToggleMute,
  isCameraOff = false,
  onToggleCamera,
  mediaStream
}) => {
  const [isCompact, setIsCompact] = useState(false);
  const isRtl = language === 'ar';
  const constraintsRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Bind video element to media stream if camera has active video tracks and not turned off
  const hasVideoTrack = !!mediaStream && mediaStream.getVideoTracks().length > 0 && mediaStream.getVideoTracks().some(t => t.readyState === 'live');

  useEffect(() => {
    if (videoRef.current && mediaStream && hasVideoTrack && !isCameraOff) {
      if (videoRef.current.srcObject !== mediaStream) {
        videoRef.current.srcObject = mediaStream;
      }
    }
  }, [mediaStream, hasVideoTrack, isCameraOff]);

  if (!isActive) return null;

  return (
    <div 
      ref={constraintsRef} 
      className="fixed inset-0 pointer-events-none z-[99999] overflow-hidden"
      id="floating-pip-container-boundary"
    >
      <AnimatePresence>
        <motion.div
          drag
          dragConstraints={constraintsRef}
          dragElastic={0.06}
          dragMomentum={false}
          initial={{ opacity: 0, y: 40, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.9 }}
          whileDrag={{ scale: 1.02, cursor: 'grabbing' }}
          className={`pointer-events-auto absolute bottom-6 ${isRtl ? 'left-6' : 'right-6'} cursor-grab select-none touch-none`}
          id="live-floating-pip-overlay"
        >
          <div className="bg-zinc-950/95 dark:bg-zinc-950/95 backdrop-blur-2xl border border-emerald-500/30 dark:border-emerald-500/30 rounded-2xl p-2 sm:p-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.85)] ring-1 ring-white/10 flex items-center gap-2 sm:gap-2.5 transition-all duration-300">
            
            {/* Drag Handle Indicator */}
            <div 
              className="flex flex-col items-center justify-center text-zinc-500 hover:text-zinc-300 px-0.5 cursor-grab active:cursor-grabbing" 
              title={isRtl ? 'اسحب لتحريك النافذة المنبثقة على حدود الموقع كاملاً' : 'Drag to move window across site boundaries'}
            >
              <i className="fa-solid fa-grip-vertical text-[10px]"></i>
            </div>

            {/* Video PiP OR Status Avatar */}
            {hasVideoTrack && !isCameraOff ? (
              <div 
                onClick={onReturn} 
                className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl overflow-hidden border border-emerald-400/60 bg-black cursor-pointer group shrink-0 shadow-md shadow-emerald-950/50"
                title={isRtl ? 'اضغط للعودة للشاشة الكاملة' : 'Click to expand to full screen'}
              >
                <video 
                  ref={videoRef} 
                  autoPlay 
                  playsInline 
                  muted 
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <div className="absolute inset-0 bg-emerald-500/10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <i className="fa-solid fa-up-right-and-down-left-from-center text-white text-[10px] drop-shadow"></i>
                </div>
                {/* Mini Status Dot on video */}
                <div className={`absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full border border-black ${
                  status === 'speaking' ? 'bg-emerald-400 animate-ping' : 
                  status === 'listening' ? 'bg-cyan-400' : 'bg-zinc-400'
                }`} />
              </div>
            ) : (
              <div 
                onClick={onReturn} 
                className="relative w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center shrink-0 cursor-pointer group"
                title={isRtl ? 'اضغط للعودة للشاشة الكاملة' : 'Click to expand to full screen'}
              >
                <motion.div 
                  animate={{ 
                    scale: status === 'speaking' ? [1, 1.25, 1] : status === 'listening' ? [1, 1.12, 1] : 1,
                    opacity: status === 'speaking' ? [0.35, 0.7, 0.35] : status === 'listening' ? [0.2, 0.45, 0.2] : 0.15
                  }}
                  transition={{ repeat: Infinity, duration: status === 'speaking' ? 0.9 : 1.5 }}
                  className={`absolute inset-0 rounded-full ${status === 'speaking' ? 'bg-emerald-500' : status === 'listening' ? 'bg-cyan-500' : 'bg-zinc-600'}`}
                />
                
                <div className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-white/15 flex items-center justify-center overflow-hidden bg-black/70 shadow-inner group-hover:border-emerald-400 transition-colors">
                  <img 
                    src="logo.png" 
                    className={`w-4 h-4 sm:w-4.5 sm:h-4.5 object-contain transition-transform group-hover:scale-110 ${status === 'speaking' ? 'animate-pulse' : status === 'listening' ? 'opacity-90' : 'opacity-60'}`} 
                    alt="AI" 
                  />
                </div>

                {/* Speaking Dynamic Soundwave Bars */}
                {status === 'speaking' && (
                  <div className="absolute -top-1 -right-1 flex items-end gap-0.5 bg-black/70 px-1 py-0.5 rounded-full border border-emerald-500/30">
                    {[1, 2, 3].map(i => (
                      <motion.div
                        key={i}
                        animate={{ height: [3, Math.max(5, Math.min(10, (botAudioLevel || 15) * 0.3)), 3] }}
                        transition={{ repeat: Infinity, duration: 0.45, delay: i * 0.12 }}
                        className="w-0.5 bg-emerald-400 rounded-full"
                      />
                    ))}
                  </div>
                )}

                {/* Listening Wave indicator */}
                {status === 'listening' && (
                  <div className="absolute -top-1 -right-1 flex items-center justify-center bg-cyan-500/20 px-1 py-0.5 rounded-full border border-cyan-400/40">
                    <i className="fa-solid fa-ear-listen text-[7px] text-cyan-400 animate-pulse"></i>
                  </div>
                )}
              </div>
            )}

            {!isCompact ? (
              <>
                {/* Session Meta & Status Details */}
                <div className="flex flex-col justify-center min-w-[85px] sm:min-w-[100px]">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      status === 'speaking' ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]' : 
                      status === 'listening' ? 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.8)]' : 
                      'bg-amber-400'
                    }`} />
                    <span className="text-[10px] sm:text-[11px] font-bold text-white truncate max-w-[75px]">
                      {status === 'speaking' 
                        ? (isRtl ? 'يتحدث...' : 'Speaking...') 
                        : status === 'listening'
                        ? (isRtl ? 'يستمع...' : 'Listening...')
                        : (isRtl ? 'متصل' : 'Connected')}
                    </span>
                  </div>

                  {/* Elapsed Timer Pill */}
                  <div className="font-mono text-[9px] sm:text-[10px] text-emerald-300 font-bold bg-emerald-500/15 px-1.5 py-0.5 rounded-md border border-emerald-500/20 flex items-center gap-1 w-fit shadow-xs">
                    <i className="fas fa-hourglass-half text-[8px] text-emerald-400"></i>
                    <span>{formattedElapsed}</span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-1 sm:gap-1.5 border-r border-white/10 pr-1.5 mr-0.5 rtl:border-r-0 rtl:pr-0 rtl:mr-0 rtl:border-l rtl:pl-1.5 rtl:ml-0.5">
                  
                  {/* Mute / Unmute Microphone */}
                  <button 
                    type="button"
                    onClick={() => {
                      if (onToggleMute) {
                        onToggleMute();
                      } else {
                        window.dispatchEvent(new CustomEvent('lahja_toggle_mute'));
                      }
                    }}
                    className={`w-7 h-7 sm:w-7.5 sm:h-7.5 flex items-center justify-center rounded-lg transition-all active:scale-90 ${
                      isMuted 
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30' 
                        : 'bg-white/10 hover:bg-white/20 text-emerald-400 hover:text-emerald-300 border border-white/5'
                    }`}
                    title={isMuted ? (isRtl ? 'إلغاء كتم المايك' : 'Unmute Mic') : (isRtl ? 'كتم المايك' : 'Mute Mic')}
                  >
                    <i className={`fas ${isMuted ? 'fa-microphone-slash' : 'fa-microphone'} text-[11px]`}></i>
                  </button>

                  {/* Camera / Video Privacy Toggle */}
                  <button 
                    type="button"
                    onClick={() => {
                      if (onToggleCamera) {
                        onToggleCamera();
                      } else {
                        window.dispatchEvent(new CustomEvent('lahja_toggle_camera'));
                      }
                    }}
                    className={`w-7 h-7 sm:w-7.5 sm:h-7.5 flex items-center justify-center rounded-lg transition-all active:scale-90 ${
                      isCameraOff 
                        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 hover:bg-amber-500/30' 
                        : 'bg-white/10 hover:bg-white/20 text-white/80 hover:text-white border border-white/5'
                    }`}
                    title={isCameraOff ? (isRtl ? 'تشغيل الكاميرا' : 'Enable Camera') : (isRtl ? 'إيقاف الكاميرا' : 'Disable Camera')}
                  >
                    <i className={`fas ${isCameraOff ? 'fa-video-slash' : 'fa-video'} text-[11px]`}></i>
                  </button>

                  {/* Return / Expand to Full Screen */}
                  <button 
                    type="button"
                    onClick={onReturn}
                    className="w-7 h-7 sm:w-7.5 sm:h-7.5 flex items-center justify-center rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 hover:text-emerald-200 transition-all active:scale-90 shadow-sm"
                    title={isRtl ? 'تكبير والعودة لشاشة الاتصال الكاملة' : 'Return to full screen'}
                  >
                    <i className="fa-solid fa-up-right-and-down-left-from-center text-[10px]"></i>
                  </button>

                  {/* End Live Call */}
                  <button 
                    type="button"
                    onClick={onEnd}
                    className="w-7 h-7 sm:w-7.5 sm:h-7.5 flex items-center justify-center rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-all active:scale-90 shadow-md shadow-rose-600/30"
                    title={isRtl ? 'إنهاء المكالمة' : 'End Call'}
                  >
                    <i className="fas fa-phone-slash text-[11px]"></i>
                  </button>

                  {/* Collapse to Mini Pill */}
                  <button
                    type="button"
                    onClick={() => setIsCompact(true)}
                    className="w-5 h-5 flex items-center justify-center rounded-md text-zinc-500 hover:text-zinc-300 transition-colors"
                    title={isRtl ? 'تصغير أكثر' : 'Compact mode'}
                  >
                    <i className={`fa-solid ${isRtl ? 'fa-angles-left' : 'fa-angles-right'} text-[9px]`}></i>
                  </button>
                </div>
              </>
            ) : (
              /* Compact Mode View */
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[9px] text-emerald-300 font-bold bg-emerald-500/20 px-1.5 py-0.5 rounded-md">
                  {formattedElapsed}
                </span>
                <button 
                  type="button"
                  onClick={onReturn}
                  className="w-6 h-6 flex items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-emerald-400"
                  title={isRtl ? 'تكبير للشاشة الكاملة' : 'Expand'}
                >
                  <i className="fas fa-expand text-[9px]"></i>
                </button>
                <button 
                  type="button"
                  onClick={() => setIsCompact(false)}
                  className="w-5 h-5 flex items-center justify-center rounded-md text-zinc-400 hover:text-white"
                  title={isRtl ? 'إظهار عناصر التحكم' : 'Show controls'}
                >
                  <i className={`fa-solid ${isRtl ? 'fa-angles-right' : 'fa-angles-left'} text-[9px]`}></i>
                </button>
              </div>
            )}

          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default LiveFloatingOverlay;
