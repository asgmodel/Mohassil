import React, { useState, useEffect } from 'react';
import { Dialect, AppConfig, Language, ContextSnippet, User } from '../types';
import { DIALECTS, VOICES, TRANSLATIONS } from '../constants';
import { generateAudio } from '../services/geminiService';
import { audioService } from '../services/audioService';
import { db, collection, addDoc, deleteDoc, doc, updateDoc, serverTimestamp } from '../firebase';

interface SettingsProps {
  config: AppConfig;
  isOpen: boolean;
  onClose: () => void;
  onUpdate: (config: Partial<AppConfig>) => void;
  contextSnippets: ContextSnippet[];
  setContextSnippets: React.Dispatch<React.SetStateAction<ContextSnippet[]>>;
  user: User | null;
}

const Settings: React.FC<SettingsProps> = ({ 
  config, 
  isOpen, 
  onClose, 
  onUpdate, 
  contextSnippets, 
  setContextSnippets,
  user
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'knowledge' | 'generator'>('general');
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  
  // Knowledge Hub states
  const [crawlUrl, setCrawlUrl] = useState('');
  const [crawlDepth, setCrawlDepth] = useState(2);
  const [crawlMaxPages, setCrawlMaxPages] = useState(15);
  const [isCrawling, setIsCrawling] = useState(false);
  const [newTextTitle, setNewTextTitle] = useState('');
  const [newTextContent, setNewTextContent] = useState('');
  const [isAddingText, setIsAddingText] = useState(false);

  // Link Generator states
  const [genApiKey, setGenApiKey] = useState('');
  const [genIsession, setGenIsession] = useState(false);
  const [genScope, setGenScope] = useState<'chat' | 'live' | 'all'>('all');
  const [genContext, setGenContext] = useState('');
  const [generatedUrl, setGeneratedUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const t = TRANSLATIONS[config.language];
  const isRtl = config.language === 'ar';

  useEffect(() => {
    if (isOpen) {
      setActiveTab('general');
      setGenApiKey(config.apiKey || '');
      setGenScope(config.contextScope || 'all');
    }
  }, [isOpen, config.apiKey, config.contextScope]);

  // Generate URL in real-time when inputs change
  useEffect(() => {
    const baseUrl = window.location.origin + '/';
    const params = new URLSearchParams();

    if (genApiKey) {
      params.set('apiKey', genApiKey);
    }
    if (genIsession) {
      params.set('isession', 'true');
    }
    if (genScope !== 'all') {
      params.set('contextScope', genScope);
    }
    if (genContext.trim()) {
      params.set('context', genContext.trim());
    }

    const queryStr = params.toString();
    setGeneratedUrl(queryStr ? `${baseUrl}?${queryStr}` : baseUrl);
  }, [genApiKey, genIsession, genScope, genContext]);

  const handlePreviewVoice = async (voiceId: string) => {
    if (previewingVoice) return;
    audioService.stopAll();
    setPreviewingVoice(voiceId);
    try {
      const previewText = isRtl ? "يا هلا بك، أنا صوت مساعد مُحصّل الذكي." : "Welcome, I am your Mohassil smart assistant voice.";
      const base64 = await generateAudio(previewText, voiceId, config.apiKey);
      if (base64) await audioService.playPCM(base64, config.speechSpeed);
    } finally {
      setPreviewingVoice(null);
    }
  };

  const handleToggleSnippet = async (snippet: ContextSnippet) => {
    const updatedLinked = !snippet.linked;
    
    if (user) {
      try {
        await updateDoc(doc(db, 'snippets', snippet.id), {
          linked: updatedLinked
        });
      } catch (e) {
        console.error("Failed to toggle snippet linked in Firestore:", e);
      }
    } else {
      setContextSnippets(prev => {
        const updated = prev.map(s => s.id === snippet.id ? { ...s, linked: updatedLinked } : s);
        localStorage.setItem('lahja_context_snippets', JSON.stringify(updated));
        return updated;
      });
    }
  };

  const handleDeleteSnippet = async (id: string) => {
    if (user) {
      try {
        await deleteDoc(doc(db, 'snippets', id));
      } catch (e) {
        console.error("Failed to delete snippet from Firestore:", e);
      }
    } else {
      setContextSnippets(prev => {
        const updated = prev.filter(s => s.id !== id);
        localStorage.setItem('lahja_context_snippets', JSON.stringify(updated));
        return updated;
      });
    }
  };

  const handleRunCrawler = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crawlUrl.trim()) return;

    setIsCrawling(true);
    try {
      const res = await fetch('/api/v1/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: crawlUrl.trim(),
          depth: crawlDepth,
          maxPages: crawlMaxPages
        })
      });

      if (!res.ok) throw new Error(`Crawler failed: ${res.statusText}`);
      const data = await res.json();

      if (data && data.content) {
        if (user) {
          await addDoc(collection(db, 'snippets'), {
            title: data.title || `Crawled: ${new URL(crawlUrl).hostname}`,
            content: data.content,
            type: 'url',
            url: crawlUrl.trim(),
            linked: true,
            userId: user.id,
            createdAt: serverTimestamp()
          });
        } else {
          const localId = 'snippet_' + Math.random().toString(36).substring(2, 11);
          setContextSnippets(prev => {
            const updated = [...prev, {
              id: localId,
              title: data.title || `Crawled: ${new URL(crawlUrl).hostname}`,
              content: data.content,
              type: 'url',
              url: crawlUrl.trim(),
              linked: true
            } as ContextSnippet];
            localStorage.setItem('lahja_context_snippets', JSON.stringify(updated));
            return updated;
          });
        }
        setCrawlUrl('');
      }
    } catch (e) {
      console.error("Failed to execute crawling:", e);
      alert(isRtl ? 'عذراً، فشل الزاحف الذكي في فحص هذا الموقع.' : 'Sorry, crawling this website has failed.');
    } finally {
      setIsCrawling(false);
    }
  };

  const handleAddTextSnippet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTextTitle.trim() || !newTextContent.trim()) return;

    setIsAddingText(true);
    try {
      if (user) {
        await addDoc(collection(db, 'snippets'), {
          title: newTextTitle.trim(),
          content: newTextContent.trim(),
          type: 'text',
          linked: true,
          userId: user.id,
          createdAt: serverTimestamp()
        });
      } else {
        const localId = 'snippet_' + Math.random().toString(36).substring(2, 11);
        setContextSnippets(prev => {
          const updated = [...prev, {
            id: localId,
            title: newTextTitle.trim(),
            content: newTextContent.trim(),
            type: 'text',
            linked: true
          } as ContextSnippet];
          localStorage.setItem('lahja_context_snippets', JSON.stringify(updated));
          return updated;
        });
      }
      setNewTextTitle('');
      setNewTextContent('');
    } catch (e) {
      console.error("Failed to add context:", e);
    } finally {
      setIsAddingText(false);
    }
  };

  const handleClearCache = () => {
    if (window.confirm(isRtl ? "هل أنت متأكد من مسح جميع مصادر المعرفة المخزنة؟" : "Are you sure you want to clear all stored knowledge?")) {
      if (user) {
        // Since we are in Firestore, we would have to delete each, but simple local filter is easier or clear state
        contextSnippets.forEach(async (snippet) => {
          try {
            await deleteDoc(doc(db, 'snippets', snippet.id));
          } catch (e) {}
        });
      } else {
        setContextSnippets([]);
        localStorage.removeItem('lahja_context_snippets');
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 ${isRtl ? 'rtl' : 'ltr'}`}>
      <div className="absolute inset-0 bg-zinc-950/70 backdrop-blur-md" onClick={onClose} />
      
      <div className="relative w-full max-w-xl bg-white dark:bg-zinc-900 rounded-[32px] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300 flex flex-col h-[85vh]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-zinc-100 dark:border-white/5 flex justify-between items-center bg-zinc-50 dark:bg-zinc-900">
          <h2 className="text-sm font-black text-zinc-800 dark:text-white uppercase tracking-wider">{t.settings}</h2>
          <button onClick={onClose} className="w-10 h-10 flex items-center justify-center rounded-full text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-all">
            <i className="fas fa-times text-lg"></i>
          </button>
        </div>

        {/* Horizontal Navigation Tabs */}
        <div className="flex border-b border-zinc-100 dark:border-white/5 bg-zinc-50 dark:bg-zinc-950/40 px-4 shrink-0">
          <button
            id="settings-tab-general"
            onClick={() => setActiveTab('general')}
            className={`flex-1 py-4 text-xs font-black text-center border-b-2 transition-all ${
              activeTab === 'general'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 font-extrabold'
                : 'border-transparent text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300'
            }`}
          >
            <i className="fas fa-sliders mr-1.5 ml-1.5 text-xs"></i>
            {isRtl ? 'عام' : 'General'}
          </button>
          <button
            id="settings-tab-knowledge"
            onClick={() => setActiveTab('knowledge')}
            className="hidden"
          >
            <i className="fas fa-brain mr-1.5 ml-1.5 text-xs"></i>
            {isRtl ? 'بوابة المعرفة' : 'Knowledge Hub'}
          </button>
          <button
            id="settings-tab-generator"
            onClick={() => setActiveTab('generator')}
            className="hidden"
          >
            <i className="fas fa-link mr-1.5 ml-1.5 text-xs"></i>
            {isRtl ? 'منشئ الروابط' : 'Link Generator'}
          </button>
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar bg-white dark:bg-zinc-900">
          {activeTab === 'general' && (
            <>
              {/* Theme Toggle */}
              <div className="space-y-3">
                <h3 className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">{t.theme}</h3>
                <div className="flex p-1 bg-zinc-100 dark:bg-zinc-800 rounded-2xl border border-zinc-200 dark:border-white/5">
                  <button 
                    onClick={() => onUpdate({ theme: 'light' })}
                    className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-black transition-all ${config.theme === 'light' ? 'bg-white text-emerald-600 shadow-sm' : 'text-zinc-500'}`}
                  >
                    <i className="fas fa-sun"></i>
                    {isRtl ? 'نهاري' : 'Light'}
                  </button>
                  <button 
                    onClick={() => onUpdate({ theme: 'dark' })}
                    className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-black transition-all ${config.theme === 'dark' ? 'bg-zinc-700 text-white shadow-sm' : 'text-zinc-500'}`}
                  >
                    <i className="fas fa-moon"></i>
                    {isRtl ? 'ليلي' : 'Dark'}
                  </button>
                </div>
              </div>

              {/* Dialect */}
              <div id="settings-dialects" className="space-y-3">
                <h3 className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">{t.dialect}</h3>
                <div className="grid grid-cols-2 gap-2">
                  {DIALECTS.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => onUpdate({ dialect: d.id as Dialect })}
                      className={`p-3 rounded-xl border text-[11px] font-bold transition-all ${config.dialect === d.id ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg' : 'bg-zinc-50 dark:bg-white/5 border-zinc-100 dark:border-white/5 text-zinc-500'}`}
                    >
                      {d.icon} {d.name[config.language]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Voices */}
              <div id="settings-voices" className="space-y-3">
                <h3 className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">{t.voice}</h3>
                <div className="grid grid-cols-2 gap-2">
                  {VOICES.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => onUpdate({ voice: v.id })}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-[10px] font-bold transition-all ${config.voice === v.id ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg' : 'bg-zinc-50 dark:bg-white/5 border-zinc-100 dark:border-white/5 text-zinc-500'}`}
                    >
                      <span className="flex-1 truncate text-start">{v.label[config.language].split('(')[0]}</span>
                      <div onClick={(e) => { e.stopPropagation(); handlePreviewVoice(v.id); }} className="w-6 h-6 rounded-lg bg-black/10 flex items-center justify-center transition-all hover:bg-black/20">
                        <i className={`fas ${previewingVoice === v.id ? 'fa-spinner fa-spin' : 'fa-play'} text-[8px]`}></i>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Call Termination & KeyPass Triggers Control */}
              <div id="settings-call-termination" className="space-y-3">
                <h3 className="text-[10px] font-black text-zinc-400 uppercase tracking-widest flex items-center justify-between">
                  <span>{isRtl ? 'التحكم في إنهاء المكالمة ومحفزات KeyPass' : 'Call Termination & KeyPass Triggers'}</span>
                  <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                    config.autoEndCallEnabled 
                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20' 
                      : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                  }`}>
                    {config.autoEndCallEnabled 
                      ? (isRtl ? 'إنهاء تلقائي نشط' : 'Auto-End Active') 
                      : (isRtl ? 'إنهاء يدوي فقط' : 'Manual Hangup Only')}
                  </span>
                </h3>

                <div className={`p-4 rounded-2xl border transition-all ${
                  config.autoEndCallEnabled
                    ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/30'
                    : 'bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200/80 dark:border-white/10'
                }`}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        config.autoEndCallEnabled
                          ? 'bg-amber-500 text-white shadow-md shadow-amber-500/20'
                          : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200'
                      }`}>
                        <i className={`fas ${config.autoEndCallEnabled ? 'fa-bolt' : 'fa-hand'} text-sm`}></i>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-black text-zinc-900 dark:text-white">
                            {isRtl ? 'فصل المكالمة التلقائي (KeyPass)' : 'Automatic Call Disconnect (KeyPass)'}
                          </h4>
                        </div>
                        <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400 max-w-sm">
                          {isRtl
                            ? 'إذا كان هذا الخيار غير مفعل، لن تنفصل المكالمة نهائياً إلا عند الضغط يدوياً على زر إنهاء المكالمة. يتم إيقاف محفزات KeyPass التلقائية وعبارات الوداع.'
                            : 'When disabled, the conversation will never disconnect automatically until you manually hang up. KeyPass triggers and goodbye detectors remain stopped.'}
                        </p>
                      </div>
                    </div>

                    {/* Master Switch Button */}
                    <div dir="ltr" className="shrink-0 pt-0.5">
                      <button
                        id="btn-toggle-auto-end-call"
                        type="button"
                        role="switch"
                        aria-checked={Boolean(config.autoEndCallEnabled)}
                        onClick={() => onUpdate({ autoEndCallEnabled: !config.autoEndCallEnabled })}
                        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
                          config.autoEndCallEnabled ? 'bg-amber-500 shadow-md shadow-amber-500/30' : 'bg-zinc-300 dark:bg-zinc-700'
                        }`}
                      >
                        <span className="sr-only">Toggle Auto-End Call KeyPass</span>
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            config.autoEndCallEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Mode explanation footer */}
                  <div className="mt-3 pt-3 border-t border-zinc-200/60 dark:border-white/5 flex items-center justify-between text-[10px]">
                    <span className="text-zinc-400 font-bold flex items-center gap-1.5">
                      <i className={`fas ${config.autoEndCallEnabled ? 'fa-triangle-exclamation text-amber-500' : 'fa-shield-halved text-emerald-500'}`}></i>
                      {config.autoEndCallEnabled
                        ? (isRtl ? 'المكالمة ستنتهي فور رصد أي عبارة وداع أو محفز KeyPass.' : 'Call disconnects on detected goodbye phrases or KeyPass.')
                        : (isRtl ? 'وضع الأمان: المكالمة مستمرة بدون أي فصل آلي (إنهاء يدوي فقط).' : 'Safety mode: Continuous session without auto-hangup (manual only).')}
                    </span>
                    <span className="font-extrabold text-zinc-500 dark:text-zinc-400">
                      {config.autoEndCallEnabled ? (isRtl ? 'مفعّل' : 'ON') : (isRtl ? 'متوقف (الموصى به)' : 'OFF (Default)')}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'knowledge' && (
            <>
              {/* Context Prompt Scope */}
              <div id="settings-scope" className="space-y-3 bg-zinc-50 dark:bg-zinc-850 p-4 rounded-2xl border border-zinc-100 dark:border-white/5">
                <div className="flex items-center gap-2">
                  <i className="fas fa-bullseye text-emerald-500"></i>
                  <h3 className="text-xs font-extrabold text-zinc-800 dark:text-zinc-100">{isRtl ? 'نطاق دمج سياق المعرفة' : 'Knowledge Prompt Scope'}</h3>
                </div>
                <p className="text-[10px] text-zinc-400 leading-normal">
                  {isRtl 
                    ? 'اختر النوافذ التي تود حقن المعرفة المفعلة فيها تلقائياً (التفاعل الحي والصوت المباشر).' 
                    : 'Configure which channels automatically receive active context snippets.'}
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1.5">
                  {[
                    { id: 'all', label: isRtl ? 'الكل' : 'All Channels' },
                    { id: 'live', label: isRtl ? 'الصوت فقط' : 'Voice Only' }
                  ].map((scope) => (
                    <button
                      key={scope.id}
                      onClick={() => onUpdate({ contextScope: scope.id as any })}
                      className={`py-2 px-1 rounded-xl border text-[10px] font-black transition-all ${
                        (config.contextScope || 'all') === scope.id 
                          ? 'bg-emerald-500 text-white border-emerald-500' 
                          : 'bg-white dark:bg-zinc-800 border-zinc-100 dark:border-white/5 text-zinc-400 hover:text-zinc-600'
                      }`}
                    >
                      {scope.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic Web Scraper */}
              <div id="settings-crawler" className="space-y-3 bg-zinc-50 dark:bg-zinc-850 p-4 rounded-2xl border border-zinc-100 dark:border-white/5">
                <div className="flex items-center gap-2">
                  <i className="fas fa-spider text-emerald-500"></i>
                  <h3 className="text-xs font-extrabold text-zinc-800 dark:text-zinc-100">{isRtl ? 'زاحف المواقع الذكي' : 'Dynamic Web Crawler'}</h3>
                </div>
                <p className="text-[10px] text-zinc-400 leading-normal">
                  {isRtl 
                    ? 'أدخل أي رابط وسيقوم النظام الذكي بالدخول وقراءة الصفحات وتصفية القوائم والبويلربلايت وتحويلها لمعرفة نقية.' 
                    : 'Provide a starting URL to automatically crawl, strip boilerplates, and build structured Markdown.'}
                </p>
                
                <form onSubmit={handleRunCrawler} className="space-y-3 pt-2">
                  <input 
                    type="url" 
                    value={crawlUrl}
                    onChange={(e) => setCrawlUrl(e.target.value)}
                    placeholder="https://example.com"
                    required
                    className="w-full bg-white dark:bg-zinc-800 border border-zinc-100 dark:border-white/10 rounded-xl py-2.5 px-3 text-xs outline-none focus:border-emerald-500 text-zinc-800 dark:text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[9px] text-zinc-400 font-bold uppercase">{isRtl ? 'عمق الفحص' : 'Depth'}</label>
                      <select 
                        value={crawlDepth}
                        onChange={(e) => setCrawlDepth(Number(e.target.value))}
                        className="w-full bg-white dark:bg-zinc-800 border border-zinc-100 dark:border-white/10 rounded-xl p-2 text-xs text-zinc-800 dark:text-white"
                      >
                        <option value={1}>{isRtl ? '١ (الصفحة فقط)' : '1 (Starting only)'}</option>
                        <option value={2}>{isRtl ? '٢ (روابط داخلية)' : '2 (Internal links)'}</option>
                        <option value={3}>{isRtl ? '٣ (فحص كامل)' : '3 (Full scan)'}</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-zinc-400 font-bold uppercase">{isRtl ? 'أقصى صفحات' : 'Max Pages'}</label>
                      <select 
                        value={crawlMaxPages}
                        onChange={(e) => setCrawlMaxPages(Number(e.target.value))}
                        className="w-full bg-white dark:bg-zinc-800 border border-zinc-100 dark:border-white/10 rounded-xl p-2 text-xs text-zinc-800 dark:text-white"
                      >
                        <option value={5}>5 {isRtl ? 'صفحات' : 'pages'}</option>
                        <option value={15}>15 {isRtl ? 'صفحة (قياسي)' : 'pages (Standard)'}</option>
                        <option value={50}>50 {isRtl ? 'صفحة' : 'pages'}</option>
                        <option value={100}>100 {isRtl ? 'صفحة' : 'pages'}</option>
                      </select>
                    </div>
                  </div>
                  <button 
                    type="submit"
                    disabled={isCrawling}
                    className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2"
                  >
                    <i className={`fas ${isCrawling ? 'fa-spinner fa-spin' : 'fa-robot'}`}></i>
                    {isCrawling 
                      ? (isRtl ? 'جاري الفحص وبناء المعرفة...' : 'Crawling & Building Markdown...') 
                      : (isRtl ? 'تشغيل زاحف الويب الذكي' : 'Execute Web Crawler')}
                  </button>
                </form>
              </div>

              {/* Add Custom Text Context */}
              <div id="settings-custom-text" className="space-y-3 bg-zinc-50 dark:bg-zinc-850 p-4 rounded-2xl border border-zinc-100 dark:border-white/5">
                <div className="flex items-center gap-2">
                  <i className="fas fa-file-signature text-emerald-500"></i>
                  <h3 className="text-xs font-extrabold text-zinc-800 dark:text-zinc-100">{isRtl ? 'إدخال نص سياقي مخصص' : 'Inject Custom Text Context'}</h3>
                </div>
                
                <form onSubmit={handleAddTextSnippet} className="space-y-3">
                  <input 
                    type="text"
                    value={newTextTitle}
                    onChange={(e) => setNewTextTitle(e.target.value)}
                    placeholder={isRtl ? 'عنوان السياق (مثال: أهداف الخدمة)' : 'Title (e.g., FAQ)'}
                    required
                    className="w-full bg-white dark:bg-zinc-800 border border-zinc-100 dark:border-white/10 rounded-xl py-2 px-3 text-xs text-zinc-800 dark:text-white outline-none focus:border-emerald-500"
                  />
                  <textarea 
                    value={newTextContent}
                    onChange={(e) => setNewTextContent(e.target.value)}
                    placeholder={isRtl ? 'أدخل التفاصيل والنصوص التي تود إضافتها كدليل مرجعي للنظام...' : 'Enter reference instructions or details...'}
                    rows={3}
                    required
                    className="w-full bg-white dark:bg-zinc-800 border border-zinc-100 dark:border-white/10 rounded-xl p-3 text-xs text-zinc-800 dark:text-white outline-none focus:border-emerald-500 resize-none"
                  />
                  <button 
                    type="submit"
                    disabled={isAddingText}
                    className="w-full py-2 bg-zinc-800 hover:bg-zinc-900 dark:bg-zinc-700 text-white rounded-xl text-xs font-black transition-all"
                  >
                    {isRtl ? 'حفظ وإضافة السياق' : 'Save Text Context'}
                  </button>
                </form>
              </div>

              {/* Snippets List */}
              <div id="settings-sources" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">{isRtl ? 'مصادر المعرفة الحالية' : 'Active Knowledge Sources'}</h3>
                  {contextSnippets.length > 0 && (
                    <button 
                      onClick={handleClearCache}
                      className="text-[9px] font-black text-red-500 hover:text-red-600 transition-all uppercase"
                    >
                      <i className="fas fa-trash-can mr-1 ml-1"></i>
                      {isRtl ? 'مسح الكل' : 'Clear All'}
                    </button>
                  )}
                </div>

                {contextSnippets.length === 0 ? (
                  <div className="p-8 border-2 border-dashed border-zinc-200 dark:border-white/5 rounded-2xl text-center text-xs text-zinc-400">
                    <i className="fas fa-box-open text-2xl mb-2 text-zinc-300"></i>
                    <p>{isRtl ? 'لا توجد أي مصادر معرفة نشطة حالياً.' : 'No active context snippets saved yet.'}</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {contextSnippets.map((snippet) => (
                      <div 
                        key={snippet.id}
                        className="p-3 bg-zinc-50 dark:bg-zinc-850 border border-zinc-100 dark:border-white/5 rounded-2xl flex items-center justify-between gap-3"
                      >
                        <div className="flex-1 min-w-0 flex items-center gap-2">
                          <input 
                            type="checkbox"
                            checked={!!snippet.linked}
                            onChange={() => handleToggleSnippet(snippet)}
                            className="w-4 h-4 rounded text-emerald-500 border-zinc-300 focus:ring-emerald-500 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 truncate select-all">{snippet.title}</h4>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                              {(snippet.category === 'financial_claim' || snippet.title?.includes('مطالبة مالية')) && (
                                <span className="text-[8px] font-black px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 flex items-center gap-1">
                                  <i className="fas fa-file-invoice-dollar text-[8px]"></i>
                                  {isRtl ? 'مطالبة مالية' : 'Claim'}
                                </span>
                              )}
                              <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase ${
                                snippet.type === 'url' ? 'bg-indigo-100 text-indigo-600' :
                                snippet.type === 'file' ? 'bg-amber-100 text-amber-600' : 'bg-emerald-100 text-emerald-600'
                              }`}>
                                {snippet.type}
                              </span>
                              <span className="text-[8px] text-zinc-400 font-mono">{(snippet.content.length / 1024).toFixed(1)} KB</span>
                            </div>
                          </div>
                        </div>

                        <button 
                          onClick={() => handleDeleteSnippet(snippet.id)}
                          className="w-8 h-8 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-500 flex items-center justify-center transition-all shrink-0"
                        >
                          <i className="fas fa-trash text-xs"></i>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'generator' && (
            <>
              {/* Interactive Link Builder Form */}
              <div className="space-y-4 bg-zinc-50 dark:bg-zinc-850 p-5 rounded-[24px] border border-zinc-100 dark:border-white/5">
                <div className="flex items-center gap-2">
                  <i className="fas fa-gears text-emerald-500"></i>
                  <h3 className="text-xs font-extrabold text-zinc-800 dark:text-zinc-100">{isRtl ? 'إعدادات الرابط المخصص' : 'Custom Parameter Builder'}</h3>
                </div>

                <div className="space-y-3 pt-2">
                  {/* API Key Parameter */}
                  <div className="space-y-1">
                    <label className="text-[9px] text-zinc-400 font-bold uppercase">{isRtl ? 'المفتاح التلقائي' : 'Pre-authenticated API Key'}</label>
                    <input 
                      type="password"
                      value={genApiKey}
                      onChange={(e) => setGenApiKey(e.target.value)}
                      placeholder="Enter API Key to pre-authenticate..."
                      className="w-full bg-white dark:bg-zinc-800 border border-zinc-100 dark:border-white/10 rounded-xl py-2 px-3 text-xs font-mono text-zinc-800 dark:text-white"
                    />
                  </div>

                  {/* Auto live toggle */}
                  <div className="flex items-center justify-between py-2 border-b border-zinc-100 dark:border-white/5">
                    <div className="space-y-0.5">
                      <label className="text-xs font-bold text-zinc-800 dark:text-zinc-200">{isRtl ? 'تشغيل الجلسة الصوتية فوراً' : 'Launch Session Instantly'}</label>
                      <p className="text-[8px] text-zinc-400">{isRtl ? 'تفعيل الهاتف والمايك بمجرد فتح الرابط (isession=true)' : 'Bypass entry, wake micro-services on load'}</p>
                    </div>
                    <input 
                      type="checkbox"
                      checked={genIsession}
                      onChange={(e) => setGenIsession(e.target.checked)}
                      className="w-5 h-5 text-emerald-500 rounded focus:ring-emerald-500 cursor-pointer"
                    />
                  </div>

                  {/* Target prompt scope */}
                  <div className="space-y-1 pt-1">
                    <label className="text-[9px] text-zinc-400 font-bold uppercase">{isRtl ? 'نطاق دمج المعرفة' : 'Context Scope'}</label>
                    <select
                      value={genScope}
                      onChange={(e) => setGenScope(e.target.value as any)}
                      className="w-full bg-white dark:bg-zinc-800 border border-zinc-100 dark:border-white/10 rounded-xl p-2 text-xs text-zinc-800 dark:text-white"
                    >
                      <option value="all">{isRtl ? 'جميع القنوات (Standard)' : 'All Channels (Standard)'}</option>
                      <option value="live">{isRtl ? 'حقن في المكالمة المباشرة فقط' : 'Voice Only'}</option>
                    </select>
                  </div>

                  {/* Context snippet references */}
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between items-center">
                      <label className="text-[9px] text-zinc-400 font-bold uppercase">{isRtl ? 'مصادر المعرفة المدمجة' : 'Reference Knowledge Sources'}</label>
                      {contextSnippets.length > 0 && (
                        <button 
                          type="button"
                          onClick={() => {
                            const combined = contextSnippets
                              .filter(s => s.linked)
                              .map(s => s.type === 'url' ? `url:${s.url}` : `text:${s.content}`)
                              .join(';');
                            setGenContext(combined);
                          }}
                          className="text-[8px] font-black text-emerald-500 uppercase"
                        >
                          {isRtl ? 'دمج النشطة حالياً' : 'Use active snippets'}
                        </button>
                      )}
                    </div>
                    <textarea 
                      value={genContext}
                      onChange={(e) => setGenContext(e.target.value)}
                      placeholder={isRtl ? 'مثال: url:https://example.com;text:Official details' : 'e.g. url:https://example.com;text:Reference documents'}
                      rows={2}
                      className="w-full bg-white dark:bg-zinc-800 border border-zinc-100 dark:border-white/10 rounded-xl p-3 text-xs text-zinc-800 dark:text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Share Output */}
              <div id="settings-link-generator" className="space-y-3 bg-emerald-500/10 dark:bg-emerald-500/5 p-5 rounded-[24px] border border-emerald-500/20">
                <div className="flex items-center gap-2">
                  <i className="fas fa-gift text-emerald-500"></i>
                  <h4 className="text-xs font-black text-emerald-700 dark:text-emerald-400">{isRtl ? 'الرابط الذكي المولد جاهز' : 'Your Custom Shareable Link'}</h4>
                </div>
                
                <div className="flex items-center gap-2 p-2 bg-white dark:bg-zinc-900 border border-emerald-500/20 rounded-xl overflow-hidden">
                  <span className="flex-1 text-[10px] font-mono text-zinc-500 dark:text-zinc-300 truncate select-all">{generatedUrl}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(generatedUrl);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-[10px] font-black shrink-0 transition-all ${
                      copiedLink ? 'bg-emerald-500 text-white' : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600'
                    }`}
                  >
                    <i className={`fas ${copiedLink ? 'fa-check' : 'fa-copy'} mr-1 ml-1`}></i>
                    {copiedLink ? (isRtl ? 'تم النسخ!' : 'Copied!') : (isRtl ? 'نسخ' : 'Copy')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-zinc-100 dark:border-white/5 bg-zinc-50 dark:bg-zinc-900 shrink-0">
          <button onClick={onClose} className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-black shadow-lg shadow-emerald-500/20 active:scale-95 transition-all">{t.save}</button>
        </div>
      </div>
    </div>
  );
};

export default Settings;
