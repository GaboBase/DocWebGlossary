# Antigravity Handoff & Verification Guide — DocWeb MultiGlossary (`v1.0.0`)

## 1. Product Identity & Modality Boundary

- **Primary Product (Standalone Offline `file://` Web Platform)**:
  - 100% client-side Vanilla JS SPA (`index.html` + `app/`), zero runtime dependencies, zero external CDNs, zero LLMs/Ollama, strict CSP (`script-src 'self'`), and local `IndexedDB` + RAM fallback + SHA-256 capsules.
  - Covers **9 ontological domains** and **317 canonical terms** across **18 immutable source JSON files** (`<Domain>/data/{glossary.json,terms.json}`).
  - **Never** convert the SPA into an MCP App iframe (MCP App sandboxes discard IndexedDB).
  - Production web release ZIP (`npm run dist` → `dist/DocWebGlosary-v1.0.0-dist.zip`) contains **exclusively 26 production files** (`index.html`, `app/css/app.css`, 4 JS modules, `app/data/catalog.json`, `app/data/bundle.js`, and the 18 source JSONs).
- **Optional Read-Only Companion Plugin (`docweb-glossary` / `dwg`)**:
  - Strictly separate, zero-dependency, read-only companion plugin under `plugins/docweb-glossary/` with stdio MCP server `dwg`.
  - Bundled self-contained with its read-only snapshot under `dist/targets/{antigravity,opencode,gemini-cli,vscode-codex}`.
  - Never mutates the 18 source JSONs, `app/`, or the 26-file pure web release ZIP.

---

## 2. Standalone `file://` Web Platform Verification

Run all commands from the repository root using PowerShell 5.1 safe chaining (never `&&`):

```powershell
npm.cmd run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd run test:autonomy; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd run test:adversarial; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd run dist; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

Verify the pure 26-file web release boundary:

```powershell
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path ".\dist\DocWebGlosary-v1.0.0-dist.zip"))
$zip.Entries | Select-Object FullName, Length
$zip.Dispose()
```

Expected:
- `769/769` assertions passing across `12` suites (`100.0%`), including headless browser E2E under `file://`.
- Exactly `26` entries in `dist/DocWebGlosary-v1.0.0-dist.zip` (`0` entries from `plugins/`, `dist/targets/`, `scripts/`, `tools/`, or `.git/`).
- `git diff` shows `0` mutations across all 18 domain source JSON files.

---

## 3. Companion Plugin (`docweb-glossary` / `dwg`) Build & Strict Validation

```powershell
node scripts/build-host-packages.cjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node scripts/validate-packages.cjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
agy plugin validate --strict dist\targets\antigravity; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

Multi-host self-contained targets generated under `dist/targets/`:
- `dist/targets/antigravity` (`plugin.json`, `mcp_config.json` with `${PLUGIN_ROOT}`, `assets/logo.svg`, `rules/AGENTS.md`, `agents/docweb-glossary-master.md`, `skills/docweb-glossary-companion/SKILL.md`, `mcp/server.cjs`, `mcp/data/snapshot.json`, `mcp/runtime/*.js`)
- `dist/targets/opencode` (`opencode.json`, `AGENTS.md`, `.opencode/agents/docweb-glossary.md`, `.opencode/commands/dwg.md`, `skills/`, `.agents/skills/`)
- `dist/targets/gemini-cli` (`gemini-extension.json`, `GEMINI.md`, `commands/dwg.toml`)
- `dist/targets/vscode-codex` (`.codex-plugin/plugin.json`, `.mcp.json`, `.vscode/mcp.json`, `AGENTS.md`, `.github/copilot-instructions.md`, `.agents/skills/`, `.github/skills/`)

---

## 4. Safe Windows Installation into Live Antigravity Host

1. **Primary Install Command** (from repository root):
   ```powershell
   $target = (Resolve-Path ".\dist\targets\antigravity").Path
   agy plugin install $target; if ($LASTEXITCODE -ne 0) { Write-Warning "agy plugin install returned $LASTEXITCODE" }
   ```
2. **Verified Least-Privilege `robocopy /MIR` Fallback** (only if `agy plugin install` fails on Windows with `Access is denied`):
   - Pre-check so destination targets ONLY `"$env:USERPROFILE\.gemini\config\plugins\docweb-glossary"`:
     ```powershell
     $src = (Resolve-Path ".\dist\targets\antigravity").Path
     $dst = Join-Path $env:USERPROFILE ".gemini\config\plugins\docweb-glossary"
     if (-not (Test-Path $src)) { throw "Missing built target: $src" }
     robocopy $src $dst /MIR /R:1 /W:1 /NFL /NDL /NJH /NJS
     if ($LASTEXITCODE -ge 8) { exit $LASTEXITCODE }
     ```
3. **Post-Install Verification**:
   ```powershell
   $installed = Join-Path $env:USERPROFILE ".gemini\config\plugins\docweb-glossary"
   agy plugin validate --strict $installed; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   (agy plugin list --json | ConvertFrom-Json) | Where-Object { $_.name -eq "docweb-glossary" }
   ```
   Expected confirmation:
   - `skills 1 · agents 1 · rules 1 · hooks 0 · mcpServers 1 · sidecars 0`
   - `enabled: true`, `version: "1.0.0"`, `agents: ["docweb-glossary-master"]`, `rules: ["AGENTS.md"]`, `skills: ["docweb-glossary-companion"]`, `mcpServers: ["dwg"]`.
