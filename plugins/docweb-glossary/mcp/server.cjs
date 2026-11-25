#!/usr/bin/env node
'use strict';

/**
 * DocWeb MultiGlossary Companion (dwg) — Zero-Dependency Read-Only Stdio MCP Server
 *
 * Implements newline-delimited JSON-RPC 2.0 over stdio (MCP 2024-11-05 / 2025-03-26 / 2025-06-18).
 * Zero external npm dependencies; uses only Node.js built-ins.
 *
 * Plugin name: `docweb-glossary`
 * Server key:  `dwg`
 * Qualified names: `mcp_docweb-glossary_dwg_<toolName>` (<= 64 chars, snake_case)
 * Strict policy: 100% read-only; never mutates source JSONs, app/, or dist ZIPs.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PLUGIN_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT_FALLBACK = path.resolve(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'package.json'), 'utf8'));
const VERSION = PKG.version || '1.0.0';

const SUPPORTED_PROTOCOLS = new Set(['2025-06-18', '2025-03-26', '2024-11-05']);
const MAX_BUFFER_BYTES = 16 * 1024 * 1024;
const CATALOG_RESOURCE_URI = 'dwg://catalog/summary.json';

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};

function computeCatalogSha256(catalog, sourceRawMap) {
  const hash = crypto.createHash('sha256');
  const domainChecks = [];
  let totalTerms = 0;

  for (const g of catalog.canonicalGlossaries || []) {
    const rawEntry = sourceRawMap && sourceRawMap[g.id];
    if (!rawEntry || typeof rawEntry.metaRaw !== 'string' || typeof rawEntry.termsRaw !== 'string') {
      domainChecks.push({
        id: g.id,
        ok: false,
        reason: 'Missing raw metadata or terms source'
      });
      continue;
    }
    hash.update(`${g.id}:meta:${rawEntry.metaRaw}`);
    hash.update(`${g.id}:terms:${rawEntry.termsRaw}`);

    const parsedTerms = JSON.parse(rawEntry.termsRaw);
    const termsArr = Array.isArray(parsedTerms) ? parsedTerms : (parsedTerms.canonicalTerms || []);
    totalTerms += termsArr.length;

    domainChecks.push({
      id: g.id,
      ok: termsArr.length === g.termCount,
      declaredCount: g.termCount,
      actualCount: termsArr.length
    });
  }

  return {
    computedHash: hash.digest('hex'),
    totalTerms,
    domainCount: Array.isArray(catalog.canonicalGlossaries) ? catalog.canonicalGlossaries.length : 0,
    domainChecks
  };
}

function loadReadOnlyDataAndRuntime() {
  const bundledSnapshotPath = path.join(__dirname, 'data', 'snapshot.json');
  const bundledSemanticPath = path.join(__dirname, 'runtime', 'semantic-engine.js');
  const bundledOrientatorPath = path.join(__dirname, 'runtime', 'prompt-orientator.js');

  let snapshot = null;
  let semanticModulePath = null;
  let orientatorModulePath = null;
  let sourceMode = 'bundled-snapshot';

  if (
    fs.existsSync(bundledSnapshotPath) &&
    fs.existsSync(bundledSemanticPath) &&
    fs.existsSync(bundledOrientatorPath)
  ) {
    snapshot = JSON.parse(fs.readFileSync(bundledSnapshotPath, 'utf8'));
    semanticModulePath = bundledSemanticPath;
    orientatorModulePath = bundledOrientatorPath;
  } else {
    sourceMode = 'repo-read-only-fallback';
    const catalogPath = path.join(REPO_ROOT_FALLBACK, 'app', 'data', 'catalog.json');
    if (!fs.existsSync(catalogPath)) {
      throw new Error(`Missing both bundled snapshot (${bundledSnapshotPath}) and workspace catalog (${catalogPath})`);
    }
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    const glossaries = {};
    const sourceRaw = {};

    for (const g of catalog.canonicalGlossaries || []) {
      const termsPath = path.resolve(REPO_ROOT_FALLBACK, g.dataPath);
      const metaPath = path.resolve(REPO_ROOT_FALLBACK, g.metadataPath);
      const termsRaw = fs.readFileSync(termsPath, 'utf8');
      const metaRaw = fs.readFileSync(metaPath, 'utf8');
      const parsedTerms = JSON.parse(termsRaw);
      glossaries[g.id] = Array.isArray(parsedTerms) ? parsedTerms : (parsedTerms.canonicalTerms || []);
      sourceRaw[g.id] = { metaRaw, termsRaw };
    }

    snapshot = {
      schemaVersion: '1.0.0',
      _dataHash: catalog._dataHash,
      _totalTerms: catalog._totalTerms,
      catalog,
      glossaries,
      sourceRaw
    };
    semanticModulePath = path.join(REPO_ROOT_FALLBACK, 'app', 'js', 'semantic-engine.js');
    orientatorModulePath = path.join(REPO_ROOT_FALLBACK, 'app', 'js', 'prompt-orientator.js');
  }

  const { SemanticKnowledgeEngine } = require(semanticModulePath);
  const PromptOrientator = require(orientatorModulePath);

  const engine = new SemanticKnowledgeEngine();
  engine.storage = null;
  // loadAll populates maps and inverse relations synchronously when storage is null
  engine.loadAll(snapshot.catalog, snapshot.glossaries);

  return {
    sourceMode,
    snapshot,
    engine,
    PromptOrientator
  };
}

const RUNTIME = loadReadOnlyDataAndRuntime();

const TOOL_DEFINITIONS = [
  {
    name: 'dwg_list_domains',
    description:
      'List all 9 canonical DocWeb MultiGlossary ontological domains with IDs, titles, descriptions, term counts, optional categories, and SHA-256 fingerprint (read-only).',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        include_categories: {
          type: 'boolean',
          default: true,
          description: 'Include category arrays for each domain (default: true).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'dwg_search_terms',
    description:
      'Search across the 317 canonical DocWeb MultiGlossary terms with cross-domain filtering, relevance ranking, and domain provenance (read-only).',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Free-text search query (matches title, definitions, synonyms, components). Empty string returns filtered terms.'
        },
        domain: {
          type: 'string',
          description: 'Optional single domain/glossary ID filter (e.g., "audiovisual-production", "agent-architecture").'
        },
        domains: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional array of domain/glossary IDs for cross-domain search.'
        },
        category: {
          type: 'string',
          description: 'Optional category filter.'
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          default: 25,
          description: 'Maximum number of results to return (default: 25, max: 200).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'dwg_get_term',
    description:
      'Retrieve full canonical details for a term by URN id or slug, including definition, synonyms, components, direct and inverse relations, provenance, AI prompt guidance, and Schema.org DefinedTerm JSON-LD (read-only).',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Canonical term URN (e.g., "urn:term:audiovisual-production:montaje").'
        },
        slug: {
          type: 'string',
          description: 'Term slug (e.g., "montaje") when URN id is not provided.'
        },
        domain: {
          type: 'string',
          description: 'Optional domain/glossary ID to disambiguate slug lookup.'
        },
        include_jsonld: {
          type: 'boolean',
          default: true,
          description: 'Include Schema.org DefinedTerm JSON-LD payload (default: true).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'dwg_list_products',
    description:
      'List all 33 structured prompt-orientator target products across supported domains, including determinant attribute keys (read-only).',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        domain: {
          type: 'string',
          description: 'Optional domain/glossary ID filter (e.g., "audiovisual-production", "render-3d-animations", "video-image", "software-engineering-ontology", "generative-ai-media").'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'dwg_orient_prompt',
    description:
      'Generate structured AI prompt specifications (positive/negative prompts, camera/lighting/architecture directives, action verbs, workflow tasks, and linked glossary term URNs) for a DocWebPromptOrientator product (read-only).',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        product: {
          type: 'string',
          description: 'Target product ID (e.g., "trailer", "storyboard", "software-architecture-spec", "text-to-video-diffusion"). Call dwg_list_products to discover all 33 IDs.'
        },
        attributes: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'Optional key-value overrides for product determinant attributes (e.g., {"aspectRatio":"2.39:1","style":"cinematic anamorphic"}).'
        }
      },
      required: ['product'],
      additionalProperties: false
    }
  },
  {
    name: 'dwg_verify_catalog',
    description:
      'Verify deterministic SHA-256 cryptographic integrity and 9-domain / 317-term parity of the bundled snapshot, and optionally compare against a live workspace directory read-only.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        workspace_dir: {
          type: 'string',
          description: 'Optional path to a DocWebGlossary workspace root to verify live source JSON parity read-only.'
        }
      },
      additionalProperties: false
    }
  }
];

function summarizeTerm(term, provenance, extra = {}) {
  return {
    id: term.id,
    slug: term.slug,
    title: term.title,
    glossaryId: term.glossaryId,
    glossaryTitle: provenance.glossaryTitle,
    domain: provenance.domain,
    category: term.category || 'General',
    ontologyLevel: provenance.ontologyLevel,
    definition: term.definition || term.shortDefinition || '',
    synonyms: Array.isArray(term.synonyms) ? term.synonyms : [],
    relationCount: Array.isArray(term.relations) ? term.relations.length : 0,
    ...extra
  };
}

function handleListDomains(args) {
  const includeCategories = args?.include_categories !== false;
  const catalog = RUNTIME.snapshot.catalog;
  const domains = (catalog.canonicalGlossaries || []).map((g) => {
    const entry = {
      id: g.id,
      slug: g.slug,
      title: g.title,
      domain: g.domain,
      description: g.description,
      termCount: g.termCount
    };
    if (includeCategories) {
      entry.categories = Array.isArray(g.categories) ? g.categories : [];
    }
    return entry;
  });

  return {
    systemTitle: catalog.systemTitle || 'DOCWEB MULTIGLOSSARY',
    version: catalog.version || '1.0.0',
    sourceMode: RUNTIME.sourceMode,
    dataHash: catalog._dataHash,
    totalDomains: domains.length,
    totalTerms: RUNTIME.engine.getAllTerms().length,
    domains
  };
}

function handleSearchTerms(args) {
  const query = typeof args?.query === 'string' ? args.query : '';
  const category = typeof args?.category === 'string' && args.category.trim() ? args.category.trim() : null;
  const hasExplicitLimit =
    args?.limit !== undefined &&
    args?.limit !== null &&
    (typeof args.limit === 'number' || (typeof args.limit === 'string' && args.limit.trim() !== ''));
  const rawLimit = hasExplicitLimit ? Number(args.limit) : 25;
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200) : 25;

  let glossaryFilter = null;
  if (Array.isArray(args?.domains) && args.domains.length > 0) {
    glossaryFilter = args.domains.filter((d) => typeof d === 'string' && d.trim());
  } else if (typeof args?.domain === 'string' && args.domain.trim() && args.domain !== 'all') {
    glossaryFilter = args.domain.trim();
  }

  const allMatches = RUNTIME.engine.searchCrossDomain(query, glossaryFilter, {
    categoryFilter: category
  });

  const sliced = allMatches.slice(0, limit).map((item) => {
    const prov = RUNTIME.engine.getTermProvenance(item.term.id) || {
      glossaryTitle: item.glossaryTitle,
      domain: item.domain,
      ontologyLevel: 'L4'
    };
    return summarizeTerm(item.term, prov, { relevance: item.relevance });
  });

  return {
    query,
    glossaryFilter: glossaryFilter || 'all',
    categoryFilter: category || 'all',
    totalMatches: allMatches.length,
    returnedCount: sliced.length,
    results: sliced
  };
}

function handleGetTerm(args) {
  const id = typeof args?.id === 'string' ? args.id.trim() : '';
  const slug = typeof args?.slug === 'string' ? args.slug.trim() : '';
  const domain = typeof args?.domain === 'string' ? args.domain.trim() : '';
  const includeJsonLd = args?.include_jsonld !== false;

  if (!id && !slug) {
    return {
      isError: true,
      payload: { error: 'Provide either "id" (canonical URN) or "slug".' }
    };
  }

  let term = id ? RUNTIME.engine.getTerm(id) : null;
  if (term && domain && term.glossaryId !== domain) {
    term = null;
  }
  if (!term) {
    const lookupSlug = (slug || id).toLowerCase();
    const candidates = RUNTIME.engine.getAllTerms().filter((t) => {
      if (domain && t.glossaryId !== domain) return false;
      return (t.slug && t.slug.toLowerCase() === lookupSlug) || (t.id && t.id.toLowerCase().endsWith(':' + lookupSlug));
    });
    if (candidates.length > 0) {
      term = candidates[0];
    }
  }

  if (!term) {
    return {
      isError: true,
      payload: { error: `Term not found for id="${id}" slug="${slug}" domain="${domain || 'any'}".` }
    };
  }

  const provenance = RUNTIME.engine.getTermProvenance(term.id);
  const inverseRelations = RUNTIME.engine.getInverseRelations(term.id);
  const out = {
    term,
    provenance,
    inverseRelations
  };
  if (includeJsonLd) {
    out.jsonLd = RUNTIME.engine.generateJsonLd(term);
  }
  return { isError: false, payload: out };
}

function handleListProducts(args) {
  const domain = typeof args?.domain === 'string' && args.domain.trim() ? args.domain.trim() : null;
  const allProducts = Object.values(RUNTIME.PromptOrientator.products || {});
  const filtered = domain && domain !== 'all'
    ? allProducts.filter((p) => p.glossaryId === domain)
    : allProducts;

  return {
    domainFilter: domain || 'all',
    totalProducts: filtered.length,
    products: filtered.map((p) => ({
      id: p.id,
      name: p.name,
      glossaryId: p.glossaryId,
      description: p.description,
      targetDuration: p.targetDuration || '',
      determinantAttributeKeys: Array.isArray(p.determinantAttributes)
        ? p.determinantAttributes.map((a) => a.key)
        : []
    }))
  };
}

function handleOrientPrompt(args) {
  const productId = typeof args?.product === 'string' ? args.product.trim().toLowerCase() : '';
  if (!productId) {
    return {
      isError: true,
      payload: { error: 'Missing required parameter "product".' }
    };
  }

  const products = RUNTIME.PromptOrientator.products || {};
  const hasOwnProduct = Object.prototype.hasOwnProperty.call(products, productId);
  const productDef = hasOwnProduct ? products[productId] : null;
  if (!productDef) {
    const validIds = Object.keys(products);
    return {
      isError: true,
      payload: {
        error: `Unknown product "${productId}".`,
        availableProducts: validIds
      }
    };
  }

  const rawAttrs = args?.attributes && typeof args.attributes === 'object' && !Array.isArray(args.attributes)
    ? args.attributes
    : {};
  const userAttrs = Object.create(null);
  for (const [k, v] of Object.entries(rawAttrs)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (v !== undefined && v !== null) userAttrs[k] = String(v);
  }
  const spec = RUNTIME.PromptOrientator.buildSpecification(productId, userAttrs);
  return {
    isError: false,
    payload: spec
  };
}

function handleVerifyCatalog(args) {
  const snapshot = RUNTIME.snapshot;
  const bundledCheck = computeCatalogSha256(snapshot.catalog, snapshot.sourceRaw);
  const bundledParityOk =
    bundledCheck.computedHash === snapshot.catalog._dataHash &&
    bundledCheck.domainCount === 9 &&
    bundledCheck.totalTerms === 317 &&
    bundledCheck.domainChecks.every((d) => d.ok);

  const result = {
    sourceMode: RUNTIME.sourceMode,
    bundledSnapshot: {
      valid: bundledParityOk,
      declaredHash: snapshot.catalog._dataHash,
      computedHash: bundledCheck.computedHash,
      domainCount: bundledCheck.domainCount,
      totalTerms: bundledCheck.totalTerms,
      domainChecks: bundledCheck.domainChecks
    }
  };

  const wsDir = typeof args?.workspace_dir === 'string' && args.workspace_dir.trim()
    ? path.resolve(args.workspace_dir.trim())
    : null;

  if (wsDir) {
    const wsCatalogPath = path.join(wsDir, 'app', 'data', 'catalog.json');
    if (!fs.existsSync(wsCatalogPath)) {
      result.workspaceVerification = {
        workspaceDir: wsDir,
        valid: false,
        error: `Missing app/data/catalog.json inside ${wsDir}`
      };
    } else {
      try {
        const wsCatalog = JSON.parse(fs.readFileSync(wsCatalogPath, 'utf8'));
        const wsSourceRaw = {};
        const missingFiles = [];

        const wsRootPrefix = wsDir.endsWith(path.sep) ? wsDir : wsDir + path.sep;
        for (const g of wsCatalog.canonicalGlossaries || []) {
          const termsPath = path.resolve(wsDir, String(g.dataPath || ''));
          const metaPath = path.resolve(wsDir, String(g.metadataPath || ''));
          if (
            !termsPath.startsWith(wsRootPrefix) ||
            !metaPath.startsWith(wsRootPrefix) ||
            !fs.existsSync(termsPath) ||
            !fs.existsSync(metaPath)
          ) {
            missingFiles.push(g.id);
            continue;
          }
          wsSourceRaw[g.id] = {
            metaRaw: fs.readFileSync(metaPath, 'utf8'),
            termsRaw: fs.readFileSync(termsPath, 'utf8')
          };
        }

        const wsCheck = computeCatalogSha256(wsCatalog, wsSourceRaw);
        const wsValid =
          missingFiles.length === 0 &&
          wsCheck.computedHash === wsCatalog._dataHash &&
          wsCheck.domainCount === 9 &&
          wsCheck.totalTerms === 317 &&
          wsCheck.domainChecks.every((d) => d.ok);

        result.workspaceVerification = {
          workspaceDir: wsDir,
          valid: wsValid,
          declaredHash: wsCatalog._dataHash,
          computedHash: wsCheck.computedHash,
          matchesBundledSnapshot: wsCheck.computedHash === bundledCheck.computedHash,
          domainCount: wsCheck.domainCount,
          totalTerms: wsCheck.totalTerms,
          missingFiles,
          domainChecks: wsCheck.domainChecks
        };
      } catch (err) {
        result.workspaceVerification = {
          workspaceDir: wsDir,
          valid: false,
          error: err.message
        };
      }
    }
  }

  return result;
}

function makeToolResult(payload, isError = false) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2)
      }
    ],
    structuredContent: payload,
    isError
  };
}

async function handleToolCall(name, args) {
  switch (name) {
    case 'dwg_list_domains':
      return makeToolResult(handleListDomains(args || {}), false);
    case 'dwg_search_terms':
      return makeToolResult(handleSearchTerms(args || {}), false);
    case 'dwg_get_term': {
      const res = handleGetTerm(args || {});
      return makeToolResult(res.payload, res.isError);
    }
    case 'dwg_list_products':
      return makeToolResult(handleListProducts(args || {}), false);
    case 'dwg_orient_prompt': {
      const res = handleOrientPrompt(args || {});
      return makeToolResult(res.payload, res.isError);
    }
    case 'dwg_verify_catalog':
      return makeToolResult(handleVerifyCatalog(args || {}), false);
    default:
      return null;
  }
}

function sendJson(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function sendResult(id, result) {
  sendJson({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  sendJson({ jsonrpc: '2.0', id, error: err });
}

async function processMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    sendError(null, -32600, 'Invalid Request');
    return;
  }

  const hasId = msg.id !== undefined && msg.id !== null;
  const method = msg.method;

  // Notifications carry no id and MUST NOT receive any response.
  if (!hasId) {
    return;
  }

  if (typeof method !== 'string') {
    sendError(msg.id, -32600, 'Invalid Request: missing method');
    return;
  }

  switch (method) {
    case 'initialize': {
      const clientProto = msg.params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOLS.has(clientProto) ? clientProto : '2025-03-26';
      sendResult(msg.id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false }
        },
        serverInfo: {
          name: 'docweb-glossary-dwg',
          version: VERSION
        }
      });
      return;
    }

    case 'ping':
      sendResult(msg.id, {});
      return;

    case 'tools/list':
      sendResult(msg.id, { tools: TOOL_DEFINITIONS });
      return;

    case 'tools/call': {
      const toolName = msg.params?.name;
      const rawArgs = msg.params?.arguments;
      if (typeof toolName !== 'string') {
        sendError(msg.id, -32602, 'Invalid params: tool name required');
        return;
      }
      if (rawArgs !== undefined && rawArgs !== null && (typeof rawArgs !== 'object' || Array.isArray(rawArgs))) {
        sendError(msg.id, -32602, 'Invalid params: tool arguments must be an object');
        return;
      }
      const toolArgs = rawArgs || {};
      const res = await handleToolCall(toolName, toolArgs);
      if (!res) {
        sendError(msg.id, -32601, `Unknown tool: ${toolName}`);
        return;
      }
      sendResult(msg.id, res);
      return;
    }

    case 'resources/list':
      sendResult(msg.id, {
        resources: [
          {
            uri: CATALOG_RESOURCE_URI,
            name: 'DocWeb MultiGlossary Catalog Summary',
            description: 'Read-only summary of the 9 canonical domains, 317 terms, and SHA-256 fingerprint.',
            mimeType: 'application/json'
          }
        ]
      });
      return;

    case 'resources/read': {
      const uri = msg.params?.uri;
      if (uri !== CATALOG_RESOURCE_URI) {
        sendError(msg.id, -32002, `Resource not found: ${uri}`);
        return;
      }
      const summary = handleListDomains({ include_categories: true });
      sendResult(msg.id, {
        contents: [
          {
            uri: CATALOG_RESOURCE_URI,
            mimeType: 'application/json',
            text: JSON.stringify(summary, null, 2)
          }
        ]
      });
      return;
    }

    default:
      sendError(msg.id, -32601, `Method not found: ${method}`);
  }
}

let stdinBuffer = '';
let stdinEnded = false;
let pendingCount = 0;

function maybeExitOnEof() {
  if (stdinEnded && pendingCount === 0) {
    process.exit(0);
  }
}

function dispatchLine(rawLine) {
  const line = rawLine.trim();
  if (!line) return;

  let parsed;
  try {
    parsed = JSON.parse(line);
  } catch (err) {
    sendError(null, -32700, `Parse error: ${err.message}`);
    return;
  }

  pendingCount++;
  Promise.resolve()
    .then(() => processMessage(parsed))
    .catch((err) => {
      if (parsed && parsed.id !== undefined && parsed.id !== null) {
        sendError(parsed.id, -32603, `Internal error: ${err.message}`);
      }
    })
    .finally(() => {
      pendingCount--;
      maybeExitOnEof();
    });
}

process.stdin.setEncoding('utf8');

process.stdin.on('data', (chunk) => {
  stdinBuffer += chunk;
  if (Buffer.byteLength(stdinBuffer, 'utf8') > MAX_BUFFER_BYTES) {
    sendError(null, -32600, 'Input buffer exceeded maximum allowed size');
    stdinBuffer = '';
    return;
  }
  let nl;
  while ((nl = stdinBuffer.indexOf('\n')) !== -1) {
    const line = stdinBuffer.slice(0, nl);
    stdinBuffer = stdinBuffer.slice(nl + 1);
    dispatchLine(line);
  }
});

process.stdin.on('end', () => {
  stdinEnded = true;
  if (stdinBuffer.trim()) {
    const trailing = stdinBuffer;
    stdinBuffer = '';
    dispatchLine(trailing);
  }
  maybeExitOnEof();
});

process.stdin.resume();
