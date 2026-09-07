import React, { useState, useRef, useEffect } from 'react';
import { Html5Qrcode } from "html5-qrcode";
import { Language } from '../types';
import { TRANSLATIONS } from '../constants';

interface EntryScreenProps {
  onKeySet: (key: string, isGuest?: boolean) => void;
  language: Language;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
}

const EntryScreen: React.FC<EntryScreenProps> = ({ onKeySet, language, theme, onToggleTheme, onToggleLanguage }) => {
  const [method, setMethod] = useState<'scan' | 'upload' | 'text' | null>(null);
  const [manualKey, setManualKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isGuestLoading, setIsGuestLoading] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const t = TRANSLATIONS[language];
  const isDark = theme === 'dark';

  const [activeSlide, setActiveSlide] = useState(0);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const slides = [
    {
      badgeAr: 'أتمتة الذكاء البصري',
      badgeEn: 'Automated Visual Intelligence',
      titleAr: 'أتمتة المحادثات المرئية',
      titleEn: 'Visual Conversation Automation',
      descAr: 'دمج المحادثات الذكية مع القدرات البصرية الكاملة لتحليل اللقطات، قراءة الشاشات، وتوليد استجابات فورية بناءً على ما يراه المساعد مدعوماً بالرؤية الحاسوبية.',
      descEn: 'Merge smart conversations with full visual analysis to read screens, inspect snapshots, and generate immediate responses powered by Computer Vision.',
      icon: 'fa-eye',
      bgGlow: 'from-emerald-500/10 to-teal-500/5',
      visual: (
        <div className="relative w-full h-32 sm:h-44 rounded-2xl bg-black/40 border border-white/10 p-2.5 sm:p-3 overflow-hidden flex flex-col justify-between">
          <div className="flex items-center justify-between text-[10px] text-zinc-400 pb-2 border-b border-white/5">
            <span className="flex items-center gap-1.5 font-bold text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              VISUAL_CONV_AUTO_V1
            </span>
            <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[8px] font-mono">VISION ACTIVE</span>
          </div>

          <div className="flex-1 my-2 flex items-center justify-between gap-3">
            {/* Live Camera Frame Preview */}
            <div className="w-[45%] h-full rounded-lg bg-zinc-950 border border-emerald-500/30 relative flex items-center justify-center overflow-hidden">
              <div className="absolute inset-0 bg-[radial-gradient(rgba(16,185,129,0.15)_1px,transparent_1px)] bg-[size:8px_8px]" />
              <div className="absolute top-2 left-2 w-2 h-2 border-t-2 border-l-2 border-emerald-400"></div>
              <div className="absolute top-2 right-2 w-2 h-2 border-t-2 border-r-2 border-emerald-400"></div>
              <div className="absolute bottom-2 left-2 w-2 h-2 border-b-2 border-l-2 border-emerald-400"></div>
              <div className="absolute bottom-2 right-2 w-2 h-2 border-b-2 border-r-2 border-emerald-400"></div>
              
              <div className="text-center">
                <i className="fas fa-video text-emerald-400 text-sm animate-pulse mb-1"></i>
                <div className="text-[8px] text-zinc-500 font-mono">FRAME_091.JPG</div>
              </div>
            </div>

            {/* AI Automated Response */}
            <div className="flex-1 space-y-1.5 text-right">
              <div className="inline-block bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded text-[8px] text-emerald-400">
                {language === 'ar' ? 'تم التعرف تلقائياً' : 'Auto Identified'}
              </div>
              <p className="text-[9px] text-zinc-300 font-bold">
                {language === 'ar' ? 'تم رصد واجهة لوحة التحكم' : 'Detected dashboard layout'}
              </p>
              <p className="text-[8px] text-zinc-500 leading-tight">
                {language === 'ar' ? 'البدء في تحليل الرسوم البيانية واستخراج الإحصاءات...' : 'Initiating chart metrics & anomaly extraction...'}
              </p>
            </div>
          </div>

          <div className="flex justify-between items-center text-[9px] text-zinc-500 font-mono border-t border-white/5 pt-2">
            <span>Scan Rate: 30 FPS</span>
            <span>Accuracy: 99.8%</span>
          </div>
        </div>
      )
    },
    {
      badgeAr: 'أنظمة الاستقبال الذكية',
      badgeEn: 'Smart Reception Systems',
      titleAr: 'تجهيز موظف استقبال روبوتي',
      titleEn: 'Robotic Receptionist Setup',
      descAr: 'حلول استقبال ذكية متكاملة للمؤسسات. يتعرف الروبوت على هوية الزوار، يرحب بهم بلهجتهم المحلية، ويوجههم للقسم المناسب بدقة تامة.',
      descEn: 'Comprehensive smart reception solutions for modern businesses. Recognize visitor faces, greet guests in local dialects, and guide them seamlessly.',
      icon: 'fa-robot',
      bgGlow: 'from-blue-500/10 to-indigo-500/5',
      visual: (
        <div className="relative w-full h-32 sm:h-44 rounded-2xl bg-black/40 border border-white/10 p-2.5 sm:p-3 overflow-hidden flex flex-col justify-between">
          <div className="flex items-center justify-between text-[10px] text-zinc-500 pb-2 border-b border-white/5">
            <span className="flex items-center gap-1.5 font-bold text-blue-400">
              <i className="fas fa-id-badge text-[10px]"></i>
              RECEPTION_BOT_ACTIVE
            </span>
            <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[8px] font-mono">GUEST DETECTED</span>
          </div>

          <div className="my-auto flex items-center gap-3">
            {/* Reception scanner radar */}
            <div className="w-12 h-12 rounded-full border-2 border-dashed border-blue-500/50 flex items-center justify-center animate-spin relative">
              <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center">
                <i className="fas fa-user-tie text-blue-400 text-xs"></i>
              </div>
            </div>

            <div className="flex-1 text-right">
              <div className="text-[11px] font-black text-zinc-100">
                {language === 'ar' ? 'مرحباً بك يا ضيفنا الكريم' : 'Welcome, Honored Guest'}
              </div>
              <div className="text-[9px] text-zinc-400 mt-0.5">
                {language === 'ar' ? 'تم توجيه الضيف لقاعة الاجتماعات 3A' : 'Guided guest to Meeting Room 3A'}
              </div>
              <div className="inline-flex gap-1.5 items-center mt-1 bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded text-[8px] font-mono">
                <span className="w-1 h-1 rounded-full bg-blue-400 animate-ping"></span>
                {language === 'ar' ? 'تم التعرف على الوجه: عميل VIP' : 'Face Match: VIP Client'}
              </div>
            </div>
          </div>

          <div className="flex justify-between items-center text-[9px] text-zinc-500 font-mono border-t border-white/5 pt-2">
            <span>Identity: MATCHED</span>
            <span className="text-blue-400">TTS Audio: Playback Active</span>
          </div>
        </div>
      )
    },
    {
      badgeAr: 'تقديم نصائح وحلول ذكية',
      badgeEn: 'Expert Visual Advisory',
      titleAr: 'تقديم نصائح وإرشادات مدعومة بالرؤية',
      titleEn: 'Visual Advisory & Tips',
      descAr: 'حلول تشخيصية فورية. بمجرد رفع لقطة أو كود أو مشكلة، يقوم المساعد الذكي بفحصها بدقة وتقديم نصائح تصحيحية خطوة بخطوة بشكل احترافي.',
      descEn: 'Instant diagnostic solutions. Upload a code snippet, diagram, or error screenshot, and the assistant inspects and serves optimized advice step-by-step.',
      icon: 'fa-lightbulb',
      bgGlow: 'from-amber-500/10 to-teal-500/5',
      visual: (
        <div className="relative w-full h-32 sm:h-44 rounded-2xl bg-black/40 border border-white/10 p-2.5 sm:p-3 overflow-hidden flex flex-col justify-between">
          <div className="flex items-center justify-between text-[10px] text-zinc-500 pb-2 border-b border-white/5">
            <span className="flex items-center gap-1.5 font-bold text-amber-400">
              <i className="fas fa-lightbulb"></i>
              ADVISORY_ENGINE
            </span>
            <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[8px] font-mono">DIAGNOSTIC_OK</span>
          </div>

          <div className="my-auto space-y-2 text-right">
            <div className="bg-amber-500/5 border border-amber-500/20 p-2 rounded-xl">
              <p className="text-[10px] font-black text-amber-400 flex items-center justify-end gap-1.5">
                <span>{language === 'ar' ? 'نصيحة لتحسين الأداء' : 'Performance Tip'}</span>
                <i className="fas fa-check text-[9px]"></i>
              </p>
              <p className="text-[9px] text-zinc-400 mt-0.5 leading-relaxed">
                {language === 'ar' ? 'تجنب تكرار استدعاءات useEffect وتأكد من استقرار مصفوفة التبعيات.' : 'Avoid redundant useEffect renders by stabilizing dependency arrays.'}
              </p>
            </div>
          </div>

          <div className="flex justify-between items-center text-[9px] text-zinc-500 font-mono border-t border-white/5 pt-2">
            <span>Rule Violations: 0</span>
            <span className="text-emerald-400 font-bold">{language === 'ar' ? 'الأداء ممتاز' : 'Optimized Score: 100'}</span>
          </div>
        </div>
      )
    },
    {
      badgeAr: 'تصفح وتحليل ذكي للروابط',
      badgeEn: 'Smart Link & Web Analysis',
      titleAr: 'الروابط الذكية',
      titleEn: 'Smart Links',
      descAr: 'زود المساعد بروابط للمواقع الإلكترونية أو الدروس والمنصات، ليقوم المساعد بقراءتها، تلخيصها والدردشة مع محتواها بشكل فوري.',
      descEn: 'Feed the assistant online web links, school courses, or articles to crawl, summarize, and extract semantic knowledge instantly.',
      icon: 'fa-link',
      bgGlow: 'from-purple-500/10 to-indigo-500/5',
      visual: (
        <div className="relative w-full h-32 sm:h-44 rounded-2xl bg-black/40 border border-white/10 p-2.5 sm:p-3 overflow-hidden flex flex-col justify-between">
          {/* Mock URL Bar */}
          <div className="flex items-center gap-2 bg-zinc-900/90 border border-white/5 rounded-xl px-3 py-2">
            <i className="fas fa-lock text-emerald-400 text-[10px]"></i>
            <span className="text-[10px] text-zinc-300 truncate flex-1 font-mono">https://ien.edu.sa/lessons/saudi-history</span>
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping"></span>
          </div>

          {/* Crawler Live Stats */}
          <div className="flex flex-col gap-2 my-auto">
            <div className="flex justify-between text-[10px] text-zinc-400 px-1 font-mono">
              <span className="flex items-center gap-1.5">
                <i className="fas fa-spinner fa-spin text-blue-400"></i>
                {language === 'ar' ? 'جاري جلب البنية البرمجية...' : 'Parsing SPA structure...'}
              </span>
              <span className="text-blue-400">82%</span>
            </div>
            {/* Custom progress bar */}
            <div className="w-full bg-zinc-800/80 h-2 rounded-full overflow-hidden">
              <div className="bg-gradient-to-r from-blue-500 via-teal-400 to-emerald-400 h-full w-[82%] rounded-full animate-pulse"></div>
            </div>
          </div>

          {/* Scraped Content Indicators */}
          <div className="flex justify-between items-center text-[9px] text-zinc-500 font-mono border-t border-white/5 pt-2">
            <span>Pages: 12 Scraped</span>
            <span>Type: HTML/SPA</span>
          </div>
        </div>
      )
    }
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [slides.length]);

  const handleCopyEmail = (email: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      navigator.clipboard.writeText(email);
      setCopiedEmail(email);
      setTimeout(() => {
        setCopiedEmail(null);
      }, 2000);
    } catch (err) {
      console.error("Failed to copy email:", err);
    }
  };

  const [isVerifying, setIsVerifying] = useState(false);

  const verifyToken = (key: string): boolean => {
    const cleanKey = key.trim();
    return /^[a-fA-F0-9]{32}$/.test(cleanKey) || cleanKey.startsWith('lahja_v1.') || cleanKey.startsWith('AIzaSy') || cleanKey.startsWith('AQ.');
  };

  const handleVerifyAndLogin = async (key: string) => {
    const cleanKey = key.trim();
    if (!cleanKey) return;

    setIsVerifying(true);
    setError(null);
    try {
      const response = await fetch('/api/v1/keys/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ key: cleanKey })
      });

      if (response.ok) {
        const data = await response.json();
        if (data.valid) {
          onKeySet(cleanKey);
          return;
        }
      }

      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || "Verification failed");
    } catch (err: any) {
      console.error("Verification error:", err);
      setError(err.message || (language === 'ar' 
        ? "رمز الدخول أو توكن محصل غير صالح، يرجى التأكد من الرمز وإعادة المحاولة." 
        : "Invalid Mohassil token or key, please verify and try again."));
    } finally {
      setIsVerifying(false);
    }
  };

  const handleGuestLogin = async () => {
    setIsGuestLoading(true);
    setError(null);
    try {
       localStorage.setItem('lahja_is_guest', 'true');
       localStorage.setItem('lahja_guest_login_time', Date.now().toString());
      const response = await fetch('/api/v1/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Demo Guest User',
          plan: 'free'
        })
      });
      if (response.ok) {
        const data = await response.json();
        if (data && data.key) {
          onKeySet(data.key, true);
          return;
        }
      }
      // Fallback
      const token = "AQ.Ab8RN6I1kZDYeAI8VHSv_3U6vh64H8HUW8agCczWAEcPwuKN1A";
      onKeySet(token, true);
    } catch (err) {
      // Fallback in case of network issues
      const token = "AQ.Ab8RN6I1kZDYeAI8VHSv_3U6vh64H8HUW8agCczWAEcPwuKN1A";
      onKeySet(token, true);
    } finally {
      setIsGuestLoading(false);
    }
  };

  useEffect(() => {
    if (method === 'scan') {
      const startScanner = async () => {
        try {
          const html5QrCode = new Html5Qrcode("reader-entry");
          scannerRef.current = html5QrCode;
          await html5QrCode.start(
            { facingMode: "environment" },
            { fps: 15, qrbox: 250 },
            (decodedText) => {
              html5QrCode.stop().then(() => {
                setMethod(null);
                handleVerifyAndLogin(decodedText);
              }).catch(() => {
                setMethod(null);
                handleVerifyAndLogin(decodedText);
              });
            },
            () => {}
          );
        } catch (err) {
          setError(language === 'ar' ? "فشل فتح الكاميرا، تأكد من الصلاحيات" : "Camera failed, check permissions");
          setMethod(null);
        }
      };
      startScanner();
      return () => {
        if (scannerRef.current?.isScanning) scannerRef.current.stop();
      };
    }
  }, [method]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type.startsWith('image/')) {
      const html5QrCode = new Html5Qrcode("reader-hidden");
      html5QrCode.scanFile(file, true)
        .then(decodedText => {
          handleVerifyAndLogin(decodedText);
        })
        .catch(() => {
          setError(language === 'ar' ? "لم يتم العثور على رمز QR" : "No QR code found");
        });
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const text = ev.target?.result as string;
        if (text && text.trim().length > 0) {
          handleVerifyAndLogin(text.trim());
        }
      };
      reader.readAsText(file);
    }
  };

  return (
    <div dir={language === 'ar' ? 'rtl' : 'ltr'} className={`fixed inset-0 z-[500] flex transition-colors duration-500 ${isDark ? 'bg-zinc-950' : 'bg-zinc-50'}`}>
      <div id="reader-hidden" className="hidden"></div>
      
      <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 overflow-y-auto custom-scrollbar">
        
        {/* Left Side: Modern Saudi AI Branding Panel (Visible on Desktop) */}
        <div className={`hidden lg:flex lg:col-span-5 relative overflow-hidden flex-col justify-between p-12 text-white border-zinc-800 ${language === 'ar' ? 'border-l' : 'border-r'} bg-zinc-900`}>
          {/* Animated Mesh Gradients */}
          <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 via-zinc-950 to-emerald-950/85 z-0"></div>
          <div className="absolute top-[-10%] left-[-15%] w-[80%] h-[80%] rounded-full bg-emerald-500/10 blur-[130px] animate-pulse z-0"></div>
          <div className="absolute bottom-[-10%] right-[-15%] w-[80%] h-[80%] rounded-full bg-emerald-600/10 blur-[130px] z-0"></div>
          
          {/* Brand Logo & Name */}
          <div className="relative z-10 flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center backdrop-blur-md shadow-lg shadow-emerald-500/10">
                <img src="logo.png" className="w-6 h-6 object-contain" alt="Logo" />
              </div>
              <div className={`flex flex-col ${language === 'ar' ? 'text-right' : 'text-left'}`}>
                <span className="font-sans font-black tracking-wider text-xl bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-transparent">
                  {language === 'ar' ? 'مُحصّل' : 'MOHASSIL'}
                </span>
                <span className="text-[9px] text-emerald-400 font-extrabold uppercase tracking-widest">{language === 'ar' ? 'المنصة الاحترافية الذكية' : 'PROFESSIONAL AI PLATFORM'}</span>
              </div>
            </div>

            {/* Simulated Live Gateway Indicator */}
            <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-3 py-1.5 rounded-full backdrop-blur-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
              <span className="text-[10px] font-black uppercase tracking-wider text-zinc-300">
                {language === 'ar' ? 'الشبكة مستقرة 99.9%' : 'API ONLINE 99.9%'}
              </span>
            </div>
          </div>

          {/* Interactive Feature Carousel & Highlights */}
          <div className="relative z-10 my-auto py-8 max-w-sm w-full flex flex-col">
            {/* Dynamic Active Slide Badge */}
            <div className={`mb-4 flex ${language === 'ar' ? 'justify-start' : 'justify-start'}`}>
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 transition-all duration-500">
                <i className={`fas ${slides[activeSlide].icon} text-[10px]`}></i>
                {language === 'ar' ? slides[activeSlide].badgeAr : slides[activeSlide].badgeEn}
              </span>
            </div>
            
            {/* Slide Text Content */}
            <div className={`min-h-[140px] flex flex-col justify-end mb-6 ${language === 'ar' ? 'text-right' : 'text-left'}`}>
              <h2 className="text-3xl lg:text-4xl font-black leading-tight tracking-tight mb-4 text-white transition-all duration-500">
                {language === 'ar' ? slides[activeSlide].titleAr : slides[activeSlide].titleEn}
              </h2>
              <p className="text-zinc-400 text-sm leading-relaxed transition-all duration-500">
                {language === 'ar' ? slides[activeSlide].descAr : slides[activeSlide].descEn}
              </p>
            </div>

            {/* Interactive Visual Preview Box */}
            <div className="mb-8 transform hover:scale-[1.01] transition-transform duration-300">
              {slides[activeSlide].visual}
            </div>

            {/* Navigation Indicators & Progress Dots */}
            <div className="flex gap-2.5 items-center justify-start">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveSlide(idx)}
                  className={`relative h-2 rounded-full transition-all duration-500 ${
                    idx === activeSlide ? 'w-10 bg-emerald-400' : 'w-2 bg-zinc-700 hover:bg-zinc-600'
                  }`}
                  aria-label={`Go to slide ${idx + 1}`}
                />
              ))}
            </div>
          </div>

          {/* Secure Footer Metadata */}
          <div className="relative z-10 flex flex-col gap-2.5 text-xs text-zinc-500 pt-4 border-t border-white/5">
            <div className="flex justify-between items-center w-full">
              <span>© {new Date().getFullYear()} LAHJA AI</span>
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                {language === 'ar' ? 'آمن ومحمي بالكامل' : 'Fully Secure Portal'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-4 text-[11px] text-zinc-400">
              <a 
                href="mailto:support@lahjai.net" 
                className="hover:text-emerald-400 transition-colors flex items-center gap-1.5 py-0.5 px-2 rounded-lg bg-white/5 border border-white/5"
              >
                <span>📧</span>
                <span className="font-mono text-[10px]">support@lahjai.net</span>
              </a>
              <a 
                href="mailto:care@digitalintelligence.sa" 
                className="hover:text-emerald-400 transition-colors flex items-center gap-1.5 py-0.5 px-2 rounded-lg bg-white/5 border border-white/5"
              >
                <span>📩</span>
                <span className="font-mono text-[10px]">care@digitalintelligence.sa</span>
              </a>
            </div>
          </div>
        </div>

        {/* Right Side: Interactive Entry Form Panel */}
        <div className={`col-span-1 lg:col-span-7 flex flex-col justify-between p-4 sm:p-8 md:p-12 lg:p-16 relative ${isDark ? 'bg-zinc-950' : 'bg-zinc-50'}`}>
          
          {/* Subtle Ambient Dots & Gradients */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <div className={`absolute top-[10%] right-[10%] w-[40%] h-[40%] rounded-full blur-[100px] opacity-40 ${isDark ? 'bg-emerald-500/5' : 'bg-emerald-500/10'}`}></div>
          </div>

          {/* Header Controls */}
          <div className="relative z-10 flex justify-between items-center w-full mb-8">
            <div className="lg:hidden flex items-center gap-2">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center border ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200 shadow-sm'}`}>
                <img src="logo.png" className={`w-5 h-5 object-contain ${isDark ? '' : 'brightness-0'}`} alt="Logo" />
              </div>
              <div className={`flex flex-col ${language === 'ar' ? 'text-right' : 'text-left'}`}>
                <span className={`text-xs font-black tracking-wider leading-none ${isDark ? 'text-white' : 'text-zinc-900'}`}>{language === 'ar' ? 'مُحصّل' : 'Mohassil'}</span>
                <span className="text-[8px] text-emerald-500 font-bold">{language === 'ar' ? 'المنصة الاحترافية الذكية' : 'Professional Edition'}</span>
              </div>
            </div>
            <div className="lg:block hidden"></div> {/* spacer */}

            <div className="flex items-center gap-3">
              {/* Language Switcher Button */}
              <button 
                onClick={onToggleLanguage}
                className={`px-3.5 h-11 rounded-xl flex items-center justify-center gap-2 transition-all border shadow-sm text-xs font-black ${
                  isDark 
                    ? 'bg-zinc-900 border-zinc-800 text-zinc-200 hover:text-white hover:bg-zinc-800 hover:border-zinc-700' 
                    : 'bg-white border-zinc-200 text-zinc-700 hover:text-zinc-900 hover:bg-zinc-50'
                }`}
                title={language === 'ar' ? 'Switch to English' : 'التغيير إلى العربية'}
              >
                <i className="fa-solid fa-globe text-emerald-500 text-sm"></i>
                <span>{language === 'ar' ? 'English' : 'العربية'}</span>
              </button>
             
              {/* Dark/Light Theme Button */}
              <button 
                onClick={onToggleTheme}
                className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all border shadow-sm ${
                  isDark 
                    ? 'bg-zinc-900 border-zinc-800 text-white hover:bg-zinc-800 hover:border-zinc-700' 
                    : 'bg-white border-zinc-200 text-zinc-900 hover:bg-zinc-50'
                }`}
              >
                <i className={`fas ${isDark ? 'fa-sun' : 'fa-moon'} text-base`}></i>
              </button>
            </div>
          </div>

          {/* Middle Content Wrapper */}
          <div className="relative z-10 w-full max-w-md mx-auto my-auto py-6">
            
            {/* Header / Brand Title */}
            <div className={`text-center ${language === 'ar' ? 'lg:text-right' : 'lg:text-left'} mb-8`}>
              <div className="lg:hidden relative inline-block mb-4">
                <div className={`w-20 h-20 rounded-[28px] flex items-center justify-center border shadow-xl ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-100'}`}>
                  <img src="logo.png" className={`w-11 h-11 object-contain ${isDark ? '' : 'brightness-0'}`} alt="Logo" />
                </div>
              </div>
              
              <h1 className={`text-4xl font-black mb-2.5 tracking-tight transition-colors ${isDark ? 'text-white' : 'text-zinc-900'}`}>
                {language === 'ar' ? 'مُحصّل' : 'Mohassil'}
              </h1>
              <p className="text-xs font-black text-emerald-500 mb-4 tracking-widest uppercase flex items-center gap-1.5 justify-center lg:justify-start">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>{language === 'ar' ? 'المساعد الذكي لإدارة الأعمال والتحصيل والخدمات' : 'Smart AI Assistant for Business, Collections & Services'}</span>
              </p>
              <p className={`text-sm font-medium text-zinc-500 leading-relaxed max-w-sm mx-auto ${language === 'ar' ? 'lg:ml-auto lg:mr-0' : 'lg:mr-auto lg:ml-0'}`}>
                {language === 'ar' ? 'ابدأ تجربتك مع منصة محصل الذكية بإدخال مفتاح الوصول المعتمد' : 'Start your experience with Mohassil AI assistant by entering your access key'}
              </p>
            </div>

            {/* Mobile Feature Carousel & Highlights - Visible only on mobile */}
            <div className="lg:hidden relative z-10 my-4 w-full flex flex-col border border-emerald-500/15 rounded-2xl p-4 bg-emerald-500/[0.02] backdrop-blur-xs shadow-md">
              {/* Dynamic Active Slide Badge */}
              <div className="mb-2.5 flex justify-center">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 transition-all duration-500">
                  <i className={`fas ${slides[activeSlide].icon} text-[9px]`}></i>
                  {language === 'ar' ? slides[activeSlide].badgeAr : slides[activeSlide].badgeEn}
                </span>
              </div>
              
              {/* Slide Text Content */}
              <div className="min-h-[60px] flex flex-col justify-center text-center mb-2.5">
                <h3 className="text-sm font-black leading-tight tracking-tight mb-0.5 text-zinc-800 dark:text-zinc-100 transition-all duration-500">
                  {language === 'ar' ? slides[activeSlide].titleAr : slides[activeSlide].titleEn}
                </h3>
                <p className="text-zinc-500 dark:text-zinc-400 text-[11px] leading-relaxed transition-all duration-500 max-w-sm mx-auto">
                  {language === 'ar' ? slides[activeSlide].descAr : slides[activeSlide].descEn}
                </p>
              </div>

              {/* Interactive Visual Preview Box */}
              <div className="mb-3 transform scale-[0.98] origin-center shadow-xs rounded-xl">
                {slides[activeSlide].visual}
              </div>

              {/* Navigation Indicators & Progress Dots */}
              <div className="flex gap-1.5 items-center justify-center">
                {slides.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveSlide(idx)}
                    className={`relative h-1 rounded-full transition-all duration-500 ${
                      idx === activeSlide ? 'w-6 bg-emerald-500' : 'w-1 bg-zinc-300 dark:bg-zinc-700 hover:bg-zinc-400'
                    }`}
                    aria-label={`Go to slide ${idx + 1}`}
                  />
                ))}
              </div>
            </div>

            {/* Error Message banner */}
            {error && (
              <div className={`mb-6 p-4 border rounded-2xl text-xs font-bold text-center animate-shake ${isDark ? 'bg-rose-500/10 border-rose-500/20 text-rose-500' : 'bg-rose-50 border-rose-200 text-rose-600'}`}>
                <i className="fas fa-circle-exclamation mr-2"></i> {error}
              </div>
            )}

            {/* Scanner Mode View */}
            {method === 'scan' ? (
              <div className="space-y-6">
                <div id="reader-entry" className={`rounded-3xl overflow-hidden border bg-black aspect-square shadow-inner ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}></div>
                <button 
                  onClick={() => setMethod(null)} 
                  className={`w-full py-4.5 rounded-2xl font-black text-xs uppercase tracking-wider transition-all border ${isDark ? 'text-zinc-400 hover:text-white bg-zinc-900 border-zinc-850 hover:bg-zinc-800' : 'text-zinc-600 hover:text-zinc-900 bg-white border-zinc-200 hover:bg-zinc-50 shadow-xs'}`}
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              // Normal Methods View
              <div className="space-y-4 sm:space-y-5">
                
                {/* QR Code and Upload grid options */}
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <button 
                    onClick={() => setMethod('scan')}
                    className={`flex flex-col items-center gap-2 sm:gap-3 p-4 sm:p-5 rounded-2xl sm:rounded-[24px] border-2 transition-all group ${
                      isDark 
                        ? 'bg-zinc-900 border-zinc-800/80 hover:border-emerald-500/50 hover:bg-zinc-900/40 text-zinc-400' 
                        : 'bg-white border-zinc-200/80 hover:border-emerald-500/50 hover:bg-zinc-50 text-zinc-500 shadow-sm'
                    }`}
                  >
                    <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center transition-transform group-hover:scale-105 shadow-md ${isDark ? 'bg-zinc-800 text-white' : 'bg-zinc-100 text-zinc-900'}`}>
                      <i className="fas fa-qrcode text-lg sm:text-xl text-emerald-500"></i>
                    </div>
                    <span className={`text-[10px] sm:text-[11px] font-black tracking-wider sm:tracking-widest uppercase transition-colors ${isDark ? 'text-zinc-400 group-hover:text-zinc-200' : 'text-zinc-500 group-hover:text-zinc-800'}`}>
                      {language === 'ar' ? 'مسح QR' : 'Scan QR'}
                    </span>
                  </button>

                  <button 
                    onClick={() => fileInputRef.current?.click()}
                    className={`flex flex-col items-center gap-2 sm:gap-3 p-4 sm:p-5 rounded-2xl sm:rounded-[24px] border-2 transition-all group ${
                      isDark 
                        ? 'bg-zinc-900 border-zinc-800/80 hover:border-emerald-500/50 hover:bg-zinc-900/40 text-zinc-400' 
                        : 'bg-white border-zinc-200/80 hover:border-emerald-500/50 hover:bg-zinc-50 text-zinc-500 shadow-sm'
                    }`}
                  >
                    <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept="image/*,.txt" />
                    <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center transition-transform group-hover:scale-105 shadow-md ${isDark ? 'bg-zinc-800 text-white' : 'bg-zinc-100 text-zinc-900'}`}>
                      <i className="fas fa-file-import text-lg sm:text-xl text-emerald-500"></i>
                    </div>
                    <span className={`text-[10px] sm:text-[11px] font-black tracking-wider sm:tracking-widest uppercase transition-colors ${isDark ? 'text-zinc-400 group-hover:text-zinc-200' : 'text-zinc-500 group-hover:text-zinc-800'}`}>
                      {language === 'ar' ? 'رفع ملف' : 'Upload File'}
                    </span>
                  </button>
                </div>

                {/* Separator / Or */}
                <div className="flex items-center justify-center gap-3 py-0.5">
                  <div className={`h-[1px] flex-1 ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`}></div>
                  <span className={`text-[9px] sm:text-[10px] font-black uppercase tracking-widest ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
                    {language === 'ar' ? 'أو أدخل يدوياً' : 'Or enter manually'}
                  </span>
                  <div className={`h-[1px] flex-1 ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`}></div>
                </div>

                {/* Password / Manual key Input */}
                <div className="relative group">
                  <div className={`absolute inset-y-0 ${language === 'ar' ? 'right-4' : 'left-4'} flex items-center pointer-events-none transition-colors ${isDark ? 'text-zinc-500 group-focus-within:text-emerald-400' : 'text-zinc-400 group-focus-within:text-emerald-600'}`}>
                    <i className="fas fa-key text-[10px]"></i>
                  </div>
                  <input 
                    id="manual-key-input"
                    type="password"
                    value={manualKey}
                    onChange={(e) => setManualKey(e.target.value)}
                    placeholder={t.enterKeyPlaceholder}
                    className={`w-full border-2 rounded-xl sm:rounded-2xl ${language === 'ar' ? 'pr-10 pl-4' : 'pl-10 pr-4'} py-3.5 sm:py-4 text-xs sm:text-sm font-mono tracking-widest outline-none transition-all ${
                      isDark 
                        ? 'bg-zinc-900 border-zinc-800 text-white focus:border-emerald-500/50 focus:bg-zinc-900/50 focus:ring-4 focus:ring-emerald-500/10' 
                        : 'bg-white border-zinc-200 text-zinc-900 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10 focus:shadow-sm'
                    }`}
                  />
                </div>

                {/* Confirm API Key Button */}
                <button 
                  onClick={() => {
                    const cleanKey = manualKey.trim();
                    if (cleanKey) {
                      handleVerifyAndLogin(cleanKey);
                    }
                  }}
                  disabled={!manualKey.trim() || isVerifying}
                  className={`w-full py-3.5 sm:py-4 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-black transition-all active:scale-[0.98] mt-2 sm:mt-3 flex items-center justify-center gap-2 shadow-md ${
                    isDark 
                      ? 'bg-emerald-500 hover:bg-emerald-600 text-white disabled:bg-zinc-800 disabled:text-zinc-600 disabled:shadow-none shadow-emerald-500/10' 
                      : 'bg-zinc-900 hover:bg-black text-white disabled:bg-zinc-100 disabled:text-zinc-300 disabled:shadow-none shadow-zinc-900/10'
                  }`}
                >
                  {isVerifying ? (
                    <>
                      <i className="fas fa-spinner fa-spin text-sm"></i>
                      <span>{language === 'ar' ? 'جاري التحقق من التوكن...' : 'Verifying token...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-check-circle text-sm"></i>
                      <span>{t.confirm}</span>
                    </>
                  )}
                </button>

                {/* Demo / Guest Login Button with emerald accents */}
                <button 
                  id="guest-login-button"
                  type="button"
                  onClick={handleGuestLogin}
                  disabled={isGuestLoading}
                  className={`w-full py-3.5 sm:py-4 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-black transition-all active:scale-[0.98] mt-1.5 flex items-center justify-center gap-2 border shadow-xs ${
                    isDark 
                      ? 'bg-zinc-900/80 hover:bg-zinc-850 text-emerald-400 border-emerald-500/20 hover:border-emerald-500/40' 
                      : 'bg-emerald-50/50 hover:bg-emerald-100/80 text-emerald-800 border-emerald-200/50 hover:border-emerald-350 shadow-xs'
                  }`}
                >
                  {isGuestLoading ? (
                    <i className="fas fa-spinner fa-spin text-emerald-500"></i>
                  ) : (
                    <>
                      <i className="fas fa-user-circle text-base text-emerald-500 animate-pulse"></i>
                      <span>{language === 'ar' ? 'الدخول التجريبي (زائر)' : 'Demo Guest Login'}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
                    <div className="relative z-10 mt-8 flex flex-col items-center gap-4 text-center" id="Btn.free.ID.KEY.LAHJA">
             <a 
              href="https://lahjai.net/" 
              target="_blank" 
              rel="noreferrer" 
              className={`inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] transition-colors ${
                isDark ? 'text-zinc-500 hover:text-white' : 'text-zinc-400 hover:text-zinc-900'
              }`}
             >
                <span>{language === 'ar' ? 'احصل على مفتاح LAHJA مجاناً' : 'Get free LAHJA API Key'}</span>
                <i className="fas fa-external-link-alt text-[9px]"></i>
             </a>

             <div className={`h-[1px] w-16 ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`}></div>

            
          
          </div>
        </div>

      </div>
    </div>
  );
};

export default EntryScreen;