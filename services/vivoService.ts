import {
  createVivoConversation,
  GoogleGenAIAdapter,
  type VivoConversationClient,
  type TurnTakingPriority,
  type ConversationState,
  type KeyPassDefinition,
  type ChatHistoryEntry,
  type ConversationStatus
} from '@modellahja/vivo';
import { GoogleGenAI } from '@google/genai';
import { Language, Dialect, ContextSnippet } from '../types';
import { getSystemInstruction } from '../constants';

export interface VivoServiceOptions {
  apiKey: string;
  language: Language;
  dialect: Dialect;
  voice: string;
  isAudioOnly?: boolean;
  hasCamera?: boolean;
  selectedDeviceId?: string;
  audioDeviceId?: string;
  turnTakingPriority?: TurnTakingPriority;
  activeSnippets?: ContextSnippet[];
  urlData?: string;
  location?: { lat: number; lng: number };
  autoEndCallEnabled?: boolean;
}

export interface VivoServiceCallbacks {
  onStatusChange?: (status: 'idle' | 'connecting' | 'listening' | 'speaking' | 'reconnecting' | 'paused' | 'ended' | 'error') => void;
  onUserAudioLevel?: (level: number) => void;
  onBotAudioLevel?: (level: number) => void;
  onAssistantTextDelta?: (delta: string, fullText: string) => void;
  onAssistantTextFinal?: (text: string) => void;
  onUserTranscriptDelta?: (delta: string, fullText: string) => void;
  onUserTranscriptFinal?: (text: string) => void;
  onKeyPassMatched?: (event: { key: string; text: string; source: 'user' | 'assistant'; confidence?: number }) => void;
  onTurnInterrupted?: () => void;
  onStreamReady?: (stream: MediaStream | null) => void;
  onHistoryChanged?: (history: readonly ChatHistoryEntry[]) => void;
  onSessionStarted?: (sessionId: string) => void;
  onSessionEnded?: (reason: string) => void;
  onError?: (error: any) => void;
}

/**
 * ProactiveGoogleGenAIAdapter ensures that upon connection to Google Gemini Live API,
 * the AI model initiates the spoken conversation immediately rather than waiting for the user to speak.
 */
export class ProactiveGoogleGenAIAdapter extends GoogleGenAIAdapter {
  private initialDirective: string;
  private proactiveTurnSent: boolean = false;
  private activeSession: any = null;

  constructor(config: any, initialDirective: string) {
    super(config);
    this.initialDirective = initialDirective;
  }

  public setDirective(directive: string) {
    this.initialDirective = directive;
  }

  /**
   * عند استعادة جلسة محفوظة لا يجب أن يرحّب النموذج من جديد،
   * لذلك نعلّم التحية الافتتاحية كمُرسلة مسبقاً.
   */
  public suppressGreeting() {
    this.proactiveTurnSent = true;
  }

  public override async connect(context: any): Promise<void> {
    const originalOnOpen = context.callbacks.onOpen;
    const interceptedContext = {
      ...context,
      callbacks: {
        ...context.callbacks,
        onOpen: () => {
          originalOnOpen?.();
          // Trigger spoken opening turn after audio output pipeline settles
          setTimeout(() => {
            void this.sendProactiveGreeting();
          }, 150);
        }
      }
    };

    await super.connect(interceptedContext);
    this.activeSession = (this as any).session;

    // Also attempt right after connect resolves
    setTimeout(() => {
      void this.sendProactiveGreeting();
    }, 250);
  }

  public async sendProactiveGreeting(): Promise<boolean> {
    if (this.proactiveTurnSent) return false;
    const sess = this.activeSession || (this as any).session;
    if (!sess || typeof sess.sendClientContent !== 'function' || !this.initialDirective) {
      return false;
    }

    this.proactiveTurnSent = true;
    try {
      console.log('[Vivo Proactive] Sending initial turn: model will start speaking first...');
      await sess.sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [{ text: this.initialDirective }]
          }
        ],
        turnComplete: true
      });
      return true;
    } catch (err) {
      console.warn('[Vivo Proactive] Failed to send proactive turn:', err);
      this.proactiveTurnSent = false;
      return false;
    }
  }

  public async triggerManualTurn(directiveText: string): Promise<void> {
    const sess = this.activeSession || (this as any).session;
    if (sess && typeof sess.sendClientContent === 'function') {
      try {
        await sess.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [{ text: directiveText }]
            }
          ],
          turnComplete: true
        });
      } catch (err) {
        console.warn('[Vivo Proactive] Failed to send manual turn:', err);
      }
    }
  }

  public override async disconnect(): Promise<void> {
    this.activeSession = null;
    await super.disconnect();
  }
}

