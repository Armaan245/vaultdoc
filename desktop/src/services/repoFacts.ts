import { Command } from '@tauri-apps/plugin-shell';
import type { ASTSymbol } from './vaultdoc';

export interface EnvVarFact {
  name: string;
  files: string[];
}

export interface ManifestFact {
  path: string;
  kind:
    | 'package.json'
    | 'requirements.txt'
    | 'pyproject.toml'
    | 'pubspec.yaml'
    | 'Cargo.toml'
    | 'go.mod'
    | 'Dockerfile';
  languages: string[];
  frameworks: string[];
  dependencies: string[];
}

export interface RepoFacts {
  languages: string[];
  frameworks: string[];
  manifests: ManifestFact[];
  envVars: EnvVarFact[];
  languageFileCounts: Record<string, number>;
}

const KNOWN_NODE_FRAMEWORKS: Record<string, string> = {
  react: 'React',
  'react-dom': 'React',
  next: 'Next.js',
  nuxt: 'Nuxt',
  vue: 'Vue.js',
  svelte: 'Svelte',
  express: 'Express',
  fastify: 'Fastify',
  '@nestjs/core': 'NestJS',
  hono: 'Hono',
  koa: 'Koa',
  '@tauri-apps/api': 'Tauri',
  electron: 'Electron',
  vite: 'Vite',
  tailwindcss: 'Tailwind CSS',
  prisma: 'Prisma',
  '@prisma/client': 'Prisma',
  drizzle: 'Drizzle ORM',
  'drizzle-orm': 'Drizzle ORM',
  mongoose: 'Mongoose',
  '@supabase/supabase-js': 'Supabase JS',
  firebase: 'Firebase'
};

const KNOWN_PYTHON_FRAMEWORKS: Record<string, string> = {
  fastapi: 'FastAPI',
  flask: 'Flask',
  django: 'Django',
  starlette: 'Starlette',
  uvicorn: 'Uvicorn',
  gunicorn: 'Gunicorn',
  sqlalchemy: 'SQLAlchemy',
  pydantic: 'Pydantic',
  celery: 'Celery',
  supabase: 'Supabase Python',
  'firebase-admin': 'Firebase Admin',
  pytest: 'Pytest',
  httpx: 'HTTPX',
  aiohttp: 'aiohttp',
  tornado: 'Tornado'
};

const KNOWN_DART_FRAMEWORKS: Record<string, string> = {
  flutter: 'Flutter',
  riverpod: 'Riverpod',
  flutter_riverpod: 'Riverpod',
  provider: 'Provider',
  flutter_bloc: 'BLoC',
  bloc: 'BLoC',
  get: 'GetX',
  go_router: 'go_router',
  dio: 'Dio',
  supabase_flutter: 'Supabase Flutter',
  firebase_core: 'Firebase',
  firebase_auth: 'Firebase Auth',
  cloud_firestore: 'Cloud Firestore'
};

const KNOWN_RUST_FRAMEWORKS: Record<string, string> = {
  tauri: 'Tauri',
  tokio: 'Tokio',
  axum: 'Axum',
  'actix-web': 'Actix Web',
  rocket: 'Rocket',
  serde: 'Serde',
  sqlx: 'SQLx',
  diesel: 'Diesel'
};

const KNOWN_GO_FRAMEWORKS: Record<string, string> = {
  'github.com/gin-gonic/gin': 'Gin',
  'github.com/gofiber/fiber': 'Fiber',
  'github.com/labstack/echo': 'Echo',
  'gorm.io/gorm': 'GORM'
};

