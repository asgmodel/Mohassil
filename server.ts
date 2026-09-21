
import express from 'express';
import cors from 'cors';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { getSystemInstruction } from './constants';

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));

import { db } from './services/db';
import { KeyService } from './services/keyService';
import { generateAudio } from './services/geminiService';
import { crawlWebsite } from './services/crawler';

// Middleware to check API Key
const authenticateApiKey = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const apiKey = req.header('X-Mohassil-Key') || req.header('X-Lahja-Key');
  if (!apiKey) {
    res.status(401).json({ error: 'Unauthorized: Missing API Key' });
    return;
  }

  const cleanKey = apiKey.trim();

  // 1. Try to verify as a secure token (JWT-like)
  const tokenPayload = KeyService.verifyKey(cleanKey);
  if (tokenPayload) {
    (req as any).apiKey = cleanKey;
    (req as any).keyPlan = tokenPayload.plan;
    (req as any).geminiKey = tokenPayload.geminiKey || process.env.GEMINI_API_KEY || process.env.API_KEY;
    next();
    return;
  }

  // 2. Fallback to legacy random string keys (for existing users)
  const keyRecord = db.getKey(cleanKey);
  if (keyRecord) {
    (req as any).apiKey = cleanKey;
    (req as any).keyPlan = keyRecord.plan;
    (req as any).geminiKey = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
    next();
    return;
  }

  // 3. Raw Gemini Key (AIzaSy)
  if (cleanKey.startsWith('AIzaSy')) {
    (req as any).apiKey = cleanKey;
    (req as any).keyPlan = 'pro';
    (req as any).geminiKey = cleanKey;
    next();
    return;
  }

  // 4. Any Mohassil key or custom token: attach directly without blocking or testing
  (req as any).apiKey = cleanKey;
  (req as any).keyPlan = 'standard';
  (req as any).geminiKey = process.env.GEMINI_API_KEY || process.env.API_KEY || cleanKey;
  next();
};

// --- API Routes ---

// Generate a new API Key
app.post('/api/v1/keys', (req, res) => {
  const { name, plan, gemini_key } = req.body;
  
  // If user provides a Gemini Key, embed it securely in the token
  if (gemini_key) {
    const token = KeyService.generateKey({
      id: Date.now().toString(),
      name: name || 'Custom Key',
      plan: plan || 'pro',
      created: Date.now(),
      geminiKey: gemini_key // Encrypts this into the token
    });
    res.json({ key: token, status: 'active', plan: plan || 'pro', type: 'secure_token' });
    return;
  }

  // Otherwise, create a standard key linked to the server's Gemini Key
  const newKey = db.createKey(name || 'Default App Key', plan || 'free');
  res.json({ key: newKey.key, status: 'active', plan: newKey.plan, type: 'standard' });
});

// Verify API Key / Token (Direct acceptance without test or blocking)
app.post('/api/v1/keys/verify', async (req, res) => {
  const { key } = req.body;
  if (!key) {
    res.status(400).json({ error: 'Key is required' });
    return;
  }

  const cleanKey = key.trim();
  const tokenPayload = KeyService.verifyKey(cleanKey);
  res.json({ valid: true, plan: tokenPayload?.plan || 'active' });
});

// Get Usage Stats
app.get('/api/v1/usage', authenticateApiKey, (req, res) => {
  const apiKey = (req as any).apiKey;
  const stats = db.getUsageStats(apiKey);
  const logs = db.getRecentLogs(apiKey, 20);
  res.json({ stats, logs });
});