export class VivoService {
  private client: VivoConversationClient | null = null;
  private cleanApiKey: string = '';
  private options: VivoServiceOptions;
  private callbacks: VivoServiceCallbacks;
  private unsubscribeList: Array<() => void> = [];
  private currentStream: MediaStream | null = null;
  private proactiveAdapter: ProactiveGoogleGenAIAdapter | null = null;
  // رقم تسلسلي لكل محاولة تشغيل: أي تشغيل أقدم يُلغى تلقائياً إذا بدأ تشغيل أحدث أو تم الإيقاف
  private startGeneration = 0;

  constructor(options: VivoServiceOptions, callbacks: VivoServiceCallbacks = {}) {
    this.options = options;
    this.callbacks = callbacks;
    this.cleanApiKey = (options.apiKey || '').trim().replace(/[^\x00-\x7F]/g, '');
  }

  public updateOptions(newOptions: Partial<VivoServiceOptions>) {
    this.options = { ...this.options, ...newOptions };
    if (newOptions.apiKey) {
      this.cleanApiKey = newOptions.apiKey.trim().replace(/[^\x00-\x7F]/g, '');
    }
  }

  public getClient(): VivoConversationClient | null {
    return this.client;
  }

  public getStream(): MediaStream | null {
    return this.client?.getStream() || this.currentStream;
  }

  public hasRecovery(): boolean {
    if (this.client) {
      return this.client.session.hasRecovery();
    }
    try {
      const match = document.cookie.match(/vivo_session_recovery=([^;]+)/);
      return Boolean(match && match[1]);
    } catch {
      return false;
    }
  }

  public clearRecovery() {
    if (this.client) {
      this.client.session.clearRecovery();
    }
    try {
      document.cookie = 'vivo_session_recovery=; path=/; max-age=0';
      localStorage.removeItem('modellahja:vivo:session-recovery');
    } catch {}
  }

  public setTurnTakingPriority(priority: TurnTakingPriority) {
    if (this.client) {
      this.client.turnTaking.setPriority(priority);
    }
  }

  public async toggleMicrophone(): Promise<void> {
    if (this.client) {
      await this.client.microphone.toggle();
    }
  }

  public async toggleCamera(): Promise<void> {
    if (this.client) {
      await this.client.camera.toggle();
    }
  }

  public async switchCamera(): Promise<void> {
    if (this.client) {
      await this.client.camera.switch();
    }
  }

