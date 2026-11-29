import mermaid from 'mermaid';
import type { ASTSymbol } from './vaultdoc';
import { getStoredProviderConfig, getOllamaOptions, isLocalEndpoint } from './ai';
import { generateArchitectureModel } from './architecture';
import {
  extractRepoFacts,
  formatEnvVarsMarkdownTable,
  formatTechStackMarkdownTable,
  type RepoFacts
} from './repoFacts';

export type ModelTier = 'compact' | 'standard' | 'deep';

export interface ModelProfile {
  tier: ModelTier;
  label: string;
  numCtx: number;
  numPredictOverview: number;
  numPredictArch: number;
  numPredictModule: number;
  numPredictApi: number;
  maxFolders: number;
  maxBoundarySnippets: number;
  snippetCharLimit: number;
}

/**
 * Inspects the active model tag (e.g. :3b, :7b, :14b, :32b, qwen3-coder:30b) or
 * cloud provider flag to select a 3-tier generation profile.
 */
export function getModelProfile(modelName: string, isCloudProvider = false): ModelProfile {
  const lower = (modelName || '').toLowerCase();
  const sizeMatch = lower.match(/(?:^|[:\-_])(\d+(?:\.\d+)?)b(?=$|[:\-_])/);
  const paramBillions = sizeMatch ? parseFloat(sizeMatch[1]) : null;

  const isCloudNamed =
    isCloudProvider ||
    /gpt-4|gpt-5|o1|o3|claude|gemini|deepseek-chat|deepseek-reasoner|sonnet|opus/i.test(lower);

  if (isCloudNamed || (paramBillions !== null && paramBillions >= 24) || /mixtral|moe/i.test(lower)) {
    return {
      tier: 'deep',
      label: 'Deep Profile',
      numCtx: 16384,
      numPredictOverview: 2048,
      numPredictArch: 2400,
      numPredictModule: 1200,
      numPredictApi: 3072,
      maxFolders: 12,
      maxBoundarySnippets: 20,
      snippetCharLimit: 500
    };
  }

  if (paramBillions !== null && paramBillions >= 8 && paramBillions <= 20) {
    return {
      tier: 'standard',
      label: 'Standard Profile',
      numCtx: 8192,
      numPredictOverview: 1600,
      numPredictArch: 1800,
      numPredictModule: 1000,
      numPredictApi: 2400,
      maxFolders: 10,
      maxBoundarySnippets: 16,
      snippetCharLimit: 400
    };
  }

  return {
    tier: 'compact',
    label: 'Compact Profile',
    numCtx: 4096,
    numPredictOverview: 1200,
    numPredictArch: 1200,
    numPredictModule: 700,
    numPredictApi: 1600,
    maxFolders: 10,
    maxBoundarySnippets: 12,
    snippetCharLimit: 320
  };
}

export interface RepoDocSection {
  id: string;
  title: string;
  markdown: string;
}

export interface RepoDocBundle {
  repoName: string;
  generatedAt: string;
  model: string;
  modelTier: ModelTier;
  modelProfileLabel: string;
  symbolCount: number;
  fileCount: number;
  mermaidCode: string;
  mermaidSvg: string;
  sections: RepoDocSection[];
}

export type DocProgressCallback = (step: number, total: number, label: string) => void;

const STRICT_GROUNDING_SYSTEM_RULE =
  'You are a principal software architect writing concise, accurate, client-ready technical documentation grounded strictly in the provided repository AST and RepoFacts JSON. ' +
  'ONLY list languages, frameworks, and environment variables present in the provided RepoFacts JSON. ' +
  'Never guess or invent frameworks (e.g., do not mention Flask or Django if not in requirements.txt). ' +
  "If an auth detail, token expiry, or config value is not in the provided snippets, write 'Not detected in source'.";

