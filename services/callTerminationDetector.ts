/**
 * Call Termination Detector
 * Detects phrases from either the speaker (AI / assistant) or the listener (user)
 * that imply or explicitly request closing/ending the call and turning off the camera.
 */

export interface CallEndMatchResult {
  matched: boolean;
  phrase?: string;
  source?: 'user' | 'assistant' | 'unknown';
}

/**
 * Normalizes Arabic text for flexible phonetic and orthographic matching
 */
export function normalizeArabicSpeech(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Remove tashkeel/diacritics
    .replace(/\u0640/g, '') // Remove tatweel (ـ)
    .replace(/[إأآٱ]/g, 'ا') // Normalize Alef variations to ا
    .replace(/ة/g, 'ه') // Normalize Taa Marbuta to ه
    .replace(/ى/g, 'ي') // Normalize Alif Maqsura to ي
    .replace(/[^\w\s\u0600-\u06FF]/g, ' ') // Strip punctuation/special symbols
    .replace(/\s+/g, ' ') // Collapse multiple spaces
    .trim();
}

// Negation prefixes that indicate the speaker or user does NOT want to end the call
const NEGATION_PATTERNS = [
  /لا\s+(تقفل|تسكر|تنهي|تغلق|تطفي|تصك|تقطع)/,
  /لات(قفل|سكر|تنهي|غلق|طفي|صك)/,
  /ما\s+(تقفل|تسكر|تنهي|تغلق|ودنا\s+نقفل|نبغى\s+نقفل|ابغى\s+اقفل)/,
  /مو\s+(مع\s+السلامه|وقت\s+اقفال|انهاء)/,
  /\b(don't|do\s+not|never)\s+(hang\s+up|end|close|disconnect|turn\s+off)/i
];

// Arabic termination phrases (checked against normalized text)
const ARABIC_END_PATTERNS: RegExp[] = [
  // Farewells & Departures
  /مع\s+السلامه/,
  /في\s+امان\s+الله/,
  /في\s+حفظ\s+الله/,
  /في\s+وداعه\s+الله/,
  /استودع(ك|كم|تك)\s+الله/,
  /(^|\s)وداعا($|\s)/,
  /الي\s+اللقاء/,
  /نشوفك\s+(على|ع)\s+خير/,
  /اشوفك\s+(على|ع)\s+خير/,
  /نشوفكم\s+(على|ع)\s+خير/,
  /نراك\s+(على|ع)\s+خير/,
  /نلتقي\s+(على|ع)\s+خير/,
  /تصبح\s+على\s+خير/,
  /تصبحون\s+على\s+خير/,
  /فرصه\s+سعيده/,
  /سعدت\s+بالحديث\s+معك/,
  /يلا\s+سلام/,
  
  // Bye / Bay variations (Arabic)
  /(^|\s)(باي|بااي|باي\s*باي|يلا\s*باي|خلاص\s*باي)($|\s)/,

  // Explicit End/Close Call/Line commands
  /(اغلق|قفل|سكر|انهي|انهاء|صك|قطع)\s+(المكالمه|الاتصال|الخط|السماعه)/,
  /(اغلق|قفل|سكر|طفي|اطفي|وقف|انهاء)\s+الكاميرا/,
  
  // "خلاص" / "يلا" combinations with end verbs
  /(خلاص|يلا|ودي|خلنا|نقدر)\s+(نقفل|نسكر|ننهي|نصك|نغلق)/,
  /خلاص\s+(قفل|سكر|انهي|صك|انتهينا|كافي|نكتفي|مع\s+السلامه|باي)/,
  
  // Past tense / Completion
  /(انهيت|قفلت|سكرت|غلقت)\s+(المكالمه|الاتصال|الخط)/,
  /تم\s+انهاء\s+المكالمه/,
  /انتهت\s+المكالمه/,

  // Expressions of satisfaction followed by closure
  /(ما\s*قصرت|يعطيك\s*العافيه|شكرا\s*لك|تسلم|الف\s*شكر)\s+(مع\s+السلامه|في\s+امان\s+الله|باي)/
];

// English termination phrases
const ENGLISH_END_PATTERNS: RegExp[] = [
  /\bgoodbye\b/i,
  /\bgood\s+bye\b/i,
  /\bbye\s+bye\b/i,
  /\bbye[- ]bye\b/i,
  /\bsee\s+you\s+(later\s+)?bye\b/i,
  /\b(take\s+care|have\s+a\s+(good|great)\s+(day|night|one))\s*,?\s*bye\b/i,
  /\b(end|close|finish|disconnect|stop)\s+(the\s+)?call\b/i,
  /\bhang\s*up(\s+the\s+call)?\b/i,
  /\bturn\s+off\s+(the\s+)?camera\b/i,
  /\bshut\s+(down\s+)?(the\s+)?camera\b/i,
  /\bcall\s+(is\s+)?(ended|closed|finished)\b/i,
  /^\s*bye\s*$/i
];

/**
 * Checks whether a given transcript or speech chunk indicates that the call should end.
 * Works symmetrically for both the speaker (assistant) and listener (user).
 */
export function isCallEndingPhrase(
  rawText: string,
  role?: 'user' | 'assistant'
): CallEndMatchResult {
  if (!rawText || typeof rawText !== 'string') {
    return { matched: false };
  }

  const clean = rawText.trim();
  if (clean.length === 0) {
    return { matched: false };
  }

  const normalized = normalizeArabicSpeech(clean);

  // 1. Check if there is an explicit negation preventing call termination
  for (const negPattern of NEGATION_PATTERNS) {
    if (negPattern.test(normalized) || negPattern.test(clean)) {
      return { matched: false };
    }
  }

  // 2. Check Arabic termination patterns
  for (const pattern of ARABIC_END_PATTERNS) {
    const match = normalized.match(pattern);
    if (match) {
      return {
        matched: true,
        phrase: match[0],
        source: role || 'unknown'
      };
    }
  }

  // 3. Check English termination patterns
  for (const pattern of ENGLISH_END_PATTERNS) {
    const match = clean.match(pattern);
    if (match) {
      return {
        matched: true,
        phrase: match[0],
        source: role || 'unknown'
      };
    }
  }

  return { matched: false };
}
