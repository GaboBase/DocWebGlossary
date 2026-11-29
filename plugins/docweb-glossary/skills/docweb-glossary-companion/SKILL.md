---
name: docweb-glossary-companion
description: "Read-only companion workflow for DocWeb MultiGlossary: search 9 ontological domains (317 canonical terms), inspect Schema.org JSON-LD and semantic relations, orient technical AI prompts across 33 products, and verify SHA-256 catalog parity via the zero-dependency dwg MCP server."
---

# DocWeb MultiGlossary Companion (`docweb-glossary-companion`)

Use this skill to consult **DocWeb MultiGlossary** read-only from any supported AI host without touching the standalone `file://` web SPA or mutating the 18 canonical source JSON files.

## 1. Scope & Modality Guardrails

- **Authoritative Web App**: The primary product remains the standalone offline `file://` Vanilla JS SPA (`index.html` + `app/`), which preserves IndexedDB + SHA-256 capsules and packages into a pure 26-file web ZIP (`npm run dist`).
- **Read-Only Companion**: The `docweb-glossary` plugin (`dwg` stdio MCP server) operates strictly read-only over a self-contained snapshot of the **9 domains** and **317 canonical terms** plus the **33-product** `DocWebPromptOrientator`.
- **Rules**: Follow `rules/AGENTS.md` and `agents/docweb-glossary-master.md` inside the installed plugin bundle.

## 2. Available Read-Only `dwg` MCP Tools

| Tool | Purpose | Key Parameters |
|------|---------|----------------|
| `dwg_list_domains` | List all 9 ontological domains, term counts, categories, and catalog SHA-256 | `include_categories` (optional boolean) |
| `dwg_search_terms` | Cross-domain relevance-ranked search with domain provenance | `query`, `domains` (array), `domain` (string), `category`, `limit` |
| `dwg_get_term` | Inspect full definition, synonyms, components, direct/inverse relations, provenance, and JSON-LD | `id` (URN) or `slug`, optional `domain`, `include_jsonld` |
| `dwg_list_products` | List the 33 prompt-orientator target products (filterable by domain) | `domain` (optional glossary ID) |
| `dwg_orient_prompt` | Generate structured positive/negative prompts, directives, workflow tasks, and linked term URNs | `product` (required), `attributes` (optional object) |
| `dwg_verify_catalog` | Verify deterministic SHA-256 parity of the bundled snapshot (and optionally a live workspace root) | `workspace_dir` (optional path, read-only) |

## 3. Recommended Usage Patterns

1. **Ground Prompts in Canonical Terminology**:
   - Call `dwg_search_terms` across relevant domains (e.g. `["audiovisual-production", "generative-ai-media"]` or `["software-engineering-ontology", "agent-architecture", "rag-and-vector-knowledge"]`).
   - Call `dwg_get_term` on top matches to inspect exact `aiPromptGuidance.promptTokens` and bidirectional `relations`.
2. **Generate Technical Specifications**:
   - Call `dwg_list_products` to find the target product ID (`trailer`, `storyboard`, `software-architecture-spec`, `text-to-video-diffusion`, etc.).
   - Call `dwg_orient_prompt` with customized `attributes` (`aspectRatio`, `resolution`, `style`, `architecturePattern`, etc.).
3. **Audit Catalog Integrity**:
   - Call `dwg_verify_catalog` (optionally passing `workspace_dir`) to confirm SHA-256 `78fa723ffc0d...` parity across all 9 domains and 317 terms without modifying any file.