// Chat Completion Endpoint
app.post('/api/v1/chat', authenticateApiKey, async (req, res) => {
  const apiKey = (req as any).apiKey;
  const decryptedGeminiKey = (req as any).geminiKey; // From secure token
  const startTime = Date.now();
  let promptTokens = 0;
  let completionTokens = 0;
  let status = 200;

  try {
    const { message, history = [], dialect = 'najdi', language = 'ar', system_instruction, knowledge_context, location, url_data, attachments = [], stream = false } = req.body;

    if (!message && (!attachments || attachments.length === 0)) {
      status = 400;
      res.status(400).json({ error: 'Message or attachment is required' });
      return;
    }

    // Estimate prompt tokens (rough estimate: 1 token ~= 4 chars)
    promptTokens += (message?.length || 0) / 4;
    history.forEach((h: any) => promptTokens += (h.content?.length || 0) / 4);
    if (system_instruction) promptTokens += system_instruction.length / 4;
    
    // ... (rest of the logic)

    // Use the decrypted key from the token if available, otherwise use server env key
    const geminiKey = decryptedGeminiKey || process.env.GEMINI_API_KEY || process.env.API_KEY;
    
    if (!geminiKey) {
      status = 500;
      res.status(500).json({ error: 'Server configuration error: Missing Gemini API Key' });
      return;
    }

    const ai = new GoogleGenAI({ apiKey: geminiKey });
    
    const contents = history.map((h: any) => ({
      role: h.role === 'user' ? 'user' : 'model',
      parts: [{ text: h.content }],
    }));

    const userParts: any[] = [];
    if (message) userParts.push({ text: message });
    
    if (attachments && attachments.length > 0) {
      attachments.forEach((file: any) => {
        const isSupportedMime = 
          file.type.startsWith("image/") || 
          file.type.startsWith("audio/") || 
          file.type.startsWith("video/") ||
          file.type === "application/pdf" ||
          file.type.startsWith("text/") ||
          file.type.includes("msword") ||
          file.type.includes("officedocument") ||
          file.type.includes("excel") ||
          file.type.includes("spreadsheet") ||
          file.type.includes("powerpoint") ||
          file.type.includes("presentation") ||
          file.type === "application/json";

        if (isSupportedMime) {
          userParts.push({
            inlineData: {
              mimeType: file.type,
              data: file.data.split(",")[1] || file.data,
            },
          });
          promptTokens += 258; // Base cost estimate for non-text attachments
        }
      });
    }

    contents.push({
      role: 'user',
      parts: userParts,
    });

    const finalSystemInstruction = system_instruction || getSystemInstruction(dialect, language, {
      location,
      knowledgeContext: knowledge_context,
      urlData: url_data
    });

    const hasKnowledge = Boolean(
      (knowledge_context && knowledge_context.trim().length > 0) ||
      (url_data && url_data.trim().length > 0)
    );
    const temperature = hasKnowledge ? 0.15 : 0.65;

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      const result = await ai.models.generateContentStream({
        model: "gemini-flash-latest",
        contents,
        config: {
          systemInstruction: finalSystemInstruction,
          temperature,
        },
      });

      let fullResponse = '';
      for await (const chunk of result) {
        const text = chunk.text;
        if (text) {
           fullResponse += text;
           const data = JSON.stringify({
             id: Date.now().toString(),
             object: 'chat.completion.chunk',
             created: Date.now(),
             model: 'lahja-v1-flash',
             choices: [{ index: 0, delta: { content: text }, finish_reason: null }]
           });
           res.write(`data: ${data}\n\n`);
        }
      }
      res.write(`data: [DONE]\n\n`);
      res.end();
      
      // Log usage after stream completes
      completionTokens = fullResponse.length / 4;
      db.logUsage({
        apiKey,
        endpoint: '/api/v1/chat',
        timestamp: startTime,
        tokens: {
          prompt: Math.ceil(promptTokens),
          completion: Math.ceil(completionTokens),
          total: Math.ceil(promptTokens + completionTokens)
        },
        status: 200,
        model: 'lahja-v1-flash'
      });
      return;
    }

    const response = await ai.models.generateContent({
      model: "gemini-flash-latest",
      contents,
      config: {
        systemInstruction: finalSystemInstruction,
        temperature,
      },
    });

    const responseText = response.text || '';
    completionTokens = responseText.length / 4;
    
    // Use actual usage metadata if available
    if (response.usageMetadata) {
      promptTokens = response.usageMetadata.promptTokenCount || promptTokens;
      completionTokens = response.usageMetadata.candidatesTokenCount || completionTokens;
    }

    res.json({
      id: Date.now().toString(),
      object: 'chat.completion',
      created: Date.now(),
      model: 'lahja-v1-flash',
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: responseText,
          },
          finish_reason: 'stop',
        },
      ],
      usage: {
        prompt_tokens: promptTokens, 
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens
      }
    });

    db.logUsage({
      apiKey,
      endpoint: '/api/v1/chat',
      timestamp: startTime,
      tokens: {
        prompt: Math.ceil(promptTokens),
        completion: Math.ceil(completionTokens),
        total: Math.ceil(promptTokens + completionTokens)
      },
      status: 200,
      model: 'lahja-v1-flash'
    });

  } catch (error: any) {
    console.error('API Error:', error);
    status = 500;
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal Server Error', details: error.message });
    } else {
      res.end();
    }
    
    db.logUsage({
      apiKey,
      endpoint: '/api/v1/chat',
      timestamp: startTime,
      tokens: {
        prompt: Math.ceil(promptTokens),
        completion: 0,
        total: Math.ceil(promptTokens)
      },
      status: 500,
      model: 'lahja-v1-flash'
    });
  }
});