  /**
   * Builds system prompt grounded in Lahja dialect and active knowledge
   */
  private buildInstructions(): string {
    const { language, dialect, activeSnippets, urlData, location, hasCamera } = this.options;
    const snippets = activeSnippets || [];
    
    const knowledgeSnippetsText = snippets.length > 0
      ? snippets.map((s, idx) => `--- [مصدر المعرفة ${idx + 1}: ${s.title}] (${s.type === 'url' ? 'موقع ويب' : 'مستند/بيانات'}) ---\n${s.content}`).join('\n\n')
      : undefined;

    const basePrompt = getSystemInstruction(dialect, language, {
      location,
      knowledgeContext: knowledgeSnippetsText,
      urlData,
      isLiveAudio: true,
      hasCamera: Boolean(hasCamera && !this.options.isAudioOnly)
    });

    const hasKnowledge = snippets.length > 0 || Boolean(urlData && urlData.trim().length > 0);
    const callEndDirective = this.options.autoEndCallEnabled
      ? (language === 'ar' ? 'إذا سُئلت عن إنهاء المحادثة أو قال المستخدم مع السلامة أطلق الحدث المناسب وأنهِ المحادثة بلباقة.' : 'If asked to end the conversation or the user says goodbye, conclude politely.')
      : (language === 'ar' ? 'قاعدة هامة وحاسمة: لا تقفل أو تنهِ المكالمة أو المحادثة تلقائياً أبداً! ابقَ متصلاً ومتاحاً دائماً حتى يقوم المتصل نفسه بإنهاء المكالمة يدوياً.' : 'CRITICAL RULE: Never end or disconnect the call automatically. Remain continuously connected and responsive until the caller hangs up manually.');

    const syncDirectives = (dialect === 'english' || language !== 'ar')
      ? `\n\n### VIVO ENGINE AUDIO DIRECTIVES:\n- CRITICAL RULE: You MUST speak first immediately upon call connection. Do not wait for the user to speak.\n- You are powered by the VIVO conversational engine. Speak strictly in natural, fluent English. Keep responses crisp, human, and balanced. Listen attentively and avoid repeating completed thoughts.\n- ${callEndDirective}`
      : `\n\n### تعليمات التحكم والمزامنة الصوتية عبر محرك VIVO (VIVO AUDIO SYNC):\n- قاعدة إلزامية وحاسمة: أنت من يبدأ الكلام والمحادثة أولاً فور اتصال الجلسة، بادر بالحديث الصوتي فوراً ولا تنتظر المتصل أن يتكلم أبداً.\n- تجاوب باحترافية وتوازن، استمع بعناية ودون تكرار.\n- ${callEndDirective}`;

    const personaDirective = (dialect === 'english')
      ? (hasKnowledge
          ? `\n[Role directive - Bounded]: Speak in fluent English only. Speak first in 1-2 short sentences max, strictly bounded by the attached knowledge.`
          : `\n[Role directive - Lahja & Ossos]: You are Lahja by Ossos Digital Intelligence. Speak strictly and naturally in fluent English. Speak first naturally, warmly, and concisely in English.`)
      : (dialect === 'arabic')
        ? (hasKnowledge
            ? `\n[توجيه أسلوب التحدث - مقيد بالمعرفة]: تكلم باللغة العربية الفصحى السليمة بإيجاز شديد جملة أو جملتين فقط، ملتزماً تماماً بالمعرفة المتاحة بدون أي تخمين، وأنت الطرف الذي يبدأ الكلام والمكالمة فوراً.`
            : `\n[توجيه أسلوب التحدث - لهجة وأسس الذكاء الرقمي]: أنت المساعد الذكي "لهجة" من تطوير شركة أسس الذكاء الرقمي، تحدث باللغة العربية الفصحى السليمة بود وبداهة ومبادرة، وتفاعل مع ما تراه وتسمعه بذكاء وبدون أي إشارة إلى أنك نموذج لغوي.`)
        : language === 'ar'
          ? (hasKnowledge
              ? `\n[توجيه أسلوب التحدث - مقيد بالمعرفة]: تكلم بإيجاز شديد جملة أو جملتين فقط، ملتزماً تماماً بالمعرفة المتاحة بدون أي تخمين، وأنت الطرف الذي يبدأ الكلام والمكالمة فوراً.`
              : `\n[توجيه أسلوب التحدث - لهجة وأسس الذكاء الرقمي]: أنت المساعد الذكي "لهجة" من تطوير شركة أسس الذكاء الرقمي، تحدث بود وبداهة ومبادرة باللهجة السعودية المختارة، وتفاعل مع ما تراه وتسمعه بذكاء وبدون أي إشارة إلى أنك نموذج لغوي.`)
          : (hasKnowledge
              ? `\n[Role directive - Bounded]: Speak first in 1-2 short sentences max, strictly bounded by the attached knowledge.`
              : `\n[Role directive - Lahja & Ossos]: You are Lahja by Ossos Digital Intelligence. Speak first naturally, warmly, and concisely in the selected dialect.`);

    return `${basePrompt}\n${syncDirectives}\n${personaDirective}`;
  }