async function callLocalLLM(
  prompt: string,
  signal?: AbortSignal,
  maxTokens = 2048,
  targetNumCtx = 4096
): Promise<string> {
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
    num_ctx: Math.min(baseOptions.num_ctx || targetNumCtx, targetNumCtx),
  };

  const runRequest = async (ollamaOptions: Record<string, number>): Promise<string> => {
    const body = isOpenAI
      ? JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: STRICT_GROUNDING_SYSTEM_RULE
            },
            { role: 'user', content: prompt }
          ],
          max_tokens: maxTokens,
          stream: false
        })
      : JSON.stringify({
          model,
          system: STRICT_GROUNDING_SYSTEM_RULE,
          prompt,
          stream: true,
          options: {
            num_predict: maxTokens,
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
      flowchart: {
        useMaxWidth: false,
        htmlLabels: true,
        curve: 'linear',
        rankSpacing: 70,
        nodeSpacing: 50,
        padding: 24
      }
    });
    const { svg } = await mermaid.render(`repo-doc-svg-${Date.now()}`, mermaidCode);
    // Add subtle opaque label backing so cluster headers never clash with connector lines
    return svg.replace(
      '</style>',
      '.cluster-label foreignObject, .cluster-label rect { overflow: visible; } .cluster-label span { background: #f8fafc; padding: 2px 8px; border-radius: 4px; }</style>'
    );
  } catch (err) {
    console.warn('Mermaid SVG render failed during doc generation:', err);
    return '';
  }
}

