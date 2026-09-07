
import React from 'react';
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
}

const LiveFloatingOverlay: React.FC<LiveFloatingOverlayProps> = ({ 
  isActive, 
  status, 
  onReturn, 
  onEnd, 
  language,
  botAudioLevel,
  formattedElapsed = '00:00:00',
  systemTime = '00:00:00'
}) => {
  const isRtl = language === 'ar';

  if (!isActive) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 50, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 50, scale: 0.9 }}
        className={`fixed bottom-6 ${isRtl ? 'left-6' : 'right-6'} z-[100]`}
      >
        <div className="bg-zinc-900/95 dark:bg-zinc-900/95 backdrop-blur-2xl border border-white/10 rounded-3xl p-4 shadow-2xl flex items-center gap-4 min-w-[200px]">
          {/* Status Indicator / Pulse */}
          <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
            <motion.div 
              animate={{ 
                scale: status === 'speaking' ? [1, 1.2, 1] : 1,
                opacity: status === 'speaking' ? [0.3, 0.6, 0.3] : 0.2
              }}
              transition={{ repeat: Infinity, duration: 1 }}
              className="absolute inset-0 bg-emerald-500 rounded-full"
            />
            <div className={`relative w-10 h-10 rounded-full border-2 border-white/10 flex items-center justify-center overflow-hidden bg-black/50`}>
                <img src="logo.png" className={`w-6 h-6 object-contain ${status === 'speaking' ? 'animate-pulse' : 'opacity-50'}`} alt="AI" />
            </div>
            {/* Audio Waves */}
            {status === 'speaking' && (
               <div className="absolute -top-1 -right-1 flex gap-0.5">
                  {[1, 2, 3].map(i => (
                    <motion.div
                      key={i}
                      animate={{ height: [4, 12, 4] }}
                      transition={{ repeat: Infinity, duration: 0.5, delay: i * 0.1 }}
                      className="w-1 bg-emerald-500 rounded-full"
                    />
                  ))}
               </div>
            )}
          </div>

          <div className="flex-1 min-w-[120px]">
            <h4 className="text-[10px] font-black text-white/50 uppercase tracking-widest leading-none mb-1 flex items-center gap-1.5 font-mono">
              <span>{language === 'ar' ? 'جلسة نشطة' : 'Active Session'}</span>
              <span className="text-[9px] text-zinc-500">•</span>
              <span className="text-[10px] text-zinc-400 font-medium">{systemTime}</span>
            </h4>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <div className={`w-1.5 h-1.5 rounded-full ${status === 'speaking' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                <span className="text-[11px] font-bold text-white truncate max-w-[80px]">
                  {status === 'speaking' ? (language === 'ar' ? 'يتحدث..' : 'Speaking..') : (language === 'ar' ? 'يستمع..' : 'Listening..')}
                </span>
              </div>
              <div className="font-mono text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/10 flex items-center gap-1">
                <i className="fas fa-hourglass-half text-[8px] animate-spin" style={{ animationDuration: '3s' }}></i>
                <span>{formattedElapsed}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 border-l border-white/10 pl-3">
            <button 
              onClick={onReturn}
              className="w-9 h-9 flex items-center justify-center rounded-2xl bg-white/5 hover:bg-white/10 text-white transition-all active:scale-90"
              title="Return to Vision"
            >
              <i className="fas fa-expand text-xs"></i>
            </button>
            <button 
              onClick={onEnd}
              className="w-9 h-9 flex items-center justify-center rounded-2xl bg-rose-500 hover:bg-rose-600 text-white transition-all active:scale-90"
              title="End session"
            >
              <i className="fas fa-phone-slash text-xs"></i>
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};

export default LiveFloatingOverlay;
