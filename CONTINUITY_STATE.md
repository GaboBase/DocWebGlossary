# DOCWEB MULTIGLOSSARY — Continuity State

This record allows a completely different editor to understand the project and resume development without needing the previous executor's conversational memory. It is written in English per project convention.

> Status: Stabilization cycle complete (v1.0.0 validated); Phase 2 — Cross-Domain
> Synthesis and Interactive Knowledge Graph v1.1.0 complete (B-10 semantic
> foundation validated; cross-domain composition UI — COMPLETED; interactive
> semantic graph viewer — COMPLETED). B-11 Browser E2E — COMPLETED (headless
> Chrome/Edge via `--dump-dom`, `file://` execution verified). PWA deferred
> (incompatible with `file://`). Separate optional read-only `dwg` companion
> plugin & multi-host targets added under `plugins/` and `scripts/` without
> altering `app/` or the 26-file pure web release ZIP.

---

## 1. Project objectives

**Overall product purpose**
DocWeb MultiGlossary is a static, autonomous, offline-capable standalone `file://` web platform for multi-domain ontological glossary management and technical prompt orientation. It runs 100% client-side in pure Vanilla JS, with no remote servers, no cloud databases, no CDNs, no external frameworks, and full IndexedDB + SHA-256 capsule persistence under the local `file://` protocol.

**Nine domains (317 canonical terms)**
1. `AudiovisualProduction` (`audiovisual-production`, 212 terms)
2. `SoftwareEngineeringOntology` (`software-engineering-ontology`, 30 terms)
3. `AgentArchitecture` (`agent-architecture`, 14 terms)
4. `PromptEngineering` (`prompt-engineering`, 12 terms)
5. `AIAugmentedEngineering` (`ai-augmented-engineering`, 11 terms)
6. `Render-3D-Animations` (`render-3d-animations`, 10 terms)
7. `VideoImage` (`video-image`, 10 terms)
8. `GenerativeAIMedia` (`generative-ai-media`, 10 terms)
9. `RAGAndVectorKnowledge` (`rag-and-vector-knowledge`, 8 terms)

Total: **317 canonical terms across 18 source JSON files** (`<Domain>/data/glossary.json` + `<Domain>/data/terms.json`), SHA-256 `78fa723ffc0d470ef8cc0bb38a6daa420222834566d72b53267a8c45465d02d1`, verified with 769/769 passing E2E assertions across 12 suites.

**Current roadmap stage**
Phase 1 (stabilization v1.0.0), Phase 2 (B-10 cross-domain synthesis & interactive semantic graph), and B-11 Browser E2E (`file://` headless) are all **COMPLETED AND VALIDATED**. A strictly separate, optional, zero-dependency, read-only `dwg` companion plugin (`docweb-glossary`) provides AI host integration without touching the standalone `file://` web runtime or its 26-file release ZIP.

---

## 2. Actual project state

### Component inventory

Runtime (standalone `file://` web client, Vanilla JS, zero dependencies):
- `index.html` — SPA entry point, strict CSP meta tag, local script/link tags, B-10 cross-domain composition panel
- `app/css/app.css` — design system
- `app/js/app.js` — UI controller, sanitized rendering, hash router, delegated (CSP-safe) events, B-10 composition UI, capsule export/import UI
- `app/js/semantic-engine.js` — ontological engine, JSON-LD, SVG/HTML/Mermaid/DOT/matrix diagrams, `generateInteractiveGraphSvg()` (B-10)
- `app/js/prompt-orientator.js` — technical prompt orientator (33 products)
- `app/js/storage.js` — IndexedDB engine with RAM fallback, SHA-256, capsule export/import

Project documentation:
- `AGENTS.md` — stable project-wide architecture, commands, modality boundaries, and verification requirements
- `CONTINUITY_STATE.md` (this file) — machine-readable project state for external editors
- `README.md` — repository overview and user/developer guide
- `ANTIGRAVITY_HANDOFF.md` — verification and installation guide for both the standalone `file://` web platform and the optional `dwg` companion plugin