function normalizePath(p: string): string {
  return (p || '').replace(/\\/g, '/').replace(/^\.\//, '');
}

function addEnvOccurrence(map: Map<string, Set<string>>, name: string, filePath: string) {
  const clean = name.trim();
  if (!clean || !/^[A-Z][A-Z0-9_]{1,}$/.test(clean)) return;
  const set = map.get(clean) || new Set<string>();
  set.add(normalizePath(filePath));
  map.set(clean, set);
}

export function scanCodeForEnvVars(code: string, filePath: string, map: Map<string, Set<string>>) {
  if (!code) return;

  // Python: os.getenv("KEY") / os.getenv('KEY') / os.environ["KEY"] / os.environ.get("KEY")
  const pyMatches = code.matchAll(/os\.(?:getenv|environ\.get)\(\s*['"]([A-Z0-9_]+)['"]/g);
  for (const m of pyMatches) addEnvOccurrence(map, m[1], filePath);

  const pyBracket = code.matchAll(/os\.environ\[\s*['"]([A-Z0-9_]+)['"]\s*\]/g);
  for (const m of pyBracket) addEnvOccurrence(map, m[1], filePath);

  // Node / JS / TS: process.env.KEY or process.env['KEY']
  const nodeDot = code.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g);
  for (const m of nodeDot) addEnvOccurrence(map, m[1], filePath);

  const nodeBracket = code.matchAll(/process\.env\[\s*['"]([A-Z0-9_]+)['"]\s*\]/g);
  for (const m of nodeBracket) addEnvOccurrence(map, m[1], filePath);

  // Dart / Flutter: String.fromEnvironment('KEY') / const bool.fromEnvironment('KEY')
  const dartMatches = code.matchAll(/(?:String|bool|int)\.fromEnvironment\(\s*['"]([A-Z0-9_]+)['"]/g);
  for (const m of dartMatches) addEnvOccurrence(map, m[1], filePath);
}

function parseEnvExample(content: string, filePath: string, map: Map<string, Set<string>>) {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Z][A-Z0-9_]+)\s*=/);
    if (match) {
      addEnvOccurrence(map, match[1], filePath);
    }
  }
}

function parseManifestContent(relPath: string, content: string): ManifestFact | null {
  const norm = normalizePath(relPath);
  const base = norm.split('/').pop() || '';
  const baseLower = base.toLowerCase();

  if (base === 'package.json') {
    try {
      const pkg = JSON.parse(content);
      const depsObj = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      const deps = Object.keys(depsObj);
      const languages = new Set<string>(['JavaScript']);
      if (deps.includes('typescript') || deps.some(d => d.startsWith('@types/'))) {
        languages.add('TypeScript');
      }
      const frameworks = new Set<string>();
      for (const dep of deps) {
        if (KNOWN_NODE_FRAMEWORKS[dep]) frameworks.add(KNOWN_NODE_FRAMEWORKS[dep]);
      }
      return {
        path: norm,
        kind: 'package.json',
        languages: Array.from(languages),
        frameworks: Array.from(frameworks),
        dependencies: deps.slice(0, 25)
      };
    } catch {
      return null;
    }
  }

  if (baseLower === 'requirements.txt') {
    const deps: string[] = [];
    const frameworks = new Set<string>();
    for (const raw of content.split(/\r?\n/)) {
      const line = raw.split('#')[0].trim();
      if (!line || line.startsWith('-')) continue;
      const pkgName = line.split(/[=<>!~\[;]/)[0].trim().toLowerCase();
      if (!pkgName) continue;
      deps.push(pkgName);
      if (KNOWN_PYTHON_FRAMEWORKS[pkgName]) frameworks.add(KNOWN_PYTHON_FRAMEWORKS[pkgName]);
    }
    return {
      path: norm,
      kind: 'requirements.txt',
      languages: ['Python'],
      frameworks: Array.from(frameworks),
      dependencies: deps.slice(0, 25)
    };
  }

  if (baseLower === 'pyproject.toml') {
    const deps: string[] = [];
    const frameworks = new Set<string>();
    const lower = content.toLowerCase();
    for (const [pkg, label] of Object.entries(KNOWN_PYTHON_FRAMEWORKS)) {
      if (new RegExp(`["']${pkg}(?:[=<>!~\\["']|$)`, 'm').test(lower)) {
        deps.push(pkg);
        frameworks.add(label);
      }
    }
    return {
      path: norm,
      kind: 'pyproject.toml',
      languages: ['Python'],
      frameworks: Array.from(frameworks),
      dependencies: deps
    };
  }

  if (baseLower === 'pubspec.yaml') {
    const deps: string[] = [];
    const frameworks = new Set<string>();
    let inDeps = false;
    for (const raw of content.split(/\r?\n/)) {
      if (/^(dependencies|dev_dependencies)\s*:/.test(raw)) {
        inDeps = true;
        continue;
      }
      if (/^[a-zA-Z0-9_]+\s*:/.test(raw)) {
        inDeps = false;
        continue;
      }
      if (inDeps) {
        const m = raw.match(/^\s{2}([a-zA-Z0-9_]+)\s*:/);
        if (m && m[1] !== 'sdk' && m[1] !== 'flutter_test') {
          const pkg = m[1].toLowerCase();
          deps.push(pkg);
          if (KNOWN_DART_FRAMEWORKS[pkg]) frameworks.add(KNOWN_DART_FRAMEWORKS[pkg]);
        }
        if (/^\s+sdk\s*:\s*flutter/.test(raw)) {
          frameworks.add('Flutter');
        }
      }
    }
    return {
      path: norm,
      kind: 'pubspec.yaml',
      languages: ['Dart'],
      frameworks: Array.from(frameworks),
      dependencies: deps.slice(0, 25)
    };
  }

  if (base === 'Cargo.toml') {
    const deps: string[] = [];
    const frameworks = new Set<string>();
    let inDeps = false;
    for (const raw of content.split(/\r?\n/)) {
      const trimmed = raw.trim();
      if (trimmed.startsWith('[')) {
        inDeps = /^\[(dependencies|dev-dependencies|build-dependencies)\]/.test(trimmed);
        continue;
      }
      if (inDeps) {
        const m = trimmed.match(/^([a-zA-Z0-9_-]+)\s*=/);
        if (m) {
          const pkg = m[1];
          deps.push(pkg);
          if (KNOWN_RUST_FRAMEWORKS[pkg]) frameworks.add(KNOWN_RUST_FRAMEWORKS[pkg]);
        }
      }
    }
    return {
      path: norm,
      kind: 'Cargo.toml',
      languages: ['Rust'],
      frameworks: Array.from(frameworks),
      dependencies: deps.slice(0, 25)
    };
  }

  if (base === 'go.mod') {
    const deps: string[] = [];
    const frameworks = new Set<string>();
    for (const raw of content.split(/\r?\n/)) {
      const m = raw.trim().match(/^([^\s]+)\s+v[\d.]+/);
      if (m && !m[1].startsWith('module') && !m[1].startsWith('go')) {
        deps.push(m[1]);
        for (const [mod, label] of Object.entries(KNOWN_GO_FRAMEWORKS)) {
          if (m[1].includes(mod)) frameworks.add(label);
        }
      }
    }
    return {
      path: norm,
      kind: 'go.mod',
      languages: ['Go'],
      frameworks: Array.from(frameworks),
      dependencies: deps.slice(0, 25)
    };
  }

  if (baseLower === 'dockerfile' || baseLower.startsWith('dockerfile.')) {
    const bases: string[] = [];
    const langs = new Set<string>();
    for (const raw of content.split(/\r?\n/)) {
      const m = raw.trim().match(/^FROM\s+([^\s]+)/i);
      if (m) {
        bases.push(m[1]);
        const img = m[1].toLowerCase();
        if (img.includes('python')) langs.add('Python');
        if (img.includes('node')) langs.add('JavaScript/TypeScript');
        if (img.includes('rust')) langs.add('Rust');
        if (img.includes('golang')) langs.add('Go');
      }
    }
    return {
      path: norm,
      kind: 'Dockerfile',
      languages: Array.from(langs),
      frameworks: ['Docker'],
      dependencies: bases
    };
  }

  return null;
}

interface DiskScanPayload {
  manifests: Array<{ path: string; content: string }>;
  envFiles: Array<{ path: string; content: string }>;
  envRefs: Array<{ name: string; file: string }>;
}

async function scanDiskViaNode(projectPath: string): Promise<DiskScanPayload | null> {
  if (!projectPath) return null;
  try {
    const nodeScript = `
const fs = require('fs');
const path = require('path');
const root = process.argv[1];
const IGNORE = new Set(['node_modules','.git','dist','build','target','.venv','venv','__pycache__','.dart_tool','.next','.doc-cache']);
const MANIFESTS = new Set(['package.json','requirements.txt','pyproject.toml','pubspec.yaml','cargo.toml','go.mod','dockerfile']);
const SRC_EXT = new Set(['.ts','.tsx','.js','.jsx','.py','.dart','.rs','.go','.mjs','.cjs']);
const out = { manifests: [], envFiles: [], envRefs: [] };
function walk(dir, depth) {
  if (depth > 6) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (IGNORE.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { walk(full, depth + 1); continue; }
    const rel = path.relative(root, full).replace(/\\\\/g, '/');
    const lower = e.name.toLowerCase();
    if (MANIFESTS.has(lower) || lower.startsWith('dockerfile.')) {
      try { out.manifests.push({ path: rel, content: fs.readFileSync(full, 'utf8').slice(0, 32000) }); } catch {}
    } else if (lower === '.env.example' || lower === '.env.sample' || lower === '.env.template') {
      try { out.envFiles.push({ path: rel, content: fs.readFileSync(full, 'utf8').slice(0, 16000) }); } catch {}
    } else if (SRC_EXT.has(path.extname(lower))) {
      try {
        const txt = fs.readFileSync(full, 'utf8');
        const reList = [
          /os\\.(?:getenv|environ\\.get)\\(\\s*['"]([A-Z0-9_]+)['"]/g,
          /os\\.environ\\[\\s*['"]([A-Z0-9_]+)['"]\\s*\\]/g,
          /process\\.env\\.([A-Z][A-Z0-9_]+)/g,
          /process\\.env\\[\\s*['"]([A-Z0-9_]+)['"]\\s*\\]/g,
          /(?:String|bool|int)\\.fromEnvironment\\(\\s*['"]([A-Z0-9_]+)['"]/g
        ];
        for (const re of reList) {
          let m;
          while ((m = re.exec(txt)) !== null) {
            out.envRefs.push({ name: m[1], file: rel });
          }
        }
      } catch {}
    }
  }
}
walk(root, 0);
process.stdout.write(JSON.stringify(out));
`.trim();

    const cmd = Command.create('node', ['-e', nodeScript, projectPath]);
    const res = await cmd.execute();
    if (res.code === 0 && res.stdout.trim()) {
      return JSON.parse(res.stdout.trim()) as DiskScanPayload;
    }
  } catch {
    // Graceful fallback when running outside Tauri shell
  }
  return null;
}

const EXT_TO_LANG: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  py: 'Python',
  dart: 'Dart',
  rs: 'Rust',
  go: 'Go',
  sql: 'SQL',
  kt: 'Kotlin',
  java: 'Java',
  swift: 'Swift'
};

/**
 * Deterministically extracts verified repository facts (languages, frameworks,
 * manifests, and required environment variables) prior to calling Ollama.
 */
export async function extractRepoFacts(
  symbols: ASTSymbol[],
  projectPath?: string
): Promise<RepoFacts> {
  const langSet = new Set<string>();
  const frameworkSet = new Set<string>();
  const manifests: ManifestFact[] = [];
  const envMap = new Map<string, Set<string>>();
  const langFileSets = new Map<string, Set<string>>();

  // 1. Scan AST symbols (always available, even without disk access)
  for (const sym of symbols) {
    const fp = normalizePath(sym.filePath);
    const ext = fp.split('.').pop()?.toLowerCase() || '';
    const lang = EXT_TO_LANG[ext];
    if (lang) {
      langSet.add(lang);
      const fset = langFileSets.get(lang) || new Set<string>();
      fset.add(fp);
      langFileSets.set(lang, fset);
    }
    scanCodeForEnvVars(sym.code || '', fp, envMap);
  }

  // 2. Scan manifest files, .env.example, and source files on disk if projectPath is available
  const disk = projectPath ? await scanDiskViaNode(projectPath) : null;
  if (disk) {
    for (const m of disk.manifests) {
      const parsed = parseManifestContent(m.path, m.content);
      if (parsed) {
        manifests.push(parsed);
        parsed.languages.forEach(l => langSet.add(l));
        parsed.frameworks.forEach(f => frameworkSet.add(f));
      }
    }
    for (const ef of disk.envFiles) {
      parseEnvExample(ef.content, ef.path, envMap);
    }
    for (const ref of disk.envRefs) {
      addEnvOccurrence(envMap, ref.name, ref.file);
    }
  }

  const envVars: EnvVarFact[] = Array.from(envMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, files]) => ({
      name,
      files: Array.from(files).sort()
    }));

  const languageFileCounts: Record<string, number> = {};
  for (const [lang, fset] of langFileSets.entries()) {
    languageFileCounts[lang] = fset.size;
  }

  return {
    languages: Array.from(langSet).sort(),
    frameworks: Array.from(frameworkSet).sort(),
    manifests: manifests.sort((a, b) => a.path.localeCompare(b.path)),
    envVars,
    languageFileCounts
  };
}

/**
 * Deterministically builds the Verified Languages, Frameworks, and Runtime Stack
 * Markdown table directly from RepoFacts without any LLM rewriting.
 */
export function formatTechStackMarkdownTable(facts: RepoFacts): string {
  const byLang = new Map<
    string,
    { frameworks: Set<string>; deps: Set<string>; manifests: Set<string> }
  >();

  const ensureLang = (lang: string) => {
    let entry = byLang.get(lang);
    if (!entry) {
      entry = { frameworks: new Set(), deps: new Set(), manifests: new Set() };
      byLang.set(lang, entry);
    }
    return entry;
  };

  // 1. Map each manifest strictly to the languages & frameworks found inside that manifest
  for (const m of facts.manifests) {
    const targetLangs = m.languages.length > 0 ? m.languages : [m.kind];
    for (const lang of targetLangs) {
      const entry = ensureLang(lang);
      entry.manifests.add(m.path);
      m.frameworks.forEach(f => entry.frameworks.add(f));
      m.dependencies.slice(0, 6).forEach(d => entry.deps.add(d));
    }
  }

  // 2. Include source-detected languages only if they have >= 2 files (skip stray single config files)
  for (const [lang, count] of Object.entries(facts.languageFileCounts || {})) {
    if (count >= 2 && !byLang.has(lang)) {
      ensureLang(lang);
    }
  }

  if (byLang.size === 0) {
    return [
      '### Verified Languages, Frameworks, and Runtime Stack',
      '',
      'No verified manifests or primary source languages detected.'
    ].join('\n');
  }

  const rows: string[] = [];
  for (const [lang, info] of Array.from(byLang.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    const fwList = Array.from(info.frameworks);
    const depList = Array.from(info.deps);
    const stackText =
      fwList.length > 0
        ? fwList.join(', ')
        : depList.length > 0
          ? depList.slice(0, 4).join(', ')
          : 'Standard library / no manifest frameworks detected';
    const manifestText =
      info.manifests.size > 0
        ? Array.from(info.manifests).map(p => `\`${p}\``).join(', ')
        : `${facts.languageFileCounts?.[lang] || 1} source file(s)`;
    rows.push(`| **${lang}** | ${stackText} | ${manifestText} |`);
  }

  return [
    '### Verified Languages, Frameworks, and Runtime Stack',
    '',
    '| Language / Runtime | Frameworks & Key Libraries | Source / Manifest |',
    '| :--- | :--- | :--- |',
    ...rows
  ].join('\n');
}

/**
 * Formats extracted environment variables into a deterministic Markdown table
 * for Section 1 (Local Setup & Environment Variables).
 */
export function formatEnvVarsMarkdownTable(envVars: EnvVarFact[]): string {
  if (!envVars || envVars.length === 0) {
    return [
      '### Local Setup & Environment Variables',
      '',
      'No environment variables (`os.getenv`, `os.environ`, `process.env`, `String.fromEnvironment`, or `.env.example` keys) were detected in source.'
    ].join('\n');
  }

  const rows = envVars.map(v => {
    const fileList = v.files.slice(0, 4).map(f => `\`${f}\``).join(', ');
    const extra = v.files.length > 4 ? ` (+${v.files.length - 4} more)` : '';
    return `| \`${v.name}\` | ${fileList}${extra} |`;
  });

  return [
    '### Local Setup & Environment Variables',
    '',
    '| Variable | Detected In |',
    '| :--- | :--- |',
    ...rows
  ].join('\n');
}

