import React, { useState } from 'react';
import { Language } from '../types';
import { db, collection, addDoc, serverTimestamp } from '../firebase';

interface ContactUsProps {
  language: Language;
  theme: 'light' | 'dark';
}

const ContactUs: React.FC<ContactUsProps> = ({ language }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [type, setType] = useState('support');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const isRtl = language === 'ar';

  const handleCopyEmail = (emailStr: string, e: React.MouseEvent) => {
    e.preventDefault();
    navigator.clipboard.writeText(emailStr).then(() => {
      setCopiedEmail(emailStr);
      setTimeout(() => setCopiedEmail(null), 2500);
    }).catch(err => {
      console.error('Could not copy email:', err);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) {
      setError(isRtl ? 'يرجى ملء جميع الحقول المطلوبة.' : 'Please fill in all required fields.');
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError(isRtl ? 'البريد الإلكتروني غير صالح.' : 'Invalid email address.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await addDoc(collection(db, 'contact_messages'), {
        name: name.trim(),
        email: email.trim(),
        type,
        message: message.trim(),
        createdAt: serverTimestamp(),
      });

      setIsSubmitted(true);
      setName('');
      setEmail('');
      setType('support');
      setMessage('');
    } catch (err: any) {
      console.error('Error submitting contact form:', err);
      setError(
        isRtl
          ? 'حدث خطأ أثناء إرسال الرسالة. يرجى المحاولة مرة أخرى.'
          : 'An error occurred while sending your message. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-white px-4 py-8 sm:px-6 lg:px-8 flex flex-col items-center justify-start custom-scrollbar animate-fade-in pb-32">
      <div className="w-full max-w-2xl mx-auto flex flex-col items-center gap-8" id="Btn.free.ID.KEY.LAHJA">
        
        {/* Header Badge */}
        <span className="text-[10px] font-black uppercase tracking-[0.25em] text-emerald-600 bg-emerald-50 px-4 py-1.5 rounded-full border border-emerald-200">
          {isRtl ? 'اتصل بنا والمساندة الفنية' : 'CONTACT & TECHNICAL SUPPORT'}
        </span>

        {/* Title and description */}
        <div className="flex flex-col items-center text-center gap-2">
          <h2 className="text-3xl font-black text-zinc-900 tracking-tight">
            {isRtl ? 'كيف يمكننا مساعدتك اليوم؟' : 'How can we help you today?'}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500 max-w-md leading-relaxed">
            {isRtl 
              ? 'تواصل معنا مباشرة عبر نموذج المراسلة الفورية أو قنوات الدعم المباشرة المدرجة في الأسفل.' 
              : 'Reach out to us via the instant form below or directly through our direct care channels.'}
          </p>
        </div>

        {/* Form Container */}
        <div className="w-full p-6 sm:p-8 rounded-[32px] border border-zinc-200 bg-zinc-50/50 shadow-xl shadow-zinc-100/50" id="Btn.free.ID.KEY.LAHJA_FormCard">
          {isSubmitted ? (
            <div className="flex flex-col items-center text-center py-8 animate-fade-in">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center text-3xl mb-4 border border-emerald-200 shadow-lg shadow-emerald-500/5">
                <i className="fas fa-check"></i>
              </div>
              <h3 className="text-lg font-black text-zinc-900 mb-2">
                {isRtl ? 'تم إرسال رسالتك بنجاح!' : 'Message Sent Successfully!'}
              </h3>
              <p className="text-xs text-zinc-500 max-w-xs mb-6 leading-relaxed">
                {isRtl 
                  ? 'نشكرك على تواصلك معنا. سنقوم بمراجعة استفسارك والرد عليك في أقرب وقت ممكن.' 
                  : 'Thank you for reaching out. We will review your inquiry and get back to you as soon as possible.'}
              </p>
              <button
                onClick={() => setIsSubmitted(false)}
                className="py-2.5 px-6 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all duration-200 active:scale-95 shadow-md shadow-emerald-500/10"
              >
                {isRtl ? 'إرسال رسالة أخرى' : 'Send Another Message'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              
              {/* Error Message */}
              {error && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs font-semibold flex items-center gap-2">
                  <i className="fas fa-exclamation-circle text-sm flex-shrink-0"></i>
                  <span>{error}</span>
                </div>
              )}

              {/* Name Field */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-zinc-700">
                  {isRtl ? 'الاسم بالكامل' : 'Full Name'} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className={`absolute top-1/2 -translate-y-1/2 text-zinc-400 text-xs ${isRtl ? 'right-3.5' : 'left-3.5'}`}>
                    <i className="fas fa-user"></i>
                  </span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => { setName(e.target.value); if (error) setError(null); }}
                    placeholder={isRtl ? 'أدخل اسمك هنا' : 'Enter your name'}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold border transition-all duration-200 outline-none ${
                      isRtl ? 'pr-9 pl-4 text-right' : 'pl-9 pr-4 text-left'
                    } bg-white border-zinc-200 text-zinc-900 focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20`}
                    required
                  />
                </div>
              </div>

              {/* Email Field */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-zinc-700">
                  {isRtl ? 'البريد الإلكتروني' : 'Email Address'} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className={`absolute top-1/2 -translate-y-1/2 text-zinc-400 text-xs ${isRtl ? 'right-3.5' : 'left-3.5'}`}>
                    <i className="fas fa-envelope"></i>
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); if (error) setError(null); }}
                    placeholder="example@email.com"
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold border transition-all duration-200 outline-none ${
                      isRtl ? 'pr-9 pl-4 text-right' : 'pl-9 pr-4 text-left'
                    } bg-white border-zinc-200 text-zinc-900 focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20`}
                    required
                  />
                </div>
              </div>

              {/* Inquiry Type (Subject) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-zinc-700">
                  {isRtl ? 'نوع الاستفسار' : 'Inquiry Type'}
                </label>
                <div className="relative">
                  <span className={`absolute top-1/2 -translate-y-1/2 text-zinc-400 text-xs ${isRtl ? 'right-3.5' : 'left-3.5'}`}>
                    <i className="fas fa-tag"></i>
                  </span>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold border transition-all duration-200 outline-none appearance-none ${
                      isRtl ? 'pr-9 pl-4 text-right' : 'pl-9 pr-4 text-left'
                    } bg-white border-zinc-200 text-zinc-900 focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20`}
                  >
                    <option value="support">{isRtl ? 'الدعم الفني والتقني' : 'Technical Support'}</option>
                    <option value="care">{isRtl ? 'العناية بالعملاء والشركاء' : 'Customer Care'}</option>
                    <option value="feedback">{isRtl ? 'اقتراح وتطوير' : 'Suggestions & Feedback'}</option>
                    <option value="other">{isRtl ? 'أخرى' : 'Other'}</option>
                  </select>
                  <span className={`absolute top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none text-[10px] ${isRtl ? 'left-3.5' : 'right-3.5'}`}>
                    <i className="fas fa-chevron-down"></i>
                  </span>
                </div>
              </div>

              {/* Message Field */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-zinc-700">
                  {isRtl ? 'نص الرسالة' : 'Message'} <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={message}
                  onChange={(e) => { setMessage(e.target.value); if (error) setError(null); }}
                  placeholder={isRtl ? 'اكتب رسالتك أو استفسارك هنا بالتفصيل...' : 'Write your message or inquiry in detail here...'}
                  rows={4}
                  className={`w-full p-3.5 rounded-xl text-xs font-semibold border transition-all duration-200 outline-none resize-none ${
                    isRtl ? 'text-right' : 'text-left'
                  } bg-white border-zinc-200 text-zinc-900 focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20`}
                  required
                />
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-2 py-3 px-4 rounded-xl text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-500/50 transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/10 active:scale-95"
              >
                {isSubmitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin text-sm"></i>
                    <span>{isRtl ? 'جاري الإرسال...' : 'Sending...'}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-paper-plane text-[10px]"></i>
                    <span>{isRtl ? 'إرسال الرسالة' : 'Send Message'}</span>
                  </>
                )}
              </button>

            </form>
          )}
        </div>

        {/* Vertical Support Emails List */}
        <div className="w-full flex flex-col gap-4 mt-2">
          <div className="flex flex-col gap-1 px-2 text-right sm:text-left">
            <h4 className="text-[11px] font-black text-zinc-400 uppercase tracking-[0.2em]">
              {isRtl ? 'قنوات الدعم والمساندة المباشرة' : 'DIRECT SUPPORT CHANNELS'}
            </h4>
          </div>

          {/* Card 1: Technical Support */}
          <div className="w-full p-5 rounded-[24px] border border-zinc-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all duration-300 hover:shadow-lg hover:border-emerald-500/30 shadow-md shadow-zinc-100/50">
            <div className={`flex items-center gap-3.5 ${isRtl ? 'flex-row-reverse' : 'flex-row'}`}>
              <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-xl flex-shrink-0">
                📧
              </div>
              <div className={`flex flex-col ${isRtl ? 'text-right' : 'text-left'}`}>
                <span className="text-xs font-black text-zinc-900">
                  {isRtl ? 'الدعم الفني والتقني' : 'Technical Support'}
                </span>
                <span className="text-[10px] text-zinc-500 max-w-sm mt-0.5 leading-normal">
                  {isRtl ? 'للمشاكل التقنية، مفاتيح الربط، وتطوير التطبيقات.' : 'For API keys, technical issues, and integrations.'}
                </span>
                <span className="font-mono text-[11px] text-emerald-600 font-bold mt-1 select-all">
                  support@lahjai.net
                </span>
              </div>
            </div>

            <div className={`flex gap-2 justify-end sm:self-center ${isRtl ? 'flex-row-reverse' : 'flex-row'}`}>
              <button
                onClick={(e) => handleCopyEmail('support@lahjai.net', e)}
                className={`py-2 px-3 rounded-xl text-[11px] font-black border transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
                  copiedEmail === 'support@lahjai.net'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-black border-black text-white hover:bg-zinc-850 shadow-md shadow-zinc-900/10'
                }`}
              >
                {copiedEmail === 'support@lahjai.net' ? (
                  <>
                    <i className="fas fa-check text-[10px]"></i>
                    <span>{isRtl ? 'تم النسخ' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-copy text-[10px] text-white"></i>
                    <span>{isRtl ? 'نسخ' : 'Copy'}</span>
                  </>
                )}
              </button>
              
              <a
                href="mailto:support@lahjai.net"
                className="py-2 px-3 rounded-xl text-[11px] font-black text-white bg-emerald-600 hover:bg-emerald-700 transition-all flex items-center justify-center gap-1.5 active:scale-95 shadow-md shadow-emerald-500/10"
              >
                <i className="fas fa-paper-plane text-[9px]"></i>
                <span>{isRtl ? 'مراسلة' : 'Email'}</span>
              </a>
            </div>
          </div>

          {/* Card 2: Customer Care */}
          <div className="w-full p-5 rounded-[24px] border border-zinc-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all duration-300 hover:shadow-lg hover:border-emerald-500/30 shadow-md shadow-zinc-100/50">
            <div className={`flex items-center gap-3.5 ${isRtl ? 'flex-row-reverse' : 'flex-row'}`}>
              <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-xl flex-shrink-0">
                📩
              </div>
              <div className={`flex flex-col ${isRtl ? 'text-right' : 'text-left'}`}>
                <span className="text-xs font-black text-zinc-900">
                  {isRtl ? 'العناية بالعملاء والشركاء' : 'Customer Care'}
                </span>
                <span className="text-[10px] text-zinc-500 max-w-sm mt-0.5 leading-normal">
                  {isRtl ? 'للاستفسارات العامة، الاقتراحات وشراكات الأعمال.' : 'For business partnerships, suggestions and general inquiries.'}
                </span>
                <span className="font-mono text-[11px] text-emerald-600 font-bold mt-1 select-all">
                  care@digitalintelligence.sa
                </span>
              </div>
            </div>

            <div className={`flex gap-2 justify-end sm:self-center ${isRtl ? 'flex-row-reverse' : 'flex-row'}`}>
              <button
                onClick={(e) => handleCopyEmail('care@digitalintelligence.sa', e)}
                className={`py-2 px-3 rounded-xl text-[11px] font-black border transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
                  copiedEmail === 'care@digitalintelligence.sa'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-black border-black text-white hover:bg-zinc-850 shadow-md shadow-zinc-900/10'
                }`}
              >
                {copiedEmail === 'care@digitalintelligence.sa' ? (
                  <>
                    <i className="fas fa-check text-[10px]"></i>
                    <span>{isRtl ? 'تم النسخ' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-copy text-[10px] text-white"></i>
                    <span>{isRtl ? 'نسخ' : 'Copy'}</span>
                  </>
                )}
              </button>
              
              <a
                href="mailto:care@digitalintelligence.sa"
                className="py-2 px-3 rounded-xl text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all flex items-center justify-center gap-1.5 active:scale-95 shadow-md shadow-emerald-500/10"
              >
                <i className="fas fa-paper-plane text-[9px]"></i>
                <span>{isRtl ? 'مراسلة' : 'Email'}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Separator */}
        <div className="h-[1px] w-full max-w-[200px] my-1 bg-zinc-200"></div>

        {/* Info notice */}
        <p className="text-[10px] text-zinc-400 leading-relaxed max-w-sm text-center">
          {isRtl 
            ? 'تُدار هذه المنصة وتُشغل بواسطة شركة الذكاء الرقمي لتقنية المعلومات (Digital Intelligence).' 
            : 'This platform is managed and operated by Digital Intelligence for Information Technology.'}
        </p>

      </div>
    </div>
  );
};

export default ContactUs;