export function stripDuplicateHeading(markdown: string, sectionTitle: string): string {
  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  const normTitle = sectionTitle
    .replace(/^\d+\.\s*/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  while (lines.length > 0 && !lines[0].trim()) {
    lines.shift();
  }

  if (lines.length > 0) {
    const first = lines[0].trim();
    const headingMatch = first.match(/^(?:#{1,4}\s+|\*\*)(.+?)(?:\*\*)?$/);
    if (headingMatch) {
      const candidate = headingMatch[1]
        .replace(/^(?:section\s+\d+\s*[:.-]?\s*|\d+\.\s*)/i, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      if (candidate === normTitle || candidate.includes(normTitle) || normTitle.includes(candidate)) {
        lines.shift();
        while (lines.length > 0 && !lines[0].trim()) {
          lines.shift();
        }
      }
    }
  }

  return lines.join('\n').trim();
}

/**
 * Strips LLM repetition glitches (consecutive single-word/orphan stub lines like
 * "Key", "Core", "Module", "This", "Description") and collapses 3+ blank lines.
 */
export function sanitizeMarkdownChunk(markdown: string): string {
  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCode = false;
  let prevNonEmpty = '';

  const ORPHAN_STUB_WORDS = new Set([
    'key',
    'core',
    'module',
    'this',
    'description',
    'files',
    'symbols',
    'summary',
    'overview',
    'note',
    'notes',
    'responsibilities',
    'responsibility'
  ]);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      out.push(rawLine);
      prevNonEmpty = trimmed;
      continue;
    }

    if (inCode) {
      out.push(rawLine);
      continue;
    }

    if (!trimmed) {
      out.push('');
      continue;
    }

    // Drop orphan single-word plain lines (no markdown list/heading/table/code syntax)
    const isPlainSingleWord =
      !/^[#*\->|`\d]/.test(trimmed) &&
      /^[A-Za-z][A-Za-z0-9_-]{0,24}:?$/.test(trimmed);
    const bareWord = trimmed.replace(/:$/, '').toLowerCase();
    if (isPlainSingleWord && (ORPHAN_STUB_WORDS.has(bareWord) || bareWord === prevNonEmpty)) {
      continue;
    }

    // Drop consecutive duplicate non-empty lines outside code blocks
    if (trimmed.toLowerCase() === prevNonEmpty) {
      continue;
    }

    out.push(rawLine);
    prevNonEmpty = trimmed.toLowerCase();
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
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
  signal?: AbortSignal,
  projectPath?: string
): Promise<RepoDocBundle> {
  if (!symbols || symbols.length === 0) {
    throw new Error('No parsed AST symbols found. Select or index a project folder first.');
  }

  const config = getStoredProviderConfig();
  const model = config.model || 'qwen2.5-coder:7b';
  const isCloud = !isLocalEndpoint(config.baseUrl || '');
  const profile = getModelProfile(model, isCloud);
  const uniqueFiles = Array.from(new Set(symbols.map(s => s.filePath).filter(Boolean)));
  const topFiles = uniqueFiles.slice(0, 35);

  // Step 0: Deterministic static fact extraction before calling Ollama
  onProgress?.(1, 4, `Step 1/4 (${profile.label}): Extracting Verified Repo Facts & Overview...`);
  const facts: RepoFacts = await extractRepoFacts(symbols, projectPath);
  const factsJson = JSON.stringify(facts, null, 2);

  // Step 1/4: Overview & Tech Stack (prose only from LLM; tables 100% code-generated)
  const overviewPrompt = `Repository: ${repoName}
Total Indexed Files: ${uniqueFiles.length}
Total AST Symbols: ${symbols.length}

Verified RepoFacts JSON (read-only ground truth):
${factsJson}

Sample Files:
${topFiles.map(f => `- ${f}`).join('\n')}

Top Symbols:
${symbols.slice(0, 20).map(s => `- ${s.symbol} (${s.type}) in ${s.filePath}`).join('\n')}

Write ONLY these two short prose subsections in clean Markdown (do NOT output a top-level # or ## heading, and do NOT output any Tech Stack table or Environment Variables table—those are injected deterministically in code):
### Repository Purpose & Core Capabilities
(2-4 grounded sentences)

### Key Entry Points
(Concise bullet list of main entry-point files found above)`;

  const rawOverviewMd = await callLocalLLM(
    overviewPrompt,
    signal,
    profile.numPredictOverview,
    profile.numCtx
  );
  const techStackTableMd = formatTechStackMarkdownTable(facts);
  const envTableMd = formatEnvVarsMarkdownTable(facts.envVars);
  const overviewMd = `${sanitizeMarkdownChunk(stripDuplicateHeading(rawOverviewMd, 'Overview & Tech Stack'))}\n\n${techStackTableMd}\n\n${envTableMd}`;

  // Step 2/4: System Architecture (reusing architecture.ts + Mermaid SVG)
  onProgress?.(2, 4, `Step 2/4 (${profile.label}): Mapping System Architecture...`);
  const archModel = generateArchitectureModel(symbols);
  const mermaidCode = archModel.systemDiagram;
  const mermaidSvg = await renderLightMermaidSvg(mermaidCode);

  const archDepthInstruction =
    profile.tier === 'deep'
      ? 'Provide a senior-level architectural analysis covering cross-module data flow, security & trust boundaries between tiers, and any grounded technical debt or coupling risks observed in the AST.'
      : profile.tier === 'standard'
        ? 'Explain end-to-end request lifecycles (e.g., Client -> Router -> Service -> DB), auth middleware flow, and key architectural patterns.'
        : 'Write a concise, client-ready summary explaining how requests flow across these tiers using only verified technologies.';

  const archPrompt = `Repository: ${repoName}
Verified Tech Stack: Languages=${facts.languages.join(', ') || 'None'}; Frameworks=${facts.frameworks.join(', ') || 'None'}
4-Tier Architectural Breakdown (from AST analysis):
- Layer 1 (Ingress & Gateways): ${archModel.layerBreakdown.ingress.length} components (${archModel.layerBreakdown.ingress.slice(0, 6).map(n => n.label).join(', ') || 'none'})
- Layer 2 (Domain & Business Services): ${archModel.layerBreakdown.domain.length} components (${archModel.layerBreakdown.domain.slice(0, 6).map(n => n.label).join(', ') || 'none'})
- Layer 3 (Data & State Persistence): ${archModel.layerBreakdown.persistence.length} components (${archModel.layerBreakdown.persistence.slice(0, 6).map(n => n.label).join(', ') || 'none'})
- Layer 4 (External Integrations & Egress): ${archModel.layerBreakdown.egress.length} components (${archModel.layerBreakdown.egress.slice(0, 6).map(n => n.label).join(', ') || 'none'})

${archDepthInstruction} (Do NOT repeat the section heading and do NOT output a top-level system diagram—it is already embedded.)`;

  const rawArchMd = await callLocalLLM(archPrompt, signal, profile.numPredictArch, profile.numCtx);
  const archMd = sanitizeMarkdownChunk(stripDuplicateHeading(rawArchMd, 'System Architecture'));

  // Step 3/4: Module & Directory Breakdown (chunked per top-level directory to prevent truncation)
  const folderGroups = groupByTopFolder(symbols);
  const topFolders = Array.from(folderGroups.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, profile.maxFolders);

  const folderDocChunks: string[] = [];
  for (let i = 0; i < topFolders.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Cancelled by user', 'AbortError');
    }
    const [folder, syms] = topFolders[i];
    onProgress?.(
      3,
      4,
      `Step 3/4 (${profile.label}): Documenting module "${folder}/" (${i + 1}/${topFolders.length})...`
    );

    const filesInFolder = Array.from(new Set(syms.map(s => s.filePath))).slice(0, 12);
    const symList = syms
      .slice(0, profile.tier === 'compact' ? 14 : 24)
      .map(s => `- \`${s.symbol}\` (${s.type}) in \`${s.filePath}\``)
      .join('\n');

    const extraCodeContext =
      profile.tier === 'compact'
        ? ''
        : `\nKey Code Excerpts:\n${syms
            .slice(0, profile.tier === 'deep' ? 6 : 3)
            .map(s => `File: ${s.filePath} (${s.symbol})\n\`\`\`\n${(s.code || '').slice(0, profile.snippetCharLimit)}\n\`\`\``)
            .join('\n')}`;

    const moduleDepthInstruction =
      profile.tier === 'deep'
        ? 'Provide thorough module documentation covering responsibilities, cross-module interactions, key files, core exported symbols, and any grounded edge cases or technical debt notes.'
        : profile.tier === 'standard'
          ? 'Provide clear module documentation covering responsibilities, internal request/data flow, key files, and core exported symbols.'
          : 'Write crisp 2-3 sentence documentation for this module, plus a compact bullet list of key files and core symbols.';

    const folderPrompt = `Repository: ${repoName}
Module Directory: \`${folder}/\` (${syms.length} symbols across ${filesInFolder.length}+ files)
Key Files:
${filesInFolder.map(f => `- \`${f}\``).join('\n')}

Core Symbols:
${symList}${extraCodeContext}

${moduleDepthInstruction} Document ONLY this \`${folder}/\` module. Do NOT output any top-level heading—start directly with the description.`;

    const chunkRaw = await callLocalLLM(folderPrompt, signal, profile.numPredictModule, profile.numCtx);
    const chunkClean = sanitizeMarkdownChunk(stripDuplicateHeading(chunkRaw, folder));
    folderDocChunks.push(`### \`${folder}/\`\n\n${chunkClean}`);
  }
  const modulesMd = folderDocChunks.join('\n\n');

  // Step 4/4: API Boundaries, Data Flow & Schema
  onProgress?.(4, 4, `Step 4/4 (${profile.label}): Extracting API Boundaries & Schemas...`);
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
    .slice(0, profile.maxBoundarySnippets);

  const fallbackBoundary = boundarySymbols.length > 0 ? boundarySymbols : symbols.slice(0, 10);
  const boundaryContext = fallbackBoundary
    .map(s => `File: ${s.filePath} | Symbol: ${s.symbol} (${s.type})\n\`\`\`\n${(s.code || '').slice(0, profile.snippetCharLimit)}\n\`\`\``)
    .join('\n\n');

  const apiDepthInstruction =
    profile.tier === 'deep'
      ? `Cover:
- Public API routes / IPC / service boundaries (include a clean GFM Markdown table)
- Cross-module data flow with a concise Mermaid \`sequenceDiagram\` for the primary request/auth flow
- Data models, SQL tables, or state schemas grounded in the snippets
- Security & trust boundary analysis, auth middleware, and any grounded edge cases / technical debt notes.`
      : profile.tier === 'standard'
        ? `Cover:
- Public API routes / IPC / service boundaries (include a clean GFM Markdown table)
- End-to-end request lifecycle & request/response payload details grounded in the snippets
- Data models, SQL tables, or state schemas
- Auth middleware walkthrough and security boundaries.`
        : `Cover:
- Public API routes / IPC / service boundaries (use a compact GFM Markdown table)
- Data models, SQL tables, or state schemas grounded in the snippets
- Auth, permissions, and security boundaries.`;

  const apiPrompt = `Repository: ${repoName}
Verified RepoFacts JSON:
${factsJson}

API, Service, Schema & Security AST Snippets:
${boundaryContext}

Write Section 4: "API Boundaries, Data Flow & Schema" in clean Markdown (do NOT repeat the top-level section heading).
Rules:
- ONLY reference languages, frameworks, and environment variables present in the RepoFacts JSON or AST snippets above.
- If an auth detail, token expiry, or config value is not in the provided snippets, write "Not detected in source".
- Do NOT list or repeat the Environment Variables from Section 1. If referencing auth secrets (like \`JWT_SECRET_KEY\` or \`SUPABASE_JWT_SECRET\`), mention them inline in one sentence and refer to Section 1.
- Never state that \`.env.example\` is excluded from source control—\`.env.example\` is a committed template; \`.env\` is excluded.
${apiDepthInstruction}`;

  const rawApiMd = await callLocalLLM(apiPrompt, signal, profile.numPredictApi, profile.numCtx);
  const apiMd = sanitizeMarkdownChunk(stripDuplicateHeading(rawApiMd, 'API Boundaries, Data Flow & Schema'));

  return {
    repoName: repoName || 'Repository',
    generatedAt: new Date().toISOString(),
    model,
    modelTier: profile.tier,
    modelProfileLabel: profile.label,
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