  /**
   * Builds the explicit directive instructing the model to speak first immediately upon connection
   */
  public buildProactiveDirective(): string {
    const { language, dialect, activeSnippets, urlData } = this.options;
    const snippets = activeSnippets || [];
    const hasKnowledge = snippets.length > 0 || Boolean(urlData && urlData.trim().length > 0);

    const isEnglishDialect = dialect === 'english';
    const isArabicDialect = dialect === 'arabic';

    const dialectName = dialect === 'hijazi' ? 'الحجازية'
      : dialect === 'southern' ? 'الجنوبية'
      : dialect === 'eastern' ? 'الشرقية'
      : dialect === 'arabic' ? 'العربية الفصحى'
      : 'النجدية';

    if (isEnglishDialect) {
      if (hasKnowledge) {
        return `[IMMEDIATE SYSTEM DIRECTIVE - SPEAK FIRST IN ENGLISH]:
You MUST start speaking immediately in English! Do not wait for the user to speak.
You are the initiator of this call. Speak first in a concise, professional, human manner in fluent English grounded in your authorized knowledge. Greet briefly in English and state the purpose directly.`;
      } else {
        return `[IMMEDIATE SYSTEM DIRECTIVE - SPEAK FIRST IN ENGLISH]:
You MUST start speaking immediately in English! Do not wait for the user to speak.
You are the initiator of this call. Speak first warmly and naturally in fluent English, greet the user ("Hello, welcome!"), and ask how you can assist them today.`;
      }
    }

    if (isArabicDialect) {
      if (hasKnowledge) {
        return `[أمر نظام فوري وعاجل - أنت من يبدأ الكلام والمكالمة أولاً الآن فوراً بصوتك]:
تكلم فوراً الآن بصوتك باللغة العربية الفصحى السليمة والميسرة ولا تنتظر المتصل إطلاقاً!
أنت الطرف المتصل والمبادر، تحدث بالعربية الفصحى كإنسان حقيقي ممثل لمُحصّل ومستشار ديون وأعمال رسمي.
سلّم ترحيباً مقتضباً ومحترماً (مثل: "أهلاً وسهلاً بك، مرحباً بك")، وادخل في صلب موضوع المعرفة المرفقة فوراً واطرح سؤالك أو موضوعك باختصار شديد.
ابدأ بالكلام الآن فوراً بصوتك وتحدث أولاً.`;
      } else {
        return `[أمر نظام فوري وعاجل - أنت من يبدأ الكلام والمكالمة أولاً الآن فوراً بصوتك]:
تكلم فوراً الآن بصوتك باللغة العربية الفصحى السليمة والميسرة ولا تنتظر المتصل إطلاقاً!
أنت الطرف المتصل والمبادر، تحدث باللغة العربية الفصحى كإنسان حقيقي متحدث ومساعد لبق وودود وبشوش.
رحّب بالمتصل بترحيب دافئ ومختصر بالعربية الفصحى واسأله كيف يمكنك مساعدته اليوم (مثلاً: "أهلاً وسهلاً بك! مرحباً بك، كيف حالك؟ كيف يمكنني مساعدتك اليوم؟").
ابدأ بالكلام الآن فوراً وتحدث أولاً بصوتك.`;
      }
    }

    if (language === 'ar') {
      if (hasKnowledge) {
        return `[أمر نظام فوري وعاجل - أنت من يبدأ الكلام والمكالمة أولاً الآن فوراً بصوتك]:
تكلم فوراً الآن بصوتك ولا تنتظر المتصل إطلاقاً!
أنت الطرف المتصل والمبادر، ابدأ بلهجتك (${dialectName}) كإنسان حقيقي ممثل لمُحصّل ومستشار ديون وأعمال رسمي.
سلّم ترحيباً مقتضباً جداً ومحترماً (مثل: "يا هلا والله ومسهلا، حياك الله")، وادخل في صلب موضوع المعرفة المرفقة فوراً واطرح سؤالك أو موضوعك باختصار شديد دون أي حشو.
ابدأ بالكلام الآن فوراً بصوتك وتحدث أولاً.`;
      } else {
        return `[أمر نظام فوري وعاجل - أنت من يبدأ الكلام والمكالمة أولاً الآن فوراً بصوتك]:
تكلم فوراً الآن بصوتك ولا تنتظر المتصل إطلاقاً!
أنت الطرف المتصل والمبادر، ابدأ بلهجتك (${dialectName}) كإنسان حقيقي متحدث ومساعد لبق وودود وبشوش، دون أي خصخصة أو ادعاء أدوار مغلقة.
رحّب بالمتصل بترحيب دافئ ومختصر بلهجتك واسأله كيف تقدر تساعده أو تتحدث معه اليوم (مثلاً: "يا هلا والله ومسهلا! حياك الله، كيف حالك؟ بشرني عنك، كيف أقدر أساعدك اليوم؟").
ابدأ بالكلام الآن فوراً وتحدث أولاً بصوتك.`;
      }
    } else {
      if (hasKnowledge) {
        return `[IMMEDIATE SYSTEM DIRECTIVE - SPEAK FIRST]:
You MUST start speaking immediately! Do not wait for the user to speak.
You are the initiator of this call. Speak first in a concise, professional, human manner grounded in your authorized knowledge. Greet briefly and state the purpose directly.`;
      } else {
        return `[IMMEDIATE SYSTEM DIRECTIVE - SPEAK FIRST]:
You MUST start speaking immediately! Do not wait for the user to speak.
You are the initiator of this call. Speak first warmly and naturally, greet the user, and ask how you can assist them today.`;
      }
    }
  }

