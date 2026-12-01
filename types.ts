
export type Dialect = 'najdi' | 'hijazi' | 'southern' | 'eastern' | 'arabic' | 'english';
export type AppMode = 'chat' | 'live' | 'vision' | 'developer' | 'contact';
export type Language = 'ar' | 'en';

export interface Attachment {
  name: string;
  type: string;
  data: string; // base64
  url: string; // object URL for preview
}

export interface ContextSnippet {
  id: string;
  title: string;
  content: string;
  type: 'text' | 'url' | 'file' | 'json' | 'pdf' | 'markdown' | 'txt';
  url?: string;
  linked?: boolean;
  importedFromUrl?: boolean;
  importedAt?: number;
  category?: string;
  isPermanent?: boolean;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  attachments?: Attachment[];
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
  dialect: Dialect;
}

export interface AppConfig {
  dialect: Dialect;
  ttsEnabled: boolean;
  voice: string;
  speechSpeed: number;
  theme: 'light' | 'dark';
  colorTheme?: import('./themes').ColorTheme;
  mode: AppMode;
  language: Language;
  apiKey?: string;
  activeContextId?: string;
  activeContextIds?: string[];
  timerSaveInterval?: number; // in seconds
  urlData?: string;
  contextScope?: 'chat' | 'live' | 'all';
  autoEndCallEnabled?: boolean; // When false, calls are never disconnected automatically (KeyPass & triggers disabled)
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  plan?: 'free' | 'pro' | 'enterprise';
}

export interface SavedVideo {
  id: string;
  blob: Blob;
  thumbnailUrl: string;
  timestamp: number;
  duration: string;
  size: number;
}

export interface ServiceDefinition {
  id: string;
  category: 'media' | 'creative' | 'business' | 'content' | 'dev';
  title: string;
  description: string;
  icon: string;
  color: string;
  isPro?: boolean;
  isNew?: boolean;
  integrations?: string[];
  capabilities?: string[];
}

export type SimCallState = 'IDLE' | 'RINGING' | 'ACTIVE' | 'ENDED';

export interface SimTelephonyStatus {
  simInserted: boolean;
  carrier?: string;
  signalQuality: number;
  towerConnected: boolean;
  callState: SimCallState;
  callerNumber?: string;
  callerName?: string;
  activePort?: string;
  audioInputPort?: string;
  audioOutputPort?: string;
  autoAnswerEnabled?: boolean;
}
