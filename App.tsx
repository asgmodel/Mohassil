

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import VisionLiveMode from './components/VisionLiveMode';
import Settings from './components/Settings';
import LiveFloatingOverlay from './components/LiveFloatingOverlay';
import ModernDialog from './components/ModernDialog';
import EntryScreen from './components/EntryScreen';
import ThemePicker from './components/ThemePicker';
import { applyColorTheme, isColorTheme, DEFAULT_COLOR_THEME } from './themes';
import Toast, { ToastType } from './components/Toast';
import { WalkthroughTour } from './components/WalkthroughTour';
import { Conversation, Message, AppConfig, Attachment, AppMode, User, ContextSnippet } from './types';
import { TRANSLATIONS } from './constants';
import { ensureFinancialClaimSnippet, PERMANENT_FINANCIAL_CLAIM_SNIPPET, PERMANENT_FINANCIAL_CLAIM_ID } from './constants/financialClaim';
import { generateResponseStream, generateAudio } from './services/geminiService';
import { audioService } from './services/audioService';
import { auth, db, onAuthStateChanged, onSnapshot, collection, query, where, orderBy, addDoc, serverTimestamp, setDoc, doc, deleteDoc, updateDoc, limit, handleFirestoreError, OperationType } from './firebase';

import DeveloperConsole from './components/DeveloperConsole';
import ContactUs from './components/ContactUs';

const EMPTY_MESSAGES: Message[] = [];

