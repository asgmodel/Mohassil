import React, { useState, useRef, useEffect } from 'react';
import { Html5Qrcode } from "html5-qrcode";
import { Language } from '../types';
import { TRANSLATIONS } from '../constants';
import ThemePicker from './ThemePicker';
import { ColorTheme } from '../themes';

interface EntryScreenProps {
  onKeySet: (key: string, isGuest?: boolean) => void;
  language: Language;
  theme: 'light' | 'dark';
  colorTheme: ColorTheme;
  onChangeColorTheme: (theme: ColorTheme) => void;
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
}

const EntryScreen: React.FC<EntryScreenProps> = ({ onKeySet, language, theme, colorTheme, onChangeColorTheme, onToggleTheme, onToggleLanguage }) => {
  const [method, setMethod] = useState<'scan' | 'upload' | 'text' | null>(null);
  const [manualKey, setManualKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isGuestLoading, setIsGuestLoading] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const t = TRANSLATIONS[language];
  const isDark = theme === 'dark';

  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const features = [
    { icon: 'fa-language', ar: '٥ لهجات', en: '5 dialects' },
    { icon: 'fa-video', ar: 'صوت وصورة', en: 'Voice & video' },
    { icon: 'fa-book-open', ar: 'مصادر معرفة', en: 'Knowledge' }
  ];

  // أطوال أعمدة الموجة الصوتية في بطاقة المعاينة (عرض فقط)
  const waveBars = [30, 55, 80, 45, 95, 70, 40, 60, 88, 50, 35, 75, 92, 58, 42, 66, 85, 48, 30, 62, 90, 54, 38, 72, 46, 80, 34, 58];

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

  const handleVerifyAndLogin = (key: string) => {
    const cleanKey = key.trim();
    if (!cleanKey) return;

    setError(null);
    // إسناد مفتاح محصل مباشرة دون أي اختبار أو تحقق
    onKeySet(cleanKey);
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

  const isAr = language === 'ar';

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className={`fixed inset-0 z-[500] flex ${isDark ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-zinc-900'}`}>
      <div id="reader-hidden" className="hidden"></div>

      <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 overflow-y-auto custom-scrollbar">

        {/* لوحة الهوية والتعريف (سطح المكتب) */}
        <aside className={`hidden lg:flex lg:col-span-5 flex-col justify-between gap-10 p-12 xl:p-14 ${isAr ? 'border-l' : 'border-r'} ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-emerald-50/60 border-zinc-200'}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-600/20">
                <img src="logo.png" className="w-6 h-6 object-contain brightness-0 invert" alt="" />
              </div>
              <div className="flex flex-col">
                <span className={`font-display font-extrabold text-xl ${isDark ? 'text-white' : 'text-emerald-950'}`}>{isAr ? 'مُحصّل' : 'Mohassil'}</span>
              </div>
            </div>
            <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border ${isDark ? 'bg-zinc-950 border-zinc-800 text-emerald-400' : 'bg-white border-zinc-200 text-emerald-700'}`}>
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              {isAr ? 'الخدمة متصلة' : 'Service online'}
            </span>
          </div>

          <div className="flex flex-col gap-7 max-w-lg">
            <div className="flex flex-col gap-3.5">
              <h1 className={`text-5xl font-extrabold leading-[1.3] ${isDark ? 'text-white' : 'text-emerald-950'}`}>
                {isAr ? <>مساعدك الصوتي<br />بلهجتك</> : <>Your voice assistant<br />in your dialect</>}
              </h1>
              <p className={`text-base ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                {isAr ? 'مكالمات تحصيل ذكية، من التحية حتى الاتفاق.' : 'Smart collection calls, from hello to agreement.'}
              </p>
            </div>

            {/* معاينة توضيحية لمكالمة جارية */}
            <div aria-hidden="true" className={`rounded-[20px] border p-5 flex flex-col gap-4 ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-zinc-200 shadow-[0_12px_32px_rgba(15,65,54,0.06)]'}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className={`w-9 h-9 rounded-full flex items-center justify-center ${isDark ? 'bg-emerald-500/10' : 'bg-emerald-50'}`}>
                    <i className="fas fa-phone text-emerald-600 text-sm"></i>
                  </span>
                  <span className="text-sm font-bold">{isAr ? 'مكالمة جارية' : 'Live call'}</span>
                </div>
                <span className={`font-mono text-sm font-bold px-2.5 py-1 rounded-lg ${isDark ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-50 text-emerald-700'}`}>04:12</span>
              </div>
              <div className="flex items-end gap-1 h-9">
                {waveBars.map((h, i) => (
                  <span key={i} className={`flex-1 rounded-[3px] ${i < 18 ? 'bg-emerald-600' : (isDark ? 'bg-zinc-800' : 'bg-emerald-100')}`} style={{ height: `${h}%` }}></span>
                ))}
              </div>
              <div className="flex flex-col gap-2 text-sm leading-[1.75]">
                <div className={`self-start max-w-[80%] px-3.5 py-2.5 rounded-2xl rounded-es-md ${isDark ? 'bg-emerald-500/10 text-emerald-50' : 'bg-emerald-50 text-emerald-950'}`}>
                  {isAr ? 'حياك الله، بخصوص المطالبة…' : 'Hello, about your claim…'}
                </div>
                <div className={`self-end max-w-[80%] px-3.5 py-2.5 rounded-2xl rounded-ee-md ${isDark ? 'bg-zinc-800 text-zinc-200' : 'bg-zinc-100 text-zinc-700'}`}>
                  {isAr ? 'أسدد نهاية الشهر.' : "I'll pay end of month."}
                </div>
              </div>
              <div className={`flex items-center gap-2 pt-3 border-t text-xs font-bold text-emerald-600 ${isDark ? 'border-zinc-800' : 'border-zinc-100'}`}>
                <i className="fas fa-check"></i>
                {isAr ? 'اتفاق سداد' : 'Payment agreed'}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {features.map((f) => (
                <span key={f.icon} className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-full border text-sm font-bold ${isDark ? 'bg-zinc-950 border-zinc-800 text-zinc-200' : 'bg-white border-zinc-200 text-emerald-900'}`}>
                  <i className={`fas ${f.icon} text-emerald-600 text-xs`}></i>
                  {isAr ? f.ar : f.en}
                </span>
              ))}
            </div>
          </div>

          <div className={`flex flex-wrap items-center justify-between gap-3 text-xs ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
            <span>© {new Date().getFullYear()} {isAr ? 'أسس الذكاء الرقمي' : 'Digital Intelligence'}</span>
            <div className="flex items-center gap-3">
              {['support@lahjai.net'].map((email) => (
                <span key={email} className="inline-flex items-center gap-1.5">
                  <a href={`mailto:${email}`} className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline">{email}</a>
                  <button
                    type="button"
                    onClick={(e) => handleCopyEmail(email, e)}
                    aria-label={isAr ? 'نسخ البريد' : 'Copy email'}
                    className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-zinc-800"
                  >
                    <i className={`fas ${copiedEmail === email ? 'fa-check text-emerald-600' : 'fa-copy'} text-[10px]`}></i>
                  </button>
                </span>
              ))}
            </div>
          </div>
        </aside>

        {/* لوحة الدخول */}
        <main className="col-span-1 lg:col-span-7 flex flex-col p-5 sm:p-8 lg:p-12 xl:px-16 min-h-full">
          <div className="flex items-center justify-between gap-3">
            <div className="lg:hidden flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center">
                <img src="logo.png" className="w-5 h-5 object-contain brightness-0 invert" alt="" />
              </div>
              <span className={`font-display font-extrabold text-lg ${isDark ? 'text-white' : 'text-emerald-950'}`}>{isAr ? 'مُحصّل' : 'Mohassil'}</span>
            </div>
            <div className="hidden lg:block"></div>

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex">
                <ThemePicker value={colorTheme} onChange={onChangeColorTheme} isDark={isDark} language={language} compact />
              </div>
              <button
                type="button"
                onClick={onToggleLanguage}
                className={`h-11 px-4 rounded-xl border text-sm font-bold flex items-center gap-2 ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-200 hover:border-zinc-700' : 'bg-white border-zinc-200 text-zinc-700 hover:border-emerald-300 hover:text-emerald-800'}`}
                title={isAr ? 'Switch to English' : 'التغيير إلى العربية'}
              >
                <i className="fa-solid fa-globe text-emerald-600"></i>
                <span>{isAr ? 'English' : 'العربية'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? (isAr ? 'الوضع النهاري' : 'Light mode') : (isAr ? 'الوضع الليلي' : 'Dark mode')}
                className={`w-11 h-11 rounded-xl border flex items-center justify-center ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-200 hover:border-zinc-700' : 'bg-white border-zinc-200 text-zinc-700 hover:border-emerald-300'}`}
              >
                <i className={`fas ${isDark ? 'fa-sun' : 'fa-moon'}`}></i>
              </button>
            </div>
          </div>

          <div className="w-full max-w-[440px] mx-auto my-auto py-8 flex flex-col gap-7">
            {/* بطاقة تعريف مختصرة على الجوال */}
            <div className={`lg:hidden rounded-[20px] border p-4 flex flex-col gap-2 ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-emerald-50/60 border-zinc-200'}`}>
              <span className={`self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${isDark ? 'bg-zinc-950 text-emerald-400' : 'bg-white text-emerald-700'}`}>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                {isAr ? 'الخدمة متصلة' : 'Service online'}
              </span>
              <h1 className={`text-xl font-extrabold leading-snug ${isDark ? 'text-white' : 'text-emerald-950'}`}>{isAr ? 'مساعدك الصوتي بلهجتك' : 'Your voice assistant in your dialect'}</h1>
            </div>

            <div className="flex flex-col gap-2">
              <h2 className={`text-2xl sm:text-3xl font-extrabold ${isDark ? 'text-white' : 'text-emerald-950'}`}>{isAr ? 'تسجيل الدخول' : 'Sign in'}</h2>
              <p className={`text-sm sm:text-[15px] leading-[1.8] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                {isAr ? 'بمفتاح الوصول أو كزائر.' : 'With your access key or as a guest.'}
              </p>
            </div>

            {error && (
              <div role="alert" className={`p-3.5 border rounded-2xl text-sm font-bold flex items-center gap-2 animate-shake ${isDark ? 'bg-rose-500/10 border-rose-500/20 text-rose-400' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                <i className="fas fa-circle-exclamation"></i>
                <span>{error}</span>
              </div>
            )}

            {method === 'scan' ? (
              <div className="flex flex-col gap-4">
                <div id="reader-entry" className={`rounded-3xl overflow-hidden border bg-black aspect-square ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}></div>
                <button
                  type="button"
                  onClick={() => setMethod(null)}
                  className={`h-12 rounded-2xl border text-sm font-bold ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white' : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'}`}
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { key: 'scan', icon: 'fa-qrcode', titleAr: 'مسح QR', titleEn: 'Scan QR', onClick: () => setMethod('scan') },
                    { key: 'upload', icon: 'fa-file-arrow-up', titleAr: 'رفع ملف', titleEn: 'Upload file', onClick: () => fileInputRef.current?.click() }
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={opt.onClick}
                      className={`group flex flex-col sm:flex-row items-center sm:items-center gap-2.5 sm:gap-3 p-3.5 sm:p-4 rounded-2xl border text-center sm:text-start ${isDark ? 'bg-zinc-900 border-zinc-800 hover:border-emerald-500/50' : 'bg-white border-zinc-200 hover:border-emerald-400 hover:bg-emerald-50/40'}`}
                    >
                      <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${isDark ? 'bg-emerald-500/10' : 'bg-emerald-50'}`}>
                        <i className={`fas ${opt.icon} text-emerald-600 text-lg`}></i>
                      </span>
                      <span className="flex flex-col gap-0.5">
                        <span className="text-sm font-bold">{isAr ? opt.titleAr : opt.titleEn}</span>
                      </span>
                    </button>
                  ))}
                  <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept="image/*,.txt" />
                </div>

                <div className={`flex items-center gap-3 text-xs font-bold ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
                  <span className={`h-px flex-1 ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`}></span>
                  {isAr ? 'أو' : 'or'}
                  <span className={`h-px flex-1 ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`}></span>
                </div>

                <form
                  className="flex flex-col gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleanKey = manualKey.trim();
                    if (cleanKey) handleVerifyAndLogin(cleanKey);
                  }}
                >
                  <label htmlFor="manual-key-input" className={`text-sm font-bold ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>
                    {isAr ? 'مفتاح الوصول' : 'Access key'}
                  </label>
                  <div className="relative">
                    <i className={`fas fa-key absolute top-1/2 -translate-y-1/2 ${isAr ? 'right-4' : 'left-4'} text-xs ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}></i>
                    <input
                      id="manual-key-input"
                      type="password"
                      autoComplete="off"
                      value={manualKey}
                      onChange={(e) => setManualKey(e.target.value)}
                      placeholder={t.enterKeyPlaceholder}
                      className={`w-full h-[52px] rounded-2xl border-[1.5px] ${isAr ? 'pr-10 pl-4' : 'pl-10 pr-4'} text-sm font-mono outline-none ${isDark ? 'bg-zinc-900 border-zinc-800 text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15' : 'bg-white border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15'}`}
                    />
                  </div>

                  <button
                    id="confirm-key-button"
                    type="submit"
                    disabled={!manualKey.trim()}
                    className="h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-[15px] flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 active:scale-[0.99] disabled:bg-zinc-200 disabled:text-zinc-400 disabled:shadow-none dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"
                  >
                    <span>{isAr ? 'دخول' : 'Sign in'}</span>
                    <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-sm`}></i>
                  </button>

                  <button
                    id="guest-login-button"
                    type="button"
                    onClick={handleGuestLogin}
                    disabled={isGuestLoading}
                    className={`h-[52px] rounded-2xl border font-display font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-60 ${isDark ? 'bg-emerald-500/5 border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/10' : 'bg-emerald-50/70 border-emerald-200 text-emerald-800 hover:bg-emerald-100'}`}
                  >
                    {isGuestLoading ? (
                      <i className="fas fa-spinner fa-spin"></i>
                    ) : (
                      <>
                        <i className="fas fa-user-clock"></i>
                        <span>{isAr ? 'دخول كزائر' : 'Guest access'}</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}

            <div className="flex justify-center" id="Btn.free.ID.KEY.LAHJA">
              <a
                href="https://lahjai.net/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <span>{isAr ? 'احصل على مفتاح مجاني' : 'Get a free key'}</span>
                <i className="fas fa-arrow-up-right-from-square text-[10px]"></i>
              </a>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default EntryScreen;
