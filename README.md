<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.png" />
    <img src="assets/logo.png" alt="VaultDoc Logo" width="112" />
  </picture>
</p>

<h1 align="center">VaultDoc</h1>

<p align="center">
  <strong>Local-First Codebase Intelligence, AST-Guided Vector RAG & Developer Workbench</strong>
</p>

<p align="center">
  <a href="#key-features"><img src="https://img.shields.io/badge/Architecture-Local--First%20RAG-6366f1.svg?style=flat-square" alt="Local First RAG" /></a>
  <a href="#desktop-workbench-studios"><img src="https://img.shields.io/badge/Desktop-Tauri%202.0%20%2B%20React-00b4d8.svg?style=flat-square" alt="Tauri + React" /></a>
  <a href="#cli-usage"><img src="https://img.shields.io/badge/CLI-Node.js%20%26%20TypeScript-3178c6.svg?style=flat-square" alt="TypeScript" /></a>
  <a href="#system-architecture"><img src="https://img.shields.io/badge/Vector%20DB-LanceDB%20Embedded-10b981.svg?style=flat-square" alt="LanceDB" /></a>
  <a href="SECURITY.md"><img src="https://img.shields.io/badge/Security-Zero--Egress%20Verified-16a34a.svg?style=flat-square" alt="Zero Egress Security" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-FSL--1.1--ALv2%20(Fair%20Source)-blue.svg?style=flat-square" alt="License: FSL-1.1-Apache-2.0" /></a>
</p>

---

## 📖 Overview

**VaultDoc** is an offline-capable, AST-aware codebase intelligence platform and desktop workbench. It indexes entire software repositories down to individual functions, classes, types, and schemas using WebAssembly-powered Tree-sitter parsers, embeds them into a zero-config local vector database (**LanceDB**), and delivers grounded generative documentation, architectural maps, test suites, and technical specs.

Whether you want complete privacy running entirely offline via **Ollama**, or extreme throughput via high-performance cloud LLMs (OpenAI, Anthropic, OpenRouter), VaultDoc operates with full transparency—linking every response and citation directly back to exact source lines and vector distance scores.

---

## 🚀 Key Features

- **🌳 AST-Level Multi-Language Parsing**: Uses `web-tree-sitter` and compiled WebAssembly grammars to inspect semantic code structures rather than raw text slices.
- **⚡ Memory-Optimized Streaming Reader**: Chunks file reading via fixed 8KB buffers so even massive codebases can be indexed without hitting Node.js heap limits.
- **💾 Local AST Symbol Search (Desktop) & LanceDB (CLI)**: The CLI embeds vectors locally inside `.doc-cache/lancedb`, while the desktop workbench performs zero-egress **Local AST Symbol Search** directly over parsed `vaultdoc-ast.json` symbols (with LanceDB desktop integration planned).
- **🔒 Local-First or Cloud Inference**:
  - **Local-First**: Integrated Ollama pipeline (`nomic-embed-text` + `qwen2.5-coder:7b` or custom models) with automatic managed sidecar health detection.
  - **Cloud BYOK**: OpenAI-compatible endpoint support (`text-embedding-3-small`, `gpt-4o`, custom base URLs, Groq, OpenRouter).
- **🖥️ High-Performance Desktop Workbench**: A frameless, dark-mode desktop app crafted with **Tauri 2.0**, **React 18**, **TypeScript**, and **TailwindCSS**.
- **🔍 Transparent RAG Inspector**: Real-time visualization of retrieved code chunks from Local AST Symbol Search, match scores, and token contexts backing every AI-generated output.
- **🛠️ Dual Workflow (CLI & GUI)**: Use the terminal command-line interface for CI/CD automation or launch the desktop app for interactive exploration.

---

---

## ⚡ Quick Start (Download Binary)

Download the pre-built native desktop installer for your platform from the [GitHub Releases](../../releases/latest) page:

| Platform | Installer Formats | Notes |
| :--- | :--- | :--- |
| **Windows** | `.exe` (NSIS) / `.msi` | Includes bundled Ollama sidecar (`127.0.0.1:11434`) |
| **macOS** | `.dmg` (Apple Silicon & Intel) | Supports macOS 10.15+ |
| **Linux** | `.AppImage` / `.deb` | Requires `libwebkit2gtk-4.1` on Debian/Ubuntu |

> **First-Launch Note:** Because Fair Source release binaries are currently unsigned, Windows SmartScreen may show *"Windows protected your PC"* (**More info → Run anyway**) and macOS Gatekeeper may require **Right-click → Open** on first launch.

For local AI inference, pull the default models once Ollama is running:
```bash
ollama pull nomic-embed-text
ollama pull qwen2.5-coder:7b
```