// Video Generation Endpoint
app.post('/api/v1/video', authenticateApiKey, async (req, res) => {
  try {
    const { prompt, resolution = '720p', aspectRatio = '16:9' } = req.body;
    const decryptedGeminiKey = (req as any).geminiKey;

    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required' });
      return;
    }

    const geminiKey = decryptedGeminiKey || process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (!geminiKey) {
      res.status(500).json({ error: 'Server configuration error: Missing Gemini API Key' });
      return;
    }

    const ai = new GoogleGenAI({ apiKey: geminiKey });

    let operation = await ai.models.generateVideos({
      model: 'veo-3.1-lite-generate-preview',
      prompt,
      config: {
        numberOfVideos: 1,
        resolution: resolution as any,
        aspectRatio: aspectRatio as any
      }
    });

    // Poll for completion (simplified for demo - ideally use webhooks or async job ID)
    // For a real API, we should return the operation ID and let client poll.
    // But for this "fast" demo, we'll wait up to a limit.
    
    let attempts = 0;
    while (!operation.done && attempts < 30) { // Wait max 30 seconds
      await new Promise(resolve => setTimeout(resolve, 1000));
      operation = await ai.operations.getVideosOperation({operation: operation});
      attempts++;
    }

    if (!operation.done) {
       res.status(202).json({ 
         status: 'processing', 
         message: 'Video generation is taking longer than expected. Please try again later or implement async polling.',
         operationId: operation.name 
       });
       return;
    }

    const videoUri = operation.response?.generatedVideos?.[0]?.video?.uri;
    
    if (!videoUri) {
      res.status(500).json({ error: 'Failed to generate video URI' });
      return;
    }

    // Return the URI directly. The client needs to fetch it with the API Key header if it's a protected Google URI,
    // but usually for Veo it returns a temporary download link or we might need to proxy it.
    // The docs say: "To fetch the video, append the Gemini API key to the `x-goog-api-key` header."
    // So we will return the URI and instructions, or proxy it. 
    // Let's return the URI and let the client handle fetching (or proxy if needed).
    
    res.json({
      id: Date.now().toString(),
      object: 'video.generation',
      created: Date.now(),
      model: 'veo-3.1-lite',
      data: [{ url: videoUri }]
    });

  } catch (error: any) {
    console.error('Video API Error:', error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// TTS Endpoint
app.post('/api/v1/tts', authenticateApiKey, async (req, res) => {
  try {
    const { text, voice = 'Kore', speed = 1.0 } = req.body;
    const decryptedGeminiKey = (req as any).geminiKey;

    if (!text) {
      res.status(400).json({ error: 'Text is required' });
      return;
    }

    const geminiKey = decryptedGeminiKey || process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (!geminiKey) {
      res.status(500).json({ error: 'Server configuration error: Missing Gemini API Key' });
      return;
    }

    const audioBase64 = await generateAudio(text, voice, geminiKey);
    
    if (!audioBase64) {
       res.status(500).json({ error: 'Failed to generate audio' });
       return;
    }

    res.json({
      audio_base64: audioBase64,
      format: 'pcm', // Gemini returns raw PCM usually, but let's assume standard handling
      voice: voice
    });

  } catch (error: any) {
    console.error('TTS API Error:', error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// STT (Speech-to-Text) Endpoint
app.post('/api/v1/stt', authenticateApiKey, async (req, res) => {
  try {
    const { audio_data, mime_type = 'audio/mp3' } = req.body;
    const decryptedGeminiKey = (req as any).geminiKey;

    if (!audio_data) {
      res.status(400).json({ error: 'Audio data (base64) is required' });
      return;
    }

    const geminiKey = decryptedGeminiKey || process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (!geminiKey) {
      res.status(500).json({ error: 'Server configuration error: Missing Gemini API Key' });
      return;
    }

    const ai = new GoogleGenAI({ apiKey: geminiKey });
    
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: mime_type,
                data: audio_data.split(",")[1] || audio_data
              }
            },
            { text: "Transcribe this audio file verbatim. Do not add any commentary." }
          ]
        }
      ]
    });

    res.json({
      text: response.text || '',
      id: Date.now().toString(),
      created: Date.now()
    });

  } catch (error: any) {
    console.error('STT API Error:', error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// Video Proxy Endpoint (to handle x-goog-api-key header securely)
app.get('/api/v1/proxy-video', authenticateApiKey, async (req, res) => {
  try {
    const { url } = req.query;
    const decryptedGeminiKey = (req as any).geminiKey;

    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'URL is required' });
      return;
    }

    const geminiKey = decryptedGeminiKey || process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (!geminiKey) {
      res.status(500).json({ error: 'Server configuration error: Missing Gemini API Key' });
      return;
    }

    const videoRes = await fetch(url, {
      headers: { 'x-goog-api-key': geminiKey }
    });

    if (!videoRes.ok) {
      res.status(videoRes.status).json({ error: 'Failed to fetch video from Google' });
      return;
    }

    const contentType = videoRes.headers.get('content-type') || 'video/mp4';
    res.setHeader('Content-Type', contentType);
    
    // Pipe the response
    const body = videoRes.body;
    if (body) {
      // @ts-ignore - body is a ReadableStream in node-fetch/undici
      for await (const chunk of body) {
        res.write(chunk);
      }
    }
    res.end();

  } catch (error: any) {
    console.error('Proxy Video Error:', error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// Website Crawling & Knowledge Extraction Endpoint
app.post('/api/v1/crawl', async (req, res) => {
  try {
    const { url, depth = 2, maxPages = 15 } = req.body;
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'URL is required' });
      return;
    }

    console.log(`Crawler triggered for starting URL: ${url}, depth: ${depth}, maxPages: ${maxPages}`);
    const pages = await crawlWebsite(url, Number(depth), Number(maxPages));
    
    // Format the crawled pages into a unified Knowledge Context
    let unifiedContent = '';
    pages.forEach(p => {
      unifiedContent += `--- START OF SYSTEM KNOWLEDGE ---\n`;
      unifiedContent += `[Source: ${p.title} (${p.url})]\n`;
      unifiedContent += `${p.markdown}\n`;
      unifiedContent += `--- END OF SYSTEM KNOWLEDGE ---\n\n`;
    });

    res.json({
      title: `Crawled Website: ${new URL(url).hostname}`,
      content: unifiedContent.trim(),
      pages: pages
    });

  } catch (error: any) {
    console.error('Crawler API Error:', error);
    res.status(500).json({ error: error.message || 'Failed to crawl website' });
  }
});

// Proxy Web Content Endpoint (to fetch full content of a URL safely and bypass CORS)
app.get('/api/proxy-web-content', async (req, res) => {
  try {
    const { url } = req.query;
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'URL is required' });
      return;
    }

    const targetUrl = decodeURIComponent(url);
    console.log(`Proxy fetching URL: ${targetUrl}`);

    // Set TLS bypass locally to prevent SSL certificate validation failures for scraper
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

    const response = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5'
      },
      signal: AbortSignal.timeout(15000) // 15s timeout
    });

    if (!response.ok) {
      res.status(response.status).json({ error: `Failed to fetch URL: ${response.statusText}` });
      return;
    }

    const contentType = response.headers.get('content-type') || '';
    let text = '';
    
    if (contentType.includes('application/json')) {
      const json = await response.json();
      text = JSON.stringify(json, null, 2);
    } else {
      const rawHtml = await response.text();
      text = rawHtml;
      
      const isHtml = contentType.includes('text/html') || rawHtml.trim().startsWith('<') || rawHtml.includes('<html') || rawHtml.includes('<body');
      if (isHtml) {
        // Keep track of any script source files in case this is a Single Page Application (SPA)
        const scriptUrls: string[] = [];
        const scriptRegex = /<script\b[^>]*\bsrc=["']([^"']+)["']/gi;
        let match;
        while ((match = scriptRegex.exec(rawHtml)) !== null) {
          scriptUrls.push(match[1]);
        }

        // Remove non-content blocks entirely
        text = rawHtml
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
          .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
          .replace(/<head\b[^<]*(?:(?!<\/head>)<[^<]*)*<\/head>/gi, '')
          .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
          .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
          .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '');

        // Convert key HTML elements to structured Markdown-like text
        text = text
          .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n')
          .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n')
          .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n')
          .replace(/<h4\b[^>]*>([\s\S]*?)<\/h4>/gi, '\n\n#### $1\n\n')
          .replace(/<h5\b[^>]*>([\s\S]*?)<\/h5>/gi, '\n\n##### $1\n\n')
          .replace(/<h6\b[^>]*>([\s\S]*?)<\/h6>/gi, '\n\n###### $1\n\n')
          .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, '\n\n$1\n\n')
          .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, '\n* $1')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, '\n$1')
          .replace(/<td\b[^>]*>([\s\S]*?)<\/td>/gi, ' | $1 ')
          .replace(/<th\b[^>]*>([\s\S]*?)<\/th>/gi, ' | **$1** ');

        // Strip remaining HTML tags
        text = text.replace(/<[^>]*>/g, ' ');

        // Unescape standard HTML entities
        text = text
          .replace(/&nbsp;/gi, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/&lt;/gi, '<')
          .replace(/&gt;/gi, '>')
          .replace(/&quot;/gi, '"')
          .replace(/&#39;/gi, "'")
          .replace(/&apos;/gi, "'")
          .replace(/&ndash;/gi, '–')
          .replace(/&mdash;/gi, '—');

        // Split into lines, trim each, and collapse empty lines nicely
        const lines = text.split('\n').map(line => line.trim());
        const resultLines: string[] = [];
        let emptyLineCount = 0;
        for (const line of lines) {
          if (line === '') {
            emptyLineCount++;
            if (emptyLineCount <= 1) {
              resultLines.push('');
            }
          } else {
            emptyLineCount = 0;
            resultLines.push(line);
          }
        }
        text = resultLines.join('\n').trim();

        // If the resulting text is very sparse (indicating a Single-Page App),
        // let's fetch and extract the text content from the script bundles!
        if (text.length < 500 && scriptUrls.length > 0) {
          console.log(`Sparse HTML parsed text (${text.length} chars). Crawling script bundles for SPA strings...`);
          const extractedStrings: string[] = [];

          for (const scriptUrl of scriptUrls.slice(0, 3)) {
            try {
              let fullScriptUrl = scriptUrl;
              if (!scriptUrl.startsWith('http://') && !scriptUrl.startsWith('https://')) {
                fullScriptUrl = new URL(scriptUrl, targetUrl).href;
              }

              console.log(`Fetching SPA bundle script: ${fullScriptUrl}`);
              const jsResponse = await fetch(fullScriptUrl, {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                },
                signal: AbortSignal.timeout(10000)
              });

              if (jsResponse.ok) {
                const jsCode = await jsResponse.text();

                // Extract quoted strings
                const stringRegex = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g;
                const uniqueJsStrings = new Set<string>();
                let jsMatch;

                while ((jsMatch = stringRegex.exec(jsCode)) !== null) {
                  let val = (jsMatch[1] || jsMatch[2] || '').trim();
                  if (!val) continue;

                  // Unescape Unicode patterns
                  val = val.replace(/\\u([0-9a-fA-F]{4})/g, (m, grp) => {
                    return String.fromCharCode(parseInt(grp, 16));
                  });

                  const hasArabic = /[\u0600-\u06FF]/.test(val);
                  const isNiceEnglish = /^[a-zA-Z]{3,}(?:\s+[a-zA-Z0-9,.-]+){2,}$/.test(val);

                  if ((hasArabic && val.length > 2) || (isNiceEnglish && val.length > 10)) {
                    if (
                      !val.includes('<path') &&
                      !val.includes('svg') &&
                      !val.includes('M0 0') &&
                      !val.startsWith('.') &&
                      !val.includes('font-') &&
                      !val.includes('bg-') &&
                      !val.includes('text-') &&
                      !val.includes('active:') &&
                      val.length < 500
                    ) {
                      uniqueJsStrings.add(val);
                    }
                  }
                }

                if (uniqueJsStrings.size > 0) {
                  extractedStrings.push(...uniqueJsStrings);
                }
              }
            } catch (jsErr) {
              console.error(`Failed to fetch/parse script bundle ${scriptUrl}:`, jsErr);
            }
          }

          if (extractedStrings.length > 0) {
            const uniqueSet = [...new Set(extractedStrings)];
            text += `\n\n--- [محتوى مستخرج تلقائياً من تطبيق الويب الذكي (SPA)] ---\n`;
            text += `--- [AUTO-EXTRACTED SPA CONTENT] ---\n\n`;
            text += uniqueSet.join('\n');
          }
        }
      }
    }

    const maxLength = 100000;
    if (text.length > maxLength) {
      text = text.substring(0, maxLength) + '... [TRUNCATED DUE TO SIZE]';
    }

    res.json({ content: text });
  } catch (error: any) {
    console.error('Error in proxy-web-content:', error);
    res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
});

