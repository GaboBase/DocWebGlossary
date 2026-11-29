# DocWeb MultiGlossary Companion (`docweb-glossary`) — Governing Rules

These rules govern the optional, strictly read-only `docweb-glossary` companion plugin and its `dwg` stdio MCP server.

## 1. Modality Boundary & Standalone Web Primacy

- **Primary Product**: DocWeb MultiGlossary is a standalone, 100% client-side, offline `file://` Vanilla JS web platform (`index.html` + `app/`), with IndexedDB persistence and SHA-256 capsules, spanning **9 ontological domains** and **317 canonical terms** across **18 source JSON files**.
- **No MCP App Iframe Conversion**: Never convert or replace the standalone `file://` SPA with an MCP App iframe (MCP App sandboxes discard IndexedDB).
- **Strict Release Isolation**: Keep `plugins/`, `scripts/`, and `dist/targets/` completely separate from `app/` and never include companion plugin files in the 26-file pure web release ZIP (`npm run dist`).

## 2. Read-Only & Offline Invariants

- **Zero Source Mutation**: Never mutate any of the 18 canonical domain source JSON files (`<Domain>/data/{glossary.json,terms.json}`).
- **Read-Only MCP Surface**: The `dwg` MCP server (`dwg_list_domains`, `dwg_search_terms`, `dwg_get_term`, `dwg_list_products`, `dwg_orient_prompt`, `dwg_verify_catalog`) is strictly read-only (`readOnlyHint: true`, `destructiveHint: false`).
- **Zero External Network Calls**: Never introduce CDNs, remote APIs, Ollama, or external LLM providers. Operate 100% offline using only Node.js built-ins and the self-contained read-only catalog snapshot.
- **Cryptographic Parity**: Verify catalog integrity via SHA-256 (`dwg_verify_catalog`) without modifying source files or inventing unverified terms.
