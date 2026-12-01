
import React from 'react';

interface LiveMicButtonProps {
  isRecording: boolean;
  onClick: () => void;
  disabled?: boolean;
  size?: 'sm' | 'lg';
}

const LiveMicButton: React.FC<LiveMicButtonProps> = ({ isRecording, onClick, disabled, size = 'lg' }) => {
  const isLarge = size === 'lg';
  
  return (
    <div className="relative flex flex-col items-center">
      <div className="relative group">
        {isRecording && (
          <>
            <div className="absolute inset-0 rounded-full bg-emerald-500/20 animate-[ripple_1.5s_infinite]"></div>
            <div className="absolute inset-0 rounded-full bg-emerald-500/10 animate-[ripple_2s_infinite_0.5s]"></div>
          </>
        )}
        <button
          onClick={onClick}
          disabled={disabled}
          className={`
            relative z-10 flex items-center justify-center transition-all duration-500
            ${isLarge ? 'w-24 h-24 lg:w-28 lg:h-28 rounded-[2.5rem]' : 'w-11 h-11 rounded-full'}
            ${isRecording 
              ? 'bg-red-500 text-white shadow-[0_0_50px_rgba(239,68,68,0.4)] scale-110' 
              : 'bg-emerald-500 text-white shadow-[0_0_40px_rgb(var(--b-500)/0.2)] hover:scale-105 active:scale-95'}
            ${disabled ? 'opacity-50 grayscale cursor-not-allowed shadow-none' : ''}
          `}
        >
          <div className={`absolute inset-0 ${isLarge ? 'rounded-[2.5rem]' : 'rounded-full'} bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300`}></div>
          <i className={`fas ${isRecording ? 'fa-square animate-pulse' : 'fa-microphone'} ${isLarge ? 'text-3xl' : 'text-lg'}`}></i>
        </button>
      </div>
      {isLarge && (
        <span className={`mt-8 text-[10px] font-black tracking-[0.3em] uppercase transition-all duration-500 ${isRecording ? 'text-red-500 scale-110' : 'text-slate-400 dark:text-slate-600'}`}>
          {isRecording ? 'جاري الاستماع' : 'انقر للتحدث'}
        </span>
      )}
    </div>
  );
};

export default LiveMicButton;