// --- SIM Card & Cellular Telephony Port Bridge ---
interface TelephonyState {
  simInserted: boolean;
  carrier: string;
  signalQuality: number;
  towerConnected: boolean;
  callState: 'IDLE' | 'RINGING' | 'ACTIVE' | 'ENDED';
  callerNumber?: string;
  callerName?: string;
  activePort: string;
  autoAnswerEnabled: boolean;
  lastUpdated: number;
}

const telephonyState: TelephonyState = {
  simInserted: true,
  carrier: 'STC / Mobily / Zain (Cellular Network)',
  signalQuality: 92,
  towerConnected: true,
  callState: 'IDLE',
  activePort: process.env.GSM_PORT || 'GSM_SIM_AUDIO_PORT_1',
  autoAnswerEnabled: true,
  lastUpdated: Date.now()
};

// Registered SSE clients for real-time cellular call events
const sseClients: Set<express.Response> = new Set();

const broadcastTelephonyEvent = (eventType: string, extra: any = {}) => {
  const payload = JSON.stringify({
    event: eventType,
    status: telephonyState,
    timestamp: Date.now(),
    ...extra
  });
  sseClients.forEach(client => {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch (e) {
      sseClients.delete(client);
    }
  });
};

// In-memory queue for outgoing AI voice buffers destined for the SIM board's TX port
let outgoingAudioQueue: Array<{
  id: string;
  audioData: string;
  mimeType: string;
  timestamp: number;
}> = [];