const App: React.FC = () => {
  const [config, setConfig] = useState<AppConfig>(() => {
    let urlApiKey: string | undefined = undefined;
    let urlData: string | undefined = undefined;
    let urlContextScope: 'chat' | 'live' | 'all' | undefined = undefined;
    let forceVisionMode = false;
    try {
      const params = new URLSearchParams(window.location.search);
      const tokenParam = params.get('token') || params.get('apiKey') || params.get('key');
      if (tokenParam) {
        urlApiKey = tokenParam;
      }
      const dataParam = params.get('data');
      if (dataParam) {
        urlData = dataParam;
      }
      const scopeParam = params.get('contextScope');
      if (scopeParam === 'chat' || scopeParam === 'live' || scopeParam === 'all') {
        urlContextScope = scopeParam;
      }
      const isessionParam = params.get('isession');
      if (isessionParam === 'true' || isessionParam === '1' || isessionParam === 'active') {
        forceVisionMode = true;
      }
    } catch (e) {
      console.error("Failed to parse URL params during config initialization", e);
    }

    try {
      const saved = localStorage.getItem('lahja_config');
      const parsed = saved ? JSON.parse(saved) : null;
      const initialVoice = (parsed && parsed.voice && ['Kore', 'Puck'].includes(parsed.voice)) ? parsed.voice : 'Puck';
      // الهوية الجديدة تعتمد الأبيض كأساس: نعيد ضبط السمة مرة واحدة للمستخدمين الحاليين،
      // ثم يبقى اختيار المستخدم محفوظاً كما هو.
      try {
        if (parsed && localStorage.getItem('lahja_ui_theme_v2') !== 'true') {
          parsed.theme = 'light';
        }
        localStorage.setItem('lahja_ui_theme_v2', 'true');
      } catch (e) {}
      const baseConfig = parsed ? {
        ...parsed,
        activeContextId: undefined,
        activeContextIds: [],
        voice: initialVoice,
        autoEndCallEnabled: parsed.autoEndCallEnabled ?? false,
        mode: parsed.mode === 'chat' ? 'vision' : (parsed.mode || 'vision')
      } : {
        dialect: 'najdi',
        ttsEnabled: true,
        voice: 'Puck',
        speechSpeed: 1.0,
        theme: 'light',
        mode: 'vision',
        language: 'ar',
        contextScope: 'all',
        activeContextId: undefined,
        activeContextIds: [],
        autoEndCallEnabled: false
      };
      if (parsed && (!parsed.voice || !['Kore', 'Puck'].includes(parsed.voice))) {
        try {
          localStorage.setItem('lahja_config', JSON.stringify({ ...parsed, voice: 'Puck' }));
        } catch (e) {}
      }
      return {
        ...baseConfig,
        ...(forceVisionMode ? { mode: 'vision' as const } : {}),
        ...(urlApiKey ? { apiKey: urlApiKey } : {}),
        ...(urlData ? { urlData } : {}),
        activeContextId: undefined,
        activeContextIds: [],
        contextScope: urlContextScope || baseConfig.contextScope || 'all'
      };
    } catch (e) {
      return {
        dialect: 'najdi',
        ttsEnabled: true,
        voice: 'Puck',
        speechSpeed: 1.0,
        theme: 'light',
        mode: 'vision' as const,
        language: 'ar',
        activeContextId: undefined,
        activeContextIds: [],
        ...(forceVisionMode ? { mode: 'vision' as const } : {}),
        ...(urlApiKey ? { apiKey: urlApiKey } : {}),
        ...(urlData ? { urlData } : {}),
        contextScope: urlContextScope || 'all'
      };
    }
  });

  const [user, setUser] = useState<User | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const saved = localStorage.getItem('lahja_conversations');
      return saved ? JSON.parse(saved) : [];
    } catch (e) { return []; }
  });
  
  const [currentId, setCurrentId] = useState<string | null>(() => {
    return localStorage.getItem('lahja_current_id');
  });

  const [isLoading, setIsLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [isLiveActive, setIsLiveActive] = useState<boolean>(() => {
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
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'listening' | 'speaking'>('idle');
  const [botAudioLevel, setBotAudioLevel] = useState(0);
  const [liveSystemTime, setLiveSystemTime] = useState('00:00:00');
  const [liveElapsed, setLiveElapsed] = useState('00:00:00');
  const [isCallMinimized, setIsCallMinimized] = useState(false);
  const [isLiveMuted, setIsLiveMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [liveMediaStream, setLiveMediaStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    const handleMin = () => {
      queueMicrotask(() => {
        setIsCallMinimized(true);
        setConfig(prev => (prev.mode === 'vision' ? { ...prev, mode: 'developer' } : prev));
      });
    };
    const handleMax = () => {
      queueMicrotask(() => {
        setIsCallMinimized(false);
        setConfig(prev => ({ ...prev, mode: 'vision' }));
      });
    };
    const handleStop = () => {
      queueMicrotask(() => {
        setIsCallMinimized(false);
        setLiveMediaStream(null);
      });
    };
    const handleMuteChange = (e: any) => {
      if (typeof e.detail?.isMuted === 'boolean') {
        queueMicrotask(() => setIsLiveMuted(e.detail.isMuted));
      }
    };
    const handleCameraChange = (e: any) => {
      if (typeof e.detail?.isCameraOff === 'boolean') {
        queueMicrotask(() => setIsCameraOff(e.detail.isCameraOff));
      }
    };

    window.addEventListener('lahja_minimize_call', handleMin);
    window.addEventListener('lahja_maximize_call', handleMax);
    window.addEventListener('lahja_stop_live', handleStop);
    window.addEventListener('lahja_mute_changed', handleMuteChange);
    window.addEventListener('lahja_camera_changed', handleCameraChange);

    return () => {
      window.removeEventListener('lahja_minimize_call', handleMin);
      window.removeEventListener('lahja_maximize_call', handleMax);
      window.removeEventListener('lahja_stop_live', handleStop);
      window.removeEventListener('lahja_mute_changed', handleMuteChange);
      window.removeEventListener('lahja_camera_changed', handleCameraChange);
    };
  }, []);

  useEffect(() => {
    if (!isLiveActive) {
      setIsCallMinimized(false);
    }
  }, [isLiveActive]);

  const [toasts, setToasts] = useState<ToastType[]>([]);
  const [contextSnippets, setContextSnippets] = useState<ContextSnippet[]>(() => {
    try {
      const saved = localStorage.getItem('lahja_context_snippets');
      if (saved) {
        const parsed = JSON.parse(saved);
        const ensured = ensureFinancialClaimSnippet(parsed);
        localStorage.setItem('lahja_context_snippets', JSON.stringify(ensured));
        return ensured;
      }
    } catch(e) {}
    const initial = ensureFinancialClaimSnippet([]);
    try {
      localStorage.setItem('lahja_context_snippets', JSON.stringify(initial));
    } catch(e) {}
    return initial;
  });
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [guestSecondsLeft, setGuestSecondsLeft] = useState<number | null>(null);
  const [dialog, setDialog] = useState<{ isOpen: boolean; type: 'danger' | 'warning' | 'info'; title: string; message: string; onConfirm: () => void; }>({
    isOpen: false, type: 'info', title: '', message: '', onConfirm: () => {}
  });
  const [resolvedUrlData, setResolvedUrlData] = useState<string>('');

  const urlParamsProcessedRef = useRef(false);

  const t = TRANSLATIONS[config.language];
  const currentConversation = conversations.find(c => c.id === currentId);

  // Ensure that upon entering the app, no knowledge item is selected/checked by default
  useEffect(() => {
    try {
      localStorage.removeItem('lahja_selected_knowledge_ids');
    } catch(e) {}
  }, []);

  useEffect(() => {
    if (!config.urlData) {
      setResolvedUrlData('');
      return;
    }

    let targetUrl = config.urlData.trim();
    const isUrl = targetUrl.startsWith('http://') || targetUrl.startsWith('https://');
    const isDomainOnly = /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/.*)?$/.test(targetUrl);

    if (isUrl || isDomainOnly) {
      if (!isUrl && isDomainOnly) {
        targetUrl = 'https://' + targetUrl;
      }
      console.log("Detected URL in urlData, fetching via proxy:", targetUrl);
      setIsLoading(true);
      fetch(`/api/proxy-web-content?url=${encodeURIComponent(targetUrl)}`)
        .then(res => {
          if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
          return res.json();
        })
        .then(data => {
          if (data && data.content) {
            setResolvedUrlData(data.content);
            console.log("Successfully fetched and resolved URL data.");
            setToasts(prev => [...prev, {
              id: Date.now().toString(),
              type: 'success',
              message: config.language === 'ar' ? 'تم تحميل بيانات الرابط بنجاح' : 'URL data loaded successfully'
            }]);
          } else {
            setResolvedUrlData(config.urlData || '');
          }
        })
        .catch(err => {
          console.error("Failed to fetch urlData from proxy:", err);
          setResolvedUrlData(config.urlData || '');
          setToasts(prev => [...prev, {
            id: Date.now().toString(),
            type: 'error',
            message: config.language === 'ar' ? 'فشل تحميل بيانات الرابط' : 'Failed to load URL data'
          }]);
        })
        .finally(() => {
          setIsLoading(false);
        });
    } else {
      setResolvedUrlData(config.urlData);
    }
  }, [config.urlData, config.language]);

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
          // Geolocation is optional; handle failure gracefully with a quiet notice
          console.warn("Geolocation notice (optional info): Failed to obtain user coordinates or permission was denied.", err?.message || err);
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    }
  }, []);

  // Process URL parameters asynchronously and clean up history once processed
  useEffect(() => {
    if (!authLoaded) return;
    if (urlParamsProcessedRef.current) return;
    urlParamsProcessedRef.current = true;

    try {
      const params = new URLSearchParams(window.location.search);
      const contextParam = params.get('context');
      const scopeParam = params.get('contextScope') as 'chat' | 'live' | 'all' | null;

      if (scopeParam) {
        handleUpdateConfig({ contextScope: scopeParam });
      }

      const cleanUpUrl = () => {
        try {
          if (params.has('token') || params.has('apiKey') || params.has('key') || params.has('isession') || params.has('data') || params.has('context') || params.has('contextScope')) {
            const newUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
            const newParams = new URLSearchParams(window.location.search);
            newParams.delete('token');
            newParams.delete('apiKey');
            newParams.delete('key');
            newParams.delete('isession');
            newParams.delete('data');
            newParams.delete('context');
            newParams.delete('contextScope');
            const paramStr = newParams.toString();
            const finalUrl = newUrl + (paramStr ? '?' + paramStr : '');
            window.history.replaceState({ path: finalUrl }, '', finalUrl);
          }
        } catch (cleanErr) {
          console.error("Failed to clean up URL parameters:", cleanErr);
        }
      };

      if (!contextParam) {
        cleanUpUrl();
        return;
      }

      const sources = contextParam.split(';');
      console.log("Context Parameter found in URL:", contextParam, "sources:", sources);

      const processSources = async () => {
        setIsLoading(true);
        const newSnippets: Omit<ContextSnippet, 'id'>[] = [];

        for (const source of sources) {
          if (!source.trim()) continue;

          let type = '';
          let value = '';

          const separatorIdx = source.indexOf(':');
          if (separatorIdx !== -1) {
            const possibleType = source.substring(0, separatorIdx).trim().toLowerCase();
            if (['text', 'url', 'file'].includes(possibleType)) {
              type = possibleType;
              value = decodeURIComponent(source.substring(separatorIdx + 1).trim());
            } else {
              // Not a standard prefix (e.g. "https://example.com" contains a colon after https)
              const decodedSource = decodeURIComponent(source.trim());
              if (decodedSource.startsWith('http://') || decodedSource.startsWith('https://')) {
                type = 'url';
                value = decodedSource;
              } else {
                type = 'text';
                value = decodedSource;
              }
            }
          } else {
            // No colon at all (e.g. context=https://asg.lahjai.net or context=SomeText)
            const decodedSource = decodeURIComponent(source.trim());
            if (decodedSource.startsWith('http://') || decodedSource.startsWith('https://')) {
              type = 'url';
              value = decodedSource;
            } else {
              type = 'text';
              value = decodedSource;
            }
          }

          // Smart auto-correction: if type is 'text' but value is clearly a URL, upgrade it to 'url'
          if (type === 'text' && (value.startsWith('http://') || value.startsWith('https://'))) {
            type = 'url';
          }

          if (type === 'text') {
            newSnippets.push({
              title: config.language === 'ar' ? `سياق مخصص: ${value.substring(0, 25)}...` : `Custom Context: ${value.substring(0, 25)}...`,
              content: value,
              type: 'text',
              linked: true,
              importedFromUrl: true,
              importedAt: Date.now()
            });
          } else if (type === 'url') {
            try {
              setToasts(prev => [...prev, {
                id: Date.now().toString(),
                type: 'info',
                message: config.language === 'ar' ? `جاري قراءة محتوى الموقع: ${value}...` : `Crawling website: ${value}...`
              }]);

              const res = await fetch('/api/v1/crawl', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: value, depth: 2, maxPages: 10 })
              });

              if (!res.ok) throw new Error(`Crawler status ${res.status}`);
              const data = await res.json();
              
              if (data && data.content) {
                const domain = new URL(value).hostname;
                newSnippets.push({
                  title: config.language === 'ar' 
                    ? `موقع ويب: ${data.title || domain}` 
                    : `Website: ${data.title || domain}`,
                  content: data.content,
                  type: 'url',
                  url: value,
                  linked: true,
                  importedFromUrl: true,
                  importedAt: Date.now()
                });
              }
            } catch (err) {
              console.error("URL crawling failed from context URL param:", err);
              // Fallback: simple fetch proxy
              try {
                const res = await fetch(`/api/proxy-web-content?url=${encodeURIComponent(value)}`);
                const data = await res.json();
                if (data && data.content) {
                  const domain = new URL(value).hostname;
                  newSnippets.push({
                    title: config.language === 'ar' 
                      ? `موقع ويب مصلح: ${domain}` 
                      : `Fetched Website: ${domain}`,
                    content: data.content,
                    type: 'url',
                    url: value,
                    linked: true,
                    importedFromUrl: true,
                    importedAt: Date.now()
                  });
                }
              } catch (fallbackErr) {
                console.error("Simple proxy fallback failed too:", fallbackErr);
              }
            }
          } else if (type === 'file') {
            try {
              const ext = value.split('.').pop()?.toLowerCase();
              const fileName = value.substring(value.lastIndexOf('/') + 1) || 'document';
              setToasts(prev => [...prev, {
                id: Date.now().toString(),
                type: 'info',
                message: config.language === 'ar' ? `جاري تحميل وقراءة الملف: ${fileName}...` : `Reading file: ${fileName}...`
              }]);

              if (ext === 'pdf') {
                const proxyUrl = `/api/proxy-web-content?url=${encodeURIComponent(value)}`;
                const res = await fetch(proxyUrl);
                const data = await res.json();
                if (data && data.content) {
                  newSnippets.push({
                    title: config.language === 'ar' ? `مستند PDF: ${fileName}` : `PDF Document: ${fileName}`,
                    content: data.content,
                    type: 'file',
                    url: value,
                    linked: true,
                    importedFromUrl: true,
                    importedAt: Date.now()
                  });
                }
              } else if (ext === 'json') {
                const res = await fetch(`/api/proxy-web-content?url=${encodeURIComponent(value)}`);
                const data = await res.json();
                if (data && data.content) {
                  try {
                    const parsedJson = JSON.parse(data.content);
                    const prettyJson = JSON.stringify(parsedJson, null, 2);
                    newSnippets.push({
                      title: config.language === 'ar' ? `ملف بيانات JSON: ${fileName}` : `JSON Data: ${fileName}`,
                      content: prettyJson,
                      type: 'file',
                      url: value,
                      linked: true,
                      importedFromUrl: true,
                      importedAt: Date.now()
                    });
                  } catch {
                    newSnippets.push({
                      title: config.language === 'ar' ? `ملف JSON: ${fileName}` : `JSON Document: ${fileName}`,
                      content: data.content,
                      type: 'file',
                      url: value,
                      linked: true,
                      importedFromUrl: true,
                      importedAt: Date.now()
                    });
                  }
                }
              } else {
                const res = await fetch(`/api/proxy-web-content?url=${encodeURIComponent(value)}`);
                const data = await res.json();
                if (data && data.content) {
                  newSnippets.push({
                    title: config.language === 'ar' ? `مستند: ${fileName}` : `Document: ${fileName}`,
                    content: data.content,
                    type: 'file',
                    url: value,
                    linked: true,
                    importedFromUrl: true,
                    importedAt: Date.now()
                  });
                }
              }
            } catch (err) {
              console.error("Failed to parse file from URL context param:", err);
            }
          }
        }

        if (newSnippets.length > 0) {
          for (const snippet of newSnippets) {
            if (user) {
              try {
                await addDoc(collection(db, 'snippets'), {
                  title: snippet.title,
                  content: snippet.content,
                  type: snippet.type,
                  url: snippet.url || '',
                  linked: snippet.linked,
                  userId: user.id,
                  importedFromUrl: snippet.importedFromUrl || true,
                  importedAt: snippet.importedAt || Date.now(),
                  createdAt: serverTimestamp()
                });
              } catch (err) {
                console.error("Failed to save snippet to Firestore:", err);
              }
            } else {
              const localId = 'snippet_' + Math.random().toString(36).substring(2, 11);
              setContextSnippets(prev => {
                const updated = [...prev, { id: localId, ...snippet } as ContextSnippet];
                localStorage.setItem('lahja_context_snippets', JSON.stringify(updated));
                return updated;
              });
            }
          }

          setToasts(prev => [...prev, {
            id: Date.now().toString(),
            type: 'success',
            message: config.language === 'ar' ? 'تم استيراد سياق المعرفة والبيانات تلقائياً!' : 'System knowledge and context loaded automatically!'
          }]);
        }
        setIsLoading(false);
        // Clean up URL parameters after processing completes
        cleanUpUrl();
      };

      processSources();
    } catch (e) {
      console.error("Error setting up URL context processing:", e);
    }
  }, [user, config.language, authLoaded]);

  useEffect(() => {
    try {
      if (isLiveActive) {
        localStorage.setItem('lahja_voice_session_active', 'true');
        document.cookie = "lahja_live_active=true;path=/;max-age=3600";
      } else {
        localStorage.removeItem('lahja_voice_session_active');
        document.cookie = "lahja_live_active=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT";
      }
    } catch (e) {
      console.error("Failed to sync live active state:", e);
    }
  }, [isLiveActive]);

  useEffect(() => {
    localStorage.setItem('lahja_config', JSON.stringify(config));
    if (config.theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    }
    applyColorTheme(isColorTheme(config.colorTheme) ? config.colorTheme : DEFAULT_COLOR_THEME, config.theme === 'dark');
    document.documentElement.dir = config.language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = config.language;
  }, [config]);

  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const activeColorTheme = isColorTheme(config.colorTheme) ? config.colorTheme : DEFAULT_COLOR_THEME;

  // حفظ الجلسة محلياً: المحادثة الحالية، ومحادثات الزائر (غير المسجل) حتى لا تضيع عند تحديث الصفحة
  useEffect(() => {
    try {
      if (currentId) localStorage.setItem('lahja_current_id', currentId);
      else localStorage.removeItem('lahja_current_id');
    } catch (e) {}
  }, [currentId]);

  useEffect(() => {
    if (!authLoaded || user) return;
    try {
      localStorage.setItem('lahja_conversations', JSON.stringify(conversations.slice(0, 50)));
    } catch (e) {
      console.warn('Local conversation save skipped (storage limit):', e);
    }
  }, [conversations, user, authLoaded]);

  // Sync conversations with Firestore
  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'conversations'),
      where('userId', '==', user.id),
      orderBy('updatedAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const convs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        updatedAt: (doc.data().updatedAt as any)?.toMillis() || Date.now()
      })) as Conversation[];
      setConversations(convs);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'conversations');
    });

    return () => unsubscribe();
  }, [user]);

  // Sync messages for current conversation
  useEffect(() => {
    if (!user || !currentId) return;

    const q = query(
      collection(db, 'conversations', currentId, 'messages'),
      orderBy('timestamp', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        timestamp: (doc.data().timestamp as any)?.toMillis() || Date.now()
      })) as Message[];
      
      setConversations(prev => prev.map(c => c.id === currentId ? { ...c, messages: msgs } : c));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `conversations/${currentId}/messages`);
    });

    return () => unsubscribe();
  }, [user, currentId]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setUser({
          id: firebaseUser.uid,
          name: firebaseUser.displayName || 'User',
          email: firebaseUser.email || '',
          plan: 'free' // Default plan
        });
      } else {
        setUser(null);
      }
      setAuthLoaded(true);
    });
    return () => unsubscribe();
  }, []);

  // Sync context snippets
  useEffect(() => {
    if (!user) {
      const loadLocal = () => {
        const saved = localStorage.getItem('lahja_context_snippets');
        let parsed: ContextSnippet[] = [];
        if (saved) {
          try {
            parsed = JSON.parse(saved);
          } catch (e) {
            console.error("Failed to parse local snippets:", e);
          }
        }
        const ensured = ensureFinancialClaimSnippet(parsed);
        setContextSnippets(ensured);
        try {
          localStorage.setItem('lahja_context_snippets', JSON.stringify(ensured));
        } catch (e) {}
      };
      loadLocal();
      
      const handleStorage = (e: StorageEvent) => {
        if (e.key === 'lahja_context_snippets') loadLocal();
      };
      window.addEventListener('storage', handleStorage);
      return () => window.removeEventListener('storage', handleStorage);
    }

    // Sync with Firestore if logged in
    const q = query(
      collection(db, 'snippets'),
      where('userId', '==', user.id),
      orderBy('createdAt', 'desc')
    );

    // Migration logic
    const migrateLocalSnippets = async () => {
      const saved = localStorage.getItem('lahja_context_snippets');
      if (saved) {
        try {
          const localSnippets = JSON.parse(saved);
          if (localSnippets.length > 0) {
            for (const snippet of localSnippets) {
              try {
                await addDoc(collection(db, 'snippets'), {
                  title: snippet.title,
                  content: snippet.content,
                  type: snippet.type || 'text',
                  linked: snippet.linked ?? true,
                  category: snippet.category || null,
                  isPermanent: !!snippet.isPermanent,
                  userId: user.id,
                  createdAt: serverTimestamp(),
                  migratedFromLocal: true
                });
              } catch (e) {
                handleFirestoreError(e, OperationType.CREATE, 'snippets');
              }
            }
            localStorage.removeItem('lahja_context_snippets');
          }
        } catch (e) {
          console.error("Migration failed:", e);
        }
      }
    };
    migrateLocalSnippets();

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const snippets = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as any[];
      
      const ensured = ensureFinancialClaimSnippet(snippets);
      setContextSnippets(ensured);

      // If user has no financial claim stored in Firestore, auto-seed it permanently
      const hasClaimInFirestore = snippets.some(s => s.id === PERMANENT_FINANCIAL_CLAIM_ID || (s.title && s.title.includes('مطالبة مالية')));
      if (!hasClaimInFirestore && user) {
        try {
          await addDoc(collection(db, 'snippets'), {
            title: PERMANENT_FINANCIAL_CLAIM_SNIPPET.title,
            content: PERMANENT_FINANCIAL_CLAIM_SNIPPET.content,
            type: PERMANENT_FINANCIAL_CLAIM_SNIPPET.type,
            linked: true,
            isPermanent: true,
            category: 'financial_claim',
            userId: user.id,
            createdAt: serverTimestamp()
          });
        } catch (err) {
          console.error("Failed to seed permanent financial claim to Firestore:", err);
        }
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'snippets');
    });

    return () => unsubscribe();
  }, [user]);

  // Validate active context when snippets change (clean up stale IDs if deleted, do not auto-activate by default)
  useEffect(() => {
    if (contextSnippets.length > 0) {
      if (config.activeContextId) {
        const exists = contextSnippets.find(s => s.id === config.activeContextId);
        if (!exists) {
          setConfig(prev => ({ ...prev, activeContextId: undefined }));
        }
      }
      if (config.activeContextIds && config.activeContextIds.length > 0) {
        const valid = config.activeContextIds.filter(id => contextSnippets.some(s => s.id === id));
        if (valid.length !== config.activeContextIds.length) {
          setConfig(prev => ({ ...prev, activeContextIds: valid }));
        }
      }
    } else {
      if (config.activeContextId || (config.activeContextIds && config.activeContextIds.length > 0)) {
        setConfig(prev => ({ ...prev, activeContextId: undefined, activeContextIds: [] }));
      }
    }
  }, [contextSnippets, config.activeContextId, config.activeContextIds]);

  // Clean stop any ongoing chat/TTS playback when live session starts or mode switches to prevent voice overlaps (تداخل الصوت)
  useEffect(() => {
    if (isLiveActive || config.mode === 'vision') {
      audioService.stopAll();
    }
  }, [isLiveActive, config.mode]);

  const addToast = (type: ToastType['type'], message: string) => {
    const id = Date.now().toString();
    setToasts(prev => [...prev, { id, type, message }]);
  };

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const setAppMode = useCallback((mode: AppMode) => {
    const targetMode = mode === 'chat' ? 'vision' : mode;
    setConfig(prev => ({ ...prev, mode: targetMode }));
  }, []);

  const forceLogout = useCallback(async () => {
    // Immediately stop live session and shut down camera
    window.dispatchEvent(new CustomEvent('lahja_stop_live'));
    setIsLiveActive(false);
    try {
      await auth.signOut();
    } catch (e) {
      console.error("Logout error:", e);
    }
    localStorage.removeItem('lahja_is_guest');
    localStorage.removeItem('lahja_guest_login_time');
    setConfig(prev => ({ ...prev, apiKey: undefined, activeContextId: undefined }));
    setToasts(prev => [...prev, {
      id: Date.now().toString(),
      type: 'info',
      message: config.language === 'ar' 
        ? 'انتهت الجلسة التجريبية (نصف ساعة - 30 دقيقة). تم إغلاق الكاميرا والمحادثة المباشرة وتسجيل الخروج تلقائياً.' 
        : 'The 30-minute trial session has expired. Live chat and camera have been closed, and you were logged out automatically.'
    }]);
  }, [config.language]);

  // Automatic logout for guest trial sessions after 30 minutes (1800 seconds)
  useEffect(() => {
    if (!config.apiKey) {
      setGuestSecondsLeft(null);
      return;
    }

    const isGuest = localStorage.getItem('lahja_is_guest') === 'true';
    if (!isGuest) {
      setGuestSecondsLeft(null);
      return;
    }

    const loginTimeStr = localStorage.getItem('lahja_guest_login_time');
    if (!loginTimeStr) {
      setGuestSecondsLeft(null);
      return;
    }

    const loginTime = parseInt(loginTimeStr, 10);
    const THIRTY_MINUTES_MS = 30 * 60 * 1000;

    // Show explanatory notice once for this trial session
    const notifyKey = `lahja_guest_notified_${loginTimeStr}`;
    if (!sessionStorage.getItem(notifyKey)) {
      sessionStorage.setItem(notifyKey, 'true');
      setToasts(prev => [...prev, {
        id: 'guest_welcome_' + Date.now(),
        type: 'info',
        message: config.language === 'ar'
          ? 'ملاحظة: أنت الآن في الجلسة التجريبية، الموقع متاح للاستخدام لمدة نصف ساعة (30 دقيقة) قبل تسجيل الخروج تلقائياً.'
          : 'Notice: You are in a temporary trial session, which is limited to 30 minutes of use before automatic logout.'
      }]);
    }

    const checkTimer = () => {
      const now = Date.now();
      const elapsed = now - loginTime;
      const remainingMs = THIRTY_MINUTES_MS - elapsed;
      if (remainingMs <= 0) {
        setGuestSecondsLeft(0);
        window.dispatchEvent(new CustomEvent('lahja_stop_live'));
        forceLogout();
        return true;
      } else {
        setGuestSecondsLeft(Math.max(0, Math.ceil(remainingMs / 1000)));
      }
      return false;
    };

    // Check immediately on load or state change
    const didLogout = checkTimer();
    if (didLogout) return;

    const intervalId = setInterval(() => {
      const didLogout = checkTimer();
      if (didLogout) {
        clearInterval(intervalId);
      }
    }, 1000);

    return () => clearInterval(intervalId);
  }, [config.apiKey, forceLogout]);

  const handleLogout = () => {
    setDialog({
      isOpen: true,
      type: 'danger',
      title: t.logout,
      message: isRtl ? 'هل أنت متأكد من تسجيل الخروج؟' : 'Are you sure you want to logout?',
      onConfirm: async () => {
        try {
          window.dispatchEvent(new CustomEvent('lahja_stop_live'));
          setIsLiveActive(false);
          await auth.signOut();
          localStorage.removeItem('lahja_is_guest');
          localStorage.removeItem('lahja_guest_login_time');
          localStorage.removeItem('lahja_tour_shown');
          setConfig(prev => ({ ...prev, apiKey: undefined, activeContextId: undefined }));
          setDialog(prev => ({ ...prev, isOpen: false }));
        } catch (e) {
          console.error("Logout failed:", e);
        }
      }
    });
  };

  const abortControllerRef = useRef<AbortController | null>(null);

  const handleUpdateConfig = useCallback((cfg: Partial<AppConfig>) => {
    // Check if dialect, voice, language, ttsEnabled or speechSpeed changed
    const dialectChanged = cfg.dialect !== undefined && cfg.dialect !== config.dialect;
    const voiceChanged = cfg.voice !== undefined && cfg.voice !== config.voice;
    const speechSpeedChanged = cfg.speechSpeed !== undefined && cfg.speechSpeed !== config.speechSpeed;
    const ttsEnabledChanged = cfg.ttsEnabled !== undefined && cfg.ttsEnabled !== config.ttsEnabled;
    const languageChanged = cfg.language !== undefined && cfg.language !== config.language;

    if (dialectChanged || voiceChanged || speechSpeedChanged || ttsEnabledChanged || languageChanged) {
      console.log("Config changed. Cleaning up ongoing audio and aborting current streams to prevent overlaps.");
      // Stop all active audio
      audioService.stopAll();
      
      // Abort active API/TTS requests
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      setIsLoading(false);
    }

    setConfig(prev => ({ ...prev, ...cfg }));
  }, [config.dialect, config.voice, config.speechSpeed, config.ttsEnabled, config.language]);

  // Automatically open tour on first login/access if apiKey is set
  useEffect(() => {
    if (config.apiKey) {
      const tourShown = localStorage.getItem('lahja_tour_shown');
      if (tourShown !== 'true') {
        setIsTourOpen(true);
        localStorage.setItem('lahja_tour_shown', 'true');
        handleUpdateConfig({ mode: 'vision' });
      }
    }
  }, [config.apiKey, handleUpdateConfig]);

  const handleSendMessage = async (content: string, attachments?: Attachment[]) => {
    if (!config.apiKey) return;

    audioService.stopAll(); // Prevent audio overlap by silencing any active TTS speaking instantly

    // Abort any existing request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    let knowledgeContext = '';
    const isChatScopeActive = !config.contextScope || config.contextScope === 'all' || config.contextScope === 'chat';
    if (isChatScopeActive) {
      const activeSnippets = contextSnippets.filter(s => s.linked);
      if (config.activeContextId) {
        const selectedSnippet = contextSnippets.find(s => s.id === config.activeContextId);
        if (selectedSnippet && !activeSnippets.some(s => s.id === selectedSnippet.id)) {
          activeSnippets.push(selectedSnippet);
        }
      }
      if (config.activeContextIds && config.activeContextIds.length > 0) {
        config.activeContextIds.forEach(id => {
          const s = contextSnippets.find(item => item.id === id);
          if (s && !activeSnippets.some(existing => existing.id === s.id)) {
            activeSnippets.push(s);
          }
        });
      }
      if (activeSnippets.length > 0) {
        knowledgeContext = activeSnippets.map((s, idx) => `--- [مصدر المعرفة ${idx + 1}: ${s.title}] (${s.type === 'url' ? 'موقع ويب' : 'مستند/بيانات'}) ---\n${s.content}`).join('\n\n');
      }
    }

    let activeId = currentId;
    if (!activeId) {
      if (user) {
        try {
          const newConvRef = await addDoc(collection(db, 'conversations'), {
            title: content.substring(0, 30) || t.newChat,
            userId: user.id,
            updatedAt: serverTimestamp(),
            dialect: config.dialect
          });
          activeId = newConvRef.id;
          setCurrentId(activeId);
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, 'conversations');
        }
      } else {
        activeId = Date.now().toString();
        const newConv: Conversation = {
          id: activeId,
          title: content.substring(0, 30) || t.newChat,
          messages: [],
          updatedAt: Date.now(),
          dialect: config.dialect
        };
        setConversations(prev => [newConv, ...prev]);
        setCurrentId(activeId);
      }
    }

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content, timestamp: Date.now(), attachments };

    if (user) {
      try {
        await addDoc(collection(db, 'conversations', activeId, 'messages'), {
          role: 'user',
          content,
          timestamp: serverTimestamp(),
          attachments: attachments || []
        });
        const conv = conversations.find(c => c.id === activeId);
        if (conv && conv.messages.length === 0) {
          await updateDoc(doc(db, 'conversations', activeId), {
            title: content.substring(0, 25) || t.newChat
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `conversations/${activeId}/messages`);
      }
    } else {
      setConversations(prev => prev.map(c => c.id === activeId ? {
        ...c,
        messages: [...c.messages, userMsg],
        updatedAt: Date.now(),
        title: c.messages.length === 0 ? (content.substring(0, 25) || t.newChat) : c.title
      } : c));
    }

    setIsLoading(true);
    try {
      const conv = conversations.find(c => c.id === activeId);
      const history = (conv?.messages || []).slice(0, -1).map(m => ({ role: m.role, content: m.content }));
      
      const assistantMsgId = (Date.now() + 1).toString();
      const assistantMsg: Message = { id: assistantMsgId, role: 'assistant', content: '', timestamp: Date.now() };
      
      if (!user) {
        setConversations(prev => prev.map(c => c.id === activeId ? { ...c, messages: [...c.messages, assistantMsg], updatedAt: Date.now() } : c));
      }

      let fullResponse = "";
      let processedIndex = 0;
      let sentencePlayQueue = Promise.resolve();
      let lastUIUpdate = Date.now();
      let uiUpdateTimeout: any = null;

      const triggerUIUpdate = (isFinal: boolean = false) => {
        if (!user) {
          setConversations(prev => prev.map(c => c.id === activeId ? {
            ...c,
            messages: c.messages.map(m => m.id === assistantMsgId ? { ...m, content: fullResponse } : m)
          } : c));
        }
      };

      const response = await generateResponseStream(
        content, 
        config.dialect, 
        history, 
        (chunk) => {
          fullResponse += chunk;
          
          // Throttled UI State updates (at most every 80ms) to ensure butter-smooth rendering
          const now = Date.now();
          if (now - lastUIUpdate > 80) {
            triggerUIUpdate();
            lastUIUpdate = now;
          } else {
            if (uiUpdateTimeout) clearTimeout(uiUpdateTimeout);
            uiUpdateTimeout = setTimeout(() => triggerUIUpdate(), 80);
          }

          // Incremental, ultra-low latency TTS processing
          if (config.ttsEnabled) {
            const unprocessed = fullResponse.substring(processedIndex);
            // Match complete sentence markers: period, exclamation, question mark (En/Ar) or newlines
            const sentenceEndRegex = /([^.!?؟\n]+[.!?؟\n]+)\s*/g;
            let match;
            let lastMatchIndex = 0;

            while ((match = sentenceEndRegex.exec(unprocessed)) !== null) {
              const sentence = match[1].trim();
              if (sentence.length > 2) {
                // Pre-fetch the audio chunk in the background immediately
                const audioPromise = generateAudio(sentence, config.voice, config.apiKey);
                // Chain the playback in chronological order to flow smoothly without overlaps
                sentencePlayQueue = sentencePlayQueue.then(async () => {
                  if (abortControllerRef.current?.signal.aborted) return;
                  try {
                    const base64 = await audioPromise;
                    if (abortControllerRef.current?.signal.aborted) return;
                    if (base64) {
                      await audioService.playPCM(base64, config.speechSpeed);
                    }
                  } catch (audioErr) {
                    console.error("Sentence playback error:", audioErr);
                  }
                });
              }
              lastMatchIndex = sentenceEndRegex.lastIndex;
            }

            if (lastMatchIndex > 0) {
              processedIndex += lastMatchIndex;
            }
          }
        },
        attachments, 
        config.language, 
        config.apiKey, 
        location || undefined, 
        knowledgeContext,
        abortControllerRef.current.signal,
        resolvedUrlData
      );

      if (uiUpdateTimeout) clearTimeout(uiUpdateTimeout);
      triggerUIUpdate(true);
      
      if (user && response) {
        try {
          await addDoc(collection(db, 'conversations', activeId, 'messages'), {
            role: 'assistant',
            content: response,
            timestamp: serverTimestamp()
          });
          await updateDoc(doc(db, 'conversations', activeId), {
            updatedAt: serverTimestamp()
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `conversations/${activeId}/messages`);
        }
      }
      
      // Flush and play any remaining text at the very end
      if (config.ttsEnabled && processedIndex < fullResponse.length) {
        const remaining = fullResponse.substring(processedIndex).trim();
        if (remaining.length > 0) {
          const audioPromise = generateAudio(remaining, config.voice, config.apiKey);
          sentencePlayQueue = sentencePlayQueue.then(async () => {
            if (abortControllerRef.current?.signal.aborted) return;
            try {
              const base64 = await audioPromise;
              if (abortControllerRef.current?.signal.aborted) return;
              if (base64) {
                await audioService.playPCM(base64, config.speechSpeed);
              }
            } catch (audioErr) {
              console.error("Tail sentence playback error:", audioErr);
            }
          });
        }
      }

      // Wait for all audio play promises in the queue to finish playing completely
      if (config.ttsEnabled) {
        await sentencePlayQueue;
      }
    } catch (err: any) {
      addToast('error', err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const isRtl = config.language === 'ar';

  if (!config.apiKey) {
    return (
      <EntryScreen 
        onKeySet={(key, isGuest) => {
          if (isGuest) {
            localStorage.setItem('lahja_is_guest', 'true');
            localStorage.setItem('lahja_guest_login_time', Date.now().toString());
          } else {
            localStorage.removeItem('lahja_is_guest');
            localStorage.removeItem('lahja_guest_login_time');
          }
          handleUpdateConfig({ apiKey: key, mode: 'vision' });
        }} 
        language={config.language} 
        theme={config.theme}
        colorTheme={activeColorTheme}
        onChangeColorTheme={(colorTheme) => handleUpdateConfig({ colorTheme })}
        onToggleTheme={() => handleUpdateConfig({ theme: config.theme === 'dark' ? 'light' : 'dark' })}
        onToggleLanguage={() => handleUpdateConfig({ language: config.language === 'ar' ? 'en' : 'ar' })}
      />
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors duration-500">
      <Toast toasts={toasts} onRemove={removeToast} />
      
      <ModernDialog 
        isOpen={dialog.isOpen}
        type={dialog.type}
        title={dialog.title}
        message={dialog.message}
        confirmText={t.confirm}
        cancelText={t.cancel}
        onConfirm={dialog.onConfirm}
        onCancel={() => setDialog(p => ({...p, isOpen: false}))}
      />

      <Sidebar 
        conversations={conversations}
        currentId={currentId}
        onSelect={setCurrentId}
        onNewChat={async () => {
          if (user) {
            const newConvRef = await addDoc(collection(db, 'conversations'), {
              title: t.newChat,
              userId: user.id,
              updatedAt: serverTimestamp(),
              dialect: config.dialect
            });
            setCurrentId(newConvRef.id);
          } else {
            const id = Date.now().toString();
            setConversations(p => [{id, title: t.newChat, messages: [], updatedAt: Date.now(), dialect: config.dialect}, ...p]);
            setCurrentId(id);
          }
          setAppMode('vision');
        }}
        onDelete={(id) => {
          setDialog({
            isOpen: true,
            type: 'danger',
            title: t.deleteChat,
            message: isRtl ? 'هل أنت متأكد من حذف هذه المحادثة؟' : 'Are you sure you want to delete this chat?',
            onConfirm: async () => {
              try {
                if (user) {
                  await deleteDoc(doc(db, 'conversations', id));
                }
                setConversations(p => p.filter(c => c.id !== id));
                if (currentId === id) setCurrentId(null);
                setDialog(p => ({...p, isOpen: false}));
              } catch (e) {
                console.error("Delete conversation failed:", e);
              }
            }
          });
        }}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onSwitchMode={setAppMode}
        onLogout={handleLogout}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        language={config.language}
        onSwitchLanguage={(lang) => handleUpdateConfig({ language: lang })}
        theme={config.theme}
        onToggleTheme={() => handleUpdateConfig({ theme: config.theme === 'dark' ? 'light' : 'dark' })}
        onStartTour={() => setIsTourOpen(true)}
      />

      <main className="flex-1 flex flex-col min-w-0 relative">
        <header className="h-16 lg:h-[72px] shrink-0 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-xl z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button 
              onClick={() => setIsSidebarOpen(true)} 
              aria-label={isRtl ? 'فتح القائمة' : 'Open menu'}
              className="lg:hidden w-11 h-11 flex items-center justify-center text-zinc-600 dark:text-zinc-300 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900"
            >
              <i className="fas fa-bars-staggered text-lg"></i>
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
                <img src="logo.png" className="w-5 h-5 object-contain brightness-0 invert" alt="" />
              </div>
              <div className="hidden sm:flex flex-col leading-tight min-w-0">
                <span className="font-display font-extrabold text-base text-emerald-950 dark:text-white truncate">{isRtl ? 'مُحصّل' : 'Mohassil'}</span>
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                  {isLiveActive
                    ? (isRtl ? `مكالمة جارية · ${liveElapsed}` : `Live call · ${liveElapsed}`)
                    : (isRtl ? 'جاهز لبدء المحادثة' : 'Ready to start')}
                </span>
              </div>
            </div>
          </div>

          <div id="app-mode-selectors" className="flex items-center bg-zinc-100 dark:bg-zinc-900 p-1 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-x-auto no-scrollbar">
            <button 
              onClick={() => setAppMode('vision')}
              title={t.visionMode}
              aria-label={t.visionMode}
              aria-pressed={config.mode === 'vision'}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shrink-0 ${config.mode === 'vision' ? 'bg-white dark:bg-emerald-600 text-emerald-700 dark:text-white shadow-sm' : 'text-zinc-500 hover:text-emerald-700 dark:hover:text-emerald-400'}`}
            >
              <span className="relative flex">
                <i className="fas fa-eye text-sm"></i>
                {isLiveActive && <span className="absolute -top-1 -end-1 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900"></span>}
              </span>
              <span className="hidden md:inline">{t.visionMode}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {guestSecondsLeft !== null && (
              <div 
                title={config.language === 'ar' ? 'جلسة تجريبية (نصف ساعة - 30 دقيقة)' : 'Guest Session (30-minute limit)'}
                className={`flex items-center gap-1.5 h-9 px-2.5 rounded-xl text-xs font-mono font-bold border ${guestSecondsLeft <= 120 ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/20' : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'} ${guestSecondsLeft <= 30 ? 'animate-pulse' : ''}`}
              >
                <i className="fas fa-hourglass-half text-[10px]"></i>
                <span className="tracking-wide">
                  {Math.floor(guestSecondsLeft / 60)}:{(guestSecondsLeft % 60).toString().padStart(2, '0')}
                </span>
              </div>
            )}
            <div className="relative">
              <button 
                id="btn-theme-toggle"
                onClick={() => setIsThemeMenuOpen((v) => !v)}
                aria-expanded={isThemeMenuOpen}
                aria-haspopup="dialog"
                title={isRtl ? 'الثيم والمظهر' : 'Theme & appearance'}
                aria-label={isRtl ? 'الثيم والمظهر' : 'Theme & appearance'}
                className={`w-11 h-11 flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 ${isThemeMenuOpen ? 'bg-zinc-100 dark:bg-zinc-900 text-emerald-600' : 'text-zinc-600 dark:text-zinc-300 hover:text-emerald-600'}`}
              >
                <i className="fas fa-palette text-lg"></i>
              </button>
              {isThemeMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsThemeMenuOpen(false)} aria-hidden="true"></div>
                  <div role="dialog" aria-label={isRtl ? 'الثيم والمظهر' : 'Theme & appearance'} className="absolute top-full mt-2 end-0 z-50 w-[19rem] p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl shadow-zinc-900/10">
                    <p className="text-sm font-bold text-zinc-900 dark:text-white mb-3">{isRtl ? 'المظهر' : 'Appearance'}</p>
                    <ThemePicker
                      value={activeColorTheme}
                      onChange={(colorTheme) => handleUpdateConfig({ colorTheme })}
                      isDark={config.theme === 'dark'}
                      onToggleDark={() => handleUpdateConfig({ theme: config.theme === 'dark' ? 'light' : 'dark' })}
                      language={config.language}
                    />
                  </div>
                </>
              )}
            </div>
            <button 
              id="btn-settings"
              onClick={() => setIsSettingsOpen(true)} 
              title={isRtl ? 'الإعدادات' : 'Settings'}
              aria-label={isRtl ? 'الإعدادات' : 'Settings'}
              className="w-11 h-11 flex items-center justify-center text-zinc-600 dark:text-zinc-300 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-emerald-700"
            >
              <i className="fas fa-sliders text-lg"></i>
            </button>
          </div>
        </header>

        {/* Dynamic Mode Content Rendering */}
        <div className="flex-1 overflow-hidden relative">
          <div className={`h-full ${config.mode === 'developer' || (config.mode === 'vision' && isCallMinimized) ? 'block' : 'hidden'}`}>
             <DeveloperConsole 
                config={config} 
                onUpdateConfig={handleUpdateConfig} 
                user={user}
                contextSnippets={contextSnippets}
                setContextSnippets={setContextSnippets}
                onSelectContext={(id) => setConfig(p => ({...p, activeContextId: id}))}
              />
          </div>

          {/* Vision mode */}
          <div className={`h-full ${config.mode === 'vision' && !isCallMinimized ? 'block' : 'hidden'}`}>
            <VisionLiveMode 
              apiKey={config.apiKey} 
              language={config.language} 
              dialect={config.dialect} 
              voice={config.voice} 
              activeContextId={config.activeContextId}
              activeContextIds={config.activeContextIds}
              contextSnippets={contextSnippets}
              setContextSnippets={setContextSnippets}
              user={user}
              onUpdateConfig={handleUpdateConfig}
              autoEndCallEnabled={config.autoEndCallEnabled ?? false}
              timerSaveInterval={config.timerSaveInterval}
              urlData={resolvedUrlData}
              onSelectContext={(id) => setConfig(p => ({...p, activeContextId: id}))}
              onSessionUpdate={(data) => {
                queueMicrotask(() => {
                  setIsLiveActive(prev => prev !== data.isActive ? data.isActive : prev);
                  setLiveStatus(prev => prev !== data.status ? data.status : prev);
                  setBotAudioLevel(prev => prev !== data.botAudioLevel ? data.botAudioLevel : prev);
                  if (data.systemTime) {
                    setLiveSystemTime(prev => prev !== data.systemTime ? data.systemTime : prev);
                  }
                  if (data.formattedElapsed) {
                    setLiveElapsed(prev => prev !== data.formattedElapsed ? data.formattedElapsed : prev);
                  }
                  if (data.stream !== undefined) {
                    setLiveMediaStream(data.stream);
                  }
                });
              }}
            />
          </div>

          <div className={`h-full ${config.mode === 'contact' ? 'block' : 'hidden'}`}>
            <ContactUs 
              language={config.language}
              theme={config.theme}
            />
          </div>
        </div>

        {/* Global Floating Components */}
        <LiveFloatingOverlay 
          isActive={isLiveActive && (config.mode !== 'vision' || isCallMinimized)}
          status={liveStatus}
          language={config.language}
          botAudioLevel={botAudioLevel}
          formattedElapsed={liveElapsed}
          systemTime={liveSystemTime}
          isMuted={isLiveMuted}
          onToggleMute={() => window.dispatchEvent(new CustomEvent('lahja_toggle_mute'))}
          isCameraOff={isCameraOff}
          onToggleCamera={() => window.dispatchEvent(new CustomEvent('lahja_toggle_camera'))}
          mediaStream={liveMediaStream}
          onReturn={() => {
            setIsCallMinimized(false);
            setConfig(p => ({ ...p, mode: 'vision' }));
          }}
          onEnd={() => {
            setIsCallMinimized(false);
            window.dispatchEvent(new CustomEvent('lahja_stop_live'));
          }}
        />
      </main>

      <Settings 
        config={config} 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)} 
        onUpdate={handleUpdateConfig} 
        contextSnippets={contextSnippets}
        setContextSnippets={setContextSnippets}
        user={user}
      />

      <WalkthroughTour 
        isOpen={isTourOpen}
        onClose={() => setIsTourOpen(false)}
        language={config.language}
        onOpenSettings={setIsSettingsOpen}
        onOpenSidebar={setIsSidebarOpen}
        onSwitchMode={setAppMode}
      />
    </div>
  );
};

export default App;