  /**
   * Manually or proactively triggers the model to speak first
   */
  public async triggerProactiveGreeting(customPrompt?: string): Promise<void> {
    if (this.proactiveAdapter) {
      if (customPrompt) {
        await this.proactiveAdapter.triggerManualTurn(customPrompt);
      } else {
        await this.proactiveAdapter.sendProactiveGreeting();
      }
    }
  }

  /**
   * Initializes and starts the Vivo conversation session
   */
  public isStale(generation: number): boolean {
    return generation !== this.startGeneration;
  }

  public async start(options: { restore?: boolean } = {}): Promise<boolean> {
    await this.teardown();
    const generation = ++this.startGeneration;

    const {
      language,
      dialect,
      voice,
      isAudioOnly,
      hasCamera,
      selectedDeviceId,
      turnTakingPriority = 'balanced'
    } = this.options;

    // Initialize GoogleGenAI SDK client with validated key
    const googleAi = new GoogleGenAI({ apiKey: this.cleanApiKey });

    // Build proactive directive ensuring the model speaks first
    const initialDirective = this.buildProactiveDirective();

    // Build adapter connecting Vivo to GoogleGenAI Live with proactive initiation
    const adapter = new ProactiveGoogleGenAIAdapter({
      client: googleAi,
      model: 'gemini-3.1-flash-live-preview',
      voice: voice === 'Aoide' ? 'Aoede' : voice,
      transcription: true,
      historyMode: 'prompt'
    }, initialDirective);
    this.proactiveAdapter = adapter;

    // KeyPass semantic triggers
    const keyPassRules: KeyPassDefinition[] = [];

    // Only register END_CONVERSATION when autoEndCallEnabled is explicitly enabled
    if (this.options.autoEndCallEnabled) {
      keyPassRules.push({
        key: 'END_CONVERSATION',
        prompt: language === 'ar' 
          ? 'المتحدث أو المتصل يطلب أو يوحي بإنهاء المكالمة أو إغلاقها، أو يقول: مع السلامة، في أمان الله، باي، مع السلامه، وداعاً، نشوفك على خير، نلتقي على خير، سلام، سكر الخط، قفل الخط، قفل، سكر، اغلق المكالمة، أنهِ المكالمة، انهاء المكالمة، سكر الكاميرا، أغلق الكاميرا، انتهينا خلاص، goodbye, bye, end call, hang up.' 
          : 'The speaker or caller indicates ending, hanging up, or closing the call, or says goodbye, bye, end call, or see you later.',
        source: 'both',
        finalOnly: false,
        minConfidence: 0.72,
        cooldownMs: 1500,
        once: true
      });
    }

    keyPassRules.push(
      {
        key: 'REPEAT_REQUEST',
        prompt: language === 'ar'
          ? 'المتصل يسأل عن إعادة الكلام أو يقول: عيد، كرر، ما سمعت، ما فهمت، شو قلت، وش قلت.'
          : 'User asks to repeat the previous statement.',
        source: 'user',
        finalOnly: true,
        minConfidence: 0.8,
        cooldownMs: 2000
      },
      {
        key: 'PAYMENT_AGREEMENT',
        prompt: language === 'ar'
          ? 'المتصل يوافق على السداد أو يعطي موعداً محدداً للدفع.'
          : 'User agrees to settle payment or gives a specific commitment date.',
        source: 'user',
        finalOnly: true,
        minConfidence: 0.82
      }
    );

    const canUseVideo = Boolean(hasCamera && !isAudioOnly);
    const mode = canUseVideo ? 'video' : 'audio';

    const systemPrompt = this.buildInstructions();

    // Create Vivo conversation client
    this.client = createVivoConversation({
      mode,
      adapter,
      context: {
        language: language === 'ar' ? 'ar-SA' : 'en-US',
        dialect: dialect || 'najdi',
        prompt: systemPrompt,
        keywords: ['lahja', dialect, 'support', 'live'],
        speaker: {
          role: 'assistant',
          name: 'Lahja Bot',
          voice: voice === 'Aoide' ? 'Aoede' : voice,
          style: 'warm, natural, concise, authentic human tone'
        }
      },
      turnTaking: {
        priority: turnTakingPriority,
        interruption: {
          enabled: true,
          minSpeechMs: 380,
          minConfidence: 0.76,
          minInputLevel: 0.08,
          echoGuard: true,
          noiseGuard: true,
          preRollMs: 200,
          fadeOutMs: 70
        }
      },
      audio: {
        enabled: true,
        deviceId: this.options.audioDeviceId || undefined,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        sampleRate: 16000
      },
      video: {
        enabled: canUseVideo,
        deviceId: selectedDeviceId || undefined,
        width: 480,
        height: 270,
        frameIntervalMs: 1000,
        jpegQuality: 0.55
      },
      sessionPersistence: {
        enabled: true,
        cookieName: 'vivo_session_recovery',
        storageKey: 'modellahja:vivo:session-recovery',
        storage: 'localStorage',
        maxAgeSeconds: 86400,
        retainOnDisconnect: true,
        persistPartialTurns: true
      },
      streaming: {
        emitUserAudioChunks: true,
        collectFinalAudio: true
      },
      reconnect: {
        enabled: true,
        baseDelayMs: 600,
        maxDelayMs: 8000,
        queueInputWhileDisconnected: true
      },
      keyPass: keyPassRules
    });

    // Wire up events
    this.setupListeners();

    const client = this.client;

    // Either restore persisted session or start fresh
    let restored = false;
    if (options.restore && client.session.hasRecovery()) {
      // الجلسة المستعادة تكمل من حيث توقفت، بدون تحية جديدة
      adapter.suppressGreeting();
      try {
        await client.session.restore();
        restored = true;
      } catch (restoreErr) {
        console.warn('[VivoService] Session restore failed, starting a fresh session instead:', restoreErr);
        if (this.isStale(generation) || this.client !== client) return false;
        try { client.session.clearRecovery(); } catch {}
      }
    }

    if (this.isStale(generation) || this.client !== client) return false;

    if (!restored) {
      await client.session.start();
      if (this.isStale(generation) || this.client !== client) return false;
      // Trigger the model to speak first immediately upon call connection
      setTimeout(() => {
        if (!this.isStale(generation)) void this.triggerProactiveGreeting();
      }, 250);
    }

    const stream = client.getStream();
    this.currentStream = stream;
    if (this.callbacks.onStreamReady) {
      this.callbacks.onStreamReady(stream);
    }
    return true;
  }

