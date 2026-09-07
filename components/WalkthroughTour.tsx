import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Language } from '../types';

interface TourStep {
  target: string;
  title: { ar: string; en: string };
  description: { ar: string; en: string };
  position: 'center' | 'top' | 'bottom' | 'left' | 'right' | 'bottom-right' | 'bottom-left';
  actionBefore?: () => void;
  actionAfter?: () => void;
}

interface WalkthroughTourProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  onOpenSettings: (open: boolean) => void;
  onOpenSidebar: (open: boolean) => void;
  onSwitchMode: (mode: 'chat' | 'vision' | 'developer') => void;
}

export const WalkthroughTour: React.FC<WalkthroughTourProps> = ({
  isOpen,
  onClose,
  language,
  onOpenSettings,
  onOpenSidebar,
  onSwitchMode
}) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const isRtl = language === 'ar';

  const steps: TourStep[] = [
    {
      target: 'viewport-center',
      title: {
        ar: 'مرحباً بك في منصة مُحصّل الذكية! 🌟',
        en: 'Welcome to Mohassil Platform! 🌟'
      },
      description: {
        ar: 'دعنا نأخذك في جولة استكشافية شاملة وممتعة لاستعراض كامل مزايا المنصة وكيفية استغلال قواها لتخصيص محادثاتك باللهجات السعودية المحلية بدقة.',
        en: 'Let us take you on an immersive guided tour to explore all the platform features and how to leverage them for customized Saudi dialect interactions.'
      },
      position: 'center',
      actionBefore: () => {
        onOpenSettings(false);
        onOpenSidebar(false);
      }
    },
    {
      target: '#sidebar-new-chat',
      title: {
        ar: 'محادثة جديدة وسجل المحفوظات 📝',
        en: 'New Chat & Session logs 📝'
      },
      description: {
        ar: 'من هنا يمكنك بدء جلسة محادثة ذكية جديدة بلمسة واحدة لمسح الذاكرة الحالية والبدء من جديد.',
        en: 'Start a clean, brand new conversation here to refresh context and begin a new topic.'
      },
      position: 'right',
      actionBefore: () => {
        onOpenSidebar(true);
        onOpenSettings(false);
      }
    },
    {
      target: '#sidebar-history',
      title: {
        ar: 'سجل المحادثات المؤرشفة 📂',
        en: 'Archived Chats & Session History 📂'
      },
      description: {
        ar: 'يتم حفظ كافة جلساتك ونقاشاتك السابقة تلقائياً وبشكل آمن هنا، لتستطيع تصفحها، متابعتها، أو حذفها بمرونة فائقة.',
        en: 'All your past conversations are safely stored here, allowing you to reload, continue, or clear them anytime.'
      },
      position: 'right',
      actionBefore: () => {
        onOpenSidebar(true);
        onOpenSettings(false);
      }
    },
    {
      target: '#app-mode-selectors',
      title: {
        ar: 'العين الذكية والتفاعل الحي 👁️⚡',
        en: 'Smart Eye & Live Interaction 👁️⚡'
      },
      description: {
        ar: 'وضع التفاعل المرئي والصوتي المباشر باستخدام الكاميرا والمايكروفون لدعم المحادثة الفورية وتحليل الشاشة بالذكاء الاصطناعي.',
        en: 'Real-time audio and visual interaction mode with camera and microphone support for instantaneous AI collaboration.'
      },
      position: 'bottom',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(false);
      }
    },
    {
      target: '#btn-settings',
      title: {
        ar: 'بوابة الإعدادات والتحكم ⚙️',
        en: 'Settings & Control Dashboard ⚙️'
      },
      description: {
        ar: 'انقر هنا لفتح لوحة التحكم الكاملة التي تحتوي على قلب تخصيص اللهجات والصوت والذكاء الفائق.',
        en: 'Click here to access the control panel where you can fine-tune dialects, change system voices, inject context, and configure developer modes.'
      },
      position: 'bottom',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(false);
      }
    },
    {
      target: '#settings-dialects',
      title: {
        ar: 'تخصيص اللهجة السعودية المحلية 🏜️',
        en: 'Saudi Dialect Customization 🏜️'
      },
      description: {
        ar: 'اختر اللهجة السعودية التي تفضلها (نجدي، حجازي، جنوبي، أو شرقي). سيقوم المساعد بصياغة المفردات والنبرة والثقافة بناءً على اختيارك.',
        en: 'Select your preferred local Saudi dialect (Najdi, Hijazi, Southern, or Eastern). The assistant will fully adapt its vocabulary, accent, and style.'
      },
      position: 'bottom',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(true);
        setTimeout(() => {
          const tab = document.getElementById('settings-tab-general');
          if (tab) tab.click();
        }, 100);
      }
    },
    {
      target: '#settings-voices',
      title: {
        ar: 'الأصوات والسرعة اللفظية 🎙️',
        en: 'Realistic Speech & Voice Settings 🎙️'
      },
      description: {
        ar: 'اختر الصوت الذي يروقك من بين باقة الأصوات الواقعية المتطورة (Kore, Puck, Zephyr, Aoede) مع إمكانية سماع تجربة صوتية فورية قبل الحفظ.',
        en: 'Select from high-quality realistic voices with real-time preview options, and fine-tune voice pitch or speech speed dynamically.'
      },
      position: 'bottom',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(true);
        setTimeout(() => {
          const tab = document.getElementById('settings-tab-general');
          if (tab) tab.click();
        }, 100);
      }
    },
    {
      target: '#settings-scope',
      title: {
        ar: 'قواعد دمج المعرفة وسياقها 🎯',
        en: 'Knowledge Injection Scope 🎯'
      },
      description: {
        ar: 'تحكم في القنوات التي تود حقن المعرفة المفعلة فيها تلقائياً؛ يمكنك تفعيل سياق المعرفة على "الشات فقط"، "الصوت المباشر فقط"، أو "كلا القناتين معاً".',
        en: 'Define which communication channels receive custom knowledge injections automatically: Chat only, Voice session only, or All channels.'
      },
      position: 'bottom',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(true);
        setTimeout(() => {
          const tab = document.getElementById('settings-tab-knowledge');
          if (tab) tab.click();
        }, 100);
      }
    },
    {
      target: '#settings-crawler',
      title: {
        ar: 'زاحف الويب الذكي 🕸️🤖',
        en: 'Smart Web Crawler 🕸️🤖'
      },
      description: {
        ar: 'أدخل أي رابط وسيقوم الزاحف بتحليل روابط الموقع وسحب المقالات والبيانات وتنقيتها من الإعلانات وحفظها كملفات Markdown نصية تدمج فوراً بذكاء المساعد.',
        en: 'Enter any website link and our crawler will inspect internal pages, strip code/menus, and extract clean Markdown text database for Mohassil.'
      },
      position: 'bottom',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(true);
        setTimeout(() => {
          const tab = document.getElementById('settings-tab-knowledge');
          if (tab) tab.click();
        }, 100);
      }
    },
    {
      target: '#settings-custom-text',
      title: {
        ar: 'حقن النصوص والتعليمات المخصصة ✍️',
        en: 'Custom Guidelines & Text Injection ✍️'
      },
      description: {
        ar: 'هل تود أن يجيب المساعد بناء على سياسة شركتك أو بيانات محددة؟ اكتب التعليمات أو الأسئلة الشائعة هنا وسيحفظها النظام كمرجع أساسي للمستقبل.',
        en: 'Do you want the AI to respond based on specific company policy or texts? Insert custom instructions or custom articles here to form a solid reference guide.'
      },
      position: 'bottom',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(true);
        setTimeout(() => {
          const tab = document.getElementById('settings-tab-knowledge');
          if (tab) tab.click();
        }, 100);
      }
    },
    {
      target: '#settings-sources',
      title: {
        ar: 'مصادر المعرفة النشطة وإدارتها 📚',
        en: 'Manage Active Knowledge Sources 📚'
      },
      description: {
        ar: 'هنا قائمة مصادر المعرفة المضافة. يمكنك تفعيلها أو تعطيلها بضغطة زر، الاطلاع على حجمها بالكيلوبايت، أو حذفها كلياً لتجديد الذاكرة المعرفية.',
        en: 'Here you can view, selectively toggle, or permanently remove active files, crawls, and text guidelines to update the dynamic memory cache.'
      },
      position: 'bottom',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(true);
        setTimeout(() => {
          const tab = document.getElementById('settings-tab-knowledge');
          if (tab) tab.click();
        }, 100);
      }
    },
    {
      target: '#settings-link-generator',
      title: {
        ar: 'توليد الروابط الذكية للمشاركة والعملاء 🔗',
        en: 'Custom Shareable Link Generator 🔗'
      },
      description: {
        ar: 'أنشئ روابط مخصصة وجاهزة للعملاء؛ مسبقة التوثيق بمفتاحك، مع دمج سياق المعرفة المختار، وتفعيل اللهجة المعينة، والتشغيل الفوري للمكالمة الصوتية بلمسة واحدة.',
        en: 'Build custom shareable URLs for clients, pre-configured with active knowledge contexts, specific Saudi accents, and immediate voice-launch flags.'
      },
      position: 'top',
      actionBefore: () => {
        onOpenSidebar(false);
        onOpenSettings(true);
        setTimeout(() => {
          const tab = document.getElementById('settings-tab-generator');
          if (tab) tab.click();
        }, 100);
      }
    },
    {
      target: 'viewport-center',
      title: {
        ar: 'جاهز للانطلاق! 🚀',
        en: 'Ready to Go! 🚀'
      },
      description: {
        ar: 'رائع جداً! لقد أكملت الجولة الشاملة بنجاح، وتعرفت على كافة مزايا المنصة. حان الوقت الآن لبدء استكشاف تجربة مُحصّل الذكية وإدارة مهامك باحترافية.',
        en: 'Fantastic! You have completed the tour successfully. You are now fully equipped to customize and design your own authentic Mohassil experience.'
      },
      position: 'center',
      actionBefore: () => {
        onOpenSettings(false);
        onOpenSidebar(false);
      }
    }
  ];

  const updateRect = () => {
    const targetSelector = steps[currentStep]?.target;
    if (!targetSelector || targetSelector === 'viewport-center') {
      setRect(null);
      return;
    }
    const element = document.querySelector(targetSelector);
    if (element) {
      const elementRect = element.getBoundingClientRect();
      // Check if element is visible/has dimensions
      if (elementRect.width > 0 && elementRect.height > 0) {
        setRect(elementRect);
      } else {
        // If it is inside settings and settings might still be opening, retry in a bit
        setTimeout(() => {
          const retryElement = document.querySelector(targetSelector);
          if (retryElement) {
            setRect(retryElement.getBoundingClientRect());
          }
        }, 150);
      }
    } else {
      setRect(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    
    // Execute action before step
    const step = steps[currentStep];
    if (step?.actionBefore) {
      step.actionBefore();
    }

    // Delay rect calculation slightly to allow layout shifts/modals to animate
    const timer = setTimeout(() => {
      updateRect();
    }, 200);

    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect);
    };
  }, [currentStep, isOpen]);

  if (!isOpen) return null;

  const currentStepData = steps[currentStep];
  const title = currentStepData.title[language];
  const description = currentStepData.description[language];

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(prev => prev + 1);
    } else {
      handleClose();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(prev => prev - 1);
    }
  };

  const handleClose = () => {
    onOpenSettings(false);
    onOpenSidebar(false);
    onClose();
    setCurrentStep(0);
  };

  // Determine dialog position
  let dialogClass = 'fixed z-[220] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-[28px] shadow-2xl p-6 w-[90vw] sm:w-[420px] max-w-[95vw] transition-all duration-300 ';
  
  if (currentStepData.position === 'center') {
    dialogClass += 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2';
  } else if (rect) {
    // If we have a rect, we can position relative to it, but to prevent clipping and guarantee a beautiful UI on both mobile and desktop:
    // We position at bottom on mobile, and near the element or bottom-corner on desktop
    dialogClass += 'fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0';
  } else {
    dialogClass += 'bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0';
  }

  return (
    <div className={`fixed inset-0 z-[200] select-none ${isRtl ? 'rtl' : 'ltr'}`}>
      {/* SVG Spotlight Overlay */}
      <svg className="fixed inset-0 w-full h-full pointer-events-none z-[205]">
        <defs>
          <mask id="tour-spotlight-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={rect.left - 6}
                y={rect.top - 6}
                width={rect.width + 12}
                height={rect.height + 12}
                rx={16}
                ry={16}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="currentColor"
          className="text-zinc-950/70 dark:text-zinc-950/85 transition-all duration-300"
          mask="url(#tour-spotlight-mask)"
        />
      </svg>

      {/* Invisible interceptor for clicks outside the spotlight to prevent wrong triggers during tour */}
      <div className="absolute inset-0 z-[210] pointer-events-auto" onClick={(e) => {
        // Allow clicks on tour dialog, but block other actions
        e.stopPropagation();
      }} />

      {/* Dialog Card */}
      <div className={dialogClass} style={{ zIndex: 220 }}>
        <div className="flex justify-between items-start mb-4">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">
              {language === 'ar' ? `خطوة ${currentStep + 1} من ${steps.length}` : `Step ${currentStep + 1} of ${steps.length}`}
            </span>
          </div>
          <button 
            onClick={handleClose} 
            className="w-7 h-7 flex items-center justify-center rounded-full text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        <h3 className="text-base font-black text-zinc-900 dark:text-white mb-2 leading-tight">
          {title}
        </h3>
        
        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed mb-6">
          {description}
        </p>

        {/* Action Controls */}
        <div className="flex items-center justify-between gap-3 border-t border-zinc-100 dark:border-white/5 pt-4">
          {/* Progress dots */}
          <div className="flex gap-1">
            {steps.map((_, idx) => (
              <div 
                key={idx} 
                onClick={() => setCurrentStep(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${idx === currentStep ? 'w-4 bg-emerald-500' : 'w-1.5 bg-zinc-200 dark:bg-zinc-700'}`}
              />
            ))}
          </div>

          <div className="flex gap-2">
            {currentStep > 0 && (
              <button
                onClick={handlePrev}
                className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-black text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 active:scale-95 transition-all"
              >
                {language === 'ar' ? 'السابق' : 'Back'}
              </button>
            )}
            <button
              onClick={handleNext}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black shadow-lg shadow-emerald-500/10 active:scale-95 transition-all flex items-center gap-1.5"
            >
              <span>{currentStep === steps.length - 1 ? (language === 'ar' ? 'إنهاء الجولة' : 'Finish') : (language === 'ar' ? 'التالي' : 'Next')}</span>
              {currentStep < steps.length - 1 && <i className={`fas fa-chevron-${isRtl ? 'left' : 'right'} text-[10px]`}></i>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
