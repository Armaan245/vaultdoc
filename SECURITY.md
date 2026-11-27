# Security Policy & Zero-Egress Architecture

VaultDoc is designed as a **local-first, air-gap-compatible** codebase intelligence workbench. By default, no source code, AST symbols, vector embeddings, or prompts ever leave your machine.

---

## 1. Zero-Egress Enforcement

### Loopback-Only Inference Sidecar (`127.0.0.1:11434`)
- The Tauri Rust backend (`desktop/src-tauri/src/sidecar.rs`) spawns the bundled or system `ollama serve` process with:
  - `OLLAMA_HOST=127.0.0.1:11434`
  - `OLLAMA_ORIGINS=*` (scoped to the local loopback interface)
- Health checks probe `127.0.0.1:11434` exclusively via local TCP sockets (`TcpStream::connect_timeout`). The inference server is never bound to `0.0.0.0` or exposed to the local network.

### Content Security Policy (CSP)
- `desktop/src-tauri/tauri.conf.json` enforces an explicit, strictly loopback-only WebView CSP:
  ```text
  default-src 'self'; connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:11434 http://localhost:11434; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'
  ```
- `connect-src` is restricted strictly to Tauri IPC (`ipc:`, `http://ipc.localhost`) and the local Ollama loopback interface (`127.0.0.1:11434`, `localhost:11434`), blocking all external network egress by default.
- `script-src` includes `'wasm-unsafe-eval'` solely so `web-tree-sitter` can compile and execute local `.wasm` grammars without CSP errors.

### Offline AST Parsing & Embedded Vector Store
- **AST Extraction (`src/parser.ts`):** Uses `web-tree-sitter` with locally bundled `.wasm` grammars (`resources/tree-sitter/` and `desktop/src-tauri/resources/tree-sitter/`). No remote grammar downloads occur at runtime.
- **Vector Storage (`src/services/generator.ts`):** Uses embedded `@lancedb/lancedb` writing directly to local disk (`.doc-cache/lancedb`), with zero external database connections.
- **No Telemetry:** VaultDoc contains zero analytics, crash reporting, or usage-tracking SDKs.

### Tauri Capabilities (`desktop/src-tauri/capabilities/default.json`)
- Window controls, dialog pickers, and filesystem read/write scopes are explicitly declared via Tauri v2 capability schemas.
- Shell execution is restricted to `node`, `cmd` (Windows), and the `ollama` sidecar.

---

## 2. Opt-In External Features (Blocked by Default in Desktop CSP)

VaultDoc makes **no** outbound network requests by default. Under the desktop app's air-gapped CSP (`connect-src` restricted to loopback and Tauri IPC), external HTTPS endpoints are blocked by default:

1. **Cloud BYOK Provider (`src/providers/cloud.ts`):** Primarily available via the CLI (`--provider cloud`), sending inference requests to your configured `baseUrl` (default `https://api.openai.com/v1`) only when explicitly invoked.
2. **GitHub PR Studio (`desktop/src/services/github.ts`):** Opt-in integration that targets `https://api.github.com` only when a Personal Access Token (PAT) is configured and triggered; blocked under the default air-gapped desktop CSP.
3. **Exported Standalone HTML Docs (`desktop/src/components/ChatStudio.tsx`):** Exported `.html` documentation snapshots use self-contained inline CSS with zero external CDN dependencies and render 100% offline.

---

## 3. Reporting a Vulnerability

If you discover a security issue (e.g., unintended network egress, secret redaction bypass, or sidecar privilege issue):

- **Do not** open a public GitHub issue with exploit details.
- Report it privately via GitHub Security Advisories (**Security → Report a vulnerability**) on this repository.
- Include reproduction steps, affected version/commit, and expected vs. actual behavior.