Data (source of truth — immutable, 18 files, never mutated by any build or plugin):
- `AgentArchitecture/data/{glossary.json,terms.json}`
- `AIAugmentedEngineering/data/{glossary.json,terms.json}`
- `AudiovisualProduction/data/{glossary.json,terms.json}`
- `GenerativeAIMedia/data/{glossary.json,terms.json}`
- `PromptEngineering/data/{glossary.json,terms.json}`
- `RAGAndVectorKnowledge/data/{glossary.json,terms.json}`
- `Render-3D-Animations/data/{glossary.json,terms.json}`
- `SoftwareEngineeringOntology/data/{glossary.json,terms.json}`
- `VideoImage/data/{glossary.json,terms.json}`

Generated web data (produced by `tools/build_data_bundle.js` from sources):
- `app/data/catalog.json`
- `app/data/bundle.js` (embeds catalog + all 9 glossaries, signed with SHA-256)

Tools (web build & E2E verification):
- `tools/build_data_bundle.js` — declarative, idempotent data compiler
- `tools/build_release.js` — clean web release ZIP builder (**26 production files**; excludes `plugins/`, `dist/targets/`, `scripts/`, `tools/`, docs)
- `tools/run_all_tests.js` — master E2E runner (**12 suites**, **769 assertions**)
- `tools/test_data_parity.js`, `test_autonomy.js`, `test_catalog_and_terms.js`, `test_semantic_integrity.js`, `test_jsonld_schema.js`, `test_prompt_orientator.js`, `test_storage_capsule.js`, `test_m4_m6_adversarial.js`, `test_dom_security.js`, `test_cross_domain_search.js`, `test_browser_e2e.js`, `test_utils.js`, `stress_semantic_engine.js`

Optional read-only companion plugin (`docweb-glossary`, serverKey `dwg`, strictly separate from web runtime):
- `plugins/docweb-glossary/` — Antigravity-compatible plugin layout (`plugin.json`, `mcp_config.json`, `assets/logo.svg`, `rules/AGENTS.md`, `agents/docweb-glossary-master.md`, `skills/docweb-glossary-companion/SKILL.md`, `mcp/server.cjs`, `package.json`)
- `scripts/build-host-packages.cjs` — builds self-contained multi-host targets under `dist/targets/{antigravity,opencode,gemini-cli,vscode-codex}` with bundled read-only snapshot (`mcp/data/snapshot.json`, `mcp/runtime/*.js`)
- `scripts/validate-packages.cjs` — enforces manifest, size (`<= 24,000` B), link, private-path, tool-name regex (`^[a-zA-Z0-9_-]{1,64}$`), and live stdio MCP smoke checks

Preserved historical artifacts (NOT deleted):
- `audit_autonomy.js` (root, original autonomy audit)
- `tools/archive/` — retired mutation scripts (`enrich_audiovisual_terms.js`, `expand_candidate_glossaries.js`, `expand_software_ontology_full.js`, `reincorporate_lost_terms.js`) + `README.md` documenting their retirement

### Completion status

| Area | Status | Notes |
|------|--------|-------|
| Data pipeline (`build_data_bundle.js`) | COMPLETED AND VALIDATED | 9 domains, 317 terms, 18 source JSONs |
| Data synchronization SHA-256 test | COMPLETED AND VALIDATED | `78fa723ffc0d470ef8cc0bb38a6daa420222834566d72b53267a8c45465d02d1` |
| Build idempotency | COMPLETED AND VALIDATED | Byte-identical consecutive runs |
| Adversarial M4–M6 suite | COMPLETED AND VALIDATED | 386 assertions |
| Nine-domain coexistence | COMPLETED AND VALIDATED | All 9 domains active in SPA & catalog |
| CSP & DOM sanitization | COMPLETED AND VALIDATED | `script-src 'self'`, `escapeHtml`, delegated `data-cmd` |
| Hash-based navigation & Storage (IndexedDB + RAM fallback) | COMPLETED AND VALIDATED | Includes SHA-256 capsule export/import |
| Canonical autonomy test | COMPLETED AND VALIDATED | Zero network calls, zero CDNs |
| Release builder (26 files) | COMPLETED AND VALIDATED | `dist/DocWebGlosary-v1.0.0-dist.zip` |
| Pre-commit hook | COMPLETED AND CONFIGURED | `.git/hooks/pre-commit` runs `node tools/run_all_tests.js` |
| Cross-domain search & term provenance (B-10 foundation) | COMPLETED AND VALIDATED | `searchTerms`, `searchCrossDomain()`, `getTermProvenance()` |
| Cross-domain composition UI (B-10) | COMPLETED AND VALIDATED | Multi-domain selector & relation-aware prompt composer in `app/js/app.js` |
| Interactive semantic graph viewer (B-10) | COMPLETED AND VALIDATED | `generateInteractiveGraphSvg()` in `app/js/semantic-engine.js` |
| Browser E2E testing (B-11) | COMPLETED AND VALIDATED | Headless Chrome/Edge under `file://` (15 assertions) |
| Optional read-only `dwg` companion plugin | COMPLETED AND VALIDATED | `plugins/docweb-glossary/` + `dist/targets/{antigravity,opencode,gemini-cli,vscode-codex}` |
| PWA (B-11) | DEFERRED | Separate deployment mode; Service Workers incompatible with `file://` |

