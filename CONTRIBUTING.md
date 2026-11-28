# Contributing to VaultDoc

Thank you for your interest in contributing to **VaultDoc**!

## Ways to Contribute
- **Report Bugs:** Open a GitHub Issue with your OS, VaultDoc version, steps to reproduce, and any error logs.
- **Suggest Features:** Propose new AST language grammars, export formats, or workbench improvements.
- **Submit Pull Requests:** Fix bugs, improve documentation, or add tests.

## Local Development Setup

### Prerequisites
- **Node.js** 20+
- **Rust** (stable toolchain, required for the Tauri desktop app)
- **Ollama** (optional, for local AI inference on `127.0.0.1:11434`)

### 1. CLI / Core Engine
```bash
npm install
npm run build
```

### 2. Desktop Workbench (`Tauri + React`)
```bash
npm --prefix desktop install
npm --prefix desktop run build
npm --prefix desktop run tauri dev
```

## Pull Request Guidelines
1. Fork the repository and create a branch from `main` (e.g., `feat/my-feature` or `fix/my-fix`).
2. Keep changes focused and verify the build passes before opening a PR:
   - `npm run build`
   - `npm --prefix desktop run build`
3. Follow the project's **Code of Conduct** (`CODE_OF_CONDUCT.md`).

## Licensing
VaultDoc is licensed under **FSL-1.1-Apache-2.0** (`FSL-1.1-ALv2`, Fair Source). By submitting a contribution, you agree that your contributions will be licensed under the same terms as the repository. See [LICENSE](LICENSE) for full details.

