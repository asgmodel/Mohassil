
import { GoogleGenAI, Modality } from "@google/genai";
import { getSystemInstruction } from "../constants";
import { Dialect, Attachment, Language } from "../types";

/**
 * Checks if the prompt contains words that require internet search.
 */
const shouldUseSearch = (prompt: string): boolean => {
  const p = prompt.toLowerCase();
  const searchKeywords = [
    'ابحث', 'البحث', 'جوجل', 'أخبار', 'اخبار', 'طقس', 'سعر', 'سعر اليوم', 'اليوم',
    'search', 'google', 'weather', 'news', 'today', 'current', 'latest'
  ];
  return searchKeywords.some(kw => p.includes(kw));
};

/**
 * Helper function for exponential backoff retry.
 */
const withRetry = async <T>(
  fn: () => Promise<T>,
  retries: number = 3,
  delay: number = 1000,
  lang: Language = 'ar'
): Promise<T> => {
  try {
    if (!navigator.onLine) {
      throw new Error(lang === 'ar' ? 'لا يوجد اتصال بالإنترنت.' : 'No internet connection.');
    }
    return await fn();
  } catch (error: any) {
    const errorMessage = error?.message?.toLowerCase() || '';
    
    // Check if error is a network error or a retryable status code (e.g., 429, 500, 503, 504)
    const isRetryable = 
      errorMessage.includes('429') || 
      errorMessage.includes('500') || 
      errorMessage.includes('503') ||
      errorMessage.includes('504') ||
      errorMessage.includes('fetch') ||
      errorMessage.includes('network') ||
      errorMessage.includes('failed to fetch') ||
      errorMessage.includes('deadline exceeded');

    if (retries > 0 && isRetryable) {
      console.warn(`Retrying API call... Attempts left: ${retries}. Error: ${error.message}`);
      // Wait for the specified delay
      await new Promise(resolve => setTimeout(resolve, delay));
      // Retry with exponential backoff
      return withRetry(fn, retries - 1, delay * 1.5, lang);
    }
    throw error;
  }
};

/**
 * Generates a text response using Gemini 3 Flash model.
 */
export const generateResponse = async (
  prompt: string,
  dialect: Dialect,
  history: { role: string; content: string }[],
  attachments?: Attachment[],
  lang: Language = 'ar',
  apiKey?: string,
  location?: { lat: number; lng: number },
  knowledgeContext?: string,
  urlData?: string
): Promise<string> => {
  let key = apiKey || process.env.API_KEY;
  if (!key) throw new Error(lang === 'ar' ? "مفتاح الربط مفقود" : "API Key missing");

  // Sanitize API Key to prevent header errors (non-ASCII characters)
  key = key.trim().replace(/[^\x00-\x7F]/g, "");

  const ai = new GoogleGenAI({ apiKey: key });

  const systemInstruction = getSystemInstruction(dialect, lang, {
    location,
    knowledgeContext,
    urlData,
    isLiveAudio: false
  });

  const contents = history.map((h) => ({
    role: h.role === "user" ? "user" : "model",
    parts: [{ text: h.content }],
  }));

  const userParts: any[] = [{ text: prompt }];

  if (attachments && attachments.length > 0) {
    attachments.forEach((file) => {
      const isDocument = file.type === "application/pdf" || file.type.startsWith("text/");
      const isOffice = file.type.includes("word") || file.type.includes("officedocument") || file.type.includes("spreadsheet") || file.type.includes("presentation");
      
      if (file.type.startsWith("image/") || file.type.startsWith("audio/") || isDocument || isOffice) {
        userParts.push({
          inlineData: {
            mimeType: file.type,
            data: file.data.split(",")[1] || file.data, // Handle both data URI and raw base64
          },
        });
      }
    });
  }

  contents.push({
    role: "user",
    parts: userParts,
  });

  try {
    const response = await withRetry(async () => {
      const hasKnowledge = Boolean(
        (knowledgeContext && knowledgeContext.trim().length > 0) ||
        (urlData && urlData.trim().length > 0)
      );
      // Strictly disable external search when knowledge is present to prevent breaking the knowledge boundary
      const needSearch = !hasKnowledge && shouldUseSearch(prompt);
      // Low temperature for strict adherence to provided knowledge
      const temperature = hasKnowledge ? 0.15 : 0.65;

      return await ai.models.generateContent({
        model: "gemini-flash-latest",
        contents,
        config: {
          systemInstruction,
          temperature,
          tools: needSearch ? [{ googleSearch: {} }] : undefined,
        },
      });
    }, 3, 1000, lang);

    return response.text || "";
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    if (error?.message?.includes('429')) {
      throw new Error(lang === 'ar' ? "تم تجاوز حد الطلبات. يرجى المحاولة لاحقاً." : "Rate limit exceeded. Please try again later.");
    }
    throw new Error(lang === 'ar' ? "حدث خطأ أثناء التواصل مع المساعد. يرجى التحقق من الاتصال." : "An error occurred while communicating with the assistant. Please check your connection.");
  }
};

