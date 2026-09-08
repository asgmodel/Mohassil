import React, { useState, useMemo, useEffect } from 'react';
import { Language } from '../types';

export type TemplateType = 'claim' | 'warning' | 'installments' | 'settlement' | 'promissory' | 'guarantor' | 'waiver' | 'call_log';

interface KnowledgeTemplatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  onSaveAsKnowledge: (snippet: {
    title: string;
    content: string;
    category: string;
  }) => Promise<void> | void;
  onInsertIntoEditor: (title: string, content: string) => void;
  initialTemplate?: TemplateType;
  inline?: boolean;
}

export const KnowledgeTemplatesModal: React.FC<KnowledgeTemplatesModalProps> = ({
  isOpen,
  onClose,
  language,
  onSaveAsKnowledge,
  onInsertIntoEditor,
  initialTemplate = 'claim',
  inline = false,
}) => {
  const isRtl = language === 'ar';
  const [activeTemplate, setActiveTemplate] = useState<TemplateType>(initialTemplate);
  const [viewMode, setViewMode] = useState<'form' | 'preview'>('form');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTemplate(initialTemplate);
      setViewMode('form');
    }
  }, [isOpen, initialTemplate]);

  // Form State for Template 1: المطالبة المالية وتحصيل المديونية
  const [claimData, setClaimData] = useState({
    clientName: '',
    idNumber: '',
    phone: '',
    referenceNo: '',
    totalAmount: '',
    paidAmount: '',
    currency: 'SAR',
    dueDate: '',
    debtReason: '',
    creditorName: 'شركة التحصيل والخدمات المعتمدة',
    bankName: 'مصرف الراجحي',
    iban: '',
    notes: 'التواصل باحترافية وتذكير العميل بمهلة السداد قبل اتخاذ الإجراءات النظامية.'
  });

  // Form State for Template 2: إنذار سداد وإشعار قانوني
  const [warningData, setWarningData] = useState({
    clientName: '',
    idNumber: '',
    phone: '',
    caseNo: '',
    claimAmount: '',
    currency: 'SAR',
    finalDeadline: '',
    courtName: 'محكمة التنفيذ (منصة ناجز)',
    legalAction: 'إيقاف الخدمات الحكومية، وحجز الحسابات البنكية، والمنع من السفر',
    officerName: 'أ. فهد الشمري (إدارة الشؤون القانونية والتحصيل)',
    officerPhone: '',
    iban: ''
  });

  // Form State for Template 3: جدولة مديونية وأقساط
  const [installmentData, setInstallmentData] = useState({
    clientName: '',
    idNumber: '',
    phone: '',
    agreementNo: '',
    totalDebt: '',
    downPayment: '',
    monthsCount: '6',
    monthlyAmount: '',
    firstDueDate: '',
    finalDueDate: '',
    defaultCondition: 'في حال التخلف عن سداد قسطين متتاليين تعتبر كامل المديونية حالة وواجبة السداد فوراً دون إشعار مسبق.',
    bankName: 'البنك الأهلي السعودي',
    iban: ''
  });

  // Form State for Template 4: تسوية مالية وإعفاء جزئي
  const [settlementData, setSettlementData] = useState({
    clientName: '',
    idNumber: '',
    phone: '',
    settlementNo: '',
    originalDebt: '',
    discountRate: '25',
    discountAmount: '',
    finalSettlementAmount: '',
    validUntil: '',
    terms: 'سداد كامل مبلغ التسوية دفعة واحدة قبل انتهاء المهلة، ويتم إصدار براءة ذمة فورية وتحديث السجل في سمة.',
    iban: ''
  });

  // Form State for Template 5: إقرار دين وسند لأمر
  const [promissoryData, setPromissoryData] = useState({
    debtorName: '',
    debtorId: '',
    debtorPhone: '',
    debtorAddress: '',
    creditorName: '',
    creditorId: '',
    amount: '',
    amountInWords: '',
    dueDate: '',
    electronicSanadNo: '',
    placeOfPayment: 'المملكة العربية السعودية',
    conditions: 'هذا السند واجب الوفاء دون قيد أو شرط ومشمول بنظام التنفيذ السعودي.'
  });

  // Form State for Template 6: كفالة حضورية وغرم وأداء
  const [guarantorData, setGuarantorData] = useState({
    guarantorName: '',
    guarantorId: '',
    guarantorPhone: '',
    debtorName: '',
    debtorId: '',
    guaranteedAmount: '',
    currency: 'SAR',
    agreementDate: '',
    expiryDate: '',
    guaranteeType: 'كفالة حضورية وغرم وأداء مطلقة غير معلقة على شرط',
    notes: 'يلتزم الكفيل بسداد كامل المبلغ المكفول فور تخلف أصيل الدين عن السداد.'
  });

  // Form State for Template 7: اتفاقية تنازل وإبراء ذمة مشروط
  const [waiverData, setWaiverData] = useState({
    clientName: '',
    idNumber: '',
    phone: '',
    waiverNo: '',
    originalAmount: '',
    settledAmount: '',
    waivedAmount: '',
    currency: 'SAR',
    settlementDate: '',
    conditions: 'يسري هذا التنازل فور التأكد من دخول مبلغ التسوية في الحساب البنكي المعتمد وإغلاق الملف التنفيذي في منصة ناجز وسيرة.',
    iban: ''
  });

  // Form State for Template 8: سجل وسيناريو متابعة تحصيلية هاتفية
  const [callLogData, setCallLogData] = useState({
    clientName: '',
    idNumber: '',
    phone: '',
    dueAmount: '',
    overdueDays: '30',
    nextCallDate: '',
    expectedOutcome: 'وعد بالسداد',
    agentScript: 'التحية الرسمية، التذكير بقيمة المديونية المستحقة والمهلة المتبقية، عرض خيارات السداد أو الجدولة المتاحة، والتأكيد على توثيق الاتفاق.',
    notes: ''
  });

  // Demo Fill Handlers
  const handleFillDemoClaim = () => {
    setClaimData({
      clientName: 'عبدالله محمد الغامدي',
      idNumber: '1084920184',
      phone: '0551234567',
      referenceNo: 'INV-2025-084',
      totalAmount: '45000',
      paidAmount: '15000',
      currency: 'SAR',
      dueDate: '2025-09-25',
      debtReason: 'مستحقات توريد وتركيب أنظمة تقنية وشبكات وفق العقد المبرم',
      creditorName: 'مؤسسة آفاق التقنية والذكاء الاصطناعي',
      bankName: 'مصرف الراجحي',
      iban: 'SA44 8000 0456 6080 1012 3456',
      notes: 'العميل وعد بالسداد في تاريخ الاستحقاق. يجب التأكيد على تزويدنا بالإشعار البنكي.'
    });
  };

  const handleFillDemoWarning = () => {
    setWarningData({
      clientName: 'مؤسسة الروابي للتجارة والمقاولات',
      idNumber: '7001849201',
      phone: '0509876543',
      caseNo: 'EXE-NAJIZ-48201',
      claimAmount: '82500',
      currency: 'SAR',
      finalDeadline: '2025-09-18',
      courtName: 'دائرة التنفيذ - محكمة التنفيذ بالرياض',
      legalAction: 'تفعيل المادة 46 من نظام التنفيذ (إيقاف الخدمات، حجز الحسابات البنكية والمنع من السفر)',
      officerName: 'مستشار التحصيل القانوني: أ. عبدالرحمن العتيبي',
      officerPhone: '0543210987',
      iban: 'SA12 1000 0001 2345 6789 0001'
    });
  };

  const handleFillDemoInstallment = () => {
    setInstallmentData({
      clientName: 'سلطان خالد الدوسري',
      idNumber: '1092837461',
      phone: '0567891234',
      agreementNo: 'SCH-2025-09',
      totalDebt: '60000',
      downPayment: '12000',
      monthsCount: '6',
      monthlyAmount: '8000',
      firstDueDate: '2025-10-01',
      finalDueDate: '2026-03-01',
      defaultCondition: 'في حال التخلف عن سداد قسطين متتاليين يُلغى اتفاق الجدولة وتصبح كامل المديونية حالة ومطالب بها فوراً.',
      bankName: 'البنك الأهلي السعودي',
      iban: 'SA65 1000 0009 8765 4321 0000'
    });
  };

  const handleFillDemoSettlement = () => {
    setSettlementData({
      clientName: 'شركة المسار اللوجستي المحدودة',
      idNumber: '1010928374',
      phone: '0531234567',
      settlementNo: 'SETTLE-2025-03',
      originalDebt: '50000',
      discountRate: '20',
      discountAmount: '10000',
      finalSettlementAmount: '40000',
      validUntil: '2025-09-30',
      terms: 'يسري الخصم في حال السداد الفوري لكامل مبلغ 40,000 ريال دفعة واحدة قبل نهاية المهلة المحددة، ويتم إصدار براءة ذمة نهائية.',
      iban: 'SA90 8000 0003 4567 8901 2345'
    });
  };

  const handleFillDemoPromissory = () => {
    setPromissoryData({
      debtorName: 'فيصل عمر باهبري',
      debtorId: '1034928174',
      debtorPhone: '0555678901',
      debtorAddress: 'المملكة العربية السعودية - جدة - حي الزهراء',
      creditorName: 'مؤسسة الشامل للحلول المالية',
      creditorId: '1010876543',
      amount: '35000',
      amountInWords: 'فقط خمسة وثلاثون ألف ريال سعودي لا غير',
      dueDate: '2025-12-31',
      electronicSanadNo: 'NAFEZ-2025-009842',
      placeOfPayment: 'مدينة الرياض',
      conditions: 'سند لأمر واجب الوفاء بموجب نظام الأوراق التجارية ونظام التنفيذ السعودي دون قيد أو شرط.'
    });
  };

  const handleFillDemoGuarantor = () => {
    setGuarantorData({
      guarantorName: 'منصور عبدالعزيز الشهري',
      guarantorId: '1076543210',
      guarantorPhone: '0501122334',
      debtorName: 'عبدالله محمد الغامدي',
      debtorId: '1084920184',
      guaranteedAmount: '45000',
      currency: 'SAR',
      agreementDate: '2025-01-10',
      expiryDate: '2025-12-31',
      guaranteeType: 'كفالة حضورية وغرم وأداء مطلقة',
      notes: 'يلتزم الكفيل بحضور المدين وسداد المبلغ كاملاً في حال التعثر أو الامتناع عن السداد.'
    });
  };

  const handleFillDemoWaiver = () => {
    setWaiverData({
      clientName: 'شركة المسار اللوجستي المحدودة',
      idNumber: '1010928374',
      phone: '0531234567',
      waiverNo: 'WV-2025-102',
      originalAmount: '50000',
      settledAmount: '40000',
      waivedAmount: '10000',
      currency: 'SAR',
      settlementDate: '2025-09-15',
      conditions: 'تم استلام المبلغ المسوى وتسوية المديونية بالكامل وإسقاط كافة الدعاوى في منصة ناجز براءة ذمة نهائية.',
      iban: 'SA90 8000 0003 4567 8901 2345'
    });
  };

  const handleFillDemoCallLog = () => {
    setCallLogData({
      clientName: 'سلطان خالد الدوسري',
      idNumber: '1092837461',
      phone: '0567891234',
      dueAmount: '8000',
      overdueDays: '15',
      nextCallDate: '2025-09-20',
      expectedOutcome: 'وعد مؤكد بالسداد وإرسال صورة الإشعار البنكي عبر الواتساب',
      agentScript: 'التأكيد باحترافية على موعد السداد، وشرح خيارات التحويل السريع عبر الآيبان.',
      notes: 'العميل تجاوب بشكل ممتاز، وأفاد بتوفر السيولة خلال يومين.'
    });
  };

  // Remaining calculation for Claim
  const calculatedRemaining = useMemo(() => {
    const total = parseFloat(claimData.totalAmount) || 0;
    const paid = parseFloat(claimData.paidAmount) || 0;
    return Math.max(0, total - paid);
  }, [claimData.totalAmount, claimData.paidAmount]);

  // Generate Structured Markdown Content for each Template
  const generatedData = useMemo(() => {
    if (activeTemplate === 'claim') {
      const remaining = calculatedRemaining;
      const title = `مطالبة مالية - ${claimData.clientName || 'عميل'} - هوية: ${claimData.idNumber || 'غير محدد'} - متبقي: ${remaining} ${claimData.currency}`;
      const content = `# 📑 نموذج مطالبة مالية وتحصيل مديونية
**رقم المطالبة / المعاملة:** ${claimData.referenceNo || 'غير محدد'}  
**تاريخ الاستحقاق (آخر مهلة):** ${claimData.dueDate || 'محدد بالعقد'}  
**حالة المطالبة:** مديونية قائمة ومستحقة السداد  

---

### 👤 بيانات المدين / العميل
- **الاسم الكامل:** ${claimData.clientName || 'غير محدد'}
- **رقم الهوية الوطنية / الإقامة / السجل:** ${claimData.idNumber || 'غير محدد'}
- **رقم الجوال / هاتف التواصل:** ${claimData.phone || 'غير محدد'}

---

### 💰 المبالغ المالية المستحقة
| البيان | القيمة | العملة |
|---|---|---|
| إجمالي المديونية | ${claimData.totalAmount || '0.00'} | ${claimData.currency} |
| المبلغ المسدد حتى تاريخه | ${claimData.paidAmount || '0.00'} | ${claimData.currency} |
| **المبلغ المتبقي الواجب سداده** | **${remaining.toLocaleString()}** | **${claimData.currency}** |

---

### 📋 تفاصيل المديونية وسبب المطالبة
${claimData.debtReason || 'مستحقات والتزامات مالية متأخرة واجبة السداد.'}

---

### 🏦 بيانات الحساب البنكي للسداد
- **اسم المستفيد / الجهة الدائنة:** ${claimData.creditorName}
- **اسم البنك:** ${claimData.bankName}
- **رقم الآيبان (IBAN):** \`${claimData.iban || 'يطلب عند الاتصال'}\`

---

### 🤖 توجيهات المساعد الذكي في المكالمة / المحادثة
- ${claimData.notes}
- تذكير العميل بآخر مهلة للسداد (${claimData.dueDate || 'في أقرب فرصة'}) تجنباً لأي إجراءات نظامية.
- إمكانية تزويده برقم الآيبان فور طلب السداد.`;

      return { title, content, category: 'debt_claim' };
    }

    if (activeTemplate === 'warning') {
      const title = `إنذار بالسداد ومهلة نهائية - ${warningData.clientName || 'المنذر إليه'} - هوية: ${warningData.idNumber || 'غير محدد'} - مبلغ: ${warningData.claimAmount} ${warningData.currency}`;
      const content = `# ⚠️ إشعار وإنذار رسمي أخير بالسداد (قبل التصعيد النظامي)
**رقم القضية / السند:** ${warningData.caseNo || 'NAJIZ-REF'}  
**تاريخ آخر مهلة نهائية:** **${warningData.finalDeadline || 'غير محدد'}**  
**درجة الإشعار:** عاجل وهام جداً - إنذار قانوني أخير  

---

### 👤 بيانات المنذر إليه
- **اسم المنذر إليه:** ${warningData.clientName || 'غير محدد'}
- **رقم الهوية الوطنية / السجل التجاري:** ${warningData.idNumber || 'غير محدد'}
- **رقم الجوال:** ${warningData.phone || 'غير محدد'}

---

### ⚖️ المطالبة والمهلة الزمنية
- **المبلغ المطالب به فوراً:** **${warningData.claimAmount || '0.00'} ${warningData.currency}**
- **المهلة الممنوحة للسداد:** حتى تاريخ **${warningData.finalDeadline || 'فوري'}** كحد أقصى.
- **الجهة القضائية المختصة:** ${warningData.courtName}

---

### 🛑 التبعات النظامية في حال عدم السداد قبل انتهاء المهلة
في حال انقضاء المهلة المحددة دون سداد المبلغ أو التجاوب، سيتم السير فوراً في الإجراءات التالية:
1. ${warningData.legalAction}
2. تسجيل التعثر الائتماني في الشركة السعودية للمعلومات الائتمانية (سمة).
3. تحميل المنذر إليه كافة أتعاب المحاماة والرسوم القضائية الناتجة عن المماطلة.

---

### 📞 بيانات التواصل والمتابعة
- **المسؤول المالي والقانوني:** ${warningData.officerName}
- **رقم الهاتف المباشر:** ${warningData.officerPhone || warningData.phone}
- **رقم الآيبان للسداد الفوري:** \`${warningData.iban || 'يطلب من الإدارة المالية'}\``;

      return { title, content, category: 'legal_notice' };
    }

    if (activeTemplate === 'installments') {
      const title = `جدولة مديونية وأقساط - ${installmentData.clientName || 'العميل'} - هوية: ${installmentData.idNumber} - أقساط: ${installmentData.monthsCount} شهر`;
      const content = `# 📅 اتفاقية وخطة جدولة مديونية وأقساط شهرية
**رقم اتفاقية الجدولة:** ${installmentData.agreementNo || 'SCH-2025'}  
**تاريخ القسط الأول:** ${installmentData.firstDueDate || 'غير محدد'}  
**تاريخ القسط الأخير (انتهاء الجدولة):** ${installmentData.finalDueDate || 'غير محدد'}  

---

### 👤 بيانات الطرف المدين (المستفيد من الجدولة)
- **الاسم:** ${installmentData.clientName || 'غير محدد'}
- **رقم الهوية الوطنية / الإقامة:** ${installmentData.idNumber || 'غير محدد'}
- **رقم الجوال:** ${installmentData.phone || 'غير محدد'}

---

### 📊 تفاصيل خطة الأقساط والمبالغ
- **إجمالي المديونية المستحقة:** **${installmentData.totalDebt || '0.00'} ريال**
- **الدفعة الأولى المقدمة:** ${installmentData.downPayment || '0.00'} ريال
- **عدد الأقساط الشهرية:** ${installmentData.monthsCount} أقساط
- **قيمة القسط الشهري الواحد:** **${installmentData.monthlyAmount || '0.00'} ريال**

---

### ⚖️ شروط الالتزام بالجدولة
1. يلتزم المدين بسداد كل قسط شهري في موعد استحقاقه المحدد.
2. ${installmentData.defaultCondition}
3. لا تسقط المديونية إلا بصدور براءة ذمة نهائية بعد سداد كامل الأقساط.

---

### 🏦 الحساب المعتمد لسداد الأقساط
- **اسم البنك:** ${installmentData.bankName}
- **رقم الآيبان (IBAN):** \`${installmentData.iban || 'يتم تزويد العميل به'}\``;

      return { title, content, category: 'installment_plan' };
    }

    if (activeTemplate === 'settlement') {
      const title = `عرض تسوية وخصم مالي - ${settlementData.clientName || 'العميل'} - صافي التسوية: ${settlementData.finalSettlementAmount || '0'} ريال`;
      const content = `# 🤝 اتفاقية تسوية مالية وإعفاء جزئي مشروط
**رقم التسوية:** ${settlementData.settlementNo || 'SETTLE-2025'}  
**صلاحية العرض حتى تاريخ:** **${settlementData.validUntil || 'غير محدد'}**  

---

### 👤 بيانات العميل / المدين
- **الاسم:** ${settlementData.clientName || 'غير محدد'}
- **رقم الهوية / السجل:** ${settlementData.idNumber || 'غير محدد'}
- **رقم التواصل:** ${settlementData.phone || 'غير محدد'}

---

### 💰 الحسبة المالية وعرض الخصم المعتمد
- **إجمالي المديونية الأصلية:** ${settlementData.originalDebt || '0.00'} ريال
- **نسبة الخصم الاستثنائي:** ${settlementData.discountRate}% (بقيمة ${settlementData.discountAmount || '0.00'} ريال)
- **المبلغ الصافي المطلوب سداده لإغلاق الملف:** **${settlementData.finalSettlementAmount || '0.00'} ريال سعودي**

---

### 📜 الشروط والأحكام
${settlementData.terms}
- **رقم الحساب / الآيبان للسداد:** \`${settlementData.iban || 'معتمد في النظام'}\``;

      return { title, content, category: 'settlement' };
    }

    if (activeTemplate === 'promissory') {
      const title = `إقرار دين وسند لأمر - ${promissoryData.debtorName || 'المدين'} - هوية: ${promissoryData.debtorId} - مبلغ: ${promissoryData.amount} ريال`;
      const content = `# 📜 سند لأمر وإقرار بدين واجب الوفاء
**رقم السند الإلكتروني:** ${promissoryData.electronicSanadNo || 'NAFEZ-REF'}  
**تاريخ الاستحقاق:** **${promissoryData.dueDate || 'واجب الوفاء لدى الاطلاع'}**  
**مكان الوفاء:** ${promissoryData.placeOfPayment}  

---

### 👤 بيانات المدين (المحرر / المقر بالدين)
- **الاسم الكامل:** ${promissoryData.debtorName || 'غير محدد'}
- **رقم الهوية الوطنية / السجل:** ${promissoryData.debtorId || 'غير محدد'}
- **رقم الجوال:** ${promissoryData.debtorPhone || 'غير محدد'}
- **العنوان الوطني:** ${promissoryData.debtorAddress || 'غير محدد'}

---

### 🏢 بيانات الدائن (المستفيد)
- **الاسم:** ${promissoryData.creditorName || 'مؤسسة التحصيل والخدمات'}
- **رقم الهوية / السجل:** ${promissoryData.creditorId || 'سجل معتمد'}

---

### 💵 المبلغ المقر به
أتعهد أنا الموقع أعلاه بأن أدفع بموجب هذا السند لأمر المستفيد المذكور المبلغ الآتي:
- **المبلغ بالأرقام:** **${promissoryData.amount || '0.00'} ريال سعودي**
- **المبلغ كتابة (تفقيطاً):** ${promissoryData.amountInWords || 'موضح بالأرقام أعلاه'}

---

### ⚖️ الشروط النظامية
${promissoryData.conditions}`;

      return { title, content, category: 'promissory_note' };
    }

    if (activeTemplate === 'guarantor') {
      const title = `كفالة حضورية وغرم وأداء - الكفيل: ${guarantorData.guarantorName || 'الكفيل'} - المكفول: ${guarantorData.debtorName || 'المدين'} - مبلغ: ${guarantorData.guaranteedAmount} ريال`;
      const content = `# 🛡️ عقد إقرار وكفالة حضورية وغرم وأداء
**نوع الكفالة:** ${guarantorData.guaranteeType}  
**تاريخ عقد الكفالة:** ${guarantorData.agreementDate || 'غير محدد'}  
**تاريخ الانتهاء والالتزام:** ${guarantorData.expiryDate || 'تستمر حتى سداد كامل الدين'}  

---

### 👤 بيانات الكفيل الغارم
- **الاسم الكامل:** ${guarantorData.guarantorName || 'غير محدد'}
- **رقم الهوية الوطنية / الإقامة:** ${guarantorData.guarantorId || 'غير محدد'}
- **رقم الجوال:** ${guarantorData.guarantorPhone || 'غير محدد'}

---

### 👤 بيانات المكفول (أصيل الدين)
- **اسم المدين الأصلي:** ${guarantorData.debtorName || 'غير محدد'}
- **رقم الهوية / السجل:** ${guarantorData.debtorId || 'غير محدد'}

---

### 💰 المبلغ المكفول
- **قيمة التضامن والكفالة:** **${guarantorData.guaranteedAmount || '0.00'} ${guarantorData.currency}**

---

### 📜 التزامات الكفيل والنصوص النظامية
${guarantorData.notes}`;

      return { title, content, category: 'guarantor_agreement' };
    }

    if (activeTemplate === 'waiver') {
      const title = `إبراء ذمة وتنازل - ${waiverData.clientName || 'العميل'} - هوية: ${waiverData.idNumber} - مبلغ متنازل عنه: ${waiverData.waivedAmount} ريال`;
      const content = `# 📑 اتفاقية تنازل وتسوية وإبراء ذمة مشروط
**رقم اتفاقية التنازل:** ${waiverData.waiverNo || 'WV-2025'}  
**تاريخ السداد والتنازل:** ${waiverData.settlementDate || 'فوري'}  

---

### 👤 بيانات المستفيد (المبرأ)
- **الاسم الكامل:** ${waiverData.clientName || 'غير محدد'}
- **رقم الهوية / السجل:** ${waiverData.idNumber || 'غير محدد'}
- **رقم التواصل:** ${waiverData.phone || 'غير محدد'}

---

### 💵 المبالغ المشمولة بالتسوية والتنازل
- **إجمالي المديونية السابقة:** ${waiverData.originalAmount || '0.00'} ${waiverData.currency}
- **المبلغ المسدد فعلياً:** **${waiverData.settledAmount || '0.00'} ${waiverData.currency}**
- **المبلغ المتنازل عنه (المعفى):** **${waiverData.waivedAmount || '0.00'} ${waiverData.currency}**

---

### ⚖️ الشروط وإغلاق الملف
${waiverData.conditions}
- **رقم الآيبان:** \`${waiverData.iban || 'معتمد'}\``;

      return { title, content, category: 'waiver_discharge' };
    }

    // Call Log
    const title = `سجل وسيناريو متابعة هاتفية - ${callLogData.clientName || 'العميل'} - هوية: ${callLogData.idNumber} - متبقي: ${callLogData.dueAmount} ريال`;
    const content = `# 📞 سجل وسيناريو متابعة تحصيلية هاتفية
**تاريخ المتابعة القادمة:** ${callLogData.nextCallDate || 'محدد بالجدول'}  
**أيام التأخير عن السداد:** ${callLogData.overdueDays} يوم  
**النتيجة المتوقعة للمكالمة:** ${callLogData.expectedOutcome}  

---

### 👤 بيانات المدين والمبلغ المستحق
- **اسم العميل:** ${callLogData.clientName || 'غير محدد'}
- **رقم الهوية:** ${callLogData.idNumber || 'غير محدد'}
- **رقم الجوال:** ${callLogData.phone || 'غير محدد'}
- **المبلغ المستحق سداده:** **${callLogData.dueAmount || '0.00'} ريال**

---

### 🎙️ النص والسيناريو المعتمد للمساعد الذكي
- ${callLogData.agentScript}
- ${callLogData.notes || 'توثيق كل الوعود والالتزامات بدقة في النظام.'}`;

    return { title, content, category: 'call_script' };
  }, [activeTemplate, claimData, calculatedRemaining, warningData, installmentData, settlementData, promissoryData, guarantorData, waiverData, callLogData]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveAsKnowledge({
        title: generatedData.title,
        content: generatedData.content,
        category: generatedData.category
      });
      onClose();
    } catch (e) {
      console.error(e);
    } finally {
      setIsSaving(false);
    }
  };

  const handleInsert = () => {
    onInsertIntoEditor(generatedData.title, generatedData.content);
    onClose();
  };

  const modalContent = (
    <div 
      className={`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full ${inline ? 'shadow-md border-emerald-500/30' : 'max-w-4xl max-h-[92vh] shadow-2xl flex flex-col'} overflow-hidden ${isRtl ? 'rtl' : 'ltr'}`}
    >
      {/* Modal Header (Full header when modal, compact inline header when inline) */}
      {!inline ? (
        <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/80 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white flex items-center gap-2">
              <span>{isRtl ? 'قوالب ونماذج إدخال المعرفة التفاعلية' : 'Interactive Knowledge Templates'}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                {isRtl ? 'تحصيل ومطالبات' : 'Collections'}
              </span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {isRtl ? 'عبئ بيانات الهوية، المبالغ، أرقام التواصل، والمهل وأضفها مباشرة كمعرفة للمساعد الذكي' : 'Fill IDs, amounts, phones, deadlines and save directly to knowledge'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* View Mode Toggle */}
            <div className="flex bg-zinc-200/60 dark:bg-zinc-800 p-0.5 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode('form')}
                className={`px-3 py-1.5 rounded-lg transition-all ${viewMode === 'form' ? 'bg-white dark:bg-zinc-700 text-emerald-600 dark:text-white shadow-xs' : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'}`}
              >
                <span>{isRtl ? 'الفورم' : 'Form'}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`px-3 py-1.5 rounded-lg transition-all ${viewMode === 'preview' ? 'bg-white dark:bg-zinc-700 text-emerald-600 dark:text-white shadow-xs' : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'}`}
              >
                <span>{isRtl ? 'معاينة المعرفة' : 'Preview'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all"
            >
              <i className="fa-solid fa-xmark text-base"></i>
            </button>
          </div>
        </div>
      ) : (
        <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3 bg-zinc-50/80 dark:bg-zinc-900/60 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-xs font-black text-zinc-800 dark:text-zinc-200">
              {activeTemplate === 'claim' && (isRtl ? 'تعبئة: مطالبة مالية ومديونية' : 'Filling: Financial Claim')}
              {activeTemplate === 'warning' && (isRtl ? 'تعبئة: إنذار سداد ومهلة' : 'Filling: Payment Warning')}
              {activeTemplate === 'installments' && (isRtl ? 'تعبئة: جدولة مديونية وأقساط' : 'Filling: Installments Plan')}
              {activeTemplate === 'settlement' && (isRtl ? 'تعبئة: تسوية وخصم مالي' : 'Filling: Settlement')}
              {activeTemplate === 'promissory' && (isRtl ? 'تعبئة: إقرار دين وسند لأمر' : 'Filling: Promissory Note')}
              {activeTemplate === 'guarantor' && (isRtl ? 'تعبئة: كفالة حضورية وغرم' : 'Filling: Guarantor')}
              {activeTemplate === 'waiver' && (isRtl ? 'تعبئة: إبراء ذمة وتنازل' : 'Filling: Waiver & Release')}
              {activeTemplate === 'call_log' && (isRtl ? 'تعبئة: سجل وتوجيهات مكالمة' : 'Filling: Call Script Log')}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* View Mode Toggle */}
            <div className="flex bg-zinc-200/60 dark:bg-zinc-800 p-0.5 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode('form')}
                className={`px-3 py-1 rounded-lg transition-all text-[11px] ${viewMode === 'form' ? 'bg-white dark:bg-zinc-700 text-emerald-600 dark:text-white shadow-xs' : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'}`}
              >
                <span>{isRtl ? 'الفورم' : 'Form'}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`px-3 py-1 rounded-lg transition-all text-[11px] ${viewMode === 'preview' ? 'bg-white dark:bg-zinc-700 text-emerald-600 dark:text-white shadow-xs' : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'}`}
              >
                <span>{isRtl ? 'معاينة المعرفة' : 'Preview'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-all text-xs"
              title={isRtl ? 'إغلاق القالب' : 'Close Template'}
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>
      )}

      {/* Template Tabs Row (Rendered ONLY in popup modal mode, omitted in inline mode) */}
      {!inline && (
        <div className="px-4 sm:px-5 py-2.5 bg-zinc-100/70 dark:bg-zinc-950/40 border-b border-zinc-200/60 dark:border-zinc-800 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setActiveTemplate('claim')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${activeTemplate === 'claim' ? 'bg-emerald-500 text-white shadow-sm' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60'}`}
          >
            <span>{isRtl ? 'مطالبة مالية ومديونية' : 'Financial Claim'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTemplate('warning')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${activeTemplate === 'warning' ? 'bg-amber-500 text-white shadow-sm' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60'}`}
          >
            <span>{isRtl ? 'إنذار سداد ومهلة' : 'Payment Warning'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTemplate('installments')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${activeTemplate === 'installments' ? 'bg-blue-500 text-white shadow-sm' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60'}`}
          >
            <span>{isRtl ? 'جدولة مديونية وأقساط' : 'Installments Plan'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTemplate('settlement')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${activeTemplate === 'settlement' ? 'bg-indigo-500 text-white shadow-sm' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60'}`}
          >
            <span>{isRtl ? 'تسوية وخصم مالي' : 'Settlement'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTemplate('promissory')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${activeTemplate === 'promissory' ? 'bg-purple-500 text-white shadow-sm' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60'}`}
          >
            <span>{isRtl ? 'إقرار دين وسند لأمر' : 'Promissory Note'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTemplate('guarantor')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${activeTemplate === 'guarantor' ? 'bg-rose-500 text-white shadow-sm' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60'}`}
          >
            <span>{isRtl ? 'كفالة حضورية وغرم' : 'Guarantor'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTemplate('waiver')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${activeTemplate === 'waiver' ? 'bg-teal-500 text-white shadow-sm' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60'}`}
          >
            <span>{isRtl ? 'إبراء ذمة وتنازل' : 'Waiver & Release'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTemplate('call_log')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 shrink-0 ${activeTemplate === 'call_log' ? 'bg-cyan-500 text-white shadow-sm' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60'}`}
          >
            <span>{isRtl ? 'سجل وسيناريو متابعة' : 'Call Script Log'}</span>
          </button>
        </div>
      )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 custom-scrollbar">
          {viewMode === 'preview' ? (
            /* Preview View */
            <div className="space-y-4">
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 rounded-xl flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
                <span>{isRtl ? 'معاينة المستند الذي سيتم تزويد الذكاء الاصطناعي والمكالمة به فور الحفظ:' : 'Preview of knowledge document provided to AI and call upon saving:'}</span>
                <span className="font-mono text-[11px] font-bold bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded">
                  {generatedData.category}
                </span>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-950 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 font-mono text-xs leading-relaxed whitespace-pre-wrap select-text text-zinc-800 dark:text-zinc-200 shadow-inner">
                {generatedData.content}
              </div>
            </div>
          ) : (
            /* Form View */
            <div className="space-y-5">
              {/* Quick Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-zinc-50 dark:bg-zinc-950/60 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
                  <span>{isRtl ? 'تعبئة الحقول المخصصة للقالب:' : 'Fill in template fields:'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (activeTemplate === 'claim') handleFillDemoClaim();
                    if (activeTemplate === 'warning') handleFillDemoWarning();
                    if (activeTemplate === 'installments') handleFillDemoInstallment();
                    if (activeTemplate === 'settlement') handleFillDemoSettlement();
                    if (activeTemplate === 'promissory') handleFillDemoPromissory();
                    if (activeTemplate === 'guarantor') handleFillDemoGuarantor();
                    if (activeTemplate === 'waiver') handleFillDemoWaiver();
                    if (activeTemplate === 'call_log') handleFillDemoCallLog();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold transition-all active:scale-95"
                >
                  <span>{isRtl ? 'تعبئة بيانات نموذجية تجريبية' : 'Fill Demo Data'}</span>
                </button>
              </div>

              {/* TEMPLATE 1: المطالبة المالية */}
              {activeTemplate === 'claim' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'اسم العميل / المدين *' : 'Client / Debtor Name *'}
                      </label>
                      <input
                        type="text"
                        value={claimData.clientName}
                        onChange={(e) => setClaimData(p => ({ ...p, clientName: e.target.value }))}
                        placeholder={isRtl ? 'مثلاً: عبدالله محمد الغامدي' : 'e.g. John Doe'}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الهوية / الإقامة / السجل *' : 'National ID / Iqama / CR *'}
                      </label>
                      <input
                        type="text"
                        value={claimData.idNumber}
                        onChange={(e) => setClaimData(p => ({ ...p, idNumber: e.target.value }))}
                        placeholder={isRtl ? 'مثلاً: 1084920184 أو 700...' : '10-digit ID'}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الجوال / الهاتف *' : 'Phone / Mobile *'}
                      </label>
                      <input
                        type="text"
                        value={claimData.phone}
                        onChange={(e) => setClaimData(p => ({ ...p, phone: e.target.value }))}
                        placeholder="05XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الفاتورة / العقد المرجعي' : 'Invoice / Contract No.'}
                      </label>
                      <input
                        type="text"
                        value={claimData.referenceNo}
                        onChange={(e) => setClaimData(p => ({ ...p, referenceNo: e.target.value }))}
                        placeholder="INV-2025-001"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'إجمالي مبلغ المديونية *' : 'Total Debt Amount *'}
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          value={claimData.totalAmount}
                          onChange={(e) => setClaimData(p => ({ ...p, totalAmount: e.target.value }))}
                          placeholder="0.00"
                          className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                        />
                        <span className="absolute left-3 top-2.5 text-zinc-400 text-xs font-bold">
                          {claimData.currency}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'المبلغ المسدد حتى الآن' : 'Paid Amount So Far'}
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          value={claimData.paidAmount}
                          onChange={(e) => setClaimData(p => ({ ...p, paidAmount: e.target.value }))}
                          placeholder="0.00"
                          className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                        />
                        <span className="absolute left-3 top-2.5 text-zinc-400 text-xs font-bold">
                          {claimData.currency}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-1.5">
                        {isRtl ? 'المبلغ المتبقي المستحق (محسوب)' : 'Remaining Balance (Calculated)'}
                      </label>
                      <div className="w-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl px-3.5 py-2.5 text-xs font-black text-emerald-700 dark:text-emerald-300 font-mono flex items-center justify-between">
                        <span>{calculatedRemaining.toLocaleString()}</span>
                        <span>{claimData.currency}</span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'تاريخ آخر مهلة / موعد السداد *' : 'Due Date / Deadline *'}
                      </label>
                      <input
                        type="date"
                        value={claimData.dueDate}
                        onChange={(e) => setClaimData(p => ({ ...p, dueDate: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'البنك ورقم الآيبان للسداد' : 'Bank Name & IBAN'}
                      </label>
                      <input
                        type="text"
                        value={claimData.iban}
                        onChange={(e) => setClaimData(p => ({ ...p, iban: e.target.value }))}
                        placeholder="SA44..."
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                      {isRtl ? 'تفاصيل وسبب المطالبة' : 'Debt Reason & Details'}
                    </label>
                    <textarea
                      value={claimData.debtReason}
                      onChange={(e) => setClaimData(p => ({ ...p, debtReason: e.target.value }))}
                      placeholder={isRtl ? 'مثلاً: مستحقات توريد وتركيب أنظمة تقنية وشبكات وفق العقد المبرم' : 'Details of services or products...'}
                      rows={2}
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                      {isRtl ? 'توجيهات المساعد الذكي في المكالمة' : 'AI Call Guidance'}
                    </label>
                    <input
                      type="text"
                      value={claimData.notes}
                      onChange={(e) => setClaimData(p => ({ ...p, notes: e.target.value }))}
                      placeholder={isRtl ? 'مثلاً: التعامل باحترام مع التأكيد على السداد قبل انتهاء المهلة' : 'Call instructions...'}
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              )}

              {/* TEMPLATE 2: إنذار سداد */}
              {activeTemplate === 'warning' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'اسم المنذر إليه *' : 'Debtor Name *'}
                      </label>
                      <input
                        type="text"
                        value={warningData.clientName}
                        onChange={(e) => setWarningData(p => ({ ...p, clientName: e.target.value }))}
                        placeholder={isRtl ? 'اسم الشخص أو المنشأة' : 'Name'}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الهوية / السجل التجاري *' : 'ID / CR *'}
                      </label>
                      <input
                        type="text"
                        value={warningData.idNumber}
                        onChange={(e) => setWarningData(p => ({ ...p, idNumber: e.target.value }))}
                        placeholder="10XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الجوال *' : 'Phone *'}
                      </label>
                      <input
                        type="text"
                        value={warningData.phone}
                        onChange={(e) => setWarningData(p => ({ ...p, phone: e.target.value }))}
                        placeholder="05XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم السند / القضية التنفيذية' : 'Case / Sanad No.'}
                      </label>
                      <input
                        type="text"
                        value={warningData.caseNo}
                        onChange={(e) => setWarningData(p => ({ ...p, caseNo: e.target.value }))}
                        placeholder="EXE-NAJIZ-..."
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'المبلغ المطالب به فوراً *' : 'Urgent Claim Amount *'}
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          value={warningData.claimAmount}
                          onChange={(e) => setWarningData(p => ({ ...p, claimAmount: e.target.value }))}
                          placeholder="0.00"
                          className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                        />
                        <span className="absolute left-3 top-2.5 text-zinc-400 text-xs font-bold">
                          {warningData.currency}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'آخر مهلة نهائية غير قابلة للتمديد *' : 'Final Deadline *'}
                      </label>
                      <input
                        type="date"
                        value={warningData.finalDeadline}
                        onChange={(e) => setWarningData(p => ({ ...p, finalDeadline: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'الإجراءات النظامية عند عدم السداد' : 'Legal Actions on Default'}
                      </label>
                      <input
                        type="text"
                        value={warningData.legalAction}
                        onChange={(e) => setWarningData(p => ({ ...p, legalAction: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الآيبان للتحويل الفوري' : 'IBAN for Instant Transfer'}
                      </label>
                      <input
                        type="text"
                        value={warningData.iban}
                        onChange={(e) => setWarningData(p => ({ ...p, iban: e.target.value }))}
                        placeholder="SA..."
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TEMPLATE 3: جدولة مديونية وأقساط */}
              {activeTemplate === 'installments' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'اسم العميل *' : 'Client Name *'}
                      </label>
                      <input
                        type="text"
                        value={installmentData.clientName}
                        onChange={(e) => setInstallmentData(p => ({ ...p, clientName: e.target.value }))}
                        placeholder="اسم العميل"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الهوية *' : 'ID Number *'}
                      </label>
                      <input
                        type="text"
                        value={installmentData.idNumber}
                        onChange={(e) => setInstallmentData(p => ({ ...p, idNumber: e.target.value }))}
                        placeholder="10XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الجوال *' : 'Mobile *'}
                      </label>
                      <input
                        type="text"
                        value={installmentData.phone}
                        onChange={(e) => setInstallmentData(p => ({ ...p, phone: e.target.value }))}
                        placeholder="05XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'إجمالي المديونية *' : 'Total Debt *'}
                      </label>
                      <input
                        type="number"
                        value={installmentData.totalDebt}
                        onChange={(e) => setInstallmentData(p => ({ ...p, totalDebt: e.target.value }))}
                        placeholder="60000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'الدفعة الأولى المقدمة' : 'Down Payment'}
                      </label>
                      <input
                        type="number"
                        value={installmentData.downPayment}
                        onChange={(e) => setInstallmentData(p => ({ ...p, downPayment: e.target.value }))}
                        placeholder="10000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'عدد الأقساط الشهرية' : 'Months Count'}
                      </label>
                      <input
                        type="number"
                        value={installmentData.monthsCount}
                        onChange={(e) => setInstallmentData(p => ({ ...p, monthsCount: e.target.value }))}
                        placeholder="6"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'قيمة القسط الشهري الواحد *' : 'Monthly Installment *'}
                      </label>
                      <input
                        type="number"
                        value={installmentData.monthlyAmount}
                        onChange={(e) => setInstallmentData(p => ({ ...p, monthlyAmount: e.target.value }))}
                        placeholder="8000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'تاريخ استحقاق أول قسط *' : 'First Due Date *'}
                      </label>
                      <input
                        type="date"
                        value={installmentData.firstDueDate}
                        onChange={(e) => setInstallmentData(p => ({ ...p, firstDueDate: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'تاريخ آخر قسط (انتهاء الخطة)' : 'Final Due Date'}
                      </label>
                      <input
                        type="date"
                        value={installmentData.finalDueDate}
                        onChange={(e) => setInstallmentData(p => ({ ...p, finalDueDate: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TEMPLATE 4: تسوية وخصم */}
              {activeTemplate === 'settlement' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'اسم العميل *' : 'Client Name *'}
                      </label>
                      <input
                        type="text"
                        value={settlementData.clientName}
                        onChange={(e) => setSettlementData(p => ({ ...p, clientName: e.target.value }))}
                        placeholder="اسم العميل"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الهوية / السجل *' : 'ID / CR *'}
                      </label>
                      <input
                        type="text"
                        value={settlementData.idNumber}
                        onChange={(e) => setSettlementData(p => ({ ...p, idNumber: e.target.value }))}
                        placeholder="10XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الجوال *' : 'Phone *'}
                      </label>
                      <input
                        type="text"
                        value={settlementData.phone}
                        onChange={(e) => setSettlementData(p => ({ ...p, phone: e.target.value }))}
                        placeholder="05XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'أصل المديونية قبل الخصم *' : 'Original Debt *'}
                      </label>
                      <input
                        type="number"
                        value={settlementData.originalDebt}
                        onChange={(e) => setSettlementData(p => ({ ...p, originalDebt: e.target.value }))}
                        placeholder="50000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'نسبة الخصم المعتمد (%)' : 'Discount %'}
                      </label>
                      <input
                        type="number"
                        value={settlementData.discountRate}
                        onChange={(e) => {
                          const rate = parseFloat(e.target.value) || 0;
                          const original = parseFloat(settlementData.originalDebt) || 0;
                          const disc = (original * rate) / 100;
                          const finalAmt = Math.max(0, original - disc);
                          setSettlementData(p => ({
                            ...p,
                            discountRate: e.target.value,
                            discountAmount: disc.toString(),
                            finalSettlementAmount: finalAmt.toString()
                          }));
                        }}
                        placeholder="20"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-1.5">
                        {isRtl ? 'صافي التسوية النهائي للسداد *' : 'Final Settlement Amount *'}
                      </label>
                      <input
                        type="number"
                        value={settlementData.finalSettlementAmount}
                        onChange={(e) => setSettlementData(p => ({ ...p, finalSettlementAmount: e.target.value }))}
                        placeholder="40000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'آخر موعد لصلاحية عرض التسوية *' : 'Valid Until *'}
                      </label>
                      <input
                        type="date"
                        value={settlementData.validUntil}
                        onChange={(e) => setSettlementData(p => ({ ...p, validUntil: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الآيبان المعتمد لسداد التسوية' : 'Settlement IBAN'}
                      </label>
                      <input
                        type="text"
                        value={settlementData.iban}
                        onChange={(e) => setSettlementData(p => ({ ...p, iban: e.target.value }))}
                        placeholder="SA..."
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TEMPLATE 5: إقرار دين وسند لأمر */}
              {activeTemplate === 'promissory' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'اسم المدين المقر بالدين *' : 'Debtor Name *'}
                      </label>
                      <input
                        type="text"
                        value={promissoryData.debtorName}
                        onChange={(e) => setPromissoryData(p => ({ ...p, debtorName: e.target.value }))}
                        placeholder="اسم المدين"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم هوية المدين *' : 'Debtor ID *'}
                      </label>
                      <input
                        type="text"
                        value={promissoryData.debtorId}
                        onChange={(e) => setPromissoryData(p => ({ ...p, debtorId: e.target.value }))}
                        placeholder="10XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم جوال المدين *' : 'Debtor Mobile *'}
                      </label>
                      <input
                        type="text"
                        value={promissoryData.debtorPhone}
                        onChange={(e) => setPromissoryData(p => ({ ...p, debtorPhone: e.target.value }))}
                        placeholder="05XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'قيمة السند / الدين (رقماً) *' : 'Amount in Numbers *'}
                      </label>
                      <input
                        type="number"
                        value={promissoryData.amount}
                        onChange={(e) => setPromissoryData(p => ({ ...p, amount: e.target.value }))}
                        placeholder="35000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'المبلغ كتابة (تفقيطاً)' : 'Amount in Words'}
                      </label>
                      <input
                        type="text"
                        value={promissoryData.amountInWords}
                        onChange={(e) => setPromissoryData(p => ({ ...p, amountInWords: e.target.value }))}
                        placeholder={isRtl ? 'فقط خمسة وثلاثون ألف ريال سعودي لا غير' : 'Thirty-five thousand SAR only'}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'تاريخ استحقاق السند *' : 'Maturity Date *'}
                      </label>
                      <input
                        type="date"
                        value={promissoryData.dueDate}
                        onChange={(e) => setPromissoryData(p => ({ ...p, dueDate: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم السند في نافذ' : 'Nafez Sanad No.'}
                      </label>
                      <input
                        type="text"
                        value={promissoryData.electronicSanadNo}
                        onChange={(e) => setPromissoryData(p => ({ ...p, electronicSanadNo: e.target.value }))}
                        placeholder="NAFEZ-2025-..."
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'اسم الدائن (المستفيد)' : 'Creditor Name'}
                      </label>
                      <input
                        type="text"
                        value={promissoryData.creditorName}
                        onChange={(e) => setPromissoryData(p => ({ ...p, creditorName: e.target.value }))}
                        placeholder="مؤسسة التحصيل والخدمات"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TEMPLATE 6: كفالة حضورية وغرم وأداء */}
              {activeTemplate === 'guarantor' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-rose-600 dark:text-rose-400 mb-1.5">
                        {isRtl ? 'اسم الكفيل الغارم *' : 'Guarantor Name *'}
                      </label>
                      <input
                        type="text"
                        value={guarantorData.guarantorName}
                        onChange={(e) => setGuarantorData(p => ({ ...p, guarantorName: e.target.value }))}
                        placeholder="اسم الكفيل"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم هوية الكفيل *' : 'Guarantor ID *'}
                      </label>
                      <input
                        type="text"
                        value={guarantorData.guarantorId}
                        onChange={(e) => setGuarantorData(p => ({ ...p, guarantorId: e.target.value }))}
                        placeholder="10XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم جوال الكفيل *' : 'Guarantor Mobile *'}
                      </label>
                      <input
                        type="text"
                        value={guarantorData.guarantorPhone}
                        onChange={(e) => setGuarantorData(p => ({ ...p, guarantorPhone: e.target.value }))}
                        placeholder="05XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'اسم أصيل الدين (المدين المكفول) *' : 'Primary Debtor Name *'}
                      </label>
                      <input
                        type="text"
                        value={guarantorData.debtorName}
                        onChange={(e) => setGuarantorData(p => ({ ...p, debtorName: e.target.value }))}
                        placeholder="اسم المدين الاصلي"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم هوية المدين الأصلي *' : 'Debtor ID *'}
                      </label>
                      <input
                        type="text"
                        value={guarantorData.debtorId}
                        onChange={(e) => setGuarantorData(p => ({ ...p, debtorId: e.target.value }))}
                        placeholder="10XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'المبلغ المكفول بالتضامن *' : 'Guaranteed Amount *'}
                      </label>
                      <input
                        type="number"
                        value={guarantorData.guaranteedAmount}
                        onChange={(e) => setGuarantorData(p => ({ ...p, guaranteedAmount: e.target.value }))}
                        placeholder="45000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'تاريخ الكفالة' : 'Agreement Date'}
                      </label>
                      <input
                        type="date"
                        value={guarantorData.agreementDate}
                        onChange={(e) => setGuarantorData(p => ({ ...p, agreementDate: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'تاريخ انتهاء الكفالة' : 'Expiry Date'}
                      </label>
                      <input
                        type="date"
                        value={guarantorData.expiryDate}
                        onChange={(e) => setGuarantorData(p => ({ ...p, expiryDate: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                      {isRtl ? 'شروط والتزامات الكفيل الغارم' : 'Guarantor Terms & Obligations'}
                    </label>
                    <textarea
                      value={guarantorData.notes}
                      onChange={(e) => setGuarantorData(p => ({ ...p, notes: e.target.value }))}
                      rows={2}
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                </div>
              )}

              {/* TEMPLATE 7: اتفاقية تنازل وإبراء ذمة مشروط */}
              {activeTemplate === 'waiver' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-teal-600 dark:text-teal-400 mb-1.5">
                        {isRtl ? 'اسم العميل / الطرف المعفى *' : 'Debtor Name *'}
                      </label>
                      <input
                        type="text"
                        value={waiverData.clientName}
                        onChange={(e) => setWaiverData(p => ({ ...p, clientName: e.target.value }))}
                        placeholder="اسم العميل"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الهوية / السجل التجاري *' : 'ID / CR *'}
                      </label>
                      <input
                        type="text"
                        value={waiverData.idNumber}
                        onChange={(e) => setWaiverData(p => ({ ...p, idNumber: e.target.value }))}
                        placeholder="10XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الجوال *' : 'Phone *'}
                      </label>
                      <input
                        type="text"
                        value={waiverData.phone}
                        onChange={(e) => setWaiverData(p => ({ ...p, phone: e.target.value }))}
                        placeholder="05XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'إجمالي الدين السابق' : 'Original Debt'}
                      </label>
                      <input
                        type="number"
                        value={waiverData.originalAmount}
                        onChange={(e) => {
                          const orig = parseFloat(e.target.value) || 0;
                          const settled = parseFloat(waiverData.settledAmount) || 0;
                          const waived = Math.max(0, orig - settled);
                          setWaiverData(p => ({ ...p, originalAmount: e.target.value, waivedAmount: waived.toString() }));
                        }}
                        placeholder="50000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'المبلغ المسدد فعلياً *' : 'Paid Settlement Amount *'}
                      </label>
                      <input
                        type="number"
                        value={waiverData.settledAmount}
                        onChange={(e) => {
                          const settled = parseFloat(e.target.value) || 0;
                          const orig = parseFloat(waiverData.originalAmount) || 0;
                          const waived = Math.max(0, orig - settled);
                          setWaiverData(p => ({ ...p, settledAmount: e.target.value, waivedAmount: waived.toString() }));
                        }}
                        placeholder="40000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-teal-600 dark:text-teal-400 mb-1.5">
                        {isRtl ? 'المبلغ المتنازل عنه (معفى) *' : 'Waived Amount (Calculated) *'}
                      </label>
                      <input
                        type="number"
                        value={waiverData.waivedAmount}
                        onChange={(e) => setWaiverData(p => ({ ...p, waivedAmount: e.target.value }))}
                        placeholder="10000"
                        className="w-full bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/60 rounded-xl px-3.5 py-2.5 text-xs text-teal-900 dark:text-teal-300 outline-none focus:ring-2 focus:ring-teal-500 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'تاريخ السداد والتنازل *' : 'Waiver Date *'}
                      </label>
                      <input
                        type="date"
                        value={waiverData.settlementDate}
                        onChange={(e) => setWaiverData(p => ({ ...p, settlementDate: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الآيبان المعتمد' : 'IBAN'}
                      </label>
                      <input
                        type="text"
                        value={waiverData.iban}
                        onChange={(e) => setWaiverData(p => ({ ...p, iban: e.target.value }))}
                        placeholder="SA..."
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                      {isRtl ? 'شروط وإجراءات إغلاق الدعاوى وبراءة الذمة' : 'Conditions & Court Closure Details'}
                    </label>
                    <textarea
                      value={waiverData.conditions}
                      onChange={(e) => setWaiverData(p => ({ ...p, conditions: e.target.value }))}
                      rows={2}
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>
              )}

              {/* TEMPLATE 8: سجل وسيناريو متابعة تحصيلية هاتفية */}
              {activeTemplate === 'call_log' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-cyan-600 dark:text-cyan-400 mb-1.5">
                        {isRtl ? 'اسم العميل / المدين *' : 'Client Name *'}
                      </label>
                      <input
                        type="text"
                        value={callLogData.clientName}
                        onChange={(e) => setCallLogData(p => ({ ...p, clientName: e.target.value }))}
                        placeholder="اسم العميل"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم الهوية / السجل *' : 'ID Number *'}
                      </label>
                      <input
                        type="text"
                        value={callLogData.idNumber}
                        onChange={(e) => setCallLogData(p => ({ ...p, idNumber: e.target.value }))}
                        placeholder="10XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'رقم جوال التواصل *' : 'Phone *'}
                      </label>
                      <input
                        type="text"
                        value={callLogData.phone}
                        onChange={(e) => setCallLogData(p => ({ ...p, phone: e.target.value }))}
                        placeholder="05XXXXXXXX"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'المبلغ المستحق سداده *' : 'Due Amount *'}
                      </label>
                      <input
                        type="number"
                        value={callLogData.dueAmount}
                        onChange={(e) => setCallLogData(p => ({ ...p, dueAmount: e.target.value }))}
                        placeholder="8000"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'عدد أيام التأخير عن السداد' : 'Overdue Days'}
                      </label>
                      <input
                        type="number"
                        value={callLogData.overdueDays}
                        onChange={(e) => setCallLogData(p => ({ ...p, overdueDays: e.target.value }))}
                        placeholder="15"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                        {isRtl ? 'موعد المكالمة / المتابعة القادمة *' : 'Next Call Date *'}
                      </label>
                      <input
                        type="date"
                        value={callLogData.nextCallDate}
                        onChange={(e) => setCallLogData(p => ({ ...p, nextCallDate: e.target.value }))}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                      {isRtl ? 'سيناريو وتوجيهات المساعد الذكي للمكالمة' : 'Agent Script & Directions'}
                    </label>
                    <textarea
                      value={callLogData.agentScript}
                      onChange={(e) => setCallLogData(p => ({ ...p, agentScript: e.target.value }))}
                      rows={2}
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-cyan-500"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:p-5 border-t border-zinc-100 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/80 shrink-0">
          <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2">
            <span>
              {isRtl 
                ? 'سيتم حفظ البيانات في مستودع المعرفة وربطها بالمكالمات الصوتية والمحادثة مباشرة.'
                : 'Data will be saved to knowledge hub and linked to voice calls directly.'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleInsert}
              className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-all flex items-center justify-center gap-2"
              title={isRtl ? 'إدراج النص في محرر المطورين لتعديله يدوياً' : 'Insert into text editor'}
            >
              <span>{isRtl ? 'إدراج في المحرر' : 'Insert to Editor'}</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white text-xs font-black transition-all shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isSaving ? (
                <span>{isRtl ? 'جاري الحفظ...' : 'Saving...'}</span>
              ) : (
                <span>{isRtl ? 'حفظ وتفعيل المعرفة' : 'Save to Knowledge'}</span>
              )}
            </button>
          </div>
        </div>
    </div>
  );

  if (inline) {
    return <div className="animate-fadeIn mt-4">{modalContent}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm animate-fadeIn">
      {modalContent}
    </div>
  );
};

export default KnowledgeTemplatesModal;
