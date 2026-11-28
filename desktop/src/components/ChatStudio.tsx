import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Folder,
  Plus,
  ChevronDown,
  ChevronRight,
  ArrowUp,
  Mic,
  Copy,
  Check,
  Loader2,
  FileCode,
  RotateCcw,
  SquarePen,
  MoreHorizontal,
  ThumbsUp,
  ThumbsDown,
  Share2,
  GitBranch,
  Cpu,
  Pin,
  Edit2,
  Trash2,
  FileText,
  Globe,
  FlaskConical,
  Compass,
  X,
  Search,
  Clock,
  Terminal,
  GitFork,
  Laptop,
  Lock,
  ShieldCheck,
  PanelRight,
  Square
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ASTSymbol } from '../services/vaultdoc';
import { lanceDb } from '../services/vaultdoc';
import { getStoredProviderConfig, saveProviderConfig, getOllamaOptions } from '../services/ai';
import {
  type ChatMessage,
  type ChatSession,
  getStoredChatSessions,
  saveStoredChatSessions,
  getStoredActiveSessionId,
  saveStoredActiveSessionId,
  generateSessionTitle,
  renameChatSession,
  togglePinChatSession,
  deleteChatSession
} from '../services/chatSessions';

const ENABLE_EXPERIMENTAL_UI = false;

const CodeBlock = ({ language, code }: { language?: string; code: string }) => {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="chat-code-block my-4 rounded-xl overflow-hidden border border-white/[0.08] bg-[#16161a]">
      <div className="chat-code-header px-3.5 py-2 bg-[#1f1f24] border-b border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-slate-400">
        <span className="uppercase tracking-wider text-[10px] font-semibold">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopyCode}
          className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
          title="Copy code"
        >
          {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          <span className="text-[10px] font-sans">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="chat-code-pre p-3.5 text-xs overflow-x-auto custom-scrollbar text-slate-200 leading-relaxed font-mono m-0">
        <code>{code}</code>
      </pre>
    </div>
  );
};

function isCasualChatPrompt(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[!?.,]+$/g, '');
  if (!cleaned) return false;
  const casualPatterns = [
    /^(hi|hii+|hello|hey|yo|sup|hola|namaste)(\s+(there|all|everyone|vaultdoc|bot|ai))?$/,
    /^(good\s+(morning|afternoon|evening|night))$/,
    /^(how\s+are\s+you(\s+doing)?|what'?s\s+up|how'?s\s+it\s+going)$/,
    /^(thanks|thank\s+you|thx|ty|ok|okay|cool|nice|great|awesome|bye|goodbye)$/,
    /^(who\s+are\s+you|what\s+can\s+you\s+do|help\s+me|tell\s+me\s+a\s+joke)$/
  ];
  return casualPatterns.some(re => re.test(cleaned));
}

interface ChatStudioProps {
  symbols?: ASTSymbol[];
  activeProject?: string;
  projects?: { id: string; name: string }[];
  activeSessionId?: string | null;
  onSelectSessionId?: (id: string | null) => void;
  onSelectProject?: () => void;
  onSelectProjectName?: (projectName: string) => void;
  onNavigateTab?: (tab: 'architecture' | 'spec' | 'audit' | 'tests') => void;
  onSelectCitation?: (node: { file?: string; symbol?: string }) => void;
  isInspectorOpen?: boolean;
  onToggleInspector?: () => void;
}

