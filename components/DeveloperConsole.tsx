
import React, { useState, useEffect, useRef } from 'react';
import SwaggerUI from 'swagger-ui-react';
import { AppConfig, User, ContextSnippet } from '../types';
import { swaggerSpec } from '../services/swaggerSpec';
import { TRANSLATIONS } from '../constants';
import { FINANCIAL_CLAIM_BLANK_TEMPLATE, PERMANENT_FINANCIAL_CLAIM_SNIPPET, PERMANENT_FINANCIAL_CLAIM_ID } from '../constants/financialClaim';
import { db, collection, addDoc, deleteDoc, doc, serverTimestamp, auth, signInWithPopup, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import KnowledgeTemplatesModal, { TemplateType } from './KnowledgeTemplatesModal';

interface DeveloperConsoleProps {
  config: AppConfig;
  onUpdateConfig?: (cfg: Partial<AppConfig>) => void;
  user: User | null;
  contextSnippets: ContextSnippet[];
  setContextSnippets: React.Dispatch<React.SetStateAction<ContextSnippet[]>>;
  onSelectContext?: (id: string | undefined) => void;
}

const DeveloperConsole: React.FC<DeveloperConsoleProps> = ({ config, onUpdateConfig, user, contextSnippets, setContextSnippets, onSelectContext }) => {
  const [apiKey, setApiKey] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'docs' | 'keys' | 'usage' | 'playground' | 'swagger' | 'context' | 'sharing'>('context');
  const [playgroundMode, setPlaygroundMode] = useState<'chat' | 'tts' | 'stt' | 'video'>('chat');

  // Sharing Link Generator states
  const [shareApiKey, setShareApiKey] = useState('');
  const [shareIsession, setShareIsession] = useState(false);
  const [shareScope, setShareScope] = useState<'all' | 'chat' | 'live'>('all');
  const [shareContext, setShareContext] = useState('');
  const [shareUrlData, setShareUrlData] = useState('');
  const [generatedShareUrl, setGeneratedShareUrl] = useState('');
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  // Auto-populate sharing states from active configurations
  useEffect(() => {
    if (config.apiKey) {
      setShareApiKey(config.apiKey);
    }
    setShareScope(config.contextScope || 'all');
  }, [config.apiKey, config.contextScope]);

  // Real-time link generator building
  useEffect(() => {
    const origin = window.location.origin;
    const params = new URLSearchParams();
    
    if (shareApiKey.trim()) {
      params.set('apiKey', shareApiKey.trim());
    }
    if (shareIsession) {
      params.set('isession', 'true');
    }
    if (shareScope !== 'all') {
      params.set('contextScope', shareScope);
    }
    if (shareContext.trim()) {
      params.set('context', shareContext.trim());
    }
    if (shareUrlData.trim()) {
      params.set('data', shareUrlData.trim());
    }
    
    const queryStr = params.toString();
    setGeneratedShareUrl(queryStr ? `${origin}/?${queryStr}` : `${origin}/`);
  }, [shareApiKey, shareIsession, shareScope, shareContext, shareUrlData]);
  const [testMessage, setTestMessage] = useState('');
  const [testResponse, setTestResponse] = useState('');
  const [testLoading, setTestLoading] = useState(false);
  const [testSystemInstruction, setTestSystemInstruction] = useState('');
  const [testVoice, setTestVoice] = useState('Puck');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [sttFile, setSttFile] = useState<File | null>(null);
  const [testContextData, setTestContextData] = useState('');
  const [streamEnabled, setStreamEnabled] = useState(false);
  const [usageStats, setUsageStats] = useState<any>(null);
  const [usageLogs, setUsageLogs] = useState<any[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [contextFilter, setContextFilter] = useState<'all' | 'smart_link' | 'websites' | 'documents'>('all');
  const [viewingSnippet, setViewingSnippet] = useState<ContextSnippet | null>(null);

  useEffect(() => {
    if (!user) {
      localStorage.setItem('lahja_context_snippets', JSON.stringify(contextSnippets));
    }
  }, [contextSnippets, user]);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(id);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  useEffect(() => {
    if (activeTab === 'usage' && apiKey) {
      fetchUsage();
    }
  }, [activeTab, apiKey]);

  const fetchUsage = async () => {
    try {
      const res = await fetch('/api/v1/usage', {
        headers: { 'X-Lahja-Key': apiKey }
      });
      const data = await res.json();
      setUsageStats(data.stats || {});
      setUsageLogs(data.logs || []);
    } catch (e) {
      console.error("Failed to fetch usage", e);
      setUsageLogs([]);
    }
  };

  const [newKeyName, setNewKeyName] = useState('Default App Key');
  const [newKeyPlan, setNewKeyPlan] = useState<'free' | 'pro' | 'enterprise'>('free');
  const [newGeminiKey, setNewGeminiKey] = useState('');
  const [newSnippetTitle, setNewSnippetTitle] = useState('');
  const [newSnippetContent, setNewSnippetContent] = useState('');
  const [newSnippetType, setNewSnippetType] = useState<'text' | 'url'>('text');
  const [newSnippetUrl, setNewSnippetUrl] = useState('');
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [newSnippetLinked, setNewSnippetLinked] = useState(true);
  const [reScrapingIds, setReScrapingIds] = useState<string[]>([]);
  const [snippetError, setSnippetError] = useState<{ message: string; field?: 'title' | 'content' | 'url' | 'all' } | null>(null);
  const [snippetSuccess, setSnippetSuccess] = useState<string | null>(null);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [selectedTemplateType, setSelectedTemplateType] = useState<TemplateType>('claim');
  const [contextSubTab, setContextSubTab] = useState<'text' | TemplateType>('text');

  const handleSaveTemplateAsKnowledge = async ({ title, content, category }: { title: string; content: string; category: string }) => {
    if (user) {
      try {
        const docRef = await addDoc(collection(db, 'snippets'), {
          title,
          content,
          type: 'markdown',
          linked: true,
          category,
          userId: user.id,
          createdAt: serverTimestamp()
        });
        const updatedActiveIds = Array.from(new Set([docRef.id, ...(config.activeContextIds || [])]));
        if (onSelectContext) onSelectContext(docRef.id);
        if (onUpdateConfig) onUpdateConfig({ activeContextId: docRef.id, activeContextIds: updatedActiveIds });
        try {
          localStorage.setItem('lahja_selected_knowledge_ids', JSON.stringify(updatedActiveIds));
        } catch (e) {}
        setSnippetSuccess(isRtl ? 'تم حفظ وإضافة نموذج المعرفة وتفعيله بنجاح!' : 'Knowledge template saved and activated successfully!');
        setTimeout(() => setSnippetSuccess(null), 4000);
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, 'snippets');
      }
    } else {
      const newSnippet: ContextSnippet = {
        id: Date.now().toString(),
        title,
        content,
        type: 'markdown',
        linked: true,
        category
      };
      const updatedActiveIds = Array.from(new Set([newSnippet.id, ...(config.activeContextIds || [])]));
      setContextSnippets(prev => [newSnippet, ...prev]);
      if (onSelectContext) onSelectContext(newSnippet.id);
      if (onUpdateConfig) onUpdateConfig({ activeContextId: newSnippet.id, activeContextIds: updatedActiveIds });
      try {
        localStorage.setItem('lahja_selected_knowledge_ids', JSON.stringify(updatedActiveIds));
      } catch (e) {}
      setSnippetSuccess(isRtl ? 'تم حفظ وإضافة نموذج المعرفة وتفعيله بنجاح!' : 'Knowledge template saved and activated successfully!');
      setTimeout(() => setSnippetSuccess(null), 4000);
    }
  };

  const handleInsertTemplateToEditor = (title: string, content: string) => {
    setNewSnippetType('text');
    setNewSnippetTitle(title);
    setNewSnippetContent(content);
    setNewSnippetLinked(true);
    setSnippetSuccess(isRtl ? 'تم إدراج بيانات النموذج في المحرر بنجاح!' : 'Template data inserted into editor successfully!');
    setTimeout(() => setSnippetSuccess(null), 4000);
  };

  useEffect(() => {
    // Load or generate a mock key for the user
    const savedKey = localStorage.getItem('lahja_dev_key');
    if (savedKey) {
      setApiKey(savedKey);
    } else {
      generateNewKey();
    }
  }, []);

  const generateNewKey = () => {
    fetch('/api/v1/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        name: newKeyName, 
        plan: newKeyPlan,
        gemini_key: newGeminiKey || undefined
      })
    })
    .then(res => res.json())
    .then(data => {
      setApiKey(data.key);
      localStorage.setItem('lahja_dev_key', data.key);
      setCopied(false);
      setNewGeminiKey('');
    })
    .catch(err => console.error('Failed to generate key', err));
  };

  const addSnippet = async () => {
    setSnippetError(null);
    setSnippetSuccess(null);

    const title = newSnippetTitle.trim();
    const content = newSnippetContent.trim();
    let urlToSave: string | undefined = undefined;

    // Validate inputs
    if (newSnippetType === 'text') {
      if (!title && !content) {
        setSnippetError({
          message: isRtl ? 'تنبيه: حقول العنوان والمحتوى فارغة، يرجى إدخال البيانات المطلوبة.' : 'Warning: Title and content are empty. Please fill in the required fields.',
          field: 'all'
        });
        return;
      }
      if (!title) {
        setSnippetError({
          message: isRtl ? 'تنبيه: يرجى كتابة عنوان للمحتوى قبل الحفظ.' : 'Warning: Please enter a title before saving.',
          field: 'title'
        });
        return;
      }
      if (!content) {
        setSnippetError({
          message: isRtl ? 'تنبيه: يرجى كتابة بيانات أو محتوى المعرفة قبل الحفظ.' : 'Warning: Please enter knowledge content or data before saving.',
          field: 'content'
        });
        return;
      }
    }

    let finalTitle = title;
    let finalContent = content;

    if (newSnippetType === 'url') {
      let targetUrl = newSnippetUrl.trim();
      if (!targetUrl) {
        setSnippetError({
          message: isRtl ? 'تنبيه: يرجى إدخال رابط الموقع (URL).' : 'Warning: Please enter a website URL.',
          field: 'url'
        });
        return;
      }
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        targetUrl = 'https://' + targetUrl;
      }
      urlToSave = targetUrl;
      
      setIsFetchingUrl(true);
      try {
        const response = await fetch(`/api/proxy-web-content?url=${encodeURIComponent(targetUrl)}`);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        if (data && data.content) {
          finalContent = data.content.trim();
        } else {
          finalContent = `Failed to scrape content from ${targetUrl}`;
        }
      } catch (err) {
        console.error("Failed to scrape URL data:", err);
        finalContent = `Error scraping URL data: ${err instanceof Error ? err.message : String(err)}`;
      } finally {
        setIsFetchingUrl(false);
      }

      if (!finalTitle) {
        // Generate a friendly title from URL
        try {
          const parsedUrl = new URL(targetUrl);
          finalTitle = parsedUrl.hostname + (parsedUrl.pathname !== '/' ? parsedUrl.pathname.substring(0, 15) : ' (Web Scraped)');
        } catch (e) {
          finalTitle = targetUrl.substring(0, 30);
        }
      }
    }

    if (!finalTitle) {
      finalTitle = 'Context ' + new Date().toLocaleDateString();
    }

    if (!finalContent) {
      setSnippetError({
        message: isRtl ? 'تنبيه: تعذر استخراج المحتوى، يرجى المحاولة مرة أخرى أو إدخاله نصياً.' : 'Warning: Failed to retrieve content, please try again or enter it as text.',
        field: 'content'
      });
      return;
    }

    if (user) {
      try {
        const docRef = await addDoc(collection(db, 'snippets'), {
          title: finalTitle,
          content: finalContent,
          type: newSnippetType,
          url: urlToSave || null,
          linked: newSnippetLinked,
          userId: user.id,
          createdAt: serverTimestamp()
        });
        const updatedActiveIds = Array.from(new Set([docRef.id, ...(config.activeContextIds || [])]));
        if (onSelectContext) {
          onSelectContext(docRef.id);
        }
        if (onUpdateConfig) {
          onUpdateConfig({ activeContextId: docRef.id, activeContextIds: updatedActiveIds });
        }
        try {
          localStorage.setItem('lahja_selected_knowledge_ids', JSON.stringify(updatedActiveIds));
        } catch(e) {}
        setNewSnippetTitle('');
        setNewSnippetContent('');
        setNewSnippetUrl('');
        setSnippetSuccess(isRtl ? 'تمت إضافة المعرفة وربطها وتفعيلها تلقائياً' : 'Knowledge added, linked, and activated automatically');
        setTimeout(() => setSnippetSuccess(null), 4000);
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, 'snippets');
      }
    } else {
      const newSnippet: ContextSnippet = {
        id: Date.now().toString(),
        title: finalTitle,
        content: finalContent,
        type: newSnippetType,
        url: urlToSave,
        linked: newSnippetLinked
      };
      const updatedActiveIds = Array.from(new Set([newSnippet.id, ...(config.activeContextIds || [])]));
      setContextSnippets(prev => [newSnippet, ...prev]);
      if (onSelectContext) {
        onSelectContext(newSnippet.id);
      }
      if (onUpdateConfig) {
        onUpdateConfig({ activeContextId: newSnippet.id, activeContextIds: updatedActiveIds });
      }
      try {
        localStorage.setItem('lahja_selected_knowledge_ids', JSON.stringify(updatedActiveIds));
      } catch(e) {}
      setNewSnippetTitle('');
      setNewSnippetContent('');
      setNewSnippetUrl('');
      setSnippetSuccess(isRtl ? 'تمت إضافة المعرفة وربطها وتفعيلها تلقائياً' : 'Knowledge added, linked, and activated automatically');
      setTimeout(() => setSnippetSuccess(null), 4000);
    }
  };

  const toggleSnippetLinked = async (id: string, currentLinked: boolean) => {
    const newLinked = !currentLinked;
    if (user) {
      try {
        const { updateDoc } = await import('../firebase');
        await updateDoc(doc(db, 'snippets', id), {
          linked: newLinked
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `snippets/${id}`);
      }
    } else {
      setContextSnippets(prev => prev.map(s => s.id === id ? { ...s, linked: newLinked } : s));
    }
  };

  const handleInsertFinancialClaimTemplate = () => {
    setNewSnippetType('text');
    setNewSnippetTitle(isRtl ? 'مطالبة مالية رسمية - [اسم المشروع أو العميل]' : 'Financial Claim - [Client/Project]');
    setNewSnippetContent(FINANCIAL_CLAIM_BLANK_TEMPLATE);
    setNewSnippetLinked(true);
    setSnippetError(null);
    setSnippetSuccess(isRtl ? 'تم إدراج هيكل المطالبة المالية بنجاح! يمكنك الآن تعديل البنود والأرقام وحفظها.' : 'Financial claim template inserted successfully! You can now edit and save it.');
    setTimeout(() => setSnippetSuccess(null), 4000);
  };

  const handleInsertFinancialClaimExample = async () => {
    const existing = contextSnippets.find(s => s.id === PERMANENT_FINANCIAL_CLAIM_ID || (s.title && s.title.includes('مطالبة مالية')));
    if (existing) {
      if (!existing.linked) {
        await toggleSnippetLinked(existing.id, false);
      }
      if (onSelectContext) onSelectContext(existing.id);
      if (onUpdateConfig) onUpdateConfig({ activeContextId: existing.id });
      setSnippetSuccess(isRtl ? 'تم تفعيل مثال المطالبة المالية المعتمد في جزء المعرفة والمكالمة!' : 'Financial claim example activated in knowledge and call!');
      setTimeout(() => setSnippetSuccess(null), 4000);
      return;
    }

    if (user) {
      try {
        const docRef = await addDoc(collection(db, 'snippets'), {
          title: PERMANENT_FINANCIAL_CLAIM_SNIPPET.title,
          content: PERMANENT_FINANCIAL_CLAIM_SNIPPET.content,
          type: PERMANENT_FINANCIAL_CLAIM_SNIPPET.type,
          linked: true,
          isPermanent: true,
          category: 'financial_claim',
          userId: user.id,
          createdAt: serverTimestamp()
        });
        if (onSelectContext) onSelectContext(docRef.id);
        if (onUpdateConfig) onUpdateConfig({ activeContextId: docRef.id });
      } catch (e) {
        console.error(e);
      }
    } else {
      setContextSnippets(prev => [PERMANENT_FINANCIAL_CLAIM_SNIPPET, ...prev]);
      try {
        localStorage.setItem('lahja_context_snippets', JSON.stringify([PERMANENT_FINANCIAL_CLAIM_SNIPPET, ...contextSnippets]));
      } catch (e) {}
      if (onSelectContext) onSelectContext(PERMANENT_FINANCIAL_CLAIM_ID);
      if (onUpdateConfig) onUpdateConfig({ activeContextId: PERMANENT_FINANCIAL_CLAIM_ID });
    }
    setSnippetSuccess(isRtl ? 'تم تخزين وتفعيل مثال المطالبة المالية المعتمد في جزء المعرفة بنجاح!' : 'Permanent financial claim saved and activated!');
    setTimeout(() => setSnippetSuccess(null), 4000);
  };

  const reScrapeSnippet = async (snippet: ContextSnippet) => {
    if (snippet.type !== 'url' || !snippet.url) return;
    setReScrapingIds(prev => [...prev, snippet.id]);
    try {
      const response = await fetch(`/api/proxy-web-content?url=${encodeURIComponent(snippet.url)}`);
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      const data = await response.json();
      if (data && data.content) {
        const updatedContent = data.content.trim();
        if (user) {
          const { updateDoc } = await import('../firebase');
          await updateDoc(doc(db, 'snippets', snippet.id), {
            content: updatedContent
          });
        } else {
          setContextSnippets(prev => prev.map(s => s.id === snippet.id ? { ...s, content: updatedContent } : s));
        }
      }
    } catch (err) {
      console.error("Failed to re-scrape snippet:", err);
    } finally {
      setReScrapingIds(prev => prev.filter(id => id !== snippet.id));
    }
  };

  const deleteSnippet = async (id: string) => {
    if (user) {
      try {
        await deleteDoc(doc(db, 'snippets', id));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `snippets/${id}`);
      }
    } else {
      setContextSnippets(prev => prev.filter(s => s.id !== id));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    
    try {
      // Import dynamically if needed, or assume it's imported at the top
      const { parseSingleFile } = await import('../services/fileParser');
      
      const newSnippetsToAdd = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        try {
          const parsed = await parseSingleFile(file);
          if (parsed && parsed.content) {
             if (user) {
               const docRef = await addDoc(collection(db, 'snippets'), {
                 title: parsed.title,
                 content: parsed.content.trim(),
                 linked: true,
                 userId: user.id,
                 createdAt: serverTimestamp()
               });
               // Auto-select the newly uploaded snippet if it's the first one
               if (i === 0) {
                 if (onSelectContext) onSelectContext(docRef.id);
                 if (onUpdateConfig) onUpdateConfig({ activeContextId: docRef.id });
               }
             } else {
               newSnippetsToAdd.push({
                 id: Date.now().toString() + '-' + i,
                 title: parsed.title,
                 content: parsed.content.trim(),
                 linked: true
               });
             }
          }
        } catch (err) {
          console.error("Failed to parse file", file.name, err);
        }
      }
      
      if (!user && newSnippetsToAdd.length > 0) {
        setContextSnippets(prev => [...newSnippetsToAdd, ...prev]);
        if (newSnippetsToAdd.length > 0) {
           if (onSelectContext) onSelectContext(newSnippetsToAdd[0].id);
           if (onUpdateConfig) onUpdateConfig({ activeContextId: newSnippetsToAdd[0].id });
        }
      }
    } catch (err) {
      console.error("Error loading parser or saving files", err);
    } finally {
      setIsUploading(false);
      // Reset input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e) {
      console.error("Login failed:", e);
    }
  };

  const applySnippet = (content: string) => {
    setTestContextData(content);
    setActiveTab('playground');
    setPlaygroundMode('chat');
  };

  const applyToInterface = (id: string) => {
    if (onSelectContext) {
      onSelectContext(id);
    }
    if (onUpdateConfig) {
      onUpdateConfig({ activeContextId: id });
    }
    // Also ensure this snippet is linked so it directly feeds the model
    const target = contextSnippets.find(s => s.id === id);
    if (target && !target.linked) {
      toggleSnippetLinked(id, false);
    }
  };

  const copyKey = () => {
    navigator.clipboard.writeText(apiKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTestChat = async () => {
    if (!testMessage) return;
    setTestLoading(true);
    setTestResponse('');
    try {
      if (streamEnabled) {
        const res = await fetch('/api/v1/chat', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'X-Lahja-Key': apiKey
          },
          body: JSON.stringify({
            message: testMessage,
            dialect: config.dialect,
            knowledge_context: testContextData || undefined,
            system_instruction: testSystemInstruction || undefined,
            stream: true
          })
        });

        if (!res.body) throw new Error('No response body');
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let done = false;

        while (!done) {
          const { value, done: doneReading } = await reader.read();
          done = doneReading;
          const chunkValue = decoder.decode(value, { stream: true });
          
          // Parse SSE format (data: {...})
          const lines = chunkValue.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const dataStr = line.slice(6);
              if (dataStr === '[DONE]') break;
              try {
                const data = JSON.parse(dataStr);
                const content = data.choices[0].delta.content;
                if (content) {
                  setTestResponse(prev => prev + content);
                }
              } catch (e) {
                // ignore incomplete JSON
              }
            }
          }
        }
      } else {
        const res = await fetch('/api/v1/chat', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'X-Lahja-Key': apiKey
          },
          body: JSON.stringify({
            message: testMessage,
            dialect: config.dialect,
            knowledge_context: testContextData || undefined,
            system_instruction: testSystemInstruction || undefined
          })
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        setTestResponse(data.choices[0].message.content);
      }
    } catch (err: any) {
      setTestResponse('Error: ' + err.message);
    } finally {
      setTestLoading(false);
    }
  };

  const handleTestSTT = async () => {
    if (!sttFile) return;
    setTestLoading(true);
    setTestResponse('');
    try {
      const reader = new FileReader();
      reader.readAsDataURL(sttFile);
      reader.onload = async () => {
        try {
          const base64 = reader.result as string;
          const res = await fetch('/api/v1/stt', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'X-Lahja-Key': apiKey
            },
            body: JSON.stringify({
              audio_data: base64,
              mime_type: sttFile.type || 'audio/mp3'
            })
          });
          const data = await res.json();
          if (data.error) throw new Error(data.error);
          setTestResponse(data.text);
        } catch (err: any) {
          setTestResponse('Error: ' + err.message);
        } finally {
          setTestLoading(false);
        }
      };
      reader.onerror = () => {
        setTestResponse('Error: Failed to read file');
        setTestLoading(false);
      };
    } catch (err: any) {
      setTestResponse('Error: ' + err.message);
      setTestLoading(false);
    }
  };

  const handleTestVideo = async () => {
    if (!testMessage) return;
    setTestLoading(true);
    setVideoUrl(null);
    try {
      const res = await fetch('/api/v1/video', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'X-Lahja-Key': apiKey
        },
        body: JSON.stringify({
          prompt: testMessage,
          resolution: '720p'
        })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      
      // The URL returned needs an API key to fetch if it's a Google URI
      // We'll proxy it via a simple fetch here to get a blob URL for display, or try direct if public
      // Since we can't easily proxy in this client-side code without a backend proxy, 
      // let's try to fetch it with the key header and create a blob.
      
      if (data.data && data.data[0].url) {
         // Use the proxy to fetch the video with the API key header securely
         const proxyUrl = `/api/v1/proxy-video?url=${encodeURIComponent(data.data[0].url)}`;
         setVideoUrl(proxyUrl);
      }
      
    } catch (err: any) {
      setTestResponse('Error: ' + err.message);
    } finally {
      setTestLoading(false);
    }
  };

  const handleTestTTS = async () => {
    if (!testMessage) return;
    setTestLoading(true);
    setAudioUrl(null);
    try {
      const res = await fetch('/api/v1/tts', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'X-Lahja-Key': apiKey
        },
        body: JSON.stringify({
          text: testMessage,
          voice: testVoice
        })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      
      const byteCharacters = atob(data.audio_base64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'audio/wav' });
      
      const url = URL.createObjectURL(blob);
      setAudioUrl(url);

    } catch (err: any) {
      setTestResponse('Error: ' + err.message);
    } finally {
      setTestLoading(false);
    }
  };

  const baseUrl = window.location.origin;

  const isRtl = config.language === 'ar';
  const t = config.language === 'ar' ? {
    docs: 'التوثيق',
    keys: 'مفاتيح API',
    usage: 'الاستخدام',
    playground: 'المختبر',
    currentKey: 'مفتاح API الحالي',
    generateNew: 'توليد مفتاح جديد',
    keyName: 'اسم المفتاح',
    plan: 'الباقة',
    geminiKey: 'مفتاح LAHJA(اختياري)',
    generate: 'توليد المفتاح',
    copy: 'نسخ',
    copied: 'تم النسخ!',
    testEndpoint: 'اختبار النقطة البرمجية',
    send: 'إرسال',
    response: 'الاستجابة',
    loading: 'جاري التحميل...',
    dialect: 'اللهجة',
    stream: 'بث حي (Streaming)',
    voice: 'الصوت',
    text: 'النص',
    audio: 'صوت',
    video: 'فيديو',
    prompt: 'الأمر (Prompt)',
    resolution: 'الدقة',
    sttFile: 'ملف صوتي',
    transcribe: 'تحويل لنص',
    usageStats: 'إحصائيات الاستخدام',
    totalRequests: 'إجمالي الطلبات',
    tokensUsed: 'التوكنز المستهلكة',
    lastUsed: 'آخر استخدام',
    noLogs: 'لا توجد سجلات حالياً',
    secureToken: 'توكن آمن',
    secureTokenDesc: 'إذا كان مفتاحك يبدأ بـ lahja_v1.، فهو توكن مشفر يحتوي على مفتاح LAHJAالخاص بك.',
    keepSecret: 'حافظ على سرية هذا المفتاح!',
    swaggerUI: 'Swagger UI',
    swaggerDesc: 'توثيق تفاعلي واختبار مباشر للواجهات البرمجية.'
  } : {
    docs: 'Documentation',
    keys: 'API Keys',
    usage: 'Usage',
    playground: 'Playground',
    currentKey: 'Your Active API Key',
    generateNew: 'Generate New API Key',
    keyName: 'Key Name',
    plan: 'Plan',
    geminiKey: 'Custom LAHJAAPI Key (Optional)',
    generate: 'Generate Key',
    copy: 'Copy',
    copied: 'Copied!',
    testEndpoint: 'Test Endpoint',
    send: 'Send Request',
    response: 'Response',
    loading: 'Loading...',
    dialect: 'Dialect',
    stream: 'Stream Response',
    voice: 'Voice',
    text: 'Text',
    audio: 'Audio',
    video: 'Video',
    prompt: 'Prompt',
    resolution: 'Resolution',
    sttFile: 'Audio File',
    transcribe: 'Transcribe',
    usageStats: 'Usage Statistics',
    totalRequests: 'Total Requests',
    tokensUsed: 'Tokens Used',
    lastUsed: 'Last Used',
    noLogs: 'No usage logs found',
    secureToken: 'Secure Token',
    secureTokenDesc: 'If your key starts with lahja_v1., it is a secure encrypted token that may contain your own LAHJAAPI key.',
    keepSecret: 'Keep this key secret!',
    swaggerUI: 'Swagger UI',
    swaggerDesc: 'Interactive API documentation and testing.'
  };

  return (
    <div className={`flex flex-col h-full bg-gray-50 dark:bg-zinc-900 overflow-hidden ${isRtl ? 'rtl' : 'ltr'}`}>
      {/* Header */}
      <header className="bg-white dark:bg-zinc-800 border-b border-gray-100 dark:border-gray-700 px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg sm:text-xl font-black tracking-tight">{isRtl ? 'لوحة المطورين' : 'Developer Console'}</h1>
          <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">Mohassil API v1.0</p>
        </div>
        
        <div className="flex bg-gray-100 dark:bg-zinc-900 p-1 rounded-xl w-full sm:w-auto overflow-x-auto no-scrollbar gap-1">
          <button 
            onClick={() => setActiveTab('context')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'context' ? 'bg-white dark:bg-zinc-800 shadow-sm text-emerald-500 font-extrabold' : 'text-gray-500 hover:text-gray-700'}`}
          >
            {isRtl ? 'مستودع المعرفة' : 'Knowledge Hub'}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
        <div className="max-w-6xl mx-auto">
          {/* Context Tab */}
        {activeTab === 'context' && (
          <div className="space-y-6 animate-fadeIn font-sans">
            {/* Form Templates Banner & Launcher Grid */}
            <div className="bg-gradient-to-br from-emerald-500/10 via-zinc-900/5 to-emerald-500/5 dark:from-emerald-950/40 dark:via-zinc-900/80 dark:to-zinc-900 p-5 sm:p-6 rounded-2xl border border-emerald-500/30 shadow-sm relative overflow-hidden">
              <div className="mb-4">
                <h3 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white">
                  <span>{isRtl ? 'قوالب ونماذج إدخال البيانات المعتمدة' : 'Approved Input Formats'}</span>
                </h3>
              </div>

              {/* Quick Template Launchers Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 pt-2 border-t border-zinc-200/60 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setContextSubTab('text')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'text'
                      ? 'bg-emerald-500/10 dark:bg-emerald-500/20 border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold shadow-xs ring-1 ring-emerald-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-emerald-500/50 dark:hover:border-emerald-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'نصي' : 'Text'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'إدخال نص حر أو روابط' : 'Free text & web links'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextSubTab('claim')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'claim'
                      ? 'bg-emerald-500/10 dark:bg-emerald-500/20 border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold shadow-xs ring-1 ring-emerald-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-emerald-500/50 dark:hover:border-emerald-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'مطالبة مالية ومديونية' : 'Financial Claim'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'هوية، مبلغ، متبقي، مهلة' : 'ID, total, remaining, due date'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextSubTab('warning')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'warning'
                      ? 'bg-amber-500/10 dark:bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-400 font-bold shadow-xs ring-1 ring-amber-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-amber-500/50 dark:hover:border-amber-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'إنذار سداد ومهلة' : 'Payment Warning'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'رقم قضية، مهلة نهائية، محكمة' : 'Case No, final deadline, court'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextSubTab('installments')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'installments'
                      ? 'bg-blue-500/10 dark:bg-blue-500/20 border-blue-500 text-blue-600 dark:text-blue-400 font-bold shadow-xs ring-1 ring-blue-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-blue-500/50 dark:hover:border-blue-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'جدولة مديونية وأقساط' : 'Installments Plan'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'دفعة، أقساط، قسط شهري' : 'Downpayment, monthly amount'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextSubTab('settlement')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'settlement'
                      ? 'bg-indigo-500/10 dark:bg-indigo-500/20 border-indigo-500 text-indigo-600 dark:text-indigo-400 font-bold shadow-xs ring-1 ring-indigo-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-indigo-500/50 dark:hover:border-indigo-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'تسوية وخصم مالي' : 'Settlement'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'خصم %، صافي تسوية، صلاحية' : 'Discount %, net settlement'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextSubTab('promissory')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'promissory'
                      ? 'bg-purple-500/10 dark:bg-purple-500/20 border-purple-500 text-purple-600 dark:text-purple-400 font-bold shadow-xs ring-1 ring-purple-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-purple-500/50 dark:hover:border-purple-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'إقرار دين وسند لأمر' : 'Promissory Note'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'تفقيط، سند نافذ، استحقاق' : 'Amount in words, Nafez ID'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextSubTab('guarantor')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'guarantor'
                      ? 'bg-rose-500/10 dark:bg-rose-500/20 border-rose-500 text-rose-600 dark:text-rose-400 font-bold shadow-xs ring-1 ring-rose-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-rose-500/50 dark:hover:border-rose-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'كفالة حضورية وغرم' : 'Guarantor'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'هوية الكفيل، أصيل الدين' : 'Guarantor ID, primary debtor'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextSubTab('waiver')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'waiver'
                      ? 'bg-teal-500/10 dark:bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-400 font-bold shadow-xs ring-1 ring-teal-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-teal-500/50 dark:hover:border-teal-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'إبراء ذمة وتنازل' : 'Waiver & Release'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'مبلغ مسدد، معفى، إغلاق' : 'Paid amount, waived amount'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextSubTab('call_log')}
                  className={`p-3 rounded-xl border transition-all text-right flex flex-col gap-1 group ${
                    contextSubTab === 'call_log'
                      ? 'bg-cyan-500/10 dark:bg-cyan-500/20 border-cyan-500 text-cyan-600 dark:text-cyan-400 font-bold shadow-xs ring-1 ring-cyan-500/30'
                      : 'bg-white dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700/80 hover:border-cyan-500/50 dark:hover:border-cyan-500/50 hover:shadow-md'
                  }`}
                >
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{isRtl ? 'سجل وتوجيهات مكالمة' : 'Call Script Log'}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{isRtl ? 'أيام تأخير، سيناريو ذكي' : 'Overdue days, agent script'}</span>
                </button>
              </div>
            </div>

            {/* Inline Template Form when a template button is selected */}
            {contextSubTab !== 'text' && (
              <KnowledgeTemplatesModal
                inline={true}
                isOpen={true}
                onClose={() => setContextSubTab('text')}
                language={config.language || 'ar'}
                initialTemplate={contextSubTab as TemplateType}
                onSaveAsKnowledge={handleSaveTemplateAsKnowledge}
                onInsertIntoEditor={handleInsertTemplateToEditor}
              />
            )}

            {/* SubTab: Free Text & Links Entry */}
            {contextSubTab === 'text' && (
              <div className="bg-white dark:bg-zinc-800 p-6 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm">
                <h3 className="text-lg font-bold mb-4">{isRtl ? 'إضافة بيانات سياق حرة أو روابط' : 'Add Free Text or Web Links'}</h3>
              
              {/* Type Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex bg-gray-100 dark:bg-zinc-900 p-1 rounded-xl w-fit">
                  <button
                    type="button"
                    onClick={() => setNewSnippetType('text')}
                    className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${newSnippetType === 'text' ? 'bg-white dark:bg-zinc-800 shadow-sm text-emerald-500' : 'text-gray-500 hover:text-gray-700'}`}
                  >
                    {isRtl ? 'نصي' : 'Text'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {newSnippetType === 'url' ? (
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'رابط الموقع (URL)' : 'Website URL'}</label>
                    <input
                      type="text"
                      value={newSnippetUrl}
                      onChange={(e) => {
                        setNewSnippetUrl(e.target.value);
                        if (snippetError) setSnippetError(null);
                      }}
                      placeholder={isRtl ? 'مثلاً: asg.lahjai.net' : 'e.g., asg.lahjai.net'}
                      className={`w-full bg-gray-50 dark:bg-zinc-900 border rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 outline-none transition-all ${
                        snippetError && (snippetError.field === 'url' || snippetError.field === 'all')
                          ? 'border-rose-500 ring-2 ring-rose-500/20'
                          : 'border-gray-200 dark:border-gray-700 focus:ring-2 focus:ring-emerald-500'
                      }`}
                    />
                    <p className="text-[10px] text-gray-400 mt-1">
                      {isRtl ? 'سيقوم النظام بسحب وقراءة صفحات الويب كاملة وترتيبها تلقائياً.' : 'The system will automatically scrape and organize the website pages.'}
                    </p>
                  </div>
                ) : null}

                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'العنوان' : 'Title'}</label>
                  <input
                    type="text"
                    value={newSnippetTitle}
                    onChange={(e) => {
                      setNewSnippetTitle(e.target.value);
                      if (snippetError) setSnippetError(null);
                    }}
                    placeholder={newSnippetType === 'url' ? (isRtl ? 'اختياري: سيتم استخراجه تلقائياً إن ترك فارغاً' : 'Optional: will be auto-extracted if left empty') : (isRtl ? 'مثلاً: معلومات عن المنتج' : 'e.g., Product Information')}
                    className={`w-full bg-gray-50 dark:bg-zinc-900 border rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 outline-none transition-all ${
                      snippetError && (snippetError.field === 'title' || snippetError.field === 'all')
                        ? 'border-rose-500 ring-2 ring-rose-500/20'
                        : 'border-gray-200 dark:border-gray-700 focus:ring-2 focus:ring-emerald-500'
                    }`}
                  />
                </div>

                {newSnippetType === 'text' ? (
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'المحتوى (البيانات)' : 'Content (Data)'}</label>
                    <textarea
                      value={newSnippetContent}
                      onChange={(e) => {
                        setNewSnippetContent(e.target.value);
                        if (snippetError) setSnippetError(null);
                      }}
                      placeholder={isRtl ? 'أدخل البيانات التي تريد إضافتها فوق الـ prompt...' : 'Enter the data you want to add on top of the prompt...'}
                      className={`w-full bg-gray-50 dark:bg-zinc-900 border rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 outline-none transition-all ${
                        snippetError && (snippetError.field === 'content' || snippetError.field === 'all')
                          ? 'border-rose-500 ring-2 ring-rose-500/20'
                          : 'border-gray-200 dark:border-gray-700 focus:ring-2 focus:ring-emerald-500'
                      }`}
                      rows={5}
                    />
                  </div>
                ) : null}

                {/* Notification Alert Banner if validation fails or succeeds */}
                {snippetError && (
                  <div 
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3 text-xs font-bold animate-in fade-in slide-in-from-top-1 duration-200 shadow-sm"
                  >
                    <span>{snippetError.message}</span>
                    <button 
                      type="button" 
                      onClick={() => setSnippetError(null)}
                      className="text-rose-400 hover:text-rose-600 dark:hover:text-rose-200 p-1"
                    >
                      <i className="fa-solid fa-xmark text-xs"></i>
                    </button>
                  </div>
                )}

                {snippetSuccess && (
                  <div 
                    role="status"
                    className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3 text-xs font-bold animate-in fade-in slide-in-from-top-1 duration-200 shadow-sm"
                  >
                    <span>{snippetSuccess}</span>
                    <button 
                      type="button" 
                      onClick={() => setSnippetSuccess(null)}
                      className="text-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-200 p-1"
                    >
                      <i className="fa-solid fa-xmark text-xs"></i>
                    </button>
                  </div>
                )}

                {/* Link directly to calls toggle */}
                <div className="flex items-center gap-2 py-2">
                  <input
                    type="checkbox"
                    id="newSnippetLinkedToggle"
                    checked={newSnippetLinked}
                    onChange={(e) => setNewSnippetLinked(e.target.checked)}
                    className="rounded text-emerald-500 focus:ring-emerald-500 h-4 w-4"
                  />
                  <label htmlFor="newSnippetLinkedToggle" className="text-xs font-bold text-gray-600 dark:text-gray-300">
                    {isRtl ? 'ربط هذا السياق بالمكالمة والمحادثة تلقائياً' : 'Link this context to the call and conversation automatically'}
                  </label>
                </div>

                <div className="flex items-center gap-4">
                  <button
                    onClick={addSnippet}
                    disabled={isFetchingUrl}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-xl font-bold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-sm active:scale-[0.99]"
                  >
                    {isFetchingUrl && <i className="fa-solid fa-spinner fa-spin"></i>}
                    {isFetchingUrl 
                      ? (isRtl ? 'جاري سحب محتوى الموقع وترتيبه...' : 'Scraping and organizing site...')
                      : (newSnippetType === 'url' ? (isRtl ? 'سحب وإضافة الموقع' : 'Scrape & Add Site') : (isRtl ? 'حفظ في مكتبة المعرفة' : 'Save to Knowledge Library'))}
                  </button>
                  
                  {newSnippetType === 'text' && (
                    <>
                      <input 
                        type="file" 
                        ref={fileInputRef} 
                        onChange={handleFileUpload} 
                        className="hidden" 
                        accept=".txt,.md,.json,.csv,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                        multiple
                      />
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        className="bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-750 text-zinc-700 dark:text-zinc-300 px-6 py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2"
                      >
                        {isUploading && <i className="fa-solid fa-spinner fa-spin"></i>}
                        {isRtl ? 'رفع ملف' : 'Upload File'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
            )}

            {/* Dedicated Smart Link Imported Banner */}
            {contextSnippets.some(s => s.importedFromUrl) && (
              <div className="bg-gradient-to-r from-purple-500/10 via-emerald-500/5 to-transparent p-5 rounded-2xl border border-purple-500/15 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-fadeIn">
                <div>
                  <h4 className="text-sm font-black text-purple-950 dark:text-purple-300">
                    {isRtl ? 'نشط: تم تهيئة مصادر المعرفة المجلوبة تلقائياً' : 'Active: Auto-Imported Context Active'}
                  </h4>
                  <p className="text-xs text-purple-700/80 dark:text-purple-400/80 mt-1 leading-relaxed max-w-2xl">
                    {isRtl 
                      ? 'لقد تم الكشف عن معلمات سياق المعرفة النشطة في رابط المشاركة الذكي. تم جلب محتوى المواقع والنصوص وحقنها تلقائياً لتزويد الوكيل الصوتي بأحدث المعلومات والبيانات.'
                      : 'Active knowledge context parameters detected in the shared smart link. Website contents and custom texts have been crawled, parsed, and injected automatically.'}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <span className="bg-purple-500/10 text-purple-600 dark:text-purple-400 font-mono text-[11px] font-extrabold px-3 py-1.5 rounded-lg border border-purple-500/10">
                    {contextSnippets.filter(s => s.importedFromUrl).length} {isRtl ? 'مصادر نشطة' : 'Active Sources'}
                  </span>
                </div>
              </div>
            )}

            {/* Filter segments & Stats */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-zinc-800 p-4 rounded-2xl border border-gray-100 dark:border-gray-700/60 shadow-xs animate-fadeIn">
              <div className="flex flex-wrap bg-gray-100 dark:bg-zinc-900 p-1 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setContextFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${contextFilter === 'all' ? 'bg-white dark:bg-zinc-800 text-emerald-500 shadow-sm font-extrabold' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  {isRtl ? 'الكل' : 'All'} ({contextSnippets.length})
                </button>
                <button
                  type="button"
                  onClick={() => setContextFilter('documents')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${contextFilter === 'documents' ? 'bg-white dark:bg-zinc-800 text-emerald-500 shadow-sm font-extrabold' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  {isRtl ? 'المستندات والنصوص' : 'Docs & Texts'} ({contextSnippets.filter(s => s.type !== 'url').length})
                </button>
              </div>

              <div className="text-[11px] text-gray-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                {isRtl ? `عرض: ${
                  [...contextSnippets]
                    .filter(snippet => {
                      if (contextFilter === 'smart_link') return !!snippet.importedFromUrl;
                      if (contextFilter === 'websites') return snippet.type === 'url';
                      if (contextFilter === 'documents') return snippet.type !== 'url';
                      return true;
                    }).length
                } من أصل ${contextSnippets.length}` : `Showing ${
                  [...contextSnippets]
                    .filter(snippet => {
                      if (contextFilter === 'smart_link') return !!snippet.importedFromUrl;
                      if (contextFilter === 'websites') return snippet.type === 'url';
                      if (contextFilter === 'documents') return snippet.type !== 'url';
                      return true;
                    }).length
                } of ${contextSnippets.length}`}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[...contextSnippets]
                .sort((a, b) => {
                  const aImport = a.importedFromUrl ? 1 : 0;
                  const bImport = b.importedFromUrl ? 1 : 0;
                  if (aImport !== bImport) return bImport - aImport;
                  return 0;
                })
                .filter(snippet => {
                  if (contextFilter === 'smart_link') return !!snippet.importedFromUrl;
                  if (contextFilter === 'websites') return snippet.type === 'url';
                  if (contextFilter === 'documents') return snippet.type !== 'url';
                  return true;
                })
                .map(snippet => (
                  <div key={snippet.id} className={`p-5 rounded-2xl border transition-all group relative flex flex-col justify-between min-h-[220px] ${
                    snippet.importedFromUrl 
                      ? 'bg-gradient-to-br from-purple-50/30 to-white dark:from-purple-950/10 dark:to-zinc-800 border-purple-500/20 shadow-md ring-1 ring-purple-500/5 hover:shadow-lg' 
                      : 'bg-white dark:bg-zinc-800 border-gray-100 dark:border-gray-700 shadow-sm hover:shadow-md'
                  }`}>
                    <div>
                      <div className="flex items-start justify-between mb-3 gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-2">
                            {snippet.type === 'url' ? (
                              <span className="bg-blue-500/10 text-blue-500 text-[10px] px-2 py-0.5 rounded-md font-bold">
                                {isRtl ? 'موقع ويب' : 'Website'}
                              </span>
                            ) : (
                              <span className="bg-emerald-500/10 text-emerald-500 text-[10px] px-2 py-0.5 rounded-md font-bold">
                                {isRtl ? 'ملف/نص' : 'Document'}
                              </span>
                            )}
                            
                            {/* Call connection state badge */}
                            <span className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${snippet.linked ? 'bg-indigo-500/10 text-indigo-500' : 'bg-gray-100 dark:bg-zinc-700 text-gray-400 dark:text-zinc-500'}`}>
                              {snippet.linked ? (isRtl ? 'مرتبط بالمكالمة' : 'Linked to Call') : (isRtl ? 'غير مرتبط' : 'Not Linked')}
                            </span>

                            {/* Smart Link Badge */}
                            {snippet.importedFromUrl && (
                              <span className="bg-purple-500/10 text-purple-600 dark:text-purple-400 text-[10px] px-2 py-0.5 rounded-md font-extrabold border border-purple-500/15">
                                {isRtl ? 'رابط ذكي' : 'Smart Link'}
                              </span>
                            )}

                            {/* Financial Claim Badge */}
                            {(snippet.category === 'financial_claim' || snippet.id === PERMANENT_FINANCIAL_CLAIM_ID || (snippet.title && snippet.title.includes('مطالبة مالية'))) && (
                              <span className="bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] px-2 py-0.5 rounded-md font-extrabold border border-amber-500/20">
                                {isRtl ? 'قالب مطالبة مالية' : 'Financial Claim'}
                              </span>
                            )}
                          </div>
                        <h4 className="font-bold text-zinc-900 dark:text-white line-clamp-1">{snippet.title}</h4>
                        {snippet.url && (
                          <a href={snippet.url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-zinc-400 hover:text-emerald-500 underline truncate block max-w-[200px] mt-0.5">
                            {snippet.url}
                          </a>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-1 shrink-0">
                        {snippet.type === 'url' && snippet.url && (
                          <button
                            onClick={() => reScrapeSnippet(snippet)}
                            disabled={reScrapingIds.includes(snippet.id)}
                            className="w-8 h-8 flex items-center justify-center text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 rounded-lg transition-all"
                            title={isRtl ? 'تحديث وسحب البيانات مجدداً' : 'Re-scrape URL content'}
                          >
                            <i className={`fa-solid fa-arrows-rotate text-xs ${reScrapingIds.includes(snippet.id) ? 'fa-spin text-emerald-500' : ''}`}></i>
                          </button>
                        )}
                        <button 
                          onClick={() => deleteSnippet(snippet.id)}
                          className="w-8 h-8 flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-all"
                          title={isRtl ? 'حذف' : 'Delete'}
                        >
                          <i className="fa-solid fa-trash-can text-xs"></i>
                        </button>
                      </div>
                    </div>
                    
                    <p className="text-sm text-zinc-800 dark:text-zinc-300 line-clamp-3 mb-2">{snippet.content}</p>
                    <button
                      type="button"
                      onClick={() => setViewingSnippet(snippet)}
                      className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:underline flex items-center gap-1 mb-4 transition-all"
                    >
                      {isRtl ? 'عرض كامل المحتوى المجلوب' : 'View full fetched content'}
                    </button>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-gray-100 dark:border-zinc-700">
                    {/* Link to Call switch checkbox inside Card */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-500">{isRtl ? 'ربط بالمكالمة/المحادثة' : 'Link to Call/Chat'}</span>
                      <button
                        onClick={() => toggleSnippetLinked(snippet.id, !!snippet.linked)}
                        className={`w-12 h-6 rounded-full p-0.5 transition-all ${snippet.linked ? 'bg-emerald-500 flex justify-end' : 'bg-gray-200 dark:bg-zinc-700 flex justify-start'}`}
                      >
                        <span className="w-5 h-5 bg-white rounded-full shadow-md"></span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyToClipboard(snippet.content, snippet.id)}
                        className="flex-1 py-2 bg-gray-100 dark:bg-zinc-900 hover:bg-gray-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-400 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                        title={isRtl ? 'نسخ المحتوى' : 'Copy content'}
                      >
                        {copiedCode === snippet.id && <i className="fa-solid fa-check text-emerald-500 text-xs"></i>}
                        <span>{copiedCode === snippet.id ? (isRtl ? 'تم النسخ!' : 'Copied!') : (isRtl ? 'نسخ المحتوى' : 'Copy Content')}</span>
                      </button>

                      {(snippet.category === 'financial_claim' || snippet.id === PERMANENT_FINANCIAL_CLAIM_ID || (snippet.title && snippet.title.includes('مطالبة مالية'))) && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewSnippetType('text');
                            setNewSnippetTitle(isRtl ? `مطالبة مالية جديدة - مقتبسة من (${snippet.title.slice(0, 18)})` : `New Claim from ${snippet.title.slice(0, 18)}`);
                            setNewSnippetContent(snippet.content);
                            setNewSnippetLinked(true);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                            setSnippetSuccess(isRtl ? 'تم تجهيز مسودة جديدة بناءً على هذه المطالبة في نموذج التعديل بالأعلى!' : 'Draft prepared in form above!');
                            setTimeout(() => setSnippetSuccess(null), 4000);
                          }}
                          className="px-3 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 border border-amber-500/20 shrink-0"
                          title={isRtl ? 'استخدام هذا النموذج لإنشاء مسودة مطالبة جديدة' : 'Use this as draft for new claim'}
                        >
                          <span>{isRtl ? 'نسخ كمسودة' : 'Clone Draft'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Viewing Snippet Reader Modal */}
        {viewingSnippet && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fadeIn">
            <div className="bg-white dark:bg-zinc-900 w-full max-w-4xl h-[85vh] rounded-3xl border border-gray-100 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden animate-scaleIn">
              {/* Modal Header */}
              <div className="p-6 border-b border-gray-100 dark:border-zinc-800 flex items-center justify-between gap-4 bg-gray-50/50 dark:bg-zinc-900/50">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1.5">
                    <span className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${viewingSnippet.type === 'url' ? 'bg-blue-500/10 text-blue-500' : 'bg-emerald-500/10 text-emerald-500'}`}>
                      {viewingSnippet.type === 'url' ? (isRtl ? 'موقع ويب' : 'Website') : (isRtl ? 'ملف/نص' : 'Document')}
                    </span>
                    {viewingSnippet.importedFromUrl && (
                      <span className="bg-purple-500/10 text-purple-600 dark:text-purple-400 text-[10px] px-2 py-0.5 rounded-md font-extrabold border border-purple-500/15">
                        <i className="fa-solid fa-share-nodes mr-1"></i>
                        {isRtl ? 'رابط ذكي' : 'Smart Link'}
                      </span>
                    )}
                    <span className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${viewingSnippet.linked ? 'bg-indigo-500/10 text-indigo-500' : 'bg-gray-100 dark:bg-zinc-800 text-gray-400'}`}>
                      {viewingSnippet.linked ? (isRtl ? 'مرتبط بالمكالمة' : 'Linked to Call') : (isRtl ? 'غير مرتبط' : 'Not Linked')}
                    </span>
                    {(viewingSnippet.category === 'financial_claim' || viewingSnippet.id === PERMANENT_FINANCIAL_CLAIM_ID || (viewingSnippet.title && viewingSnippet.title.includes('مطالبة مالية'))) && (
                      <span className="bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] px-2 py-0.5 rounded-md font-extrabold border border-amber-500/20 flex items-center gap-1">
                        <i className="fa-solid fa-file-invoice-dollar text-amber-500 text-[9px]"></i>
                        {isRtl ? 'قالب مطالبة مالية معتمد' : 'Financial Claim'}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-black text-zinc-900 dark:text-white truncate">{viewingSnippet.title}</h3>
                  {viewingSnippet.url && (
                    <a href={viewingSnippet.url} target="_blank" rel="noopener noreferrer" className="text-xs text-zinc-400 hover:text-emerald-500 underline truncate block max-w-xl mt-1">
                      {viewingSnippet.url}
                    </a>
                  )}
                </div>
                
                <button
                  onClick={() => setViewingSnippet(null)}
                  className="w-10 h-10 flex items-center justify-center bg-gray-100 dark:bg-zinc-800 hover:bg-red-50 dark:hover:bg-red-950/30 text-zinc-500 hover:text-red-500 rounded-full transition-all"
                >
                  <i className="fa-solid fa-xmark text-lg"></i>
                </button>
              </div>

              {/* Modal Content / Reader */}
              <div className="flex-1 p-6 overflow-y-auto custom-scrollbar bg-white dark:bg-zinc-900">
                <div className="max-w-none prose dark:prose-invert">
                  <div className="bg-gray-50 dark:bg-zinc-950 p-6 rounded-2xl border border-gray-100 dark:border-zinc-800/80 font-mono text-sm leading-relaxed text-zinc-800 dark:text-zinc-300 whitespace-pre-wrap select-text selection:bg-emerald-500/20">
                    {viewingSnippet.content || (isRtl ? 'محتوى فارغ أو لا توجد بيانات.' : 'Empty content or no data.')}
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-6 border-t border-gray-100 dark:border-zinc-800 bg-gray-50/50 dark:bg-zinc-900/50 flex flex-wrap items-center justify-between gap-4">
                <div className="flex gap-4 text-xs font-bold text-gray-400">
                  <span>{isRtl ? 'عدد الحروف:' : 'Chars:'} {viewingSnippet.content?.length || 0}</span>
                  <span>{isRtl ? 'عدد الكلمات:' : 'Words:'} {viewingSnippet.content?.split(/\s+/).filter(Boolean).length || 0}</span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      copyToClipboard(viewingSnippet.content || '', viewingSnippet.id);
                    }}
                    className="px-4 py-2 bg-gray-100 dark:bg-zinc-800 hover:bg-gray-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-xl text-xs font-bold transition-all flex items-center gap-2"
                  >
                    <i className={`fa-solid ${copiedCode === viewingSnippet.id ? 'fa-check text-emerald-500' : 'fa-copy'}`}></i>
                    {copiedCode === viewingSnippet.id ? (isRtl ? 'تم النسخ!' : 'Copied!') : (isRtl ? 'نسخ كامل المحتوى' : 'Copy Content')}
                  </button>

                  {(viewingSnippet.category === 'financial_claim' || viewingSnippet.id === PERMANENT_FINANCIAL_CLAIM_ID || (viewingSnippet.title && viewingSnippet.title.includes('مطالبة مالية'))) && (
                    <button
                      onClick={() => {
                        setNewSnippetType('text');
                        setNewSnippetTitle(isRtl ? `مطالبة مالية جديدة - مقتبسة من (${viewingSnippet.title.slice(0, 18)})` : `New Claim from ${viewingSnippet.title.slice(0, 18)}`);
                        setNewSnippetContent(viewingSnippet.content);
                        setNewSnippetLinked(true);
                        setViewingSnippet(null);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                        setSnippetSuccess(isRtl ? 'تم فتح مسودة جديدة بناءً على هذه المطالبة في النموذج بالأعلى!' : 'Draft opened in form above!');
                        setTimeout(() => setSnippetSuccess(null), 4000);
                      }}
                      className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border border-amber-500/30"
                    >
                      <i className="fa-solid fa-clone text-amber-500"></i>
                      {isRtl ? 'استخدام كمسودة جديدة' : 'Use as New Draft'}
                    </button>
                  )}

                  <button
                    onClick={() => {
                      applySnippet(viewingSnippet.content || '');
                      setViewingSnippet(null);
                    }}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-lg shadow-emerald-500/10"
                  >
                    <i className="fa-solid fa-bolt"></i>
                    {isRtl ? 'تطبيق في المختبر' : 'Apply to Playground'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Swagger UI Tab */}
        {activeTab === 'swagger' && (
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-white/5 overflow-hidden">
            <div className="p-4 border-b border-zinc-200 dark:border-white/5 bg-zinc-50 dark:bg-zinc-900/50">
              <h3 className="text-lg font-bold text-zinc-900 dark:text-white">
                {t.swaggerUI || 'Swagger UI'}
              </h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {t.swaggerDesc || 'Interactive API documentation and testing.'}
              </p>
            </div>
            <div className="p-0 max-h-[800px] overflow-y-auto custom-scrollbar">
              <SwaggerUI spec={swaggerSpec} />
            </div>
          </div>
        )}

        {/* Playground Tab */}
          {activeTab === 'playground' && (
          <div className="space-y-6 animate-fadeIn">
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
              {/* Sidebar for Playground */}
              <div className="lg:col-span-1 space-y-2">
                <button
                  onClick={() => setPlaygroundMode('chat')}
                  className={`w-full text-left px-4 py-3 rounded-xl transition-all flex items-center gap-3 ${playgroundMode === 'chat' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' : 'bg-white dark:bg-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-700'}`}
                >
                  <i className="fa-solid fa-message"></i>
                  <div>
                    <div className="font-bold text-sm">{isRtl ? 'المحادثة والوكلاء' : 'Chat & Agents'}</div>
                    <div className="text-[10px] opacity-80">{isRtl ? 'اختبار تدفق المحادثات' : 'Test conversation flows'}</div>
                  </div>
                </button>
                <button
                  onClick={() => setPlaygroundMode('tts')}
                  className={`w-full text-left px-4 py-3 rounded-xl transition-all flex items-center gap-3 ${playgroundMode === 'tts' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' : 'bg-white dark:bg-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-700'}`}
                >
                  <i className="fa-solid fa-headphones"></i>
                  <div>
                    <div className="font-bold text-sm">{isRtl ? 'تحويل النص لصوت' : 'Text to Speech'}</div>
                    <div className="text-[10px] opacity-80">{isRtl ? 'توليد صوت من نص' : 'Generate audio from text'}</div>
                  </div>
                </button>
                <button
                  onClick={() => setPlaygroundMode('stt')}
                  className={`w-full text-left px-4 py-3 rounded-xl transition-all flex items-center gap-3 ${playgroundMode === 'stt' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' : 'bg-white dark:bg-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-700'}`}
                >
                  <i className="fa-solid fa-microphone-lines"></i>
                  <div>
                    <div className="font-bold text-sm">{isRtl ? 'تحويل الصوت لنص' : 'Speech to Text'}</div>
                    <div className="text-[10px] opacity-80">{isRtl ? 'تفريغ الملفات الصوتية' : 'Transcribe audio files'}</div>
                  </div>
                </button>
                <button
                  onClick={() => setPlaygroundMode('video')}
                  className={`w-full text-left px-4 py-3 rounded-xl transition-all flex items-center gap-3 ${playgroundMode === 'video' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' : 'bg-white dark:bg-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-700'}`}
                >
                  <i className="fa-solid fa-video"></i>
                  <div>
                    <div className="font-bold text-sm">{isRtl ? 'توليد الفيديو' : 'Video Generation'}</div>
                    <div className="text-[10px] opacity-80">{isRtl ? 'إنشاء فيديو من نص' : 'Create videos from text'}</div>
                  </div>
                </button>
              </div>

              {/* Main Area */}
              <div className="lg:col-span-3 space-y-6">
                
                {playgroundMode === 'chat' && (
                  <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4">{isRtl ? 'جلسة المحادثة' : 'Chat Session'}</h3>
                    
                    <div className="mb-4">
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'تعليمات النظام (اختياري - لشخصية الوكيل)' : 'System Instruction (Optional - for Agent Persona)'}</label>
                      <textarea
                        value={testSystemInstruction}
                        onChange={(e) => setTestSystemInstruction(e.target.value)}
                        placeholder={isRtl ? 'مثلاً: أنت مساعد طبي خبير...' : "e.g., You are a helpful medical assistant..."}
                        className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                        rows={3}
                      />
                    </div>

                    <div className="mb-4">
                      <div className="flex items-center justify-between mb-2">
                        <label className="block text-xs font-bold text-gray-500 uppercase">
                          {isRtl ? 'بيانات السياق / المعرفة (Knowledge Base)' : 'Context Data / Knowledge Base'}
                        </label>
                        {testContextData && (
                          <button 
                            onClick={() => setTestContextData('')}
                            className="text-[10px] text-red-500 hover:text-red-600 font-bold flex items-center gap-1 transition-all"
                          >
                            <i className="fa-solid fa-xmark"></i>
                            {isRtl ? 'مسح السياق' : 'Clear Context'}
                          </button>
                        )}
                      </div>
                      <textarea
                        value={testContextData}
                        onChange={(e) => setTestContextData(e.target.value)}
                        placeholder={isRtl ? 'أضف بيانات إضافية ليستخدمها الموديل كمرجع...' : "Add extra data for the model to use as reference..."}
                        className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                        rows={4}
                      />
                      <p className="text-[10px] text-gray-400 mt-1">
                        {isRtl ? 'سيتم دمج هذه البيانات مع الرسالة لتقديم سياق أفضل.' : 'This data will be merged with the message to provide better context.'}
                      </p>
                    </div>

                    <div className="mb-4">
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'الرسالة' : 'Message'}</label>
                      <textarea
                        value={testMessage}
                        onChange={(e) => setTestMessage(e.target.value)}
                        placeholder={isRtl ? 'اكتب رسالتك هنا...' : "Type your message here..."}
                        className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                        rows={4}
                      />
                    </div>

                    <div className="mb-4 flex items-center gap-2">
                      <input 
                        type="checkbox" 
                        id="streamToggle" 
                        checked={streamEnabled} 
                        onChange={(e) => setStreamEnabled(e.target.checked)} 
                        className="rounded text-emerald-500 focus:ring-emerald-500"
                      />
                      <label htmlFor="streamToggle" className="text-sm text-gray-700 dark:text-gray-300">{isRtl ? 'تفعيل البث (Streaming)' : 'Enable Streaming'}</label>
                    </div>

                    <button
                      onClick={handleTestChat}
                      disabled={testLoading || !testMessage}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2 rounded-lg font-bold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      {testLoading ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-paper-plane"></i>}
                      {isRtl ? 'إرسال الطلب' : 'Send Request'}
                    </button>

                    {testResponse && (
                      <div className="mt-6">
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'الاستجابة' : 'Response'}</label>
                        <div className="bg-gray-50 dark:bg-zinc-900 p-4 rounded-lg border border-gray-200 dark:border-gray-700 text-sm text-zinc-900 dark:text-zinc-100 whitespace-pre-wrap">
                          {testResponse}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {playgroundMode === 'tts' && (
                  <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4">{isRtl ? 'تحويل النص إلى كلام' : 'Text to Speech'}</h3>
                    
                    <div className="mb-4">
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'الصوت' : 'Voice'}</label>
                      <select
                        value={testVoice}
                        onChange={(e) => setTestVoice(e.target.value)}
                        className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                      >
                        <option value="Kore">{isRtl ? 'أنثى (Kore)' : 'Female (Kore)'}</option>
                        <option value="Puck">{isRtl ? 'ذكر (Puck)' : 'Male (Puck)'}</option>
                        <option value="Charon">{isRtl ? 'شارون (ذكر)' : 'Charon (Male)'}</option>
                        <option value="Fenrir">{isRtl ? 'فنرير (ذكر)' : 'Fenrir (Male)'}</option>
                        <option value="Zephyr">{isRtl ? 'زفير (ذكر)' : 'Zephyr (Male)'}</option>
                        <option value="Aoede">{isRtl ? 'أويدي (أنثى)' : 'Aoede (Female)'}</option>
                      </select>
                    </div>

                    <div className="mb-4">
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'النص' : 'Text'}</label>
                      <textarea
                        value={testMessage}
                        onChange={(e) => setTestMessage(e.target.value)}
                        placeholder={isRtl ? 'اكتب النص لتحويله إلى كلام...' : "Type text to convert to speech..."}
                        className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                        rows={4}
                      />
                    </div>

                    <button
                      onClick={handleTestTTS}
                      disabled={testLoading || !testMessage}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2 rounded-lg font-bold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      {testLoading ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-wand-magic-sparkles"></i>}
                      {isRtl ? 'توليد الصوت' : 'Generate Audio'}
                    </button>

                    {audioUrl && (
                      <div className="mt-6">
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'مخرجات الصوت' : 'Audio Output'}</label>
                        <audio controls src={audioUrl} className="w-full" />
                        <p className="text-xs text-amber-500 mt-2">{isRtl ? 'ملاحظة: قد يتطلب تشغيل PCM الخام دعمًا محددًا للمتصفح أو تنسيق حاوية.' : 'Note: Raw PCM playback might require specific browser support or container format.'}</p>
                      </div>
                    )}
                  </div>
                )}

                {playgroundMode === 'stt' && (
                  <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4">{isRtl ? 'تحويل الكلام إلى نص' : 'Speech to Text'}</h3>
                    
                    <div className="mb-4">
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'ملف الصوت' : 'Audio File'}</label>
                      <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-6 text-center hover:bg-gray-50 dark:hover:bg-zinc-700/50 transition-colors cursor-pointer relative">
                        <input 
                          type="file" 
                          accept="audio/*" 
                          onChange={(e) => setSttFile(e.target.files?.[0] || null)}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                        <i className="fa-solid fa-cloud-arrow-up text-3xl text-gray-400 mb-2"></i>
                        <p className="text-sm text-gray-600 dark:text-gray-300 font-medium">
                          {sttFile ? sttFile.name : (isRtl ? 'انقر لرفع ملف صوتي' : 'Click to upload audio file')}
                        </p>
                        <p className="text-xs text-gray-400 mt-1">MP3, WAV, M4A supported</p>
                      </div>
                    </div>

                    <button
                      onClick={handleTestSTT}
                      disabled={testLoading || !sttFile}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2 rounded-lg font-bold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      {testLoading ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-file-audio"></i>}
                      {isRtl ? 'تفريغ الصوت' : 'Transcribe Audio'}
                    </button>

                    {testResponse && (
                      <div className="mt-6">
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'التفريغ النصي' : 'Transcription'}</label>
                        <div className="bg-gray-50 dark:bg-zinc-900 p-4 rounded-lg border border-gray-200 dark:border-gray-700 text-sm text-zinc-900 dark:text-zinc-100 whitespace-pre-wrap">
                          {testResponse}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {playgroundMode === 'video' && (
                  <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4">{isRtl ? 'توليد الفيديو (Veo)' : 'Video Generation (Veo)'}</h3>
                    
                    <div className="mb-4">
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'الوصف' : 'Prompt'}</label>
                      <textarea
                        value={testMessage}
                        onChange={(e) => setTestMessage(e.target.value)}
                        placeholder={isRtl ? 'صف الفيديو الذي تريد توليده...' : "Describe the video you want to generate..."}
                        className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                        rows={4}
                      />
                    </div>

                    <button
                      onClick={handleTestVideo}
                      disabled={testLoading || !testMessage}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2 rounded-lg font-bold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      {testLoading ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-video"></i>}
                      {isRtl ? 'توليد الفيديو' : 'Generate Video'}
                    </button>

                    {videoUrl && (
                      <div className="mt-6">
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{isRtl ? 'مخرجات الفيديو' : 'Video Output'}</label>
                        <video controls src={videoUrl} className="w-full rounded-lg" />
                        <p className="text-xs text-amber-500 mt-2">{isRtl ? 'ملاحظة: قد يستغرق توليد الفيديو بضع دقائق. إذا فشل، يرجى المحاولة مرة أخرى.' : 'Note: Video generation may take a few minutes. If it fails, try again.'}</p>
                      </div>
                    )}
                  </div>
                )}

              </div>
            </div>
          </div>
        )}

        {/* Documentation Tab */}
        {activeTab === 'docs' && (
          <div className="flex gap-6 animate-fadeIn">
            {/* Sidebar Navigation */}
            <div className="w-64 shrink-0 space-y-2 hidden lg:block">
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-4 px-2">{isRtl ? 'مرجع API' : 'API Reference'}</div>
              <button onClick={() => document.getElementById('doc-chat')?.scrollIntoView({ behavior: 'smooth' })} className="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-zinc-800 text-gray-700 dark:text-gray-300 transition-colors">{isRtl ? 'إكمال الدردشة' : 'Chat Completion'}</button>
              <button onClick={() => document.getElementById('doc-vision')?.scrollIntoView({ behavior: 'smooth' })} className="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-zinc-800 text-gray-700 dark:text-gray-300 transition-colors">{isRtl ? 'الرؤية والتحليل' : 'Vision & Analysis'}</button>
              <button onClick={() => document.getElementById('doc-tts')?.scrollIntoView({ behavior: 'smooth' })} className="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-zinc-800 text-gray-700 dark:text-gray-300 transition-colors">{isRtl ? 'تحويل النص إلى كلام' : 'Text to Speech'}</button>
              <button onClick={() => document.getElementById('doc-stt')?.scrollIntoView({ behavior: 'smooth' })} className="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-zinc-800 text-gray-700 dark:text-gray-300 transition-colors">{isRtl ? 'تحويل الكلام إلى نص' : 'Speech to Text'}</button>
              <button onClick={() => document.getElementById('doc-video')?.scrollIntoView({ behavior: 'smooth' })} className="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-zinc-800 text-gray-700 dark:text-gray-300 transition-colors">{isRtl ? 'توليد الفيديو' : 'Video Generation'}</button>
            </div>

            {/* Main Content */}
            <div className="flex-1 space-y-12 pb-20">
              
              {/* Introduction */}
              <div className="bg-white dark:bg-zinc-800 p-8 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
                <h2 className="text-2xl font-bold mb-4 bg-gradient-to-r from-emerald-500 to-teal-500 bg-clip-text text-transparent">Mohassil API Documentation</h2>
                <p className="text-gray-600 dark:text-gray-300 leading-relaxed">
                  Welcome to the official Mohassil API documentation. Our suite of AI services provides powerful capabilities for 
                  Arabic dialect understanding, multimodal analysis, and business process automation. All endpoints are secured via API Key authentication.
                </p>
                <div className="mt-6 p-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800 rounded-lg flex items-start gap-3">
                  <i className="fa-solid fa-key text-emerald-500 mt-1"></i>
                  <div className="text-sm text-emerald-800 dark:text-emerald-200">
                    <strong>Authentication:</strong> Include your API Key in the header of every request: <br/>
                    <code className="bg-white/50 dark:bg-black/20 px-1 rounded">X-Mohassil-Key: YOUR_API_KEY</code> <span className="text-xs opacity-75 font-mono">(or legacy X-Lahja-Key)</span>
                  </div>
                </div>
              </div>

              {/* Chat Completion */}
              <section id="doc-chat" className="scroll-mt-24 space-y-6">
                <div className="flex items-center gap-3">
                  <span className="bg-emerald-500 text-white px-2 py-1 rounded text-xs font-bold font-mono">POST</span>
                  <h3 className="text-xl font-bold">Chat Completion</h3>
                  <code className="text-sm bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded font-mono text-gray-600 dark:text-gray-400">/api/v1/chat</code>
                </div>
                <p className="text-gray-600 dark:text-gray-400">Generate text responses, handle multi-turn conversations, and stream output with Saudi dialect support.</p>
                
                <div className="bg-zinc-900 rounded-xl overflow-hidden border border-zinc-800 relative group">
                  <button 
                    onClick={() => copyToClipboard(`curl -X POST ${baseUrl}/api/v1/chat \\\n  -H "Content-Type: application/json" \\\n  -H "X-Mohassil-Key: ${apiKey}" \\\n  -d '{\n    "message": "Write a poem about Riyadh",\n    "dialect": "najdi",\n    "stream": true\n  }'`, 'chat')}
                    className="absolute top-3 right-3 p-2 bg-zinc-800 hover:bg-zinc-700 text-gray-400 hover:text-white rounded-lg transition-all opacity-0 group-hover:opacity-100"
                  >
                    {copiedCode === 'chat' ? <i className="fa-solid fa-check text-emerald-500"></i> : <i className="fa-regular fa-copy"></i>}
                  </button>
                  <div className="flex border-b border-zinc-800">
                    <div className="px-4 py-2 text-xs font-medium text-gray-400 border-r border-zinc-800">cURL Request</div>
                  </div>
                  <div className="p-4 overflow-x-auto">
                    <pre className="text-sm font-mono text-gray-300 whitespace-pre-wrap">
{`curl -X POST ${baseUrl}/api/v1/chat \\
  -H "Content-Type: application/json" \\
  -H "X-Mohassil-Key: ${apiKey}" \\
  -d '{
    "message": "Write a poem about Riyadh",
    "dialect": "najdi",
    "stream": true
  }'`}
                    </pre>
                  </div>
                </div>
              </section>

              {/* Vision */}
              <section id="doc-vision" className="scroll-mt-24 space-y-6 pt-8 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <span className="bg-emerald-500 text-white px-2 py-1 rounded text-xs font-bold font-mono">POST</span>
                  <h3 className="text-xl font-bold">Vision & Analysis</h3>
                  <code className="text-sm bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded font-mono text-gray-600 dark:text-gray-400">/api/v1/chat</code>
                </div>
                <p className="text-gray-600 dark:text-gray-400">Analyze images or video frames by attaching base64 data to the chat endpoint.</p>
                
                <div className="bg-zinc-900 rounded-xl overflow-hidden border border-zinc-800 relative group">
                  <button 
                    onClick={() => copyToClipboard(`{\n  "message": "What is in this image?",\n  "attachments": [\n    {\n      "type": "image/jpeg",\n      "data": "base64_encoded_image_data..."\n    }\n  ]\n}`, 'vision')}
                    className="absolute top-3 right-3 p-2 bg-zinc-800 hover:bg-zinc-700 text-gray-400 hover:text-white rounded-lg transition-all opacity-0 group-hover:opacity-100"
                  >
                    {copiedCode === 'vision' ? <i className="fa-solid fa-check text-emerald-500"></i> : <i className="fa-regular fa-copy"></i>}
                  </button>
                  <div className="flex border-b border-zinc-800">
                    <div className="px-4 py-2 text-xs font-medium text-gray-400 border-r border-zinc-800">JSON Payload</div>
                  </div>
                  <div className="p-4 overflow-x-auto">
                    <pre className="text-sm font-mono text-gray-300 whitespace-pre-wrap">
{`{
  "message": "What is in this image?",
  "attachments": [
    {
      "type": "image/jpeg",
      "data": "base64_encoded_image_data..."
    }
  ]
}`}
                    </pre>
                  </div>
                </div>
              </section>

              {/* TTS */}
              <section id="doc-tts" className="scroll-mt-24 space-y-6 pt-8 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <span className="bg-emerald-500 text-white px-2 py-1 rounded text-xs font-bold font-mono">POST</span>
                  <h3 className="text-xl font-bold">Text to Speech</h3>
                  <code className="text-sm bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded font-mono text-gray-600 dark:text-gray-400">/api/v1/tts</code>
                </div>
                <p className="text-gray-600 dark:text-gray-400">Convert text into natural-sounding speech using various voice personas.</p>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-zinc-900 rounded-xl p-4 border border-zinc-800 relative group">
                    <button 
                      onClick={() => copyToClipboard(`{\n  "text": "Hello world",\n  "voice": "Kore"\n}`, 'tts-req')}
                      className="absolute top-3 right-3 p-2 bg-zinc-800 hover:bg-zinc-700 text-gray-400 hover:text-white rounded-lg transition-all opacity-0 group-hover:opacity-100"
                    >
                      {copiedCode === 'tts-req' ? <i className="fa-solid fa-check text-emerald-500"></i> : <i className="fa-regular fa-copy"></i>}
                    </button>
                    <div className="text-xs text-gray-500 mb-2">Request</div>
                    <pre className="text-sm font-mono text-gray-300 whitespace-pre-wrap">
{`{
  "text": "Hello world",
  "voice": "Kore"
}`}
                    </pre>
                  </div>
                  <div className="bg-zinc-900 rounded-xl p-4 border border-zinc-800">
                    <div className="text-xs text-gray-500 mb-2">Response</div>
                    <pre className="text-sm font-mono text-emerald-400 whitespace-pre-wrap">
{`{
  "audio_base64": "UklGRi...",
  "format": "pcm"
}`}
                    </pre>
                  </div>
                </div>
              </section>

              {/* STT */}
              <section id="doc-stt" className="scroll-mt-24 space-y-6 pt-8 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <span className="bg-emerald-500 text-white px-2 py-1 rounded text-xs font-bold font-mono">POST</span>
                  <h3 className="text-xl font-bold">Speech to Text</h3>
                  <code className="text-sm bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded font-mono text-gray-600 dark:text-gray-400">/api/v1/stt</code>
                </div>
                <p className="text-gray-600 dark:text-gray-400">Transcribe audio files into text with high accuracy.</p>
                
                <div className="bg-zinc-900 rounded-xl overflow-hidden border border-zinc-800 relative group">
                  <button 
                    onClick={() => copyToClipboard(`curl -X POST ${baseUrl}/api/v1/stt \\\n  -H "Content-Type: application/json" \\\n  -H "X-Mohassil-Key: ${apiKey}" \\\n  -d '{\n    "audio_data": "base64_encoded_audio...",\n    "mime_type": "audio/mp3"\n  }'`, 'stt')}
                    className="absolute top-3 right-3 p-2 bg-zinc-800 hover:bg-zinc-700 text-gray-400 hover:text-white rounded-lg transition-all opacity-0 group-hover:opacity-100"
                  >
                    {copiedCode === 'stt' ? <i className="fa-solid fa-check text-emerald-500"></i> : <i className="fa-regular fa-copy"></i>}
                  </button>
                  <div className="p-4 overflow-x-auto">
                    <pre className="text-sm font-mono text-gray-300 whitespace-pre-wrap">
{`curl -X POST ${baseUrl}/api/v1/stt \\
  -H "Content-Type: application/json" \\
  -H "X-Mohassil-Key: ${apiKey}" \\
  -d '{
    "audio_data": "base64_encoded_audio...",
    "mime_type": "audio/mp3"
  }'`}
                    </pre>
                  </div>
                </div>
              </section>

              {/* Video Generation */}
              <section id="doc-video" className="scroll-mt-24 space-y-6 pt-8 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <span className="bg-emerald-500 text-white px-2 py-1 rounded text-xs font-bold font-mono">POST</span>
                  <h3 className="text-xl font-bold">Video Generation</h3>
                  <code className="text-sm bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded font-mono text-gray-600 dark:text-gray-400">/api/v1/video</code>
                </div>
                <p className="text-gray-600 dark:text-gray-400">Generate high-quality videos from text prompts using the Veo model.</p>
                
                <div className="bg-zinc-900 rounded-xl overflow-hidden border border-zinc-800 relative group">
                  <button 
                    onClick={() => copyToClipboard(`curl -X POST ${baseUrl}/api/v1/video \\\n  -H "Content-Type: application/json" \\\n  -H "X-Mohassil-Key: ${apiKey}" \\\n  -d '{\n    "prompt": "A cinematic drone shot of a futuristic city",\n    "resolution": "720p"\n  }'`, 'video')}
                    className="absolute top-3 right-3 p-2 bg-zinc-800 hover:bg-zinc-700 text-gray-400 hover:text-white rounded-lg transition-all opacity-0 group-hover:opacity-100"
                  >
                    {copiedCode === 'video' ? <i className="fa-solid fa-check text-emerald-500"></i> : <i className="fa-regular fa-copy"></i>}
                  </button>
                  <div className="p-4 overflow-x-auto">
                    <pre className="text-sm font-mono text-gray-300 whitespace-pre-wrap">
{`curl -X POST ${baseUrl}/api/v1/video \\
  -H "Content-Type: application/json" \\
  -H "X-Mohassil-Key: ${apiKey}" \\
  -d '{
    "prompt": "A cinematic drone shot of a futuristic city",
    "resolution": "720p"
  }'`}
                    </pre>
                  </div>
                </div>
              </section>

            </div>
          </div>
        )}

        {/* API Keys Tab */}
        {activeTab === 'keys' && (
          <div className="space-y-6 animate-fadeIn">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Current Key */}
              <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <h3 className="text-lg font-bold mb-4">{t.currentKey}</h3>
                <p className="text-gray-600 dark:text-gray-300 mb-6 text-sm">
                  {isRtl ? 'استخدم هذا المفتاح للمصادقة على طلباتك. حافظ عليه سراً!' : 'Use this key to authenticate your requests. Keep it secret!'}
                </p>
                
                <div className="bg-gray-50 dark:bg-zinc-900 p-4 rounded-lg border border-gray-200 dark:border-gray-700 flex items-center justify-between mb-4">
                  <div className="flex-1 mr-4 overflow-hidden">
                    <div className="text-xs text-gray-500 uppercase tracking-wider mb-1">Mohassil API Key</div>
                    <div className="font-mono text-sm truncate text-gray-800 dark:text-gray-200">
                      {apiKey || (isRtl ? 'جاري التحميل...' : 'Loading...')}
                    </div>
                  </div>
                  <button 
                    onClick={copyKey}
                    className={`px-4 py-2 rounded-lg font-medium transition-all shrink-0 ${copied ? 'bg-emerald-500 text-white' : 'bg-white dark:bg-zinc-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-zinc-700'}`}
                  >
                    {copied ? <i className="fa-solid fa-check mr-2"></i> : <i className="fa-regular fa-copy mr-2"></i>}
                    {copied ? t.copied : t.copy}
                  </button>
                </div>

                <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-lg flex items-start gap-3">
                  <i className="fa-solid fa-circle-info text-blue-500 mt-1"></i>
                  <div className="text-xs text-blue-800 dark:text-blue-200 leading-relaxed">
                    <strong>{t.secureToken}:</strong> {t.secureTokenDesc}
                  </div>
                </div>
              </div>

              {/* Generate New Key */}
              <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <h3 className="text-lg font-bold mb-4">{t.generateNew}</h3>
                
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{t.keyName}</label>
                    <input 
                      type="text" 
                      value={newKeyName}
                      onChange={(e) => setNewKeyName(e.target.value)}
                      placeholder={isRtl ? 'مثلاً: تطبيقي للإنتاج' : "e.g., My Production App"}
                      className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{t.plan}</label>
                    <select 
                      value={newKeyPlan}
                      onChange={(e) => setNewKeyPlan(e.target.value as any)}
                      className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    >
                      <option value="free">{isRtl ? 'مجانية (١٠٠ ألف توكن/شهر)' : 'Free (100k tokens/mo)'}</option>
                      <option value="pro">{isRtl ? 'احترافية (١ مليون توكن/شهر)' : 'Pro (1M tokens/mo)'}</option>
                      <option value="enterprise">{isRtl ? 'مؤسسات (غير محدود)' : 'Enterprise (Unlimited)'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-2">{t.geminiKey}</label>
                    <input 
                      type="password" 
                      value={newGeminiKey}
                      onChange={(e) => setNewGeminiKey(e.target.value)}
                      placeholder="AIzaSy..."
                      className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    />
                    <p className="text-[10px] text-gray-400 mt-1">{isRtl ? 'سيتم تشفير هذا المفتاح وتضمينه بأمان داخل مفتاح Mohassil الخاص بك.' : 'This key will be encrypted and securely embedded within your Mohassil key.'}</p>
                  </div>

                  <button 
                    onClick={generateNewKey}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-lg text-sm transition-all shadow-lg shadow-emerald-500/20 active:scale-[0.98]"
                  >
                    {t.generate}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Usage Tab */}
        {activeTab === 'usage' && (
          <div className="space-y-8 animate-fadeIn">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <div className="text-gray-500 text-sm font-medium mb-2">{t.totalRequests}</div>
                <div className="text-3xl font-bold text-gray-900 dark:text-white">{usageStats?.totalRequests || 0}</div>
                <div className="text-xs text-emerald-500 mt-2 flex items-center gap-1">
                  <i className="fa-solid fa-arrow-trend-up"></i>
                  <span>{isRtl ? 'منذ البداية' : 'All time'}</span>
                </div>
              </div>
              <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <div className="text-gray-500 text-sm font-medium mb-2">{t.tokensUsed}</div>
                <div className="text-3xl font-bold text-gray-900 dark:text-white">{(usageStats?.totalTokens || 0).toLocaleString()}</div>
                <div className="text-xs text-gray-400 mt-2">{isRtl ? 'المدخلات + المخرجات' : 'Input + Output tokens'}</div>
              </div>
              <div className="bg-white dark:bg-zinc-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <div className="text-gray-500 text-sm font-medium mb-2">{isRtl ? 'معدل الخطأ' : 'Error Rate'}</div>
                <div className="text-3xl font-bold text-gray-900 dark:text-white">{((usageStats?.errorRate || 0) * 100).toFixed(1)}%</div>
                <div className="text-xs text-gray-400 mt-2">{isRtl ? 'الطلبات الفاشلة' : 'Failed requests'}</div>
              </div>
            </div>

            {/* Recent Logs Table */}
            <div className="bg-white dark:bg-zinc-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
              <div className="p-6 border-b border-gray-100 dark:border-gray-700">
                <h3 className="text-lg font-bold">{isRtl ? 'سجل العمليات الأخير' : 'Recent Activity'}</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50 dark:bg-zinc-900 text-gray-500 uppercase text-xs">
                    <tr>
                      <th className="px-6 py-3">{isRtl ? 'الوقت' : 'Timestamp'}</th>
                      <th className="px-6 py-3">{isRtl ? 'العملية' : 'Endpoint'}</th>
                      <th className="px-6 py-3">{isRtl ? 'الحالة' : 'Status'}</th>
                      <th className="px-6 py-3 text-right">{isRtl ? 'التوكنز' : 'Tokens'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                    {usageLogs && usageLogs.length > 0 ? (
                      usageLogs.map((log: any) => (
                        <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-zinc-700/50 transition-colors">
                          <td className="px-6 py-4 font-mono text-xs text-gray-500">
                            {new Date(log.timestamp).toLocaleString(isRtl ? 'ar-SA' : 'en-US')}
                          </td>
                          <td className="px-6 py-4">
                            <span className="bg-gray-100 dark:bg-zinc-700 px-2 py-1 rounded text-xs font-mono">{log.endpoint}</span>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                              log.status === 200 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 
                              'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                            }`}>
                              {log.status}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right font-mono text-gray-600 dark:text-gray-400">
                            {log.tokens.total.toLocaleString()}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                          {isRtl ? 'لا توجد سجلات حالياً' : 'No activity recorded yet.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'sharing' && (
          <div className="space-y-6 animate-fadeIn font-sans pb-10">
            {/* Top Interactive Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Inputs Configuration */}
              <div className="lg:col-span-7 bg-white dark:bg-zinc-800 p-6 rounded-2xl border border-gray-150 dark:border-gray-700 shadow-sm space-y-5">
                <div className="flex items-center gap-2 pb-2 border-b border-gray-100 dark:border-zinc-700">
                  <i className="fa-solid fa-sliders text-emerald-500 text-lg"></i>
                  <h3 className="text-base font-black text-gray-800 dark:text-white">
                    {isRtl ? 'إعداد متغيرات الرابط (Parameters Builder)' : 'Configure URL Parameters'}
                  </h3>
                </div>

                {/* API Key */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-gray-500 uppercase">
                    {isRtl ? 'مفتاح API الخاص بـ LAHJA(مسبق المصادقة)' : 'Pre-authenticated LAHJAAPI Key'}
                  </label>
                  <p className="text-[10px] text-gray-400">
                    {isRtl 
                      ? 'سيتم دمج مفتاحك المشفر لتجاوز صفحة المطالبة بالمفتاح عند مشاركة الرابط.' 
                      : 'Embeds this key securely in the link so guests bypass initial credentials prompt.'}
                  </p>
                  <input
                    type="password"
                    value={shareApiKey}
                    onChange={(e) => setShareApiKey(e.target.value)}
                    placeholder={isRtl ? 'أدخل مفتاح LAHJAهنا...' : 'Enter custom LAHJAAPI Key...'}
                    className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-xl p-3 text-xs font-mono text-zinc-800 dark:text-white outline-none focus:border-emerald-500 transition-all"
                  />
                </div>

                {/* Instant Session Mode Toggle */}
                <div className="flex items-center justify-between p-3.5 bg-gray-50 dark:bg-zinc-900 border border-gray-100 dark:border-zinc-700/50 rounded-xl">
                  <div className="space-y-0.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-200">
                      {isRtl ? 'بدء المكالمة الصوتية فوراً (Instant Live Session)' : 'Instant Voice Call Mode'}
                    </label>
                    <p className="text-[10px] text-gray-400">
                      {isRtl 
                        ? 'تجاوز شاشات الدخول وتفعيل الميكروفون والاتصال فور تحميل الرابط (isession=true).' 
                        : 'Launch hands-free dial-in automatically on page load (isession=true).'}
                    </p>
                  </div>
                  <button
                    onClick={() => setShareIsession(!shareIsession)}
                    className={`w-12 h-6 rounded-full p-0.5 transition-all ${shareIsession ? 'bg-emerald-500 flex justify-end' : 'bg-gray-200 dark:bg-zinc-700 flex justify-start'}`}
                  >
                    <span className="w-5 h-5 bg-white rounded-full shadow-md"></span>
                  </button>
                </div>

                {/* Context Injection Scope */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-gray-500 uppercase">
                    {isRtl ? 'نطاق تفعيل سياق المعرفة (Context Scope)' : 'Context Activation Scope'}
                  </label>
                  <p className="text-[10px] text-gray-400">
                    {isRtl 
                      ? 'تحديد قنوات دمج المعرفة النشطة (المحادثة فقط، الصوت فقط، أو كلاهما).' 
                      : 'Define which communication channels automatically receive injected context snippets.'}
                  </p>
                  <select
                    value={shareScope}
                    onChange={(e) => setShareScope(e.target.value as any)}
                    className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-xl p-3 text-xs font-bold text-zinc-800 dark:text-white outline-none focus:border-emerald-500"
                  >
                    <option value="all">{isRtl ? 'الكل - الشات الكتابي والمكالمة الصوتية (Standard)' : 'All Channels (Standard)'}</option>
                    <option value="chat">{isRtl ? 'الشات فقط - تعطيل في المكالمة الصوتية' : 'Chat Only'}</option>
                    <option value="live">{isRtl ? 'المكالمة الصوتية فقط - تعطيل في الشات الكلاسيكي' : 'Voice Call Only'}</option>
                  </select>
                </div>

                {/* Pre-integrated Context Snippets */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <label className="block text-xs font-bold text-gray-500 uppercase">
                      {isRtl ? 'ربط مصادر معرفة نشطة (Knowledge References)' : 'Embed Stored Knowledge Snippets'}
                    </label>
                    {contextSnippets.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const combined = contextSnippets
                            .filter(s => s.linked)
                            .map(s => s.type === 'url' ? `url:${s.url}` : `text:${s.content}`)
                            .join(';');
                          setShareContext(combined);
                        }}
                        className="text-[10px] font-black text-emerald-500 uppercase"
                      >
                        {isRtl ? 'دمج النشطة حالياً' : 'Grab Linked Sources'}
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-gray-400">
                    {isRtl 
                      ? 'يمكنك فصل المصادر بفاصلة منقوطة (;). صيغة المعرفة: url:https://example.com أو text:نص_الدليل' 
                      : 'You can separate multiple entries with a semicolon (;). Format: url:https://site.com or text:custom_info'}
                  </p>
                  <textarea
                    value={shareContext}
                    onChange={(e) => setShareContext(e.target.value)}
                    placeholder={isRtl ? 'مثال: url:https://mybusiness.com/faq;text:Our support phone is 999...' : 'e.g., url:https://company.com/faq;text:Support hours 24/7'}
                    rows={2}
                    className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-xl p-3 text-xs font-mono text-zinc-800 dark:text-white outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                {/* Raw URL Data String */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-gray-500 uppercase">
                    {isRtl ? 'رابط بيانات خارجي (External Data URL)' : 'Raw Metadata URL (data)'}
                  </label>
                  <p className="text-[10px] text-gray-400">
                    {isRtl 
                      ? 'تحميل بيانات JSON أو CSV خارجية مخصصة لدمجها وعرضها كواجهة بيانات.' 
                      : 'Pre-load any static raw JSON/CSV data to display interactive tables on load.'}
                  </p>
                  <input
                    type="url"
                    value={shareUrlData}
                    onChange={(e) => setShareUrlData(e.target.value)}
                    placeholder="https://example.com/data.json"
                    className="w-full bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-gray-700 rounded-xl p-3 text-xs font-mono text-zinc-800 dark:text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Dynamic URL Output & QR / Code Preview */}
              <div className="lg:col-span-5 flex flex-col justify-between bg-gradient-to-br from-emerald-50 to-white dark:from-zinc-800/40 dark:to-zinc-850 p-6 rounded-2xl border border-emerald-500/20 shadow-sm space-y-6">
                <div>
                  <div className="flex items-center gap-2 pb-2 border-b border-emerald-500/15">
                    <i className="fa-solid fa-gift text-emerald-500 text-lg"></i>
                    <h3 className="text-base font-black text-emerald-800 dark:text-emerald-400">
                      {isRtl ? 'رابط المشاركة المخصص والذكي' : 'Generated Shareable Link'}
                    </h3>
                  </div>
                  <p className="text-xs text-emerald-600 dark:text-emerald-500/80 leading-relaxed mt-3">
                    {isRtl 
                      ? 'يحتوي هذا الرابط على المعلمات النشطة وتفضيلات المطور المخصصة. بمجرد قيام العميل بفتحه، سيقوم النظام تلقائياً بتهيئة الإعدادات وبناء سياق المعرفة في ثوانٍ!' 
                      : 'This URL dynamically bundles active configuration parameters. Opening this link configures the assistant instantly with all knowledge, parameters, and auto-calling!'}
                  </p>
                </div>

                {/* Absolute URL Output Box */}
                <div className="space-y-3">
                  <div className="p-3 bg-white dark:bg-zinc-900 border border-emerald-500/25 rounded-2xl overflow-hidden select-all relative group shadow-inner">
                    <span className="block text-xs font-mono text-zinc-700 dark:text-zinc-300 break-all select-all pr-2 max-h-[140px] overflow-y-auto custom-scrollbar leading-relaxed">
                      {generatedShareUrl}
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(generatedShareUrl);
                        setCopiedShareLink(true);
                        setTimeout(() => setCopiedShareLink(false), 2000);
                      }}
                      className={`flex-1 flex items-center justify-center gap-2 py-3.5 rounded-xl text-xs font-black transition-all ${
                        copiedShareLink 
                          ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/10'
                      }`}
                    >
                      <i className={`fa-solid ${copiedShareLink ? 'fa-circle-check' : 'fa-copy'}`}></i>
                      {copiedShareLink ? (isRtl ? 'تم النسخ بنجاح!' : 'Copied!') : (isRtl ? 'نسخ الرابط الذكي' : 'Copy Smart Link')}
                    </button>

                    <a
                      href={generatedShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 rounded-xl text-zinc-700 dark:text-zinc-200 flex items-center justify-center transition-all"
                      title={isRtl ? 'فتح وتجربة الرابط' : 'Open in New Tab'}
                    >
                      <i className="fa-solid fa-arrow-up-right-from-square text-sm"></i>
                    </a>
                  </div>
                </div>

                {/* Live Variables Inspection Card */}
                <div className="p-4 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-150 dark:border-zinc-700/60 space-y-2">
                  <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex justify-between">
                    <span>{isRtl ? 'المتغيرات النشطة' : 'ACTIVE VARIABLES'}</span>
                    <span className="text-emerald-500 font-mono">Query Parameters</span>
                  </div>
                  <div className="space-y-1.5 font-mono text-[10px]">
                    <div className="flex justify-between border-b border-gray-50 dark:border-zinc-800/50 pb-1">
                      <span className="text-zinc-500">apiKey</span>
                      <span className={shareApiKey ? 'text-emerald-500 font-bold' : 'text-zinc-400'}>
                        {shareApiKey ? ` lahja_v1_... (${shareApiKey.length} chars)` : 'None (Manual Login Required)'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-gray-50 dark:border-zinc-800/50 pb-1">
                      <span className="text-zinc-500">isession</span>
                      <span className={shareIsession ? 'text-emerald-500 font-bold' : 'text-zinc-400'}>
                        {shareIsession ? 'true (Instant Call Mode)' : 'false (Classic Onboarding)'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-gray-50 dark:border-zinc-800/50 pb-1">
                      <span className="text-zinc-500">contextScope</span>
                      <span className="text-emerald-500 font-bold">{shareScope}</span>
                    </div>
                    <div className="flex justify-between border-b border-gray-50 dark:border-zinc-800/50 pb-1">
                      <span className="text-zinc-500">context</span>
                      <span className={shareContext ? 'text-emerald-500 font-bold max-w-[180px] truncate' : 'text-zinc-400'}>
                        {shareContext ? `${shareContext.substring(0, 30)}...` : 'None'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">data</span>
                      <span className={shareUrlData ? 'text-emerald-500 font-bold max-w-[180px] truncate' : 'text-zinc-400'}>
                        {shareUrlData ? shareUrlData : 'None'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Parameter Guide Dictionary */}
            <div className="bg-white dark:bg-zinc-800 p-6 rounded-2xl border border-gray-150 dark:border-gray-700 shadow-sm">
              <div className="flex items-center gap-2 pb-3 border-b border-gray-100 dark:border-zinc-700 mb-4">
                <i className="fa-solid fa-circle-question text-emerald-500 text-lg"></i>
                <h3 className="text-base font-black text-gray-800 dark:text-white">
                  {isRtl ? 'دليل متغيرات الروابط (Query Parameters Dictionary)' : 'Query Parameters Dictionary'}
                </h3>
              </div>
              
              <div className="overflow-x-auto rounded-xl border border-gray-100 dark:border-zinc-700">
                <table className="w-full text-xs text-right whitespace-normal">
                  <thead className="bg-gray-50 dark:bg-zinc-900 text-gray-500 uppercase font-black text-[10px]">
                    <tr className={isRtl ? 'text-right' : 'text-left'}>
                      <th className="px-4 py-3">{isRtl ? 'المتغير' : 'Parameter'}</th>
                      <th className="px-4 py-3">{isRtl ? 'النوع' : 'Type'}</th>
                      <th className="px-4 py-3">{isRtl ? 'التأثير والسلوك' : 'Effect & Behavior'}</th>
                      <th className="px-4 py-3">{isRtl ? 'أمثلة مقبولة' : 'Example Values'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-150 dark:divide-zinc-700/60 leading-relaxed text-zinc-700 dark:text-zinc-300">
                    <tr>
                      <td className="px-4 py-3.5 font-mono font-bold text-emerald-500">apiKey</td>
                      <td className="px-4 py-3.5"><span className="bg-orange-50 dark:bg-orange-500/10 text-orange-600 dark:text-orange-400 px-2 py-0.5 rounded text-[10px] font-mono">string</span></td>
                      <td className="px-4 py-3.5">
                        {isRtl 
                          ? 'يقوم بتخزين وتطبيق مفتاح LAHJAالخاص بك لتجاوز شاشات التهيئة للمستخدمين الجدد.' 
                          : 'Pre-configures the applet with the developer/custom LAHJAAPI Key automatically on load.'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[10px]">AIzaSyB_...</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3.5 font-mono font-bold text-emerald-500">isession</td>
                      <td className="px-4 py-3.5"><span className="bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded text-[10px] font-mono">boolean</span></td>
                      <td className="px-4 py-3.5">
                        {isRtl 
                          ? 'تشغيل فوري وخلفي للمكالمة المباشرة (Live Speech Session) ومكالمات الذكاء الاصطناعي Hands-Free فور التحميل.' 
                          : 'Triggers instant hands-free vision/call session, bypassing landing and onboarding modals on launch.'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[10px]">true | 1</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3.5 font-mono font-bold text-emerald-500">contextScope</td>
                      <td className="px-4 py-3.5"><span className="bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400 px-2 py-0.5 rounded text-[10px] font-mono">string</span></td>
                      <td className="px-4 py-3.5">
                        {isRtl 
                          ? 'يحدد أين يذهب سياق المعرفة: الشات فقط (chat)، المكالمة فقط (live)، أو الكل (all).' 
                          : 'Limits context snippets to specific channels: all (both), chat (text only), or live (voice session only).'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[10px]">all | chat | live</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3.5 font-mono font-bold text-emerald-500">context</td>
                      <td className="px-4 py-3.5"><span className="bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded text-[10px] font-mono">string</span></td>
                      <td className="px-4 py-3.5">
                        {isRtl 
                          ? 'رابط مباشر أو نصوص يتم تصفيتها وقراءتها وتحويلها لمعلومات ومزامنتها لحظياً خلف الكواليس.' 
                          : 'A list of dynamic links to crawl or raw markdown text pieces to inject into prompt context, separated by (;).'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[10px]">url:http://...;text:...</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3.5 font-mono font-bold text-emerald-500">data</td>
                      <td className="px-4 py-3.5"><span className="bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded text-[10px] font-mono">string</span></td>
                      <td className="px-4 py-3.5">
                        {isRtl 
                          ? 'رابط لملف بيانات JSON/CSV خارجي للعرض والمزامنة التفاعلية داخل المحادثات والبيانات.' 
                          : 'URL to load direct structured metadata (JSON or CSV) for rendering data tables dynamically.'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[10px]">https://site.com/d.json</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Integration Tutorial Section */}
            <div className="bg-white dark:bg-zinc-800 p-6 rounded-2xl border border-gray-150 dark:border-gray-700 shadow-sm space-y-5">
              <div className="flex items-center gap-2 pb-3 border-b border-gray-100 dark:border-zinc-700">
                <i className="fa-solid fa-graduation-cap text-emerald-500 text-lg"></i>
                <h3 className="text-base font-black text-gray-800 dark:text-white">
                  {isRtl ? 'كيف تعمل الروابط الذكية في مُحصّل؟ (Dynamic Onboarding Cycle)' : 'How Mohassil Smart Sharing Links Work'}
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 bg-gray-50 dark:bg-zinc-900 border border-gray-100 dark:border-zinc-700 rounded-2xl relative space-y-2">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black text-xs flex items-center justify-center">
                    1
                  </div>
                  <h4 className="text-xs font-black text-gray-800 dark:text-white">
                    {isRtl ? 'تجاوز التهيئة والتحقق' : 'Credential Bypass'}
                  </h4>
                  <p className="text-[10px] text-gray-400 leading-normal">
                    {isRtl 
                      ? 'عند قراءة مفتاح apiKey، يقوم النظام بالمصادقة خلفياً فوراً بدون مطالبة العميل بتسجيل مفتاحه.' 
                      : 'On initialization, if apiKey parameter is matched, credentials onboarding is bypassed and authenticated immediately.'}
                  </p>
                </div>

                <div className="p-4 bg-gray-50 dark:bg-zinc-900 border border-gray-100 dark:border-zinc-700 rounded-2xl relative space-y-2">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black text-xs flex items-center justify-center">
                    2
                  </div>
                  <h4 className="text-xs font-black text-gray-800 dark:text-white">
                    {isRtl ? 'الفحص والتصفية الخلفية' : 'Automated Background Scrape'}
                  </h4>
                  <p className="text-[10px] text-gray-400 leading-normal">
                    {isRtl 
                      ? 'يتم إرسال روابط سياق المعرفة (context) إلى زاحف الويب لتصفيتها وتحويلها لنصوص ومعرفة جاهزة للمساعد.' 
                      : 'The links provided in context are sent to the crawler to extract core content, removing menus and footers dynamically.'}
                  </p>
                </div>

                <div className="p-4 bg-gray-50 dark:bg-zinc-900 border border-gray-100 dark:border-zinc-700 rounded-2xl relative space-y-2">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black text-xs flex items-center justify-center">
                    3
                  </div>
                  <h4 className="text-xs font-black text-gray-800 dark:text-white">
                    {isRtl ? 'حقن القنوات النشطة' : 'Context Injection'}
                  </h4>
                  <p className="text-[10px] text-gray-400 leading-normal">
                    {isRtl 
                      ? 'يتم حقن النصوص والروابط تلقائياً داخل قوالب الـ Prompt للوكيل الصوتي أو الشات لتوفير أجوبة مخصصة ودقيقة.' 
                      : 'Extracted reference documents are injected dynamically into LAHJAprompt frames, giving you custom agents on demand.'}
                  </p>
                </div>
              </div>

              {/* Developer Code Generator Examples */}
              <div className="space-y-3 pt-4">
                <h4 className="text-xs font-black text-gray-500 uppercase tracking-widest">
                  {isRtl ? 'توليد الروابط برمجياً (Code Generator Samples)' : 'Programmatic Link Construction'}
                </h4>
                
                <div className="bg-zinc-950 dark:bg-black rounded-xl p-4 overflow-hidden relative">
                  <div className="flex justify-between items-center pb-2 border-b border-zinc-800 mb-3">
                    <span className="text-[10px] font-mono text-zinc-400">Node.js / TypeScript Example</span>
                    <button
                      onClick={() => {
                        const code = `const baseUrl = window.location.origin;\nconst params = new URLSearchParams({\n  apiKey: "YOUR_GEMINI_API_KEY",\n  isession: "true",\n  contextScope: "${shareScope}",\n  context: "url:https://mycompany.com/faq;text:Support hours 24/7"\n});\n\nconst smartShareUrl = \`\${baseUrl}/?\${params.toString()}\`;\nconsole.log(smartShareUrl);`;
                        navigator.clipboard.writeText(code);
                      }}
                      className="text-[10px] text-emerald-400 hover:text-emerald-300 transition-all flex items-center gap-1"
                    >
                      <i className="fa-solid fa-copy"></i>
                      {isRtl ? 'نسخ الكود' : 'Copy Code'}
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-zinc-350 overflow-x-auto no-scrollbar whitespace-pre leading-relaxed">
{`const baseUrl = window.location.origin;
const params = new URLSearchParams({
  apiKey: "YOUR_GEMINI_API_KEY",
  isession: "true",
  contextScope: "${shareScope}",
  context: "url:https://mycompany.com/faq;text:Support hours 24/7"
});

const smartShareUrl = \`\${baseUrl}/?\${params.toString()}\`;
console.log(smartShareUrl);`}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}

        </div>
      </div>

      <KnowledgeTemplatesModal
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        language={config.language || 'ar'}
        initialTemplate={selectedTemplateType}
        onSaveAsKnowledge={handleSaveTemplateAsKnowledge}
        onInsertIntoEditor={handleInsertTemplateToEditor}
      />
    </div>
  );
};

export default DeveloperConsole;