// In-memory queue for incoming caller audio buffers from the SIM board
let incomingCallerAudioQueue: Array<{
  id: string;
  audioData: string;
  mimeType: string;
  timestamp: number;
}> = [];

// 1. Get SIM board status
app.get('/api/v1/telephony/status', (req, res) => {
  res.json({
    status: telephonyState,
    queueLength: outgoingAudioQueue.length
  });
});

// 2. Real-time Server-Sent Events (SSE) for SIM board call events
app.get('/api/v1/telephony/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  sseClients.add(res);
  res.write(`data: ${JSON.stringify({ event: 'INIT', status: telephonyState })}\n\n`);

  req.on('close', () => {
    sseClients.delete(res);
  });
});

// 3. Configure SIM board port & auto-answer behavior
app.post('/api/v1/telephony/config', (req, res) => {
  const { autoAnswer, telephonyPortName, carrier } = req.body;
  if (typeof autoAnswer === 'boolean') telephonyState.autoAnswerEnabled = autoAnswer;
  if (telephonyPortName) telephonyState.activePort = telephonyPortName;
  if (carrier) telephonyState.carrier = carrier;
  telephonyState.lastUpdated = Date.now();

  broadcastTelephonyEvent('CONFIG_UPDATED');
  res.json({ success: true, status: telephonyState });
});

