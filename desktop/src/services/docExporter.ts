import { stripDuplicateHeading, type RepoDocBundle } from './docGenerator';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInlineMarkdown(text: string): string {
  let out = escapeHtml(text);
  // Inline code
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Links
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  return out;
}

/**
 * Lightweight self-contained Markdown-to-HTML converter for zero-dependency offline HTML & PDF export.
 */
function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeLang = '';
  let codeBuffer: string[] = [];
  let inList: 'ul' | 'ol' | null = null;
  let tableBuffer: string[] = [];

  const flushList = () => {
    if (inList) {
      html.push(`</${inList}>`);
      inList = null;
    }
  };

  const isTableSeparator = (cells: string[]) =>
    cells.length > 0 && cells.every(c => /^:?-{1,}:?$/.test(c.trim()));

  const isPipeRow = (trimmed: string) => {
    if (!trimmed.includes('|')) return false;
    if (trimmed.startsWith('|')) return true;
    const pipeCount = (trimmed.match(/\|/g) || []).length;
    return pipeCount >= 2 || /^:?-{1,}:?\s*\|/.test(trimmed);
  };

  const splitPipeCells = (rowStr: string): string[] => {
    const cleaned = rowStr.trim().replace(/^\|/, '').replace(/\|$/, '');
    const cells: string[] = [];
    let current = '';
    let inBackticks = false;
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (ch === '`') {
        inBackticks = !inBackticks;
        current += ch;
      } else if (ch === '|' && !inBackticks && cleaned[i - 1] !== '\\') {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const flushTable = () => {
    if (tableBuffer.length === 0) return;
    if (tableBuffer.length === 1) {
      html.push(`<p>${renderInlineMarkdown(tableBuffer[0].trim())}</p>`);
      tableBuffer = [];
      return;
    }
    const rows = tableBuffer.map(splitPipeCells);
    const hasSep = rows.length > 1 && isTableSeparator(rows[1]);
    const headerRow = rows[0];
    const bodyRows = hasSep ? rows.slice(2) : rows.slice(1);
    const colCount = Math.max(headerRow.length, ...bodyRows.map(r => r.length));

    const colClasses = headerRow.map(h => {
      const lower = h.toLowerCase();
      if (lower.includes('route') || lower.includes('endpoint') || lower.includes('path')) return 'col-route';
      if (lower.includes('method')) return 'col-method';
      if (lower.includes('depend')) return 'col-dependencies';
      if (lower.includes('desc') || lower.includes('purpose') || lower.includes('summary')) return 'col-description';
      return '';
    });
    const isApiRoutesTable = colClasses.includes('col-route') && (colClasses.includes('col-method') || colClasses.includes('col-description'));

    let tbl = isApiRoutesTable ? '<table class="api-routes-table"><thead><tr>' : '<table><thead><tr>';
    for (let i = 0; i < colCount; i++) {
      const cls = colClasses[i] ? ` class="${colClasses[i]}"` : '';
      tbl += `<th${cls}>${renderInlineMarkdown(headerRow[i] || '')}</th>`;
    }
    tbl += '</tr></thead><tbody>';
    for (const row of bodyRows) {
      if (isTableSeparator(row)) continue;
      tbl += '<tr>';
      for (let i = 0; i < colCount; i++) {
        const cls = colClasses[i] ? ` class="${colClasses[i]}"` : '';
        tbl += `<td${cls}>${renderInlineMarkdown(row[i] || '')}</td>`;
      }
      tbl += '</tr>';
    }
    tbl += '</tbody></table>';
    html.push(tbl);
    tableBuffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      flushList();
      flushTable();
      if (!inCode) {
        inCode = true;
        codeLang = trimmed.slice(3).trim();
        codeBuffer = [];
      } else {
        const langAttr = codeLang ? ` data-lang="${escapeHtml(codeLang)}"` : '';
        html.push(
          `<div class="code-wrap"><div class="code-lang">${escapeHtml(codeLang || 'code')}</div><pre${langAttr}><code>${escapeHtml(codeBuffer.join('\n'))}</code></pre></div>`
        );
        inCode = false;
        codeLang = '';
        codeBuffer = [];
      }
      continue;
    }

    if (inCode) {
      codeBuffer.push(line);
      continue;
    }

    if (isPipeRow(trimmed)) {
      flushList();
      tableBuffer.push(line);
      continue;
    } else {
      flushTable();
    }

    if (!trimmed) {
      flushList();
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const slug = headingText.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      html.push(`<h${level} id="${slug}">${renderInlineMarkdown(headingText)}</h${level}>`);
      continue;
    }

    if (trimmed.startsWith('> ')) {
      flushList();
      html.push(`<blockquote>${renderInlineMarkdown(trimmed.slice(2))}</blockquote>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (inList !== 'ul') {
        flushList();
        inList = 'ul';
        html.push('<ul>');
      }
      html.push(`<li>${renderInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inList !== 'ol') {
        flushList();
        inList = 'ol';
        html.push('<ol>');
      }
      html.push(`<li>${renderInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    flushList();
    html.push(`<p>${renderInlineMarkdown(trimmed)}</p>`);
  }

  flushList();
  flushTable();
  if (inCode) {
    html.push(`<pre><code>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`);
  }
  return html.join('\n');
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeSlug(name: string): string {
  return (name || 'vaultdoc-repo').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Exports all generated sections + Mermaid diagram block into a single Markdown file.
 */
export function exportAsMarkdown(bundle: RepoDocBundle): void {
  const dateStr = new Date(bundle.generatedAt).toLocaleString();
  const header = [
    `# ${bundle.repoName} — Technical Documentation`,
    '',
    `- **Generated:** ${dateStr}`,
    `- **Model:** \`${bundle.model}\` (${bundle.modelProfileLabel || 'Standard Profile'})`,
    `- **Indexed Scope:** ${bundle.fileCount} files, ${bundle.symbolCount} AST symbols`,
    `- **Generator:** VaultDoc (Local Air-Gapped)`,
    '',
    '---',
    ''
  ].join('\n');

  const body = bundle.sections
    .map(sec => {
      if (sec.id === 'architecture' && bundle.mermaidCode.trim()) {
        return `## ${sec.title}\n\n\`\`\`mermaid\n${bundle.mermaidCode.trim()}\n\`\`\`\n\n${sec.markdown}`;
      }
      return `## ${sec.title}\n\n${sec.markdown}`;
    })
    .join('\n\n---\n\n');

  triggerDownload(`${header}${body}\n`, `${safeSlug(bundle.repoName)}-docs.md`, 'text/markdown;charset=utf-8');
}

/**
 * Exports a 100% offline, self-contained HTML documentation page with a fixed left TOC and inline Mermaid SVG.
 */
export function exportAsOfflineHtml(bundle: RepoDocBundle): void {
  const dateStr = new Date(bundle.generatedAt).toLocaleString();
  const tocItems = bundle.sections
    .map(sec => `<a class="toc-link" href="#${escapeHtml(sec.id)}">${escapeHtml(sec.title)}</a>`)
    .join('\n      ');

  const sectionsHtml = bundle.sections
    .map(sec => {
      const diagramBlock =
        sec.id === 'architecture' && bundle.mermaidSvg
          ? `<div class="diagram-card">${bundle.mermaidSvg}</div>`
          : '';
      const cleanMd = stripDuplicateHeading(sec.markdown, sec.title);
      return `<section id="${escapeHtml(sec.id)}" class="doc-section">
        <h2>${escapeHtml(sec.title)}</h2>
        ${diagramBlock}
        ${markdownToHtml(cleanMd)}
      </section>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(bundle.repoName)} — Technical Documentation</title>
  <style>
    :root {
      --bg: #ffffff;
      --surface: #f8fafc;
      --sidebar-bg: #f1f5f9;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --code-bg: #0f172a;
      --code-text: #e2e8f0;
      --accent: #0284c7;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #18181b;
        --surface: #202024;
        --sidebar-bg: #141417;
        --border: #2e2e36;
        --text: #f4f4f5;
        --muted: #a1a1aa;
        --code-bg: #111114;
        --code-text: #e4e4e7;
        --accent: #38bdf8;
      }
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.65;
      display: flex;
      min-height: 100vh;
    }
    .toc-sidebar {
      position: fixed;
      top: 0;
      left: 0;
      bottom: 0;
      width: 260px;
      background: var(--sidebar-bg);
      border-right: 1px solid var(--border);
      padding: 24px 18px;
      overflow-y: auto;
    }
    .toc-brand {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--accent);
      margin-bottom: 6px;
    }
    .toc-repo {
      font-size: 15px;
      font-weight: 600;
      margin-bottom: 20px;
      word-break: break-word;
    }
    .toc-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      margin-bottom: 10px;
    }
    .toc-link {
      display: block;
      padding: 7px 10px;
      margin-bottom: 4px;
      border-radius: 8px;
      color: var(--text);
      text-decoration: none;
      font-size: 13px;
    }
    .toc-link:hover { background: var(--border); }
    .main-content {
      margin-left: 260px;
      flex: 1;
      padding: 40px 48px 80px;
      max-width: 960px;
    }
    .doc-header {
      border-bottom: 1px solid var(--border);
      padding-bottom: 20px;
      margin-bottom: 36px;
    }
    .doc-header h1 { margin: 0 0 10px; font-size: 28px; letter-spacing: -0.02em; }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      font-size: 12px;
      color: var(--muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .doc-section { margin-bottom: 48px; }
    .doc-section h2 {
      font-size: 20px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
      margin: 0 0 18px;
    }
    .doc-section h3 { font-size: 16px; margin: 22px 0 10px; }
    .doc-section p { margin: 0 0 14px; }
    .doc-section ul, .doc-section ol { margin: 0 0 16px; padding-left: 22px; }
    .doc-section li { margin-bottom: 6px; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.88em;
      background: var(--surface);
      border: 1px solid var(--border);
      padding: 1px 5px;
      border-radius: 5px;
    }
    .code-wrap {
      margin: 16px 0;
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid var(--border);
    }
    .code-lang {
      background: var(--surface);
      color: var(--muted);
      font-size: 11px;
      font-family: ui-monospace, monospace;
      text-transform: uppercase;
      padding: 6px 12px;
      border-bottom: 1px solid var(--border);
    }
    pre {
      margin: 0;
      padding: 14px;
      background: var(--code-bg);
      color: var(--code-text);
      overflow-x: auto;
      font-size: 12.5px;
      line-height: 1.55;
    }
    pre code { background: none; border: none; padding: 0; color: inherit; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0;
      font-size: 13px;
    }
    th, td {
      border: 1px solid var(--border);
      padding: 8px 12px;
      text-align: left;
    }
    th { background: var(--surface); font-weight: 600; }
    blockquote {
      margin: 14px 0;
      padding: 10px 16px;
      border-left: 3px solid var(--accent);
      background: var(--surface);
      color: var(--muted);
    }
    .diagram-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px;
      margin: 16px 0 22px;
      overflow-x: auto;
      text-align: center;
    }
    .diagram-card svg { max-width: 100%; height: auto; }
    @media (max-width: 820px) {
      .toc-sidebar { position: static; width: 100%; border-right: none; border-bottom: 1px solid var(--border); }
      .main-content { margin-left: 0; padding: 24px 20px; }
    }
  </style>
</head>
<body>
  <aside class="toc-sidebar">
    <div class="toc-brand">VaultDoc Offline</div>
    <div class="toc-repo">${escapeHtml(bundle.repoName)}</div>
    <div class="toc-label">Contents</div>
    <nav>
      ${tocItems}
    </nav>
  </aside>
  <main class="main-content">
    <header class="doc-header">
      <h1>${escapeHtml(bundle.repoName)} — Technical Documentation</h1>
      <div class="meta-row">
        <span>Generated: ${escapeHtml(dateStr)}</span>
        <span>Model: ${escapeHtml(bundle.model)} (${escapeHtml(bundle.modelProfileLabel || 'Standard Profile')})</span>
        <span>Scope: ${bundle.fileCount} files · ${bundle.symbolCount} AST symbols</span>
      </div>
    </header>
    ${sectionsHtml}
  </main>
</body>
</html>`;

  triggerDownload(html, `${safeSlug(bundle.repoName)}-docs.html`, 'text/html;charset=utf-8');
}

/**
 * Renders only the generated document into a dedicated print-only root and triggers window.print()
 * with @page { margin: 0 } and clean body padding so no app chrome or localhost URL leaks into the PDF.
 */
export function exportAsCleanPdf(bundle: RepoDocBundle): void {
  const existingRoot = document.getElementById('vaultdoc-repo-print-root');
  if (existingRoot) existingRoot.remove();
  const existingStyle = document.getElementById('vaultdoc-repo-print-style');
  if (existingStyle) existingStyle.remove();

  const dateStr = new Date(bundle.generatedAt).toLocaleString();
  const sectionsHtml = bundle.sections
    .map(sec => {
      const diagramBlock =
        sec.id === 'architecture' && bundle.mermaidSvg
          ? `<div class="vp-diagram">${bundle.mermaidSvg}</div>`
          : '';
      const cleanMd = stripDuplicateHeading(sec.markdown, sec.title);
      return `<section class="vp-section">
        <h2>${escapeHtml(sec.title)}</h2>
        ${diagramBlock}
        ${markdownToHtml(cleanMd)}
      </section>`;
    })
    .join('\n');

  const styleEl = document.createElement('style');
  styleEl.id = 'vaultdoc-repo-print-style';
  styleEl.textContent = `
    #vaultdoc-repo-print-root { display: none; }
    @media print {
      @page { size: A4 portrait; margin: 0; }
      #root { display: none !important; }
      html, body {
        height: auto !important;
        min-height: 0 !important;
        width: auto !important;
        overflow: visible !important;
        background: #ffffff !important;
        color: #0f172a !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      #vaultdoc-repo-print-root {
        display: block !important;
        padding: 18mm 18mm 12mm 18mm !important;
        margin: 0 !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        color: #0f172a !important;
        background: #ffffff !important;
        line-height: 1.6 !important;
      }
      #vaultdoc-repo-print-root .vp-cover {
        border-bottom: 2px solid #0284c7;
        padding-bottom: 14px;
        margin-bottom: 22px;
      }
      #vaultdoc-repo-print-root .vp-badge {
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #0284c7;
        margin-bottom: 4px;
      }
      #vaultdoc-repo-print-root h1 { font-size: 22px; margin: 0 0 8px; color: #0f172a; }
      #vaultdoc-repo-print-root .vp-meta { font-size: 11px; color: #475569; font-family: monospace; }
      #vaultdoc-repo-print-root .vp-section { margin-bottom: 20px; }
      #vaultdoc-repo-print-root .vp-section:last-child { margin-bottom: 0 !important; page-break-after: auto !important; break-after: auto !important; }
      #vaultdoc-repo-print-root .vp-section:last-child > *:last-child { margin-bottom: 0 !important; }
      #vaultdoc-repo-print-root h2 { font-size: 16px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin: 18px 0 10px; color: #0f172a; break-after: avoid; page-break-after: avoid; }
      #vaultdoc-repo-print-root h3 { font-size: 13.5px; margin: 14px 0 6px; color: #1e293b; break-after: avoid; page-break-after: avoid; }
      #vaultdoc-repo-print-root h4 { font-size: 12px; margin: 10px 0 4px; color: #1e293b; break-after: avoid; page-break-after: avoid; }
      #vaultdoc-repo-print-root p, #vaultdoc-repo-print-root li { font-size: 11.5px; color: #1e293b; }
      #vaultdoc-repo-print-root .vp-diagram,
      #vaultdoc-repo-print-root .code-wrap,
      #vaultdoc-repo-print-root pre,
      #vaultdoc-repo-print-root blockquote {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      #vaultdoc-repo-print-root .vp-diagram {
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        padding: 12px;
        margin: 10px 0 16px;
        text-align: center;
      }
      #vaultdoc-repo-print-root .vp-diagram svg { max-width: 100% !important; height: auto !important; }
      #vaultdoc-repo-print-root .code-wrap { border: 1px solid #cbd5e1; border-radius: 6px; margin: 10px 0; overflow: hidden; }
      #vaultdoc-repo-print-root .code-lang { background: #f1f5f9; color: #475569; font-size: 9px; font-family: monospace; text-transform: uppercase; padding: 4px 10px; border-bottom: 1px solid #cbd5e1; }
      #vaultdoc-repo-print-root pre { background: #f8fafc; color: #0f172a; padding: 10px; margin: 0; font-size: 10px; white-space: pre-wrap; word-break: break-word; }
      #vaultdoc-repo-print-root code { font-family: ui-monospace, monospace; background: #f1f5f9; padding: 1px 4px; border-radius: 4px; font-size: 10.5px; }
      #vaultdoc-repo-print-root pre code { background: none; padding: 0; }
      #vaultdoc-repo-print-root table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 10.5px; table-layout: fixed; }
      #vaultdoc-repo-print-root thead { display: table-header-group; }
      #vaultdoc-repo-print-root tr { break-inside: avoid !important; page-break-inside: avoid !important; }
      #vaultdoc-repo-print-root th, #vaultdoc-repo-print-root td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; vertical-align: top; word-break: break-word; overflow-wrap: anywhere; }
      #vaultdoc-repo-print-root th { background: #f1f5f9; font-weight: 600; color: #0f172a; }
      #vaultdoc-repo-print-root tbody tr:nth-child(even) { background: #f8fafc; }
      #vaultdoc-repo-print-root .api-routes-table th.col-route,
      #vaultdoc-repo-print-root .api-routes-table td.col-route { width: 36%; font-family: ui-monospace, monospace; font-size: 9.5px; word-break: normal; overflow-wrap: anywhere; }
      #vaultdoc-repo-print-root .api-routes-table th.col-method,
      #vaultdoc-repo-print-root .api-routes-table td.col-method { width: 10%; white-space: nowrap; }
      #vaultdoc-repo-print-root .api-routes-table th.col-description,
      #vaultdoc-repo-print-root .api-routes-table td.col-description { width: 36%; }
      #vaultdoc-repo-print-root .api-routes-table th.col-dependencies,
      #vaultdoc-repo-print-root .api-routes-table td.col-dependencies { width: 18%; }
    }
  `;

  const rootEl = document.createElement('div');
  rootEl.id = 'vaultdoc-repo-print-root';
  rootEl.innerHTML = `
    <div class="vp-cover">
      <div class="vp-badge">VaultDoc Technical Specification (Local)</div>
      <h1>${escapeHtml(bundle.repoName)}</h1>
      <div class="vp-meta">Generated: ${escapeHtml(dateStr)} · Model: ${escapeHtml(bundle.model)} (${escapeHtml(bundle.modelProfileLabel || 'Standard Profile')}) · ${bundle.fileCount} files · ${bundle.symbolCount} AST symbols</div>
    </div>
    ${sectionsHtml}
  `;

  document.head.appendChild(styleEl);
  document.body.appendChild(rootEl);

  const cleanup = () => {
    rootEl.remove();
    styleEl.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.print();
    });
  });
}