### Validation status

Integrated suite (`npm test` / `node tools/run_all_tests.js`):
- **769 assertions, 769 passed, 0 failed, 0 pending — 100.0%**
- **12 suites**: Data Parity & Freshness (34), Autonomy & Preservation (38), Catalog & Terms Integrity (42), Semantic Integrity & Ontology (29), JSON-LD & Semantic HTML5 (49), AI Prompt Intention Orientator (38), Persistence & Storage Capsule (34), Adversarial Hardening M4–M6 (386), DOM Security & Sanitization (62), Cross-Domain Search & Provenance (34), Browser E2E Headless `file://` (15), Master E2E Verification & Hardening (8).
- Zero weakened assertions, zero source-data mutations.

Data:
- SHA-256 fingerprint of the 18 source JSON files: `78fa723ffc0d470ef8cc0bb38a6daa420222834566d72b53267a8c45465d02d1`
- `app/data/catalog.json` `_dataHash` and `app/data/bundle.js` `_dataHash` both match live sources.

Release:
- `dist/DocWebGlosary-v1.0.0-dist.zip` — **exactly 26 production/runtime files**, ~0.58 MB
- Zero `.git/`, `.agents/`, `plugins/`, `dist/targets/`, `scripts/`, `tools/`, tests, or historical reports in the web ZIP.

### Known boundaries & limitations

- No automated code-coverage instrumentation is installed; functional requirements are verified via the 12 E2E suites (769 assertions) instead of line-coverage percentages.
- Precomputed semantic index (B-10 optional optimization) is not implemented yet; keep as a strictly derived artifact only if cross-domain search scale warrants it.
- `test_browser_e2e.js` runs headless `--dump-dom` under `file://`; interactive pointer/click flows in `app.js` are verified via DOM/unit suites plus headless startup/hash routing checks.

---

## 3. Architectural decisions

- **Intrinsic modality:** Standalone `file://` client-side Vanilla JS SPA (never an MCP App iframe, because MCP Apps discard IndexedDB). All data loads from local `app/data/bundle.js` without network fetches.
- **Optional companion isolation:** The `docweb-glossary` plugin (`dwg` stdio MCP server) is strictly read-only, zero-dependency, self-contained inside `dist/targets/`, and completely decoupled from `app/` and the 26-file web release ZIP.
- **Offline requirements:** No CDNs, no remote APIs, no external LLMs/Ollama, works under `file://`. CSP `connect-src 'self'`.
- **Source-of-truth data policy:** The 18 `<Domain>/data/{glossary.json,terms.json}` files are the sole authoritative sources. Build and companion scripts are strictly read-only over them. `catalog.json`, `bundle.js`, and `dist/targets/*/mcp/data/snapshot.json` are derived outputs.
- **Public JavaScript contracts:** `window.DocWebCanonicalData`, `window.DocWebSemantics`, `window.DocWebPromptOrientator`, `window.DocWebStorage`, `window.DocWebApp` preserved.
- **Storage behavior:** IndexedDB (`DocWebMultiGlossaryDB`) with automatic RAM fallback. Capsule format `DOCWEB_MULTIGLOSSARY_CAPSULE v1.0.0` with SHA-256 integrity hash.

---

## 4. Remaining / optional future work

- **Precomputed semantic index (B-10 optional):** Derived, reproducible artifact; implement only if cross-domain search performance justifies it.
- **PWA (B-11):** Deferred; separate HTTP/HTTPS deployment mode (Service Workers incompatible with `file://`).

---

*End of continuity record. All paths are relative to the repository root.*
