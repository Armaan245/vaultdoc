import mermaid from 'mermaid';
import type { ASTSymbol } from './vaultdoc';
import { getStoredProviderConfig, getOllamaOptions } from './ai';
import { generateArchitectureModel } from './architecture';

export interface RepoDocSection {
  id: string;
  title: string;
  markdown: string;
}

export interface RepoDocBundle {
  repoName: string;
  generatedAt: string;
  model: string;
  symbolCount: number;
  fileCount: number;
  mermaidCode: string;
  mermaidSvg: string;
  sections: RepoDocSection[];
}

export type DocProgressCallback = (step: number, total: number, label: string) => void;

async function callLocalLLM(prompt: string, signal?: AbortSignal): Promise<string> {
  const config = getStoredProviderConfig();
  const baseUrl = (config.baseUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = config.model || 'qwen2.5-coder:7b';

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey && config.apiKey.trim().length > 0) {
    headers['Authorization'] = `Bearer ${config.apiKey.trim()}`;
  } else {
    headers['Authorization'] = 'Bearer local';
  }

  const isOpenAI = config.provider === 'lmstudio' || config.provider === 'custom' || baseUrl.endsWith('/v1');
  const endpointUrl = isOpenAI
    ? (baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`)
    : `${baseUrl}/api/generate`;

  const baseOptions = getOllamaOptions(config);
  const primaryOptions: Record<string, number> = {
    ...baseOptions,
    // Keep doc generation context bounded to avoid huge CUDA_Host / KV-cache allocations
    num_ctx: Math.min(baseOptions.num_ctx || 4096, 4096),
  };

  const runRequest = async (ollamaOptions: Record<string, number>): Promise<string> => {
    const body = isOpenAI
      ? JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: 'You are a principal software architect writing concise, accurate, client-ready technical documentation grounded strictly in the provided repository AST.'
            },
            { role: 'user', content: prompt }
          ],
          stream: false
        })
      : JSON.stringify({
          model,
          prompt,
          stream: true,
          options: {
            num_predict: 1200,
            ...ollamaOptions
          }
        });

    const controller = new AbortController();
    const onAbort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', onAbort, { once: true });

    let timeoutId: ReturnType<typeof setTimeout>;
    const resetTimeout = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(
        () => controller.abort(new Error('Local LLM request timed out waiting for response (180s inactivity)')),
        180000
      );
    };
    resetTimeout();

    try {
      const res = await fetch(endpointUrl, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal
      });

      if (!res.ok) {
        let errMsg = `Provider returned status ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.error) {
            errMsg = typeof errJson.error === 'string' ? errJson.error : JSON.stringify(errJson.error);
          }
        } catch (_) {}
        throw new Error(errMsg);
      }

      let text = '';
      if (isOpenAI || !res.body) {
        const data = await res.json();
        text = isOpenAI
          ? (data.choices?.[0]?.message?.content || '')
          : (data.response || '');
      } else {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          resetTimeout();
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const chunk = JSON.parse(trimmed);
              if (chunk?.error) {
                throw new Error(typeof chunk.error === 'string' ? chunk.error : JSON.stringify(chunk.error));
              }
              if (chunk?.response) {
                text += chunk.response;
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && !parseErr.message.includes('JSON')) {
                throw parseErr;
              }
            }
          }
        }
        if (buffer.trim()) {
          try {
            const chunk = JSON.parse(buffer.trim());
            if (chunk?.error) {
              throw new Error(typeof chunk.error === 'string' ? chunk.error : JSON.stringify(chunk.error));
            }
            if (chunk?.response) text += chunk.response;
          } catch (_) {}
        }
      }

      if (!text.trim()) {
        throw new Error('Empty response returned from local LLM.');
      }
      return text.trim();
    } finally {
      clearTimeout(timeoutId!);
      signal?.removeEventListener('abort', onAbort);
    }
  };

  try {
    return await runRequest(primaryOptions);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isMemoryError = /unable to allocate|failed to allocate|out of memory|cuda_host/i.test(msg);
    if (!isOpenAI && isMemoryError && !signal?.aborted) {
      // Retry with smaller context and CPU-only mode to avoid CUDA_Host buffer allocation failure
      try {
        return await runRequest({ num_ctx: 2048, num_gpu: 0 });
      } catch (retryErr) {
        const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        throw new Error(
          `Ollama ran out of memory loading "${model}" even with reduced context (2048) and CPU fallback. ` +
          `Try switching to a smaller model (e.g. qwen2.5-coder:3b or 1.5b) or closing memory-heavy apps. Details: ${retryMsg}`
        );
      }
    }
    throw err;
  }
}

