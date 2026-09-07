
import React from 'react';
import { Conversation, Language, AppMode } from '../types';
import { TRANSLATIONS } from '../constants';

interface SidebarProps {
  conversations: Conversation[];
  currentId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onClearAll?: () => void;
  onOpenSettings: () => void;
  onSwitchMode: (mode: AppMode) => void;
  onLogout: () => void;
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  onSwitchLanguage: (lang: Language) => void;
  onStartTour?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  currentId,
  onSelect,
  onNewChat,
  onDelete,
  onClearAll,
  onOpenSettings,
  onSwitchMode,
  onLogout,
  isOpen,
  onClose,
  language,
  onSwitchLanguage,
  onStartTour
}) => {
  const t = TRANSLATIONS[language];
  const isRtl = language === 'ar';

  return (
    <>
      <div className={`fixed inset-0 bg-black/80 backdrop-blur-sm z-[60] lg:hidden transition-opacity duration-500 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={onClose} />
      
      <aside className={`
        fixed inset-y-0 ${isRtl ? 'right-0' : 'left-0'} z-[60] w-[85vw] sm:w-80 lg:w-72 bg-zinc-950 border-${isRtl ? 'l' : 'r'} border-white/5 
        flex flex-col transform transition-transform duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] lg:translate-x-0 lg:static
        ${isOpen ? 'translate-x-0' : (isRtl ? 'translate-x-full' : '-translate-x-full')}
      `}>
        <div className="p-6 border-b border-white/5">
          <div className="flex items-center gap-4 mb-8">
             <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-white/5 flex items-center justify-center shadow-2xl">
                <img src="logo.png" className="w-8 h-8 object-contain" alt="Logo" />
             </div>
             <div>
                <h2 className="text-lg font-black text-white tracking-tight">{t.appName}</h2>
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="text-[9px] font-black text-emerald-500/80 uppercase tracking-widest">{t.activeAI}</span>
                </div>
             </div>
          </div>
          
          <button 
            id="sidebar-new-chat"
            onClick={() => { onNewChat(); onSwitchMode('vision'); onClose(); }}
            className="w-full flex items-center justify-center gap-3 bg-emerald-500 hover:bg-emerald-400 text-white font-black py-4 rounded-[20px] text-xs transition-all shadow-xl shadow-emerald-500/10 active:scale-[0.98]"
          >
            <i className="fas fa-plus"></i>
            {isRtl ? 'جلسة جديدة' : t.newChat}
          </button>
        </div>

        <div id="sidebar-history" className="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar">
          <div className="flex items-center justify-between px-3 mb-4">
            <h4 className="text-[10px] font-black text-zinc-600 uppercase tracking-[0.2em]">{t.history}</h4>
            {conversations.length > 0 && (
              <button 
                onClick={(e) => { e.stopPropagation(); onClearAll?.(); }}
                className="text-[10px] font-black text-rose-500/80 hover:text-rose-500 transition-colors"
              >
                {t.clearAll}
              </button>
            )}
          </div>

          {conversations.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 opacity-20">
              <i className="fas fa-folder-open text-3xl mb-3"></i>
              <p className="text-[11px] font-bold">{isRtl ? 'لا يوجد تاريخ' : 'No History'}</p>
            </div>
          ) : conversations.map((conv) => (
            <div 
              key={conv.id}
              onClick={() => { onSelect(conv.id); onSwitchMode('vision'); onClose(); }}
              className={`
                group p-4 rounded-[18px] transition-all cursor-pointer flex items-center gap-3 border
                ${conv.id === currentId 
                  ? 'bg-emerald-500/5 text-emerald-400 border-emerald-500/20 shadow-lg' 
                  : 'text-zinc-500 border-transparent hover:bg-white/5 hover:text-zinc-300'}
              `}
            >
              <i className={`fas fa-message text-[12px] ${conv.id === currentId ? 'text-emerald-500' : 'opacity-40'}`}></i>
              <span className="text-xs font-bold truncate flex-1">{conv.title}</span>
              <button 
                onClick={(e) => { e.stopPropagation(); onDelete(conv.id); }} 
                className="lg:opacity-0 lg:group-hover:opacity-100 text-zinc-600 hover:text-rose-500 p-1.5 transition-all"
              >
                <i className="fas fa-trash-can text-[12px]"></i>
              </button>
            </div>
          ))}
        </div>

        <div className="p-6 bg-zinc-900/30 border-t border-white/5 space-y-3">
          <div>
            <button 
              onClick={() => { onSwitchMode('developer'); onClose(); }}
              className="hidden"
            >
              <i className="fas fa-code text-emerald-500"></i>
              Developer
            </button>
            <button 
              onClick={() => { onSwitchMode('developer'); onClose(); /* Note: We should ideally trigger the context tab here */ }}
              className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-zinc-900 border border-white/5 text-[10px] font-black text-zinc-400 hover:text-white transition-all"
            >
              <i className="fas fa-book-open text-emerald-500"></i>
              {isRtl ? 'المعرفة' : 'Knowledge'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button 
              onClick={() => onSwitchLanguage(language === 'ar' ? 'en' : 'ar')} 
              className="flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-zinc-900 border border-white/5 text-[10px] font-black text-zinc-400 hover:text-white transition-all"
            >
              <i className="fas fa-globe text-emerald-500"></i>
              {language === 'ar' ? 'English' : 'العربية'}
            </button>
            <button 
              onClick={() => { onOpenSettings(); onClose(); }} 
              className="flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-zinc-900 border border-white/5 text-[10px] font-black text-zinc-400 hover:text-white transition-all"
            >
              <i className="fas fa-cog text-emerald-500"></i>
              {t.settings}
            </button>
          </div>
          <button 
            onClick={() => { onSwitchMode('contact'); onClose(); }} 
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-zinc-900 border border-white/5 text-[10px] font-black text-zinc-400 hover:text-white hover:border-emerald-500/30 transition-all active:scale-95"
          >
            <i className="fas fa-headset text-emerald-500"></i>
            {isRtl ? 'اتصل بنا والدعم الفني' : 'Contact Us & Support'}
          </button>
          <button 
            onClick={() => { onStartTour?.(); onClose(); }} 
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-[10px] font-black text-emerald-500 dark:text-emerald-400 hover:text-emerald-600 transition-all shadow-lg shadow-emerald-500/5 active:scale-95"
          >
            <i className="fas fa-route text-emerald-500"></i>
            {isRtl ? 'الجولة الاستكشافية' : 'Guided Tour'}
          </button>
          <button 
            onClick={() => { onLogout(); onClose(); }} 
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-zinc-900 border border-white/5 text-[10px] font-black text-rose-500 hover:bg-rose-500/10 hover:border-rose-500/20 transition-all"
          >
            <i className="fas fa-power-off"></i>
            {t.logout}
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
