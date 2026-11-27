import { useState, useEffect } from 'react';
import { 
  FlaskConical, 
  Copy, 
  Check, 
  Download, 
  Code, 
  Loader2, 
  FileCode,
  Search,
  AlertCircle,
  RotateCcw
} from 'lucide-react';
import type { ASTSymbol } from '../services/vaultdoc';
import { getStoredProviderConfig } from '../services/ai';

interface TestSuiteStudioProps {
  symbols: ASTSymbol[];
}

export const TestSuiteStudio = ({ symbols = [] }: TestSuiteStudioProps) => {
  const [framework, setFramework] = useState<'vitest' | 'jest' | 'pytest' | 'rust'>('vitest');
  const [selectedSymbol, setSelectedSymbol] = useState<ASTSymbol | null>(symbols[0] || null);
  const [symbolSearchQuery, setSymbolSearchQuery] = useState('');
  const [testCode, setTestCode] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const executableSymbols = symbols.filter(s => {
    const ext = s.filePath?.split('.').pop()?.toLowerCase();
    return ext && !['md', 'json', 'sql', 'css', 'txt'].includes(ext);
  });

  const filteredSymbols = executableSymbols.filter(s => 
    s.symbol.toLowerCase().includes(symbolSearchQuery.toLowerCase()) ||
    s.filePath.toLowerCase().includes(symbolSearchQuery.toLowerCase())
  );

  useEffect(() => {
    if (executableSymbols.length > 0) {
      if (!selectedSymbol || !executableSymbols.find(s => s.symbol === selectedSymbol.symbol)) {
        setSelectedSymbol(executableSymbols[0]);
      }
    } else {
      setSelectedSymbol(null);
      setTestCode('');
    }
  }, [symbols]);

  // Generate test code when symbol or framework changes
  useEffect(() => {
    if (selectedSymbol) {
      generateTestForSymbol(selectedSymbol, framework);
    }
  }, [selectedSymbol, framework]);

  const generateTestForSymbol = async (sym: ASTSymbol, fw: string) => {
    setIsGenerating(true);
    setError(null);
    setTestCode('');
    const symName = sym.symbol || 'Component';
    const filePath = sym.filePath || 'src/module.ts';
    const symCode = sym.code || '';

    try {
      const config = getStoredProviderConfig();
      const baseUrl = config.baseUrl.replace(/\/$/, '');

      const prompt = `Write a comprehensive unit test suite in ${fw} for the following AST symbol:
File: ${filePath}
Symbol: ${symName} (${sym.type})
Lines: ${sym.startLine}-${sym.endLine}

Source Code:
\`\`\`
${symCode.slice(0, 800)}
\`\`\`

Requirements:
- Write idiomatic ${fw} tests.
- Test standard valid inputs, edge cases (null/undefined/empty), and error handling.
- Return ONLY the code block without conversational explanation.`;

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.apiKey && config.apiKey.trim().length > 0) {
        headers['Authorization'] = `Bearer ${config.apiKey.trim()}`;
      } else {
        headers['Authorization'] = 'Bearer local';
      }

      const isOpenAIFormat = config.provider === 'lmstudio' || config.provider === 'custom' || baseUrl.endsWith('/v1');
      const endpointUrl = isOpenAIFormat 
        ? (baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`)
        : `${baseUrl}/api/generate`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000);

      try {
        const response = await fetch(endpointUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(
            isOpenAIFormat
              ? { model: config.model || 'qwen2.5-coder:7b', messages: [{ role: 'user', content: prompt }], stream: false }
              : { model: config.model || 'qwen2.5-coder:7b', prompt, stream: false }
          ),
          signal: controller.signal
        });

        if (!response.ok) {
          throw new Error(`Provider returned status ${response.status} (${response.statusText || 'Error'})`);
        }

        const data = await response.json();
        let content = '';
        if (isOpenAIFormat && data.choices?.[0]?.message?.content) {
          content = data.choices[0].message.content;
        } else if (data.response) {
          content = data.response;
        }

        if (!content.trim()) {
          throw new Error('Empty response returned by local LLM provider.');
        }

        const cleaned = content.replace(/^```[a-z]*\n/i, '').replace(/\n```$/, '');
        setTestCode(cleaned);
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (err: any) {
      const msg = err?.name === 'AbortError'
        ? 'Local LLM request timed out after 60s.'
        : (err?.message || 'Unable to reach local LLM provider.');
      setError(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(testCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const ext = framework === 'pytest' ? 'py' : framework === 'rust' ? 'rs' : 'test.ts';
    const blob = new Blob([testCode], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedSymbol?.symbol || 'test'}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 h-full bg-[#131316] flex flex-col overflow-hidden font-sans select-none">
      
      {/* 1. Flush Edge-to-Edge Sub-Header */}
      <div className="h-11 px-6 border-b border-white/[0.04] bg-[#131316] flex items-center justify-between flex-shrink-0 z-10">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-slate-300">
            <FlaskConical className="w-3.5 h-3.5" />
          </div>
          <h2 className="text-xs font-medium text-white tracking-wide">
            Automated AST Test Suite Generator
          </h2>
        </div>

        {/* Framework Selector Segmented Glass Pills */}
        <div className="bg-white/5 border border-white/10 p-0.5 rounded-xl text-xs flex gap-0.5">
          {(['vitest', 'jest', 'pytest', 'rust'] as const).map(fw => (
            <button
              key={fw}
              onClick={() => setFramework(fw)}
              className={`px-3 py-1 rounded-lg text-xs font-medium uppercase transition-all cursor-pointer ${
                framework === fw
                  ? 'bg-white/10 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {fw}
            </button>
          ))}
        </div>
      </div>

      {/* Main 2-Column Split: Left Target AST Symbol | Right Generated Test Code */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Left Column: Target AST Symbol Selection */}
        <div className="w-72 flex-shrink-0 border-r border-white/5 bg-[#0D0E14]/40 flex flex-col p-4">
          <div className="flex items-center gap-2 mb-3 px-2.5 py-1.5 rounded-xl bg-black/20 border border-white/5">
            <Search className="w-3.5 h-3.5 text-slate-500" />
            <input
              type="text"
              value={symbolSearchQuery}
              onChange={(e) => setSymbolSearchQuery(e.target.value)}
              placeholder="Filter symbols..."
              className="w-full bg-transparent text-xs text-white placeholder-slate-500 outline-none font-sans"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 custom-scrollbar pr-1">
            {filteredSymbols.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No AST symbols found.
              </div>
            ) : (
              filteredSymbols.map((s, idx) => {
                const isSelected = selectedSymbol?.symbol === s.symbol && selectedSymbol?.filePath === s.filePath;
                return (
                  <button
                    key={`${s.filePath}-${s.symbol}-${idx}`}
                    onClick={() => setSelectedSymbol(s)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-sky-500/10 border-sky-500/30 text-white shadow-sm'
                        : 'bg-white/[0.02] border-white/5 hover:border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-mono font-medium truncate">{s.symbol}</span>
                      <span className="text-[9px] uppercase px-1.5 py-0.2 rounded-full bg-white/5 border border-white/10 text-slate-400 font-mono">
                        {s.type}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 truncate">
                      {s.filePath.split('/').pop()}:{s.startLine || 1}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Code Editor & Export */}
        <div className="flex-1 flex flex-col bg-[#0A0B10] overflow-hidden">
          
          {/* Action Bar */}
          <div className="h-11 border-b border-white/5 bg-black/10 px-5 flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-xs text-slate-300">
              <Code className="w-4 h-4 text-sky-400" />
              <span>Target: <strong className="text-sky-300">{selectedSymbol?.symbol || 'None'}</strong></span>
              <span className="text-slate-500">({framework})</span>
            </div>

            <div className="flex items-center gap-2">
              {(() => {
                const canRegen = Boolean(selectedSymbol && !isGenerating);
                return (
                  <button
                    onClick={() => selectedSymbol && generateTestForSymbol(selectedSymbol, framework)}
                    disabled={!canRegen}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                      canRegen
                        ? 'bg-white hover:bg-slate-200 text-slate-950 cursor-pointer shadow-sm active:scale-95'
                        : 'bg-[#222328] text-slate-500 border border-white/5 cursor-not-allowed opacity-80'
                    }`}
                  >
                    {isGenerating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Regenerate</span>
                  </button>
                );
              })()}
              <button
                onClick={handleDownload}
                disabled={!testCode}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-xs font-medium text-slate-300 hover:text-white transition-all cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" />
                <span>Save File</span>
              </button>
              <button
                onClick={handleCopy}
                disabled={!testCode}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-xs font-medium text-slate-300 hover:text-white transition-all cursor-pointer disabled:opacity-40"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
                <span>{copied ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>
          </div>

          {/* Test Code Display */}
          <div className="flex-1 overflow-y-auto p-5 custom-scrollbar bg-[#0B0C10]">
            {isGenerating ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400">
                <Loader2 className="w-8 h-8 text-sky-400 animate-spin mb-3" />
                <p className="text-xs font-semibold text-white">Generating AST Unit Test Suite...</p>
                <p className="text-[11px] text-slate-500 mt-1 font-mono">Synthesizing {framework} assertions for {selectedSymbol?.symbol}</p>
              </div>
            ) : error ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-3">
                  <AlertCircle className="w-6 h-6 text-rose-400" />
                </div>
                <p className="text-xs font-semibold text-white mb-1">Test Generation Failed</p>
                <p className="text-xs text-slate-400 max-w-md mb-4 leading-relaxed">{error}</p>
                {selectedSymbol && (
                  <button
                    onClick={() => generateTestForSymbol(selectedSymbol, framework)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white hover:bg-slate-200 text-slate-950 text-xs font-medium transition-all cursor-pointer shadow-sm active:scale-95"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            ) : testCode ? (
              <pre className="font-mono text-xs text-slate-200 leading-relaxed select-text">
                <code>{testCode}</code>
              </pre>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500">
                <FileCode className="w-10 h-10 opacity-40 mb-2" />
                <p className="text-xs">Select an AST symbol from the left sidebar to generate tests.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TestSuiteStudio;