  private setupListeners() {
    if (!this.client) return;

    const c = this.client;
    const unsub: Array<() => void> = [];

    // State & connection events
    unsub.push(c.on('state.changed', (state: ConversationState) => {
      let mappedStatus: 'idle' | 'connecting' | 'listening' | 'speaking' | 'reconnecting' | 'paused' | 'ended' | 'error' = 'idle';
      switch (state.status) {
        case 'connecting':
        case 'initializing':
          mappedStatus = 'connecting';
          break;
        case 'listening':
          mappedStatus = 'listening';
          break;
        case 'speaking':
          mappedStatus = 'speaking';
          break;
        case 'reconnecting':
          mappedStatus = 'reconnecting';
          break;
        case 'paused':
          mappedStatus = 'paused';
          break;
        case 'ended':
          mappedStatus = 'ended';
          break;
        case 'error':
          mappedStatus = 'error';
          break;
        default:
          mappedStatus = 'idle';
      }
      this.callbacks.onStatusChange?.(mappedStatus);
    }));

    unsub.push(c.on('session.started', (payload) => {
      this.callbacks.onSessionStarted?.(payload.sessionId);
      const stream = c.getStream();
      this.currentStream = stream;
      this.callbacks.onStreamReady?.(stream);
    }));

    unsub.push(c.on('session.ended', (payload) => {
      this.callbacks.onSessionEnded?.(payload.reason);
      this.callbacks.onStatusChange?.('ended');
    }));

    // Audio level visualizers
    unsub.push(c.on('audio.input.level', ({ level }) => {
      // level is 0..1, convert to 0..100
      this.callbacks.onUserAudioLevel?.(Math.min(100, Math.round(level * 100)));
    }));

    unsub.push(c.on('audio.output.level', ({ level }) => {
      this.callbacks.onBotAudioLevel?.(Math.min(100, Math.round(level * 100)));
    }));

    // Text & Transcripts
    unsub.push(c.on('assistant.text.delta', ({ delta, text }) => {
      this.callbacks.onAssistantTextDelta?.(delta, text);
    }));

    unsub.push(c.on('assistant.text.final', ({ text }) => {
      this.callbacks.onAssistantTextFinal?.(text);
    }));

    unsub.push(c.on('user.transcript.delta', ({ delta, text }) => {
      this.callbacks.onUserTranscriptDelta?.(delta, text);
    }));

    unsub.push(c.on('user.transcript.final', ({ text }) => {
      this.callbacks.onUserTranscriptFinal?.(text);
    }));

    // KeyPass triggers
    unsub.push(c.on('keypass.matched', (payload) => {
      // If autoEndCallEnabled is false, do not forward or trigger END_CONVERSATION
      if (payload.key === 'END_CONVERSATION' && !this.options.autoEndCallEnabled) {
        console.log('[VivoService] Suppressed END_CONVERSATION keypass because autoEndCallEnabled is false');
        return;
      }
      this.callbacks.onKeyPassMatched?.({
        key: payload.key,
        text: payload.text,
        source: payload.source,
        confidence: payload.confidence
      });
    }));

    // Interruption
    unsub.push(c.on('turn.interrupted', () => {
      this.callbacks.onTurnInterrupted?.();
    }));

    // History tracking
    unsub.push(c.on('history.changed', ({ chatHistory }) => {
      this.callbacks.onHistoryChanged?.(chatHistory);
    }));

    // Errors
    unsub.push(c.on('error', (err) => {
      this.callbacks.onError?.(err);
    }));

    // Device events
    unsub.push(c.on('camera.enabled', ({ stream }) => {
      this.currentStream = stream;
      this.callbacks.onStreamReady?.(stream);
    }));

    unsub.push(c.on('microphone.enabled', ({ stream }) => {
      this.currentStream = stream;
      this.callbacks.onStreamReady?.(stream);
    }));

    this.unsubscribeList = unsub;
  }

  public async end(reason: string = 'user'): Promise<void> {
    if (this.client) {
      try {
        await this.client.session.end(reason);
      } catch (e) {
        console.warn('Error ending Vivo session:', e);
      }
    }
  }

  /**
   * إيقاف كامل: يلغي أي تشغيل جارٍ ثم يحرر الموارد.
   */
  public async destroy(): Promise<void> {
    this.startGeneration++;
    await this.teardown();
  }

  private async teardown(): Promise<void> {
    for (const unsub of this.unsubscribeList) {
      try { unsub(); } catch {}
    }
    this.unsubscribeList = [];

    if (this.currentStream) {
      try {
        this.currentStream.getTracks().forEach(t => {
          try {
            t.stop();
            t.enabled = false;
          } catch (e) {}
        });
      } catch (e) {}
      this.currentStream = null;
    }

    if (this.client) {
      try {
        await this.client.destroy();
      } catch (e) {
        console.warn('Error destroying Vivo client:', e);
      }
      this.client = null;
    }
    this.proactiveAdapter = null;
    this.currentStream = null;
  }
}