---

## 🏛️ System Architecture

```mermaid
flowchart TD
    subgraph Input["Repository Source"]
        SRC[Source Code & Configs]
        GI[.gitignore & Filters]
    end

    subgraph Core["VaultDoc Core Engine"]
        SCAN[Scanner & Chunked Reader]
        TS[Tree-sitter WASM Parsers]
        AST[(vaultdoc-ast.json)]
        EMB[Embedding Generator]
        LANCE[(LanceDB Local Vector Store)]
    end

    subgraph LLM["Inference Providers"]
        OLLAMA[Local Ollama Engine\nnomic-embed-text / qwen2.5-coder]
        CLOUD[Cloud OpenAI-Compatible API\ngpt-4o / text-embedding-3-small]
    end

    subgraph Interfaces["User Interfaces"]
        CLI["VaultDoc CLI (parse / generate)"]
        DESK["Desktop Workbench (Tauri 2.0 + React)"]
    end

    SRC --> SCAN
    GI --> SCAN
    SCAN --> TS
    TS --> AST
    AST --> EMB
    EMB <--> LLM
    EMB --> LANCE
    LANCE <--> CLI
    LANCE <--> DESK
```

---

## 🎨 Desktop Workbench Studios

The VaultDoc desktop app includes dedicated studios accessible via the Activity Dock:

| Studio | Icon | Purpose |
| :--- | :---: | :--- |
| **Chat Studio** | 💬 | Central command center for natural-language codebase questions, guided refactoring, and code explanation with line-level citations and persistent sessions. |
| **Architecture Studio** | 📐 | Interactive system-level diagrams, component hierarchies, data-flow pipelines, and Mermaid diagrams synthesized directly from AST definitions. |
| **Docs Studio** | 📝 | Split-pane live Markdown documentation workspace with auto-generated module documentation, API references, and architecture guides. |
| **Ticket & Spec Studio** | 📋 | Converts user stories and feature requests into detailed technical specifications, acceptance criteria, edge-case matrices, and implementation plans. |
| **Pre-PR Audit Studio** | 🛡️ | Automated pre-pull-request code review detecting anti-patterns, security risks, performance regressions, and architectural drift categorized by severity. |
| **Test Suite Studio** | 🧪 | Generates targeted unit tests, integration cases, boundary assertions, and mock scaffolding directly mapped to discovered functions and classes. |
| **Git & PR Studio** | 🔀 | Staged/unstaged diff inspection, automated conventional commit message drafting, and pull-request summary generation. |
| **RAG Inspector** | 🔍 | Ground-truth inspector displaying retrieved vector chunks, symbol types, file locations, and cosine distance scores. |

---

## 🌐 Supported Languages & Formats

VaultDoc supports semantic parsing across **20+ languages and formats** via Tree-sitter WASM grammars:

- **Web & Full-Stack**: TypeScript (`.ts`, `.tsx`), JavaScript (`.js`, `.jsx`, `.mjs`, `.cjs`)
- **Backend & Systems**: Python (`.py`), Go (`.go`), Rust (`.rs`), Java (`.java`), C (`.c`, `.h`), C++ (`.cpp`, `.hpp`, `.cc`), C# (`.cs`)
- **Mobile & Scripting**: Swift (`.swift`), Kotlin (`.kt`), Ruby (`.rb`), PHP (`.php`), Bash/Shell (`.sh`, `.bash`)
- **Data & Configuration**: SQL (`.sql`), JSON (`.json`), YAML (`.yaml`, `.yml`), TOML (`.toml`), XML (`.xml`), HTML/CSS (`.html`, `.css`, `.scss`)
- **Documentation**: Markdown (`.md`, `.mdx`), Plain Text (`.txt`), CSV (`.csv`)

---

## 📦 Project Structure

```text
vaultdoc/
├── desktop/                  # Tauri 2.0 Desktop Workbench
│   ├── src/                  # React 18 + TypeScript + TailwindCSS frontend
│   │   ├── components/       # Chat, Architecture, PrePR, Spec, Test, and Editor Studios
│   │   ├── services/         # AI providers, LanceDB bridge, Git, theme, and sidecar client
│   │   └── App.tsx           # Main desktop workbench controller
│   └── src-tauri/            # Rust backend (window controls, sidecar process management)
├── src/                      # VaultDoc CLI & Core Engine
│   ├── providers/            # Base, Ollama, and Cloud (OpenAI-compatible) LLM providers
│   ├── services/             # LanceDB generator & vector search pipeline
│   ├── index.ts              # Commander CLI entrypoint
│   ├── parser.ts             # Web-Tree-sitter AST extraction & chunked reader
│   ├── scanner.ts            # Gitignore-aware recursive file scanner
│   └── types.ts              # Core AST and Symbol type definitions
├── resources/                # Tree-sitter WASM grammars and sidecar binaries
├── package.json              # Root workspace manifest & CLI bin entrypoint
└── tsconfig.json             # Root TypeScript configuration
```