async function renderLightMermaidSvg(mermaidCode: string): Promise<string> {
  if (!mermaidCode.trim()) return '';
  try {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      themeVariables: {
        darkMode: false,
        background: '#ffffff',
        primaryColor: '#ffffff',
        primaryTextColor: '#18181b',
        primaryBorderColor: '#cbd5e1',
        lineColor: '#64748b',
        secondaryColor: '#f8fafc',
        tertiaryColor: '#f1f5f9',
        clusterBkg: '#f8fafc',
        clusterBorder: '#cbd5e1',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: '13px'
      },
      securityLevel: 'loose',
      flowchart: { useMaxWidth: false, htmlLabels: true, curve: 'basis' }
    });
    const { svg } = await mermaid.render(`repo-doc-svg-${Date.now()}`, mermaidCode);
    return svg;
  } catch (err) {
    console.warn('Mermaid SVG render failed during doc generation:', err);
    return '';
  }
}

function summarizeLanguages(files: string[]): string {
  const counts = new Map<string, number>();
  for (const f of files) {
    const ext = f.split('.').pop()?.toLowerCase() || 'other';
    counts.set(ext, (counts.get(ext) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([ext, cnt]) => `.${ext} (${cnt})`)
    .join(', ');
}

function groupByTopFolder(symbols: ASTSymbol[]): Map<string, ASTSymbol[]> {
  const groups = new Map<string, ASTSymbol[]>();
  for (const sym of symbols) {
    const normalized = (sym.filePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = normalized.split('/').filter(Boolean);
    const folder = parts.length > 1 ? parts[0] : '(root)';
    const list = groups.get(folder) || [];
    list.push(sym);
    groups.set(folder, list);
  }
  return groups;
}

export async function generateRepoDocs(
  symbols: ASTSymbol[],
  repoName: string,
  onProgress?: DocProgressCallback,
  signal?: AbortSignal
): Promise<RepoDocBundle> {
  if (!symbols || symbols.length === 0) {
    throw new Error('No parsed AST symbols found. Select or index a project folder first.');
  }

  const config = getStoredProviderConfig();
  const model = config.model || 'qwen2.5-coder:7b';
  const uniqueFiles = Array.from(new Set(symbols.map(s => s.filePath).filter(Boolean)));
  const langSummary = summarizeLanguages(uniqueFiles);
  const topFiles = uniqueFiles.slice(0, 35);

  // Step 1/4: Overview & Tech Stack
  onProgress?.(1, 4, 'Step 1/4: Analyzing Overview & Tech Stack...');
  const overviewPrompt = `Repository: ${repoName}
Total Indexed Files: ${uniqueFiles.length}
Total AST Symbols: ${symbols.length}
File Extensions: ${langSummary}
Sample Files & Manifests:
${topFiles.map(f => `- ${f}`).join('\n')}

Top Symbols:
${symbols.slice(0, 20).map(s => `- ${s.symbol} (${s.type}) in ${s.filePath}`).join('\n')}

Write Section 1: "Overview & Tech Stack" in clean Markdown (do NOT repeat the section H1/H2 heading). Include:
- Repository purpose & core capabilities
- Primary languages, frameworks, and runtime stack
- Key entry points & configuration/manifest files (use a compact Markdown table if helpful).`;

  const overviewMd = await callLocalLLM(overviewPrompt, signal);

  // Step 2/4: System Architecture (reusing architecture.ts + Mermaid SVG)
  onProgress?.(2, 4, 'Step 2/4: Mapping System Architecture...');
  const archModel = generateArchitectureModel(symbols);
  const mermaidCode = archModel.systemDiagram;
  const mermaidSvg = await renderLightMermaidSvg(mermaidCode);

  const archPrompt = `Repository: ${repoName}
4-Tier Architectural Breakdown (from AST analysis):
- Layer 1 (Ingress & Gateways): ${archModel.layerBreakdown.ingress.length} components (${archModel.layerBreakdown.ingress.slice(0, 6).map(n => n.label).join(', ') || 'none'})
- Layer 2 (Domain & Business Services): ${archModel.layerBreakdown.domain.length} components (${archModel.layerBreakdown.domain.slice(0, 6).map(n => n.label).join(', ') || 'none'})
- Layer 3 (Data & State Persistence): ${archModel.layerBreakdown.persistence.length} components (${archModel.layerBreakdown.persistence.slice(0, 6).map(n => n.label).join(', ') || 'none'})
- Layer 4 (External Integrations & Egress): ${archModel.layerBreakdown.egress.length} components (${archModel.layerBreakdown.egress.slice(0, 6).map(n => n.label).join(', ') || 'none'})

Write a concise, client-ready architectural summary (do NOT repeat the section heading and do NOT output a Mermaid block—the diagram is already embedded). Explain how requests flow across these tiers and highlight key architectural patterns.`;

  const archMd = await callLocalLLM(archPrompt, signal);

  // Step 3/4: Module & Directory Breakdown
  onProgress?.(3, 4, 'Step 3/4: Documenting Modules & Directories...');
  const folderGroups = groupByTopFolder(symbols);
  const folderSummaries = Array.from(folderGroups.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 10)
    .map(([folder, syms]) => {
      const filesInFolder = Array.from(new Set(syms.map(s => s.filePath))).slice(0, 8);
      const symNames = syms.slice(0, 10).map(s => `${s.symbol} (${s.type})`).join(', ');
      return `Directory: ${folder} (${syms.length} symbols, ${filesInFolder.length}+ files)\n  Files: ${filesInFolder.join(', ')}\n  Key Symbols: ${symNames}`;
    })
    .join('\n\n');

  const modulesPrompt = `Repository: ${repoName}
Grouped Directory AST Summary:
${folderSummaries}

Write Section 3: "Module & Directory Breakdown" in clean Markdown (do NOT repeat the top-level section heading). For each major directory/module above, provide a clear subsection (### \`folder/\`) explaining its responsibility, key files, and core exported symbols.`;

  const modulesMd = await callLocalLLM(modulesPrompt, signal);

  // Step 4/4: API Boundaries, Data Flow & Schema
  onProgress?.(4, 4, 'Step 4/4: Extracting API Boundaries & Schemas...');
  const boundarySymbols = symbols
    .filter(s => {
      const fp = (s.filePath || '').toLowerCase();
      const code = (s.code || '').toLowerCase();
      return (
        fp.includes('route') ||
        fp.includes('api') ||
        fp.includes('controller') ||
        fp.includes('service') ||
        fp.includes('schema') ||
        fp.includes('model') ||
        fp.includes('auth') ||
        fp.endsWith('.sql') ||
        code.includes('create table') ||
        code.includes('create policy') ||
        code.includes('app.get') ||
        code.includes('app.post') ||
        code.includes('@router') ||
        code.includes('fetch(')
      );
    })
    .slice(0, 14);

  const fallbackBoundary = boundarySymbols.length > 0 ? boundarySymbols : symbols.slice(0, 10);
  const boundaryContext = fallbackBoundary
    .map(s => `File: ${s.filePath} | Symbol: ${s.symbol} (${s.type})\n\`\`\`\n${(s.code || '').slice(0, 320)}\n\`\`\``)
    .join('\n\n');

  const apiPrompt = `Repository: ${repoName}
API, Service, Schema & Security AST Snippets:
${boundaryContext}

Write Section 4: "API Boundaries, Data Flow & Schema" in clean Markdown (do NOT repeat the top-level section heading). Cover:
- Public API routes / IPC / service boundaries
- Data models, SQL tables, or state schemas (include concise code blocks or Markdown tables where grounded in the snippets above)
- Auth, permissions, and security boundaries.`;

  const apiMd = await callLocalLLM(apiPrompt, signal);

  return {
    repoName: repoName || 'Repository',
    generatedAt: new Date().toISOString(),
    model,
    symbolCount: symbols.length,
    fileCount: uniqueFiles.length,
    mermaidCode,
    mermaidSvg,
    sections: [
      { id: 'overview', title: '1. Overview & Tech Stack', markdown: overviewMd },
      { id: 'architecture', title: '2. System Architecture', markdown: archMd },
      { id: 'modules', title: '3. Module & Directory Breakdown', markdown: modulesMd },
      { id: 'api-schemas', title: '4. API Boundaries, Data Flow & Schema', markdown: apiMd }
    ]
  };
}