export const ChatStudio = ({
  symbols = [],
  activeProject = '',
  projects = [],
  activeSessionId: propActiveSessionId,
  onSelectSessionId,
  onSelectProject,
  onSelectProjectName,
  onNavigateTab: _onNavigateTab,
  onSelectCitation,
  isInspectorOpen = false,
  onToggleInspector
}: ChatStudioProps) => {
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    return propActiveSessionId !== undefined ? propActiveSessionId : getStoredActiveSessionId();
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionTitle, setSessionTitle] = useState<string>('New Chat');
  const [sessionProjectId, setSessionProjectId] = useState<string>('');
  const [isPinned, setIsPinned] = useState<boolean>(false);
  const [input, setInput] = useState('');
  const [streamingSessionIds, setStreamingSessionIds] = useState<Set<string>>(() => new Set());
  const isStreaming = Boolean(activeSessionId && streamingSessionIds.has(activeSessionId));
  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  activeSessionIdRef.current = activeSessionId;
  const streamingControllersRef = useRef<Map<string, AbortController>>(new Map());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [likedMap, setLikedMap] = useState<Record<string, 'up' | 'down'>>({});
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [currentModel, setCurrentModel] = useState<string>(() => {
    const config = getStoredProviderConfig();
    return config.model || 'qwen2.5-coder:7b';
  });
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
  const [isAstContextPickerOpen, setIsAstContextPickerOpen] = useState(false);
  const [attachedSymbols, setAttachedSymbols] = useState<ASTSymbol[]>([]);
  const [isProjectPickerOpen, setIsProjectPickerOpen] = useState(false);
  const [projectSearchQuery, setProjectSearchQuery] = useState('');
  const [askForApproval, setAskForApproval] = useState(true);

  const effectiveProjects = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const p of projects) {
      if (p && p.id) {
        map.set(p.id, p);
      }
    }
    if (activeProject && !map.has(activeProject)) {
      map.set(activeProject, { id: activeProject, name: activeProject });
    }
    return Array.from(map.values());
  }, [projects, activeProject]);

  // Work In / Environment dropdown state
  const [isWorkInMenuOpen, setIsWorkInMenuOpen] = useState(false);
  const [selectedWorkMode, setSelectedWorkMode] = useState<'local' | 'worktree' | 'remote'>('local');

  // Git Branch dropdown state
  const [isBranchMenuOpen, setIsBranchMenuOpen] = useState(false);
  const [branchSearchQuery, setBranchSearchQuery] = useState('');
  const [currentBranch, setCurrentBranch] = useState('main');
  const [branches, setBranches] = useState<string[]>(['main', 'feat/ast-index', 'dev']);
  const [isCreatingBranch, setIsCreatingBranch] = useState(false);
  const [newBranchInput, setNewBranchInput] = useState('');

  // Top header popovers & modes
  const [isSessionMenuOpen, setIsSessionMenuOpen] = useState(false);
  const [isOutputsMenuOpen, setIsOutputsMenuOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameInput, setRenameInput] = useState('');
  const [copiedToast, setCopiedToast] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef<boolean>(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sessionMenuRef = useRef<HTMLDivElement>(null);
  const outputsMenuRef = useRef<HTMLDivElement>(null);
  const projectPickerRef = useRef<HTMLDivElement>(null);
  const workInMenuRef = useRef<HTMLDivElement>(null);
  const branchMenuRef = useRef<HTMLDivElement>(null);
  const astContextPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (projectPickerRef.current && !projectPickerRef.current.contains(target)) {
        setIsProjectPickerOpen(false);
      }
      if (workInMenuRef.current && !workInMenuRef.current.contains(target)) {
        setIsWorkInMenuOpen(false);
      }
      if (branchMenuRef.current && !branchMenuRef.current.contains(target)) {
        setIsBranchMenuOpen(false);
        setIsCreatingBranch(false);
      }
      if (astContextPickerRef.current && !astContextPickerRef.current.contains(target)) {
        setIsAstContextPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleCreateBranch = () => {
    if (!newBranchInput.trim()) return;
    const bName = newBranchInput.trim();
    if (!branches.includes(bName)) {
      setBranches(prev => [...prev, bName]);
    }
    setCurrentBranch(bName);
    setNewBranchInput('');
    setIsCreatingBranch(false);
    setIsBranchMenuOpen(false);
  };

  const [installedModels, setInstalledModels] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const fetchLocalModels = async () => {
      const config = getStoredProviderConfig();
      const baseUrl = (config.baseUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
      try {
        const isOpenAI = config.provider === 'lmstudio' || config.provider === 'custom' || baseUrl.endsWith('/v1');
        const url = isOpenAI
          ? (baseUrl.endsWith('/v1') ? `${baseUrl}/models` : `${baseUrl}/v1/models`)
          : `${baseUrl}/api/tags`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = await res.json();
        const names: string[] = isOpenAI
          ? (Array.isArray(data?.data) ? data.data.map((m: any) => m.id).filter(Boolean) : [])
          : (Array.isArray(data?.models) ? data.models.map((m: any) => m.name).filter(Boolean) : []);
        if (!cancelled && names.length > 0) {
          setInstalledModels(names);
        }
      } catch (_) { }
    };
    fetchLocalModels();
    return () => { cancelled = true; };
  }, [isModelDropdownOpen]);

  const availableModels = Array.from(
    new Set(
      installedModels.length > 0
        ? [currentModel, ...installedModels].filter(Boolean)
        : [currentModel, 'qwen2.5-coder:3b', 'qwen2.5-coder:7b', 'qwen2.5-coder:14b', 'deepseek-coder-v2:16b'].filter(Boolean)
    )
  );

  // Click outside to close menus
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (sessionMenuRef.current && !sessionMenuRef.current.contains(e.target as Node)) {
        setIsSessionMenuOpen(false);
      }
      if (outputsMenuRef.current && !outputsMenuRef.current.contains(e.target as Node)) {
        setIsOutputsMenuOpen(false);
      }
    };
    if (isSessionMenuOpen || isOutputsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isSessionMenuOpen, isOutputsMenuOpen]);

  // Sync with prop if passed
  useEffect(() => {
    if (propActiveSessionId !== undefined) {
      setActiveSessionId(propActiveSessionId);
    }
  }, [propActiveSessionId]);

  // Load session messages when activeSessionId changes
  useEffect(() => {
    const sessions = getStoredChatSessions();
    if (activeSessionId) {
      const found = sessions.find(s => s.id === activeSessionId);
      if (found) {
        setMessages(found.messages || []);
        setSessionTitle(found.title || 'Chat Session');
        setIsPinned(!!found.isPinned);
        setSessionProjectId(found.projectId || '');
        return;
      }
    }
    setMessages([]);
    setSessionTitle('New Chat');
    setIsPinned(false);
    setSessionProjectId(activeProject || '');
  }, [activeSessionId, activeProject]);

  // Listen to external session changes (e.g. from sidebar clicks)
  useEffect(() => {
    const handleSessionsChange = () => {
      const storedId = getStoredActiveSessionId();
      setActiveSessionId(storedId);
    };
    window.addEventListener('vaultdoc_sessions_change', handleSessionsChange);
    return () => window.removeEventListener('vaultdoc_sessions_change', handleSessionsChange);
  }, []);

  useEffect(() => {
    const handleConfigChange = () => {
      const config = getStoredProviderConfig();
      if (config.model) {
        setCurrentModel(config.model);
      }
    };
    window.addEventListener('vaultdoc_config_change', handleConfigChange);
    return () => window.removeEventListener('vaultdoc_config_change', handleConfigChange);
  }, []);

  const handleChatScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 80;
  };

  useEffect(() => {
    shouldAutoScrollRef.current = true;
  }, [activeSessionId]);

  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
  }, [messages, isStreaming]);
  const handleSelectModel = (model: string) => {
    setCurrentModel(model);
    const config = getStoredProviderConfig();
    saveProviderConfig({ ...config, model });
    setIsModelDropdownOpen(false);
  };

  const handleNewSession = () => {
    setActiveSessionId(null);
    saveStoredActiveSessionId(null);
    if (onSelectSessionId) {
      onSelectSessionId(null);
    }
    setMessages([]);
    setSessionTitle('New Chat');
    setIsPinned(false);
    setSessionProjectId(activeProject || '');
  };

  const toggleThinking = (msgId: string) => {
    setExpandedThinking(prev => ({
      ...prev,
      [msgId]: !prev[msgId]
    }));
  };

  const toggleLike = (msgId: string, type: 'up' | 'down') => {
    setLikedMap(prev => ({
      ...prev,
      [msgId]: prev[msgId] === type ? undefined as any : type
    }));
  };

  const handlePopulatePrompt = (promptText: string) => {
    setInput(promptText);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleStopGeneration = () => {
    if (!activeSessionId) return;
    const ctrl = streamingControllersRef.current.get(activeSessionId);
    if (ctrl) {
      ctrl.abort(new DOMException('Stopped by user', 'AbortError'));
    }
  };

  const handleSendQuery = async (queryText?: string, regenerateTargetId?: string) => {
    const textToSend = queryText || input.trim();
    if (!textToSend || isStreaming) return;

    const isRegenerate = Boolean(regenerateTargetId);
    if (!isRegenerate) {
      setInput('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    const assistantMsgId = regenerateTargetId || `asst-${Date.now()}`;
    const startTime = Date.now();
    const initialAssistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      thinkingDuration: isRegenerate ? 'Regenerating...' : 'AST Grounded in 0.8s'
    };

    let currentSessId = activeSessionId;
    const allSessions = getStoredChatSessions();
    const isCasualNewChat = !currentSessId && attachedSymbols.length === 0 && isCasualChatPrompt(textToSend);
    const effectiveProject = isCasualNewChat
      ? ''
      : ((sessionProjectId !== undefined && sessionProjectId !== '') ? sessionProjectId : (activeProject || ''));
    const isBoundToProject = Boolean((effectiveProject && effectiveProject.trim().length > 0) || attachedSymbols.length > 0);

    if (!currentSessId) {
      currentSessId = `sess-${Date.now()}`;
      const newTitle = generateSessionTitle(textToSend);
      setSessionTitle(newTitle);

      const newSession: ChatSession = {
        id: currentSessId,
        title: newTitle,
        projectId: effectiveProject,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [userMsg, initialAssistantMsg]
      };

      saveStoredChatSessions([newSession, ...allSessions]);
      saveStoredActiveSessionId(currentSessId);
      setActiveSessionId(currentSessId);
      setSessionProjectId(effectiveProject);
      if (onSelectSessionId) {
        onSelectSessionId(currentSessId);
      }
      setMessages([userMsg, initialAssistantMsg]);
    } else if (isRegenerate) {
      setMessages(prev => prev.map(m => m.id === assistantMsgId ? {
        ...m,
        content: '',
        citations: undefined,
        timestamp: initialAssistantMsg.timestamp,
        thinkingDuration: 'Regenerating...'
      } : m));
    } else {
      // If current session has no project assigned, but user is working in activeProject, bind it
      if (!sessionProjectId && activeProject) {
        setSessionProjectId(activeProject);
        const updated = allSessions.map(s => s.id === currentSessId ? { ...s, projectId: activeProject } : s);
        saveStoredChatSessions(updated);
      }
      setMessages(prev => [...prev, userMsg, initialAssistantMsg]);
    }

    shouldAutoScrollRef.current = true;
    activeSessionIdRef.current = currentSessId;
    setStreamingSessionIds(prev => {
      const next = new Set(prev);
      next.add(currentSessId!);
      return next;
    });

    const updateCurrentSessionMessages = (updater: (prev: ChatMessage[]) => ChatMessage[]) => {
      const sessions = getStoredChatSessions();
      const target = sessions.find(s => s.id === currentSessId);
      const baseMessages = target ? target.messages : [];
      const nextMessages = updater(baseMessages);
      const updatedSessions = sessions.map(s => {
        if (s.id === currentSessId) {
          return { ...s, messages: nextMessages, updatedAt: Date.now() };
        }
        return s;
      });
      saveStoredChatSessions(updatedSessions);
      if (activeSessionIdRef.current === currentSessId) {
        setMessages(nextMessages);
      }
    };

    // Check for document creation prompt without project context
    const lowerText = textToSend.toLowerCase();
    if (!isBoundToProject && (lowerText.includes('create a new document') || lowerText.includes('create document') || lowerText.includes('@document'))) {
      const elapsedSec = (Math.max(200, Date.now() - startTime) / 1000).toFixed(1);
      setTimeout(() => {
        updateCurrentSessionMessages(prev => prev.map(m => m.id === assistantMsgId ? {
          ...m,
          content: `What should the document be about?

You can describe the topic, architecture requirements, or specifications. To ground this document directly in a specific codebase, you can also move this chat to a Project using the **•••** menu above or attach AST context below.`,
          thinkingDuration: `AST Grounded in ${elapsedSec}s`
        } : m));
        setStreamingSessionIds(prev => {
          const next = new Set(prev);
          next.delete(currentSessId!);
          return next;
        });
      }, 500);
      return;
    }

    let citations: any[] = [];
    let fullContent = '';
    const controller = new AbortController();
    streamingControllersRef.current.set(currentSessId!, controller);
    try {
      citations = isBoundToProject ? await lanceDb.search(textToSend, { symbols, limit: 5 }) : [];

      if (attachedSymbols.length > 0) {
        attachedSymbols.forEach(sym => {
          if (!citations.some(c => c.symbol === sym.symbol && c.file === sym.filePath)) {
            citations.unshift({
              file: sym.filePath,
              symbol: sym.symbol,
              type: sym.type,
              code: sym.code,
              distance: 0,
              summary: sym.docstring || `AST Symbol: ${sym.symbol} (${sym.type})`
            });
          }
        });
      }

      updateCurrentSessionMessages(prev => prev.map(m => m.id === assistantMsgId ? { ...m, citations } : m));

      // Build context prompt
      const contextSnippet = citations.map(c => `[Symbol: ${c.symbol} in ${c.file}]\n${c.code || c.summary}`).join('\n\n');
      const prompt = `System: You are VaultDoc Local AI Assistant running air-gapped on the client machine.
${isBoundToProject ? `Project: ${effectiveProject}\nAST Grounding Context:\n${contextSnippet}` : 'Mode: General Software Engineering & Documentation Session'}

User Query: ${textToSend}

Instructions: Provide a clear, comprehensive, and well-structured response in clean markdown or code blocks.`;

      const config = getStoredProviderConfig();
      const baseUrl = config.baseUrl.replace(/\/$/, '');
      const isOpenAI = config.provider === 'lmstudio' || config.provider === 'custom' || baseUrl.endsWith('/v1');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.apiKey && config.apiKey.trim().length > 0) {
        headers['Authorization'] = `Bearer ${config.apiKey.trim()}`;
      } else {
        headers['Authorization'] = 'Bearer local';
      }

      const endpointUrl = isOpenAI
        ? (baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`)
        : `${baseUrl}/api/generate`;

      const connectTimeout = setTimeout(() => controller.abort(new Error('Inference request timed out after 120s')), 120000);
      let response: Response;
      try {
        response = await fetch(endpointUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(
            isOpenAI
              ? { model: config.model || currentModel, messages: [{ role: 'user', content: prompt }], stream: false }
              : { model: config.model || currentModel, prompt, stream: true, options: getOllamaOptions(config) }
          ),
          signal: controller.signal
        });
      } finally {
        clearTimeout(connectTimeout);
      }

      if (!response.ok) {
        let errDetail = `Provider returned status ${response.status}`;
        try {
          const errJson = await response.json();
          if (errJson?.error) errDetail = typeof errJson.error === 'string' ? errJson.error : JSON.stringify(errJson.error);
        } catch (_) { }
        throw new Error(errDetail);
      }

      if (isOpenAI) {
        const data = await response.json();
        if (data.choices?.[0]?.message?.content) {
          fullContent = data.choices[0].message.content;
          updateCurrentSessionMessages(prev => prev.map(m => m.id === assistantMsgId ? { ...m, content: fullContent } : m));
        }
      } else {
        const reader = response.body?.getReader();
        const decoder = new TextDecoder();

        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');

            for (const line of lines) {
              if (!line.trim()) continue;
              try {
                const json = JSON.parse(line);
                if (json.response) {
                  fullContent += json.response;
                  updateCurrentSessionMessages(prev => prev.map(m => m.id === assistantMsgId ? { ...m, content: fullContent } : m));
                }
              } catch (_) { }
            }
          }
        }
      }

      if (!fullContent.trim()) {
        throw new Error('Empty response from model');
      }

      const durationMs = Date.now() - startTime;
      const modelLabel = currentModel || 'qwen2.5-coder:7b';
      const metricsHeader = `${modelLabel} • ${durationMs} ms • 0 bytes egress`;
      updateCurrentSessionMessages(prev => prev.map(m => m.id === assistantMsgId ? { ...m, thinkingDuration: metricsHeader } : m));

    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      const modelLabel = currentModel || 'qwen2.5-coder:7b';
      const isUserStop = err?.name === 'AbortError' && err?.message === 'Stopped by user';

      if (isUserStop) {
        updateCurrentSessionMessages(prev => prev.map(m => m.id === assistantMsgId ? {
          ...m,
          content: fullContent.trim() ? fullContent : '_Generation stopped._',
          thinkingDuration: `${modelLabel} • ${durationMs} ms • Stopped`
        } : m));
      } else {
        const errMsg = err?.message || 'Unable to reach local inference provider.';
        const hint = errMsg.toLowerCase().includes('not found')
          ? `\n\nPull the model first:\n\`\`\`bash\nollama pull ${modelLabel}\n\`\`\``
          : `\n\nVerify Ollama is running on \`http://127.0.0.1:11434\` and model \`${modelLabel}\` is installed.`;

        updateCurrentSessionMessages(prev => prev.map(m => m.id === assistantMsgId ? {
          ...m,
          content: `**Inference Error:** ${errMsg}${hint}`,
          thinkingDuration: `${modelLabel} • ${durationMs} ms • Error`
        } : m));
      }
    } finally {
      streamingControllersRef.current.delete(currentSessId!);
      setStreamingSessionIds(prev => {
        const next = new Set(prev);
        next.delete(currentSessId!);
        return next;
      });
      setAttachedSymbols([]);
    }
  };

  const handleTogglePin = () => {
    if (!activeSessionId) return;
    const nowPinned = togglePinChatSession(activeSessionId);
    setIsPinned(nowPinned);
    setIsSessionMenuOpen(false);
  };

  const handleStartRename = () => {
    setIsRenaming(true);
    setRenameInput(sessionTitle);
    setIsSessionMenuOpen(false);
  };

  const handleSaveRename = () => {
    if (!activeSessionId || !renameInput.trim()) {
      setIsRenaming(false);
      return;
    }
    renameChatSession(activeSessionId, renameInput.trim());
    setSessionTitle(renameInput.trim());
    setIsRenaming(false);
  };

  const handleDelete = () => {
    if (!activeSessionId) return;
    deleteChatSession(activeSessionId);
    handleNewSession();
    setIsSessionMenuOpen(false);
  };

  const handleExportPdf = () => {
    setIsSessionMenuOpen(false);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
      });
    });
  };

  const handleExportMarkdown = () => {
    if (messages.length === 0) return;
    const mdContent = `# ${sessionTitle || 'Chat Transcript'}\nProject: ${sessionProjectId || activeProject || 'General'}\nDate: ${new Date().toLocaleString()}\n\n` +
      messages.map(m => `## ${m.role === 'user' ? 'User' : 'VaultDoc Agent'} (${m.timestamp})\n\n${m.content}`).join('\n\n---\n\n');
    const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTitle = (sessionTitle || 'transcript').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    a.download = `${safeTitle}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setIsSessionMenuOpen(false);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2000);
  };

  const handleExportHtml = () => {
    if (messages.length === 0) return;
    const bodyContent = messages.map(m => `
      <div class="message ${m.role}">
        <div class="meta">${m.role === 'user' ? '👤 User' : '🤖 VaultDoc Agent'} • ${m.timestamp}</div>
        <div class="content">${m.content.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}</div>
      </div>
    `).join('\n');

    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${sessionTitle || 'VaultDoc Chat Session'}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0e0e11; color: #e2e8f0; padding: 40px; max-width: 800px; margin: 0 auto; line-height: 1.6; }
    h1 { font-size: 20px; border-bottom: 1px solid #27272a; padding-bottom: 12px; margin-bottom: 24px; color: #fff; }
    .message { margin-bottom: 24px; padding: 16px 20px; border-radius: 12px; }
    .message.user { background: #18181b; border: 1px solid #27272a; }
    .message.assistant { background: #131316; border: 1px solid #3f3f46; }
    .meta { font-size: 11px; font-weight: 600; text-transform: uppercase; color: #a1a1aa; margin-bottom: 8px; font-family: monospace; }
    .content { font-size: 14px; white-space: pre-wrap; word-break: break-word; }
  </style>
</head>
<body>
  <h1>${sessionTitle || 'VaultDoc Chat Session'}</h1>
  ${bodyContent}
</body>
</html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTitle = (sessionTitle || 'transcript').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    a.download = `${safeTitle}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setIsSessionMenuOpen(false);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2000);
  };

  const handleCopyTranscript = () => {
    if (messages.length === 0) return;
    const transcript = `# ${sessionTitle}\nProject: ${sessionProjectId || 'General'}\n\n` +
      messages.map(m => `### ${m.role === 'user' ? 'User' : 'VaultDoc Agent'} (${m.timestamp})\n${m.content}`).join('\n\n---\n\n');
    navigator.clipboard.writeText(transcript);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2000);
    setIsSessionMenuOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendQuery();
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const hasMessages = messages.length > 0;
  const conversationTitle = sessionTitle && sessionTitle !== 'New Chat'
    ? sessionTitle
    : (messages.length > 0 && messages[0].content
      ? (messages[0].content.length > 28 ? `${messages[0].content.slice(0, 28)}...` : messages[0].content)
      : 'New Session');

  return (
    <div className="flex-1 h-full bg-[#131316] flex flex-col overflow-hidden relative select-none font-sans">

      {/* Toast Notification */}
      {copiedToast && (
        <div className="absolute top-14 left-1/2 transform -translate-x-1/2 z-50 bg-[#1c1c20] border border-sky-500/40 text-sky-300 px-3 py-1.5 rounded-xl shadow-2xl text-xs flex items-center gap-1.5 animate-fadeIn backdrop-blur-md">
          <Check size={13} className="text-emerald-400" />
          <span>Transcript copied to clipboard</span>
        </div>
      )}

      {/* Top Session Header Bar */}
      <div className="h-11 px-4 border-b border-white/[0.04] bg-[#131316] flex items-center justify-between flex-shrink-0 z-20 print:hidden no-print">

        {/* Left: New Chat Pen + Title + Options Popover */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleNewSession}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            title="New Chat Session"
          >
            <SquarePen size={15} />
          </button>

          {/* Editable Session Title */}
          {isRenaming ? (
            <div className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveRename();
                  if (e.key === 'Escape') setIsRenaming(false);
                }}
                onBlur={handleSaveRename}
                className="bg-[#1c1c20] text-xs text-white px-2 py-0.5 rounded border border-sky-500/50 outline-none w-48 font-sans"
              />
              <button onClick={handleSaveRename} className="p-0.5 hover:text-emerald-400 text-slate-400 cursor-pointer">
                <Check size={12} />
              </button>
              <button onClick={() => setIsRenaming(false)} className="p-0.5 hover:text-rose-400 text-slate-400 cursor-pointer">
                <X size={12} />
              </button>
            </div>
          ) : (
            <div
              onClick={() => activeSessionId && handleStartRename()}
              className="flex items-center gap-1.5 min-w-0 cursor-pointer group"
              title={activeSessionId ? "Click to rename chat" : undefined}
            >
              <span className="text-xs font-medium text-slate-200 truncate group-hover:text-white">
                {hasMessages ? conversationTitle : 'VaultDoc Agent'}
              </span>
              {isPinned && <Pin size={11} className="text-sky-400 flex-shrink-0" />}
              {hasMessages && (
                <span className="text-[11px] text-slate-500 font-mono">({messages.length})</span>
              )}
            </div>
          )}

          {/* Three Dots More Actions Menu */}
          <div className="relative" ref={sessionMenuRef}>
            <button
              type="button"
              onClick={() => setIsSessionMenuOpen(prev => !prev)}
              className={`p-1 rounded-lg transition-colors cursor-pointer ${isSessionMenuOpen ? 'text-white bg-white/10' : 'text-slate-500 hover:text-slate-300 hover:bg-white/5'
                }`}
              title="Chat Actions"
            >
              <MoreHorizontal size={14} />
            </button>

            {isSessionMenuOpen && (
              <div className="absolute top-full left-0 mt-1.5 w-60 bg-[#18181c] border border-white/10 rounded-2xl shadow-2xl p-1.5 z-50 animate-fadeIn text-xs text-slate-300 font-sans">

                {/* Pin Chat */}
                <button
                  type="button"
                  onClick={handleTogglePin}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center gap-2">
                    <Pin size={13} className={isPinned ? "text-sky-400" : "text-slate-400"} />
                    <span>{isPinned ? "Unpin chat" : "Pin chat"}</span>
                  </div>
                  <kbd className="text-[10px] font-mono text-slate-500">Ctrl+Alt+P</kbd>
                </button>

                {/* Rename Chat */}
                <button
                  type="button"
                  onClick={handleStartRename}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center gap-2">
                    <Edit2 size={13} className="text-slate-400" />
                    <span>Rename chat</span>
                  </div>
                  <kbd className="text-[10px] font-mono text-slate-500">Ctrl+Alt+R</kbd>
                </button>

                <div className="border-t border-white/[0.06] my-1" />

                {/* Export to PDF */}
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-left group"
                >
                  <FileText size={13} className="text-slate-400 group-hover:text-sky-400 transition-colors" />
                  <span>Export to PDF (.pdf)</span>
                </button>

                {/* Export to Markdown */}
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-left group"
                >
                  <FileCode size={13} className="text-slate-400 group-hover:text-sky-400 transition-colors" />
                  <span>Export to Markdown (.md)</span>
                </button>

                {/* Export to HTML */}
                <button
                  type="button"
                  onClick={handleExportHtml}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-left group"
                >
                  <Globe size={13} className="text-slate-400 group-hover:text-sky-400 transition-colors" />
                  <span>Export to HTML (.html)</span>
                </button>

                {/* Copy Transcript */}
                <button
                  type="button"
                  onClick={handleCopyTranscript}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-left group"
                >
                  <Copy size={13} className="text-slate-400 group-hover:text-sky-400 transition-colors" />
                  <span>Copy transcript</span>
                </button>

                <div className="border-t border-white/[0.06] my-1" />

                {/* Delete Chat */}
                <button
                  type="button"
                  onClick={handleDelete}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-rose-500/10 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer text-left"
                >
                  <Trash2 size={13} />
                  <span>Delete chat</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Air-Gapped Mode Status Tag & Side Panel Toggle */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] text-slate-300 border border-white/10 text-xs font-mono">
            <ShieldCheck size={13} className="text-slate-400 stroke-[1.5]" />
            <span>Air-Gapped</span>
          </div>

          {onToggleInspector && (
            <div className="relative group flex items-center">
              <button
                type="button"
                onClick={onToggleInspector}
                className={`p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer border border-white/5 ${isInspectorOpen ? 'text-white bg-white/10 border-white/10' : ''
                  }`}
                title="Toggle side panel (Ctrl+Alt+B)"
              >
                <PanelRight size={14} />
              </button>
              <div className="absolute top-full right-0 mt-1.5 hidden group-hover:flex items-center gap-1.5 px-2 py-1 bg-[#1e1e24] text-[11px] text-slate-300 rounded-md border border-white/10 shadow-xl whitespace-nowrap pointer-events-none z-50">
                <span>Toggle side panel</span>
                <kbd className="bg-white/10 px-1 py-0.5 rounded text-[9px] font-mono text-slate-400">Ctrl+Alt+B</kbd>
              </div>
            </div>
          )}
        </div>

      </div>

      {/* Scrollable Center Content Stream - Full-width scrollbar aligned to window edge */}
      <div
        ref={scrollContainerRef}
        onScroll={handleChatScroll}
        className="flex-1 overflow-y-auto custom-scrollbar w-full"
      >
        <div className="flex flex-col p-6 w-full max-w-[760px] mx-auto justify-start min-h-full">

          {/* If no conversation started yet, render the Center Hero + Cards */}
          {!hasMessages ? (
            <div className="flex flex-col items-center justify-center w-full animate-fadeIn my-auto pb-6">

              {/* Center Glyph: Modern AI Terminal Mascot Icon */}
              <div className="flex items-center justify-center text-slate-400/80 mb-5">
                <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-slate-300 shadow-inner">
                  <Terminal className="w-6 h-6 stroke-[1.8]" />
                </div>
              </div>

              {/* Hero Heading (Matching Reference Screenshots 4 & 5) */}
              <h1 className="text-2xl md:text-[28px] font-semibold text-white/95 tracking-tight text-center mb-8 font-sans">
                {activeProject ? `What should we build in ${activeProject}?` : 'What should we build?'}
              </h1>

              {/* 4 Action Cards Grid (only shown when a project folder is active) */}
              {activeProject ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 w-full max-w-[760px] mb-0">

                  {/* Card 1: Explore Architecture & AST */}
                  <button
                    type="button"
                    onClick={() => handlePopulatePrompt("Analyze the AST structure of this codebase and explain the high-level data flow, major services, and API boundaries.")}
                    className="bg-[#1c1c20] hover:bg-[#242429] border border-white/[0.06] hover:border-sky-500/40 transition-all rounded-2xl p-4 text-left cursor-pointer flex flex-col justify-between min-h-[118px] group shadow-sm hover:shadow-md"
                  >
                    <Compass size={18} className="text-sky-400 mb-3 select-none flex-shrink-0" />
                    <div>
                      <h3 className="font-semibold text-white/95 text-[13px] group-hover:text-sky-300 transition-colors">
                        Explore Architecture & AST
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        Map routers, schema definitions, and dataflow
                      </p>
                    </div>
                  </button>

                  {/* Card 2: Generate Architecture Spec */}
                  <button
                    type="button"
                    onClick={() => handlePopulatePrompt("Generate a complete Markdown technical specification for this project, including core modules, function signatures, and data schemas.")}
                    className="bg-[#1c1c20] hover:bg-[#242429] border border-white/[0.06] hover:border-purple-500/40 transition-all rounded-2xl p-4 text-left cursor-pointer flex flex-col justify-between min-h-[118px] group shadow-sm hover:shadow-md"
                  >
                    <FileText size={18} className="text-purple-400 mb-3 select-none flex-shrink-0" />
                    <div>
                      <h3 className="font-semibold text-white/95 text-[13px] group-hover:text-purple-300 transition-colors">
                        Generate Architecture Spec
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        Synthesize technical docs grounded in symbols
                      </p>
                    </div>
                  </button>

                  {/* Card 3: Audit Working Git Diff */}
                  <button
                    type="button"
                    onClick={() => handlePopulatePrompt("Inspect my uncommitted local git diff for potential null-reference bugs, missing edge-case handling, and security leaks.")}
                    className="bg-[#1c1c20] hover:bg-[#242429] border border-white/[0.06] hover:border-emerald-500/40 transition-all rounded-2xl p-4 text-left cursor-pointer flex flex-col justify-between min-h-[118px] group shadow-sm hover:shadow-md"
                  >
                    <ShieldCheck size={18} className="text-emerald-400 mb-3 select-none flex-shrink-0" />
                    <div>
                      <h3 className="font-semibold text-white/95 text-[13px] group-hover:text-emerald-300 transition-colors">
                        Audit Working Git Diff
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        Run shift-left security and logic checks
                      </p>
                    </div>
                  </button>

                  {/* Card 4: Generate Test Suite */}
                  <button
                    type="button"
                    onClick={() => handlePopulatePrompt("Analyze the selected functions and generate comprehensive unit tests covering edge cases, happy paths, and defensive error boundaries.")}
                    className="bg-[#1c1c20] hover:bg-[#242429] border border-white/[0.06] hover:border-amber-500/40 transition-all rounded-2xl p-4 text-left cursor-pointer flex flex-col justify-between min-h-[118px] group shadow-sm hover:shadow-md"
                  >
                    <FlaskConical size={18} className="text-amber-400 mb-3 select-none flex-shrink-0" />
                    <div>
                      <h3 className="font-semibold text-white/95 text-[13px] group-hover:text-amber-300 transition-colors">
                        Generate Test Suite
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        Synthesize unit test assertions for active files
                      </p>
                    </div>
                  </button>

                </div>
              ) : (
                <p className="text-xs text-slate-400 text-center max-w-md">
                  Start a general chat below, or choose a project folder to unlock AST architecture, spec, diff audit, and test-suite actions.
                </p>
              )}

            </div>
          ) : (
            /* Conversational Stream (Pixel-Perfect Clean Typography & Spacing) */
            <div className="w-full space-y-10 pb-8 pt-4 print:space-y-6 print:py-0">

              {/* Print-Only Document Header */}
              <div className="hidden print:block border-b border-slate-300 pb-4 mb-6">
                <h1 className="text-xl font-bold text-slate-900 m-0">{sessionTitle || 'Chat Transcript'}</h1>
                <div className="flex items-center justify-between text-xs text-slate-600 mt-1.5 font-mono">
                  <span>{new Date().toLocaleString()} • Project: {sessionProjectId || activeProject || 'General'}</span>
                  <span>Generated by VaultDoc (Local)</span>
                </div>
              </div>

              {messages.map((msg, index) => {
                const isUser = msg.role === 'user';
                const isShortUserMsg = isUser && msg.content.length < 40 && !msg.content.includes('\n');
                const showThreadContinuity = index === 2 || (index > 0 && index % 4 === 0);

                return (
                  <React.Fragment key={msg.id}>

                    {/* Subtle Thread Continuity Divider */}
                    {showThreadContinuity && (
                      <div className="flex items-center justify-center my-8 opacity-75 animate-fadeIn">
                        <div className="h-[1px] bg-white/[0.06] flex-1" />
                        <span className="px-3 text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                          <GitBranch size={12} className="text-sky-400" />
                          <span>Grounded AST Context Thread</span>
                        </span>
                        <div className="h-[1px] bg-white/[0.06] flex-1" />
                      </div>
                    )}

                    {isUser ? (
                      /* User Message: Sleek Right-Aligned Pill */
                      <div className="flex justify-end w-full animate-fadeIn my-2">
                        <div className={`bg-[#222226] text-white/95 border border-white/[0.06] shadow-sm max-w-[80%] font-sans selection:bg-sky-500/30 print:bg-slate-100 print:text-slate-900 print:border-slate-300 print:shadow-none ${isShortUserMsg
                            ? 'px-4 py-1.5 rounded-full text-[13.5px]'
                            : 'px-5 py-3 rounded-[20px] text-[14px] leading-relaxed'
                          }`}>
                          {msg.content}
                        </div>
                      </div>
                    ) : (
                      /* Assistant Message: Clean Transparent Stream Typography */
                      <div className="w-full flex flex-col animate-fadeIn text-left pt-2">

                        {/* Thinking / Work Time Step Badge */}
                        <div className="flex flex-col items-start mb-3.5 print:hidden no-print">
                          <button
                            type="button"
                            onClick={() => toggleThinking(msg.id)}
                            className="inline-flex items-center gap-1 text-xs text-[#8e8e93] hover:text-white transition-colors cursor-pointer py-0.5 group"
                          >
                            <span className="font-sans text-[12.5px] text-[#8e8e93] group-hover:text-slate-200">
                              {msg.thinkingDuration || 'AST Grounded in 0.8s'}
                            </span>
                            <ChevronRight
                              size={13}
                              className={`text-[#71717a] group-hover:text-slate-300 transition-transform duration-200 ${expandedThinking[msg.id] ? 'rotate-90' : ''
                                }`}
                            />
                          </button>

                          {/* Collapsible AST Citations & Vector Distance Inspector */}
                          {expandedThinking[msg.id] && msg.citations && msg.citations.length > 0 && (
                            <div className="mt-2.5 w-full bg-[#18181c] border border-white/[0.06] rounded-xl p-3 shadow-lg text-xs animate-fadeIn font-mono">
                              <div className="flex items-center justify-between pb-1.5 border-b border-white/5 mb-2">
                                <span className="text-[10px] uppercase font-bold text-sky-400 flex items-center gap-1.5">
                                  <Cpu size={12} /> AST Grounding Context ({msg.citations.length} symbols)
                                </span>
                                <span className="text-[10px] text-slate-500">{sessionProjectId || activeProject}</span>
                              </div>
                              <div className="space-y-1.5">
                                {msg.citations.map((c, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => onSelectCitation?.({ file: c.file, symbol: c.symbol })}
                                    className="w-full text-left p-1.5 rounded bg-white/[0.02] hover:bg-white/5 border border-white/[0.04] flex items-center justify-between text-[11px] group cursor-pointer transition-colors"
                                  >
                                    <div className="flex items-center gap-1.5 truncate">
                                      <FileCode size={12} className="text-sky-400 flex-shrink-0" />
                                      <span className="text-sky-200 truncate">{c.file}:{c.symbol}</span>
                                    </div>
                                    <span className="text-[9px] text-slate-500 uppercase">{c.type}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Main Message Typography */}
                        <div className="markdown-body prose prose-invert prose-sm max-w-none text-[14.5px] leading-[1.75] text-[#d6d6dc] selection:bg-sky-500/30">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              h1: ({ children }) => <h1 className="text-[18px] font-semibold text-white mt-6 mb-3 tracking-tight">{children}</h1>,
                              h2: ({ children }) => <h2 className="text-[16px] font-semibold text-white mt-5 mb-2.5 tracking-tight">{children}</h2>,
                              h3: ({ children }) => <h3 className="text-[14.5px] font-semibold text-white/95 mt-4 mb-2">{children}</h3>,
                              p: ({ children }) => <p className="mb-4 leading-[1.75] text-[#d6d6dc]">{children}</p>,
                              ul: ({ children }) => <ul className="space-y-2 mb-4 pl-4 list-disc text-[#d6d6dc]">{children}</ul>,
                              ol: ({ children }) => <ol className="space-y-2 mb-4 pl-4 list-decimal text-[#d6d6dc]">{children}</ol>,
                              li: ({ children }) => <li className="leading-[1.7] text-[#d6d6dc]">{children}</li>,
                              strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
                              code: ({ className, children, ...props }) => {
                                const match = /language-(\w+)/.exec(className || '');
                                const rawCode = String(children).replace(/\n$/, '');
                                const isBlock = Boolean(match) || rawCode.includes('\n');
                                return isBlock ? (
                                  <CodeBlock language={match?.[1]} code={rawCode} />
                                ) : (
                                  <code className="px-1.5 py-0.5 rounded bg-white/[0.08] text-sky-300 font-mono text-[12px]" {...props}>
                                    {children}
                                  </code>
                                );
                              }
                            }}
                          >
                            {msg.content}
                          </ReactMarkdown>
                        </div>

                        {/* Assistant Action Bar: Copy, Thumbs Up/Down, Share */}
                        <div className="flex items-center gap-2 pt-3 text-[#71717a]">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.content)}
                            className="hover:text-white transition-colors cursor-pointer p-1 rounded hover:bg-white/5"
                            title="Copy response"
                          >
                            {copiedId === msg.id ? (
                              <Check size={14} className="text-emerald-400" />
                            ) : (
                              <Copy size={14} />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleLike(msg.id, 'up')}
                            className={`hover:text-white transition-colors cursor-pointer p-1 rounded hover:bg-white/5 ${likedMap[msg.id] === 'up' ? 'text-sky-400' : ''
                              }`}
                            title="Good response"
                          >
                            <ThumbsUp size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleLike(msg.id, 'down')}
                            className={`hover:text-white transition-colors cursor-pointer p-1 rounded hover:bg-white/5 ${likedMap[msg.id] === 'down' ? 'text-rose-400' : ''
                              }`}
                            title="Bad response"
                          >
                            <ThumbsDown size={14} />
                          </button>

                          <button
                            type="button"
                            disabled={isStreaming}
                            onClick={() => {
                              const prevUserMsg = [...messages.slice(0, index)].reverse().find(m => m.role === 'user');
                              handleSendQuery(prevUserMsg?.content || 'Explain again', msg.id);
                            }}
                            className="hover:text-white transition-colors cursor-pointer p-1 rounded hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Regenerate"
                          >
                            <RotateCcw size={14} />
                          </button>

                          {ENABLE_EXPERIMENTAL_UI && (
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="hover:text-white transition-colors cursor-pointer p-1 rounded hover:bg-white/5"
                              title="Share"
                            >
                              <Share2 size={14} />
                            </button>
                          )}
                        </div>

                      </div>
                    )}

                  </React.Fragment>
                );
              })}

              {/* Streaming Indicator */}
              {isStreaming && (
                <div className="flex items-center gap-2 text-xs text-slate-400 py-2 animate-fadeIn font-mono print:hidden no-print">
                  <Loader2 size={13} className="animate-spin text-sky-400" />
                  <span>Grounding local AST symbol context...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}

        </div>
      </div>

      {/* Floating Bottom Command Dock (Pixel-for-Pixel Codex Alignment) */}
      <div className="w-full max-w-[760px] mx-auto px-4 pb-6 z-20 print:hidden no-print">

        {/* Seamless Unified Input Card Structure */}
        <div className="relative z-10">

          {/* Top Folder Tab & Context Badges */}
          <div
            className={`relative flex items-center gap-2 ${isProjectPickerOpen || isWorkInMenuOpen || isBranchMenuOpen ? 'z-40' : 'z-10'
              }`}
            ref={projectPickerRef}
          >
            <button
              type="button"
              onClick={() => setIsProjectPickerOpen(prev => !prev)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-t-xl bg-[#242428] hover:bg-[#2c2c31] text-slate-300 hover:text-white text-xs font-normal transition-colors cursor-pointer border-t border-l border-r border-white/[0.08] shadow-sm group"
            >
              {/* Folder Icon / Hover (X) Dismiss Button with Tooltip (Matching Screenshot) */}
              {activeProject ? (
                <div
                  className="relative group/dismiss flex items-center justify-center -ml-0.5"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSessionProjectId('');
                    onSelectProjectName?.('');
                  }}
                >
                  {/* Default Folder icon */}
                  <Folder size={13} className="text-sky-400 group-hover:hidden" />

                  {/* Hover (X) Dismiss button */}
                  <div className="hidden group-hover:flex w-4 h-4 rounded-full bg-white/10 hover:bg-white/20 items-center justify-center transition-colors">
                    <X size={10} className="text-slate-300 hover:text-white" />
                  </div>

                  {/* Tooltip on Hover */}
                  <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/dismiss:flex flex-col items-center z-50 pointer-events-none animate-fadeIn">
                    <div className="bg-[#e4e4e7] text-zinc-900 text-[11px] font-medium px-2.5 py-1 rounded-xl shadow-xl whitespace-nowrap">
                      Don't work in a project
                    </div>
                    <div className="w-2 h-1 bg-[#e4e4e7] [clip-path:polygon(0_0,100%_0,50%_100%)]"></div>
                  </div>
                </div>
              ) : (
                <Folder size={13} className="text-slate-400" />
              )}

              <span>{activeProject || 'Choose project'}</span>
              <ChevronDown size={12} className="text-slate-500 group-hover:text-slate-300 transition-transform" />
            </button>

            {/* Context Dropdowns: [Local ⌵] [main ⌵] (Matching Reference Screenshots 1 & 2) */}
            {activeProject && ENABLE_EXPERIMENTAL_UI && (
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono text-slate-400 pl-1 pb-1">

                {/* 1. Work In / Environment Dropdown (Matching Screenshot 1) */}
                <div className="relative" ref={workInMenuRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setIsWorkInMenuOpen(prev => !prev);
                      setIsBranchMenuOpen(false);
                      setIsProjectPickerOpen(false);
                    }}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                    title="Change execution environment"
                  >
                    <Laptop size={12} className="text-slate-400" />
                    <span>{selectedWorkMode === 'local' ? 'Local' : selectedWorkMode === 'worktree' ? 'Worktree' : 'Remote'}</span>
                  </button>

                  {/* Work in Popup Menu (Matching Screenshot 1) */}
                  {isWorkInMenuOpen && (
                    <div className="absolute bottom-full left-0 mb-2 w-56 bg-[#1e1e24] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50 animate-fadeIn text-xs">
                      <div className="px-3 pt-2.5 pb-1.5 text-[10px] uppercase font-bold text-slate-500 tracking-wider border-b border-white/[0.04]">
                        Work in
                      </div>

                      <div className="p-1 space-y-0.5">
                        {/* Local */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWorkMode('local');
                            setIsWorkInMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer ${selectedWorkMode === 'local' ? 'bg-white/10 text-white font-medium' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                            }`}
                        >
                          <div className="flex items-center gap-2">
                            <Laptop size={13} className={selectedWorkMode === 'local' ? "text-sky-400" : "text-slate-400"} />
                            <span>Local</span>
                          </div>
                          {selectedWorkMode === 'local' && <Check size={13} className="text-sky-400" />}
                        </button>

                        {/* New worktree */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWorkMode('worktree');
                            setIsWorkInMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer ${selectedWorkMode === 'worktree' ? 'bg-white/10 text-white font-medium' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                            }`}
                        >
                          <div className="flex items-center gap-2">
                            <GitFork size={13} className="text-slate-400" />
                            <span>New worktree</span>
                          </div>
                          {selectedWorkMode === 'worktree' && <Check size={13} className="text-sky-400" />}
                        </button>

                        {/* Connect VaultDoc remote / web */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWorkMode('remote');
                            setIsWorkInMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer ${selectedWorkMode === 'remote' ? 'bg-white/10 text-white font-medium' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                            }`}
                        >
                          <div className="flex items-center gap-2">
                            <Globe size={13} className="text-slate-400" />
                            <span>Connect VaultDoc remote</span>
                          </div>
                          <Globe size={11} className="text-slate-500" />
                        </button>

                        {/* Send to cloud (Air-Gapped) */}
                        <div className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-slate-500 text-left select-none opacity-50 cursor-not-allowed">
                          <Lock size={13} className="text-slate-600" />
                          <span>Send to cloud (Air-Gapped)</span>
                        </div>
                      </div>

                      {/* Usage Remaining Footer */}
                      <div className="p-1 border-t border-white/[0.06] bg-black/10">
                        <div className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-slate-400 text-left select-none">
                          <div className="flex items-center gap-2">
                            <Clock size={13} className="text-emerald-400" />
                            <span>Local offline compute</span>
                          </div>
                          <span className="text-[10px] font-mono text-emerald-400">Unlimited</span>
                        </div>
                      </div>

                    </div>
                  )}
                </div>

                {/* 2. Git Branch Dropdown (Matching Screenshot 2) */}
                <div className="relative" ref={branchMenuRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setIsBranchMenuOpen(prev => !prev);
                      setIsWorkInMenuOpen(false);
                      setIsProjectPickerOpen(false);
                    }}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                    title="Switch Git branch"
                  >
                    <GitBranch size={12} className="text-slate-400" />
                    <span>{currentBranch}</span>
                  </button>

                  {/* Branch Popup Menu (Matching Screenshot 2) */}
                  {isBranchMenuOpen && (
                    <div className="absolute bottom-full left-0 mb-2 w-64 bg-[#1e1e24] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50 animate-fadeIn text-xs">

                      {/* Search branch input */}
                      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-white/[0.06] bg-black/20">
                        <Search size={13} className="text-slate-500 flex-shrink-0" />
                        <input
                          type="text"
                          value={branchSearchQuery}
                          onChange={(e) => setBranchSearchQuery(e.target.value)}
                          placeholder={`Search ${activeProject || 'repo'} branches`}
                          className="w-full bg-transparent text-white placeholder-slate-500 outline-none text-xs font-sans"
                          autoFocus
                        />
                      </div>

                      {/* Branches Section */}
                      <div className="px-3 pt-2 pb-1 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                        Branches
                      </div>

                      {/* Branch List */}
                      <div className="p-1 max-h-48 overflow-y-auto custom-scrollbar space-y-0.5">
                        {branches
                          .filter(b => b.toLowerCase().includes(branchSearchQuery.toLowerCase()))
                          .map(b => {
                            const isSelected = currentBranch === b;
                            return (
                              <button
                                key={b}
                                type="button"
                                onClick={() => {
                                  setCurrentBranch(b);
                                  setIsBranchMenuOpen(false);
                                  setBranchSearchQuery('');
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer ${isSelected ? 'bg-white/10 text-white font-medium' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                  }`}
                              >
                                <div className="flex items-center gap-2 truncate">
                                  <GitBranch size={13} className={isSelected ? "text-sky-400" : "text-slate-500"} />
                                  <div>
                                    <p className="font-mono text-xs truncate">{b}</p>
                                    <p className="text-[10px] text-slate-500">{b === 'main' ? 'Uncommitted: 2 files' : 'Local branch'}</p>
                                  </div>
                                </div>
                                {isSelected && <Check size={13} className="text-sky-400 flex-shrink-0" />}
                              </button>
                            );
                          })}

                        {branches.filter(b => b.toLowerCase().includes(branchSearchQuery.toLowerCase())).length === 0 && (
                          <div className="text-center py-4 text-slate-500 text-xs">
                            No branches found
                          </div>
                        )}
                      </div>

                      {/* Create and checkout new branch */}
                      <div className="p-1 border-t border-white/[0.06] bg-black/10">
                        {isCreatingBranch ? (
                          <div className="flex items-center gap-1 p-1">
                            <input
                              type="text"
                              value={newBranchInput}
                              onChange={(e) => setNewBranchInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleCreateBranch();
                                if (e.key === 'Escape') setIsCreatingBranch(false);
                              }}
                              placeholder="Branch name (e.g. feat/new-feature)"
                              className="w-full bg-[#141418] border border-white/10 rounded-lg px-2 py-1 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-500 font-mono"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={handleCreateBranch}
                              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-200 text-slate-950 text-xs font-medium transition-colors cursor-pointer shadow-sm active:scale-95"
                            >
                              Create
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setIsCreatingBranch(true)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer text-left"
                          >
                            <Plus size={13} className="text-slate-400" />
                            <span>Create and checkout new branch...</span>
                          </button>
                        )}
                      </div>

                    </div>
                  )}
                </div>

              </div>
            )}

            {/* Floating Project Picker Popup Menu (Matching Reference Screenshot 4) */}
            {isProjectPickerOpen && (
              <div className="absolute bottom-full left-0 mb-2 w-64 bg-[#1e1e24] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50 animate-fadeIn text-xs">

                {/* Search projects bar */}
                <div className="flex items-center gap-2 px-3 py-2.5 border-b border-white/[0.06] bg-black/20">
                  <Search size={13} className="text-slate-500 flex-shrink-0" />
                  <input
                    type="text"
                    value={projectSearchQuery}
                    onChange={(e) => setProjectSearchQuery(e.target.value)}
                    placeholder="Search projects"
                    className="w-full bg-transparent text-white placeholder-slate-500 outline-none text-xs font-sans"
                    autoFocus
                  />
                </div>

                {/* Project list items */}
                <div className="p-1 max-h-48 overflow-y-auto custom-scrollbar space-y-0.5">
                  {effectiveProjects
                    .filter((p: { id: string; name: string }) => p.name.toLowerCase().includes(projectSearchQuery.toLowerCase()))
                    .map((proj: { id: string; name: string }) => {
                      const isSelected = activeProject === proj.id;
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => {
                            onSelectProjectName?.(proj.id);
                            setIsProjectPickerOpen(false);
                            setProjectSearchQuery('');
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${isSelected ? 'bg-white/10 text-white font-medium' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                            }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <Folder size={14} className={isSelected ? 'text-sky-400' : 'text-slate-500'} />
                            <span className="truncate">{proj.name}</span>
                          </div>
                          {isSelected && <Check size={13} className="text-sky-400 flex-shrink-0" />}
                        </button>
                      );
                    })}

                  {effectiveProjects.filter((p: { id: string; name: string }) => p.name.toLowerCase().includes(projectSearchQuery.toLowerCase())).length === 0 && (
                    <div className="text-center py-4 text-slate-500 text-xs">
                      No projects found
                    </div>
                  )}
                </div>

                {/* + New project button & Don't work in a project */}
                <div className="p-1 border-t border-white/[0.06] bg-black/10 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsProjectPickerOpen(false);
                      setProjectSearchQuery('');
                      onSelectProject?.();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer text-left"
                  >
                    <Plus size={14} className="text-slate-400" />
                    <span>New project</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectProjectName?.('');
                      setIsProjectPickerOpen(false);
                      setProjectSearchQuery('');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors cursor-pointer text-left"
                  >
                    <X size={14} className="text-slate-500" />
                    <span>Don't work in a project</span>
                  </button>
                </div>

              </div>
            )}
          </div>

          {/* Input Box Container - Seamlessly attached with rounded-tl-none */}
          <div className={`bg-[#242428] rounded-[22px] rounded-tl-none p-4 shadow-[0_15px_35px_rgba(0,0,0,0.5)] border border-white/[0.08] relative ${isAstContextPickerOpen ? 'z-50' : 'z-20'
            } transition-all focus-within:border-white/15 -mt-[1px]`}>

            {/* Prompt Input Textarea */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
              }}
              onKeyDown={handleKeyDown}
              placeholder="Do anything"
              className="w-full bg-transparent px-1 pt-1 pb-2 text-sm text-white placeholder:text-[#6e6e73] outline-none resize-none font-sans leading-relaxed"
            />

            {/* Bottom Toolbar Control Row */}
            <div className="flex items-center justify-between pt-1">

              {/* Left Controls: [+] Add AST File Context + [Ask for approval] */}
              <div className="flex items-center gap-2 text-[#8e8e93]">

                {/* Add AST Context / Plus Button */}
                <div className="relative" ref={astContextPickerRef}>
                  <button
                    type="button"
                    onClick={() => setIsAstContextPickerOpen(prev => !prev)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 hover:text-white border border-white/[0.06] text-xs transition-all cursor-pointer text-slate-300 flex items-center justify-center"
                    title="Add AST File Context"
                  >
                    <Plus size={14} className="text-slate-300" />
                    {attachedSymbols.length > 0 && (
                      <span className="ml-1 px-1.5 py-0.2 rounded-full bg-sky-500/20 text-sky-300 text-[10px] font-semibold">
                        {attachedSymbols.length}
                      </span>
                    )}
                  </button>

                  {/* Context Picker Dropdown */}
                  {isAstContextPickerOpen && (
                    <div className="absolute bottom-full left-0 mb-3 w-80 bg-[#16171B] border border-white/15 rounded-2xl shadow-[0_25px_60px_rgba(0,0,0,0.9)] p-2.5 z-[100] animate-fadeIn">
                      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 mb-1.5 bg-white/[0.03] rounded-lg">
                        <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">
                          Codebase AST Symbols ({symbols.length})
                        </span>
                        <span className="text-[10px] text-sky-400 font-mono font-medium">{activeProject}</span>
                      </div>
                      <div className="max-h-56 overflow-y-auto custom-scrollbar flex flex-col gap-1 mt-1">
                        {symbols.length > 0 ? (
                          symbols.slice(0, 25).map((sym: ASTSymbol, idx: number) => {
                            const isAttached = attachedSymbols.some(s => s.symbol === sym.symbol && s.filePath === sym.filePath);
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  if (isAttached) {
                                    setAttachedSymbols(prev => prev.filter(s => !(s.symbol === sym.symbol && s.filePath === sym.filePath)));
                                  } else {
                                    setAttachedSymbols(prev => [...prev, sym]);
                                  }
                                }}
                                className={`w-full text-left px-2.5 py-2 rounded-xl transition-colors text-xs flex items-center justify-between group cursor-pointer ${isAttached ? 'bg-sky-500/20 text-sky-200 border border-sky-500/30' : 'hover:bg-white/5 text-slate-300 border border-transparent'
                                  }`}
                              >
                                <div className="flex items-center gap-2 truncate">
                                  <FileCode size={13} className={isAttached ? 'text-sky-400' : 'text-slate-500'} />
                                  <span className="font-mono truncate text-xs">{sym.symbol}</span>
                                </div>
                                <span className="text-[9px] text-slate-400 uppercase font-mono ml-2 bg-white/5 px-1.5 py-0.5 rounded border border-white/5">{sym.type}</span>
                              </button>
                            );
                          })
                        ) : (
                          <p className="text-[11px] text-slate-500 px-3 py-3 text-center font-mono">No symbols parsed</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Ask for approval Pill Button (Matching Screenshot) */}
                {ENABLE_EXPERIMENTAL_UI && (
                  <button
                    type="button"
                    onClick={() => setAskForApproval(prev => !prev)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer border ${askForApproval
                        ? 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                        : 'bg-transparent text-slate-500 border-transparent hover:text-slate-400'
                      }`}
                    title="Toggle ask for approval mode"
                  >
                    <Clock size={13} className={askForApproval ? "text-amber-400" : "text-slate-500"} />
                    <span>Ask for approval</span>
                  </button>
                )}

                {/* Render chips of attached symbols if any */}
                {attachedSymbols.length > 0 && (
                  <div className="hidden sm:flex items-center gap-1 overflow-x-auto max-w-[200px]">
                    {attachedSymbols.map((sym, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/20 text-[10px] font-mono text-sky-300"
                      >
                        {sym.symbol}
                        <button
                          type="button"
                          onClick={() => setAttachedSymbols(prev => prev.filter((_, idx) => idx !== i))}
                          className="hover:text-white"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Controls: Model Selector, Mic, Submit Button */}
              <div className="flex items-center gap-3 text-[#8e8e93]">

                {/* Model Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsModelDropdownOpen(prev => !prev)}
                    className="flex items-center gap-1 text-xs text-[#8e8e93] hover:text-white transition-colors cursor-pointer"
                  >
                    <span>{currentModel}</span>
                    <ChevronDown size={13} className="opacity-70" />
                  </button>

                  {isModelDropdownOpen && (
                    <div className="absolute bottom-full right-0 mb-2 w-48 bg-[#1e1e24] border border-white/10 rounded-xl shadow-2xl p-1 z-50 animate-fadeIn">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 py-1">
                        Models
                      </div>
                      {availableModels.map(m => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleSelectModel(m)}
                          className={`w-full text-left px-2 py-1.5 rounded text-xs font-mono transition-colors flex items-center justify-between cursor-pointer ${currentModel === m ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5'
                            }`}
                        >
                          <span>{m}</span>
                          {currentModel === m && <Check size={13} className="text-sky-400" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Mic Icon */}
                {ENABLE_EXPERIMENTAL_UI && (
                  <button
                    type="button"
                    className="hover:text-white transition-colors cursor-pointer p-0.5"
                    title="Voice input"
                  >
                    <Mic size={15} />
                  </button>
                )}

                {/* Send / Stop Button */}
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStopGeneration}
                    className="w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer bg-white text-black hover:bg-slate-200 shadow-sm"
                    title="Stop generating"
                  >
                    <Square size={11} className="fill-black" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSendQuery()}
                    disabled={!input.trim() && attachedSymbols.length === 0}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${input.trim().length > 0
                        ? 'bg-white text-black hover:bg-slate-200'
                        : 'bg-[#3e3e42] text-[#8e8e93] hover:text-white hover:bg-[#4a4a4f]'
                      } disabled:pointer-events-none`}
                    title="Send query"
                  >
                    <ArrowUp size={14} className="stroke-[2.2]" />
                  </button>
                )}

              </div>

            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default ChatStudio;
