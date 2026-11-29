import { useState, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookOpen,
  FileText,
  Globe,
  Printer,
  Loader2,
  AlertCircle,
  Square,
  Folder
} from 'lucide-react';
import type { ASTSymbol } from '../services/vaultdoc';
import { generateRepoDocs, type RepoDocBundle } from '../services/docGenerator';
import { exportAsMarkdown, exportAsOfflineHtml, exportAsCleanPdf } from '../services/docExporter';

interface RepoDocsStudioProps {
  symbols: ASTSymbol[];
  activeProject?: string;
  projectPath?: string;
}

export const RepoDocsStudio = ({ symbols = [], activeProject = '', projectPath }: RepoDocsStudioProps) => {
  const [bundle, setBundle] = useState<RepoDocBundle | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<{ step: number; total: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const repoLabel = activeProject || 'Active Repository';
  const hasSymbols = symbols.length > 0;

  const handleGenerate = async () => {
    if (!hasSymbols || isGenerating) return;
    setIsGenerating(true);
    setError(null);
    setProgress({ step: 1, total: 4, label: 'Step 1/4: Analyzing Overview & Tech Stack...' });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await generateRepoDocs(
        symbols,
        repoLabel,
        (step, total, label) => setProgress({ step, total, label }),
        controller.signal,
        projectPath
      );
      setBundle(result);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Failed to generate repository documentation.');
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort(new DOMException('Cancelled by user', 'AbortError'));
  };

  return (
    <div className="flex-1 h-full bg-[#131316] flex flex-col overflow-hidden select-none font-sans">
      {/* Top Action Header */}
      <div className="h-12 px-6 border-b border-white/[0.06] bg-[#131316] flex items-center justify-between flex-shrink-0 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen className="w-4 h-4 text-slate-400 flex-shrink-0" />
          <h2 className="text-xs font-medium text-white truncate">Generate Repo Docs</h2>
          {activeProject && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono text-slate-300">
              <Folder className="w-3 h-3 text-slate-400" />
              {activeProject}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {bundle && !isGenerating && (
            <>
              <button
                type="button"
                onClick={() => exportAsMarkdown(bundle)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                <span>Export .md</span>
              </button>
              <button
                type="button"
                onClick={() => exportAsOfflineHtml(bundle)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <span>Export Offline .html</span>
              </button>
              <button
                type="button"
                onClick={() => exportAsCleanPdf(bundle)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-400" />
                <span>Export Clean .pdf</span>
              </button>
            </>
          )}

          {isGenerating ? (
            <button
              type="button"
              onClick={handleCancel}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-white border border-white/10 transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={!hasSymbols}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                hasSymbols
                  ? 'bg-white hover:bg-slate-200 text-slate-950 cursor-pointer shadow-sm active:scale-95'
                  : 'bg-[#222328] text-slate-500 border border-white/5 cursor-not-allowed opacity-80'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{bundle ? 'Regenerate Docs' : 'Generate Repo Docs'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-6 sm:p-8">
        <div className="max-w-4xl mx-auto">
          {!hasSymbols ? (
            <div className="py-24 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-center mb-3">
                <Folder className="w-5 h-5 text-slate-400" />
              </div>
              <h3 className="text-sm font-semibold text-white mb-1">No Repository Indexed</h3>
              <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                Select or add a project folder in the left sidebar first to parse its AST symbols, then generate client-ready documentation.
              </p>
            </div>
          ) : isGenerating && progress ? (
            <div className="py-24 flex flex-col items-center justify-center text-center max-w-md mx-auto">
              <Loader2 className="w-7 h-7 vaultdoc-spin mb-4" style={{ color: 'var(--text-secondary, #64748b)' }} />
              <p className="text-sm font-medium mb-1" style={{ color: 'var(--text-primary)' }}>{progress.label}</p>
              <p className="text-xs mb-4 font-mono" style={{ color: 'var(--text-secondary, #64748b)' }}>
                Synthesizing section {progress.step} of {progress.total} via local Ollama...
              </p>
              <div
                className="w-72 sm:w-80 mx-auto h-1.5 rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--border-subtle, rgba(148, 163, 184, 0.25))' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(8, (progress.step / progress.total) * 100)}%`,
                    backgroundColor: 'var(--text-primary, #0f172a)'
                  }}
                />
              </div>
            </div>
          ) : error ? (
            <div className="py-16 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-3">
                <AlertCircle className="w-6 h-6 text-rose-400" />
              </div>
              <h3 className="text-sm font-semibold text-white mb-1">Documentation Generation Failed</h3>
              <p className="text-xs text-slate-400 max-w-md mb-4 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={handleGenerate}
                className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-slate-200 text-slate-950 text-xs font-medium cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : !bundle ? (
            <div className="py-20 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-center mb-3">
                <BookOpen className="w-5 h-5 text-slate-300" />
              </div>
              <h3 className="text-sm font-semibold text-white mb-1">Ready to Document {repoLabel}</h3>
              <p className="text-xs text-slate-400 max-w-md mb-5 leading-relaxed">
                Generates a 4-section technical specification (Overview, System Architecture with Mermaid SVG, Module Breakdown, and API/Schema Boundaries) from {symbols.length} AST symbols.
              </p>
              <button
                type="button"
                onClick={handleGenerate}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-xs font-medium transition-all cursor-pointer shadow-sm"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Generate Repo Docs</span>
              </button>
            </div>
          ) : (
            <article className="space-y-8 pb-16 select-text">
              <header className="border-b border-white/10 pb-5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                  VaultDoc Technical Specification
                </div>
                <h1 className="text-2xl font-semibold text-white tracking-tight">{bundle.repoName}</h1>
                <div className="flex flex-wrap gap-4 text-xs text-slate-400 font-mono mt-2">
                  <span>Generated: {new Date(bundle.generatedAt).toLocaleString()}</span>
                  <span>Model: {bundle.model} ({bundle.modelProfileLabel})</span>
                  <span>{bundle.fileCount} files · {bundle.symbolCount} AST symbols</span>
                </div>
              </header>

              {bundle.sections.map(sec => (
                <section key={sec.id} className="space-y-4">
                  <h2 className="text-lg font-semibold text-white border-b border-white/[0.06] pb-2">
                    {sec.title}
                  </h2>

                  {sec.id === 'architecture' && bundle.mermaidSvg && (
                    <div
                      className="bg-white border border-slate-200 rounded-xl p-4 overflow-x-auto [&>svg]:max-w-full [&>svg]:h-auto [&>svg]:mx-auto"
                      dangerouslySetInnerHTML={{ __html: bundle.mermaidSvg }}
                    />
                  )}

                  <div className="markdown-body text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {sec.markdown}
                    </ReactMarkdown>
                  </div>
                </section>
              ))}
            </article>
          )}
        </div>
      </div>
    </div>
  );
};

export default RepoDocsStudio;