## 🛠️ Build from Source

### Prerequisites

- **Node.js**: `v18.0.0` or higher
- **npm**
- *(For Desktop App)*: [Rust & Cargo](https://doc.rust-lang.org/cargo/getting-started/installation.html)
- *(Optional for Local LLM)*: [Ollama](https://ollama.com/)

### Setup & Build

1. Clone the repository:
   ```bash
   git clone https://github.com/your-username/vaultdoc.git
   cd vaultdoc
   ```

2. Install dependencies and build the CLI + Desktop Workbench:
   ```bash
   npm install
   npm run build
   npm --prefix desktop install
   ```

3. Build native installers (`.exe`/`.msi`, `.dmg`, `.AppImage`/`.deb`):
   ```bash
   npm run tauri:build
   ```
   Installers are output to `desktop/src-tauri/target/release/bundle/`.

---

## 💻 CLI Usage

The VaultDoc CLI can be invoked globally or through `npx` / `node dist/index.js`.

### 1. Parse a Repository into AST Symbols

Scan any codebase and extract semantic symbols into a structured JSON AST file:

```bash
# Parse current directory
node ./dist/index.js parse

# Parse a specific folder with custom output
node ./dist/index.js parse ./path/to/project -o ./my-ast.json
```

### 2. Generate Documentation via RAG

Embed the AST into LanceDB and stream generated documentation to markdown:

#### Using Local Ollama (Default)
```bash
node ./dist/index.js generate "Generate a comprehensive system architecture overview" \
  --provider ollama \
  -i vaultdoc-ast.json \
  -o ARCHITECTURE.md
```

#### Using Cloud LLM (OpenAI / OpenRouter / Compatible)
```bash
node ./dist/index.js generate "Document the authentication and data flow" \
  --provider cloud \
  --api-key sk-your-api-key \
  --base-url https://api.openai.com/v1 \
  -i vaultdoc-ast.json \
  -o SECURITY.md
```

---

## 🖥️ Running the Desktop Workbench

### Development Mode

Run the frontend with Vite and launch the Tauri window:

```bash
npm run tauri dev
```

*(Alternatively, run just the React web UI in browser: `cd desktop && npm run dev`)*

### Production Build

Package the application into an OS installer (Windows `.msi`/`.exe`, macOS `.dmg`, Linux `.AppImage`/`.deb`):

```bash
npm run tauri:build
```

Installers will be generated in `desktop/src-tauri/target/release/bundle/`.

---

## ⚙️ Configuration & Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | *None* | API Key for OpenAI or any compatible cloud provider. |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Custom endpoint for cloud inference (e.g. Groq, LocalAI, vLLM). |
| `VAULTDOC_WASM_DIR` | Auto-detected | Custom path to Tree-sitter `.wasm` grammar files. |
| `VAULTDOC_OLLAMA_PATH` | Auto-detected | Absolute path to bundled or standalone Ollama executable. |

---

## 🔒 Security & Privacy

VaultDoc is built for **zero external network egress** in local mode. See [SECURITY.md](SECURITY.md) for full verification details:

- **Loopback-Only Sidecar**: The Ollama sidecar binds strictly to `127.0.0.1:11434` (`OLLAMA_HOST=127.0.0.1:11434`).
- **Tauri CSP & Zero Telemetry**: WebView network connections are restricted by Content Security Policy, with zero analytics or telemetry.
- **Offline AST + Embedded Vector DB**: Tree-sitter `.wasm` grammars and `@lancedb/lancedb` run 100% locally on disk.
- **Selective Scans**: Honors `.gitignore`, file-size cutoffs (1MB limit per file), and skips binary blobs automatically.

---

## 🤝 Contributing

Contributions, feature requests, and issue reports are welcome!

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

This project is licensed under the **Functional Source License, Version 1.1, Apache 2.0 Future License** ([`FSL-1.1-Apache-2.0`](LICENSE) / SPDX: `FSL-1.1-ALv2`, Fair Source).

- **Permitted Use:** VaultDoc is free to audit, modify, and use internally (including for commercial organizations).
- **Competing Use Restricted:** Making VaultDoc available to others in a competing commercial product or managed service is not permitted.
- **Future Conversion:** Each release automatically converts to the **Apache License 2.0** two years after its release date.

See the [LICENSE](LICENSE) file for the full terms.