/**
 * Generates a streaming text response using Gemini 3 Flash model.
 */
export const generateResponseStream = async (
  prompt: string,
  dialect: Dialect,
  history: { role: string; content: string }[],
  onChunk: (chunk: string) => void,
  attachments?: Attachment[],
  lang: Language = 'ar',
  apiKey?: string,
  location?: { lat: number; lng: number },
  knowledgeContext?: string,
  abortSignal?: AbortSignal,
  urlData?: string
): Promise<string> => {
  let key = apiKey || process.env.API_KEY;
  if (!key) throw new Error(lang === 'ar' ? "مفتاح الربط مفقود" : "API Key missing");

  key = key.trim().replace(/[^\x00-\x7F]/g, "");
  const ai = new GoogleGenAI({ apiKey: key });

  const systemInstruction = getSystemInstruction(dialect, lang, {
    location,
    knowledgeContext,
    urlData,
    isLiveAudio: false
  });

  const contents = history.map((h) => ({
    role: h.role === "user" ? "user" : "model",
    parts: [{ text: h.content }],
  }));

  const userParts: any[] = [{ text: prompt }];
  if (attachments && attachments.length > 0) {
    attachments.forEach((file) => {
      const isDocument = file.type === "application/pdf" || file.type.startsWith("text/");
      const isOffice = file.type.includes("word") || file.type.includes("officedocument") || file.type.includes("spreadsheet") || file.type.includes("presentation");
      
      if (file.type.startsWith("image/") || file.type.startsWith("audio/") || isDocument || isOffice) {
        userParts.push({
          inlineData: {
            mimeType: file.type,
            data: file.data.split(",")[1] || file.data,
          },
        });
      }
    });
  }

  contents.push({
    role: "user",
    parts: userParts,
  });

  let fullText = "";
  try {
    const stream = await withRetry(async () => {
      if (abortSignal?.aborted) throw new Error('Aborted');
      const hasKnowledge = Boolean(
        (knowledgeContext && knowledgeContext.trim().length > 0) ||
        (urlData && urlData.trim().length > 0)
      );
      // Strictly disable external search when knowledge is loaded to preserve knowledge boundary
      const needSearch = !hasKnowledge && shouldUseSearch(prompt);
      // Low temperature for strict adherence to provided knowledge
      const temperature = hasKnowledge ? 0.15 : 0.65;

      return await ai.models.generateContentStream({
        model: "gemini-flash-latest",
        contents,
        config: {
          systemInstruction,
          temperature,
          tools: needSearch ? [{ googleSearch: {} }] : undefined,
        },
      });
    }, 3, 1000, lang);

    for await (const chunk of stream) {
      if (abortSignal?.aborted) break;
      const text = chunk.text || "";
      fullText += text;
      onChunk(text);
    }

    return fullText;
  } catch (error: any) {
    if (error?.message === 'Aborted') return fullText;
    console.error("Gemini Stream Error:", error);
    if (error?.message?.includes('429')) {
      throw new Error(lang === 'ar' ? "تم تجاوز حد الطلبات. يرجى المحاولة لاحقاً." : "Rate limit exceeded. Please try again later.");
    }
    throw new Error(lang === 'ar' ? "حدث خطأ أثناء التواصل مع المساعد. يرجى التحقق من الاتصال." : "An error occurred while communicating with the assistant. Please check your connection.");
  }
};

/**
 * Transforms text input into audio using Gemini 2.5 Flash TTS.
 */
export const generateAudio = async (text: string, voiceName: string = 'Puck', apiKey?: string): Promise<string | undefined> => {
  let key = apiKey || process.env.API_KEY;
  if (!key) return undefined;

  // Sanitize API Key
  key = key.trim().replace(/[^\x00-\x7F]/g, "");

  const ai = new GoogleGenAI({ apiKey: key });
  try {
    const response = await withRetry(async () => {
      return await ai.models.generateContent({
        model: "gemini-3.1-flash-tts-preview",
        contents: [{ parts: [{ text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: (voiceName === 'Aoide' ? 'Aoede' : voiceName) as any },
            },
          },
        },
      });
    }, 2, 500);
    return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  } catch (error) {
    console.error("Gemini TTS Error:", error);
    return undefined;
  }
};