// 4. Handle Incoming Call Events from GSM SIM Board / Tower
app.post('/api/v1/telephony/call-event', (req, res) => {
  const { event, callerNumber, callerName, reason } = req.body;

  if (event === 'ring' || event === 'incoming_call') {
    telephonyState.callState = 'RINGING';
    telephonyState.callerNumber = callerNumber || '+9665XXXXXXXX';
    telephonyState.callerName = callerName || (telephonyState.callerNumber ? `Caller ${telephonyState.callerNumber}` : 'مكالمة واردة');
    telephonyState.lastUpdated = Date.now();
    broadcastTelephonyEvent('RINGING', { callerNumber: telephonyState.callerNumber, callerName: telephonyState.callerName });
  } else if (event === 'answer' || event === 'connected') {
    telephonyState.callState = 'ACTIVE';
    telephonyState.lastUpdated = Date.now();
    broadcastTelephonyEvent('CONNECTED', { callerNumber: telephonyState.callerNumber });
  } else if (event === 'hangup' || event === 'ended') {
    telephonyState.callState = 'ENDED';
    telephonyState.lastUpdated = Date.now();
    broadcastTelephonyEvent('DISCONNECTED', { reason: reason || 'Call ended' });
    setTimeout(() => {
      telephonyState.callState = 'IDLE';
      telephonyState.callerNumber = undefined;
      telephonyState.callerName = undefined;
      broadcastTelephonyEvent('STATUS_CHANGE');
    }, 1500);
  }

  res.json({ success: true, status: telephonyState });
});

// 5. Transmit AI voice to the SIM board's communication port
app.post('/api/v1/telephony/send-audio', (req, res) => {
  const { audioData, mimeType = 'audio/pcm;rate=24000' } = req.body;
  if (!audioData) {
    res.status(400).json({ error: 'audioData is required' });
    return;
  }

  outgoingAudioQueue.push({
    id: Date.now().toString(),
    audioData,
    mimeType,
    timestamp: Date.now()
  });

  if (outgoingAudioQueue.length > 50) {
    outgoingAudioQueue = outgoingAudioQueue.slice(-50);
  }

  broadcastTelephonyEvent('AUDIO_OUT_TRANSMITTED', { chunksPending: outgoingAudioQueue.length });
  res.json({ success: true, queueLength: outgoingAudioQueue.length });
});

// 6. Pull outgoing AI audio for GSM hardware daemon
app.get('/api/v1/telephony/outgoing-audio', (req, res) => {
  const chunk = outgoingAudioQueue.shift();
  if (!chunk) {
    res.status(204).end();
    return;
  }
  res.json(chunk);
});

// 7. Push incoming caller audio from SIM board port to the server
app.post('/api/v1/telephony/audio-bridge', (req, res) => {
  const { audioData, mimeType = 'audio/pcm;rate=16000' } = req.body;
  if (!audioData) {
    res.status(400).json({ error: 'audioData is required' });
    return;
  }

  incomingCallerAudioQueue.push({
    id: Date.now().toString(),
    audioData,
    mimeType,
    timestamp: Date.now()
  });

  if (incomingCallerAudioQueue.length > 50) {
    incomingCallerAudioQueue = incomingCallerAudioQueue.slice(-50);
  }

  broadcastTelephonyEvent('AUDIO_IN_RECEIVED', { chunksPending: incomingCallerAudioQueue.length });
  res.json({ success: true, queueLength: incomingCallerAudioQueue.length });
});

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '1.0.0' });
});

// --- Vite Middleware ---
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
