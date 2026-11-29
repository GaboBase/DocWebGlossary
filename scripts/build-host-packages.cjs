#!/usr/bin/env node
/**
 * DocWeb MultiGlossary Companion — Self-Contained Multi-Host Target Builder
 * File: scripts/build-host-packages.cjs
 *
 * Generates standalone, self-contained read-only companion targets under dist/targets/:
 *   - dist/targets/antigravity/   (plugin.json, mcp_config.json, agents/, rules/, skills/, assets/, mcp/)
 *   - dist/targets/opencode/      (opencode.json, AGENTS.md, .opencode/, .agents/skills/, skills/, agents/, rules/, assets/, mcp/)
 *   - dist/targets/gemini-cli/    (gemini-extension.json, GEMINI.md, commands/dwg.toml, skills/, agents/, rules/, assets/, mcp/)
 *   - dist/targets/vscode-codex/  (.codex-plugin/plugin.json, .mcp.json, .vscode/mcp.json, AGENTS.md, .github/, .agents/skills/, skills/, agents/, rules/, assets/, mcp/)
 *
 * Zero external dependencies. Strictly read-only over the 18 canonical source JSONs and app/.
 * Does NOT touch dist/DocWebGlosary-v1.0.0* web release artifacts.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN_SRC = path.join(ROOT, 'plugins', 'docweb-glossary');
const TARGETS_ROOT = path.join(ROOT, 'dist', 'targets');
const PLUGIN_MANIFEST = JSON.parse(fs.readFileSync(path.join(PLUGIN_SRC, 'plugin.json'), 'utf8'));
const VERSION = PLUGIN_MANIFEST.version || '1.0.0';

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function writeText(filePath, content) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, content, 'utf8');
}

function copyFile(src, dest) {
  if (!fs.existsSync(src)) {
    throw new Error(`Missing source file: ${path.relative(ROOT, src)}`);
  }
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) {
    throw new Error(`Missing source directory: ${path.relative(ROOT, src)}`);
  }
  ensureDir(dest);
  const entries = fs.readdirSync(src, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (['.git', '__pycache__', '_tmp', '.DS_Store', 'Thumbs.db'].includes(entry.name)) {
      continue;
    }
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Build a deterministic, read-only snapshot directly from app/data/catalog.json
 * and the 18 canonical <Domain>/data/{glossary,terms}.json files without mutating them.
 */
function buildReadOnlySnapshotObject() {
  const catalogPath = path.join(ROOT, 'app', 'data', 'catalog.json');
  if (!fs.existsSync(catalogPath)) {
    throw new Error(`Missing catalog.json: ${catalogPath}`);
  }
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const glossaries = {};
  const sourceRaw = {};
  const hash = crypto.createHash('sha256');
  let totalTerms = 0;

  for (const g of catalog.canonicalGlossaries || []) {
    const termsPath = path.resolve(ROOT, g.dataPath);
    const metaPath = path.resolve(ROOT, g.metadataPath);
    if (!fs.existsSync(termsPath) || !fs.existsSync(metaPath)) {
      throw new Error(`Missing canonical source files for domain "${g.id}"`);
    }
    const termsRaw = fs.readFileSync(termsPath, 'utf8');
    const metaRaw = fs.readFileSync(metaPath, 'utf8');
    hash.update(`${g.id}:meta:${metaRaw}`);
    hash.update(`${g.id}:terms:${termsRaw}`);

    const parsedTerms = JSON.parse(termsRaw);
    const termsArr = Array.isArray(parsedTerms) ? parsedTerms : (parsedTerms.canonicalTerms || []);
    if (termsArr.length !== g.termCount) {
      throw new Error(`Term count mismatch for "${g.id}": catalog=${g.termCount}, live=${termsArr.length}`);
    }
    glossaries[g.id] = termsArr;
    sourceRaw[g.id] = { metaRaw, termsRaw };
    totalTerms += termsArr.length;
  }

  const computedHash = hash.digest('hex');
  if (computedHash !== catalog._dataHash) {
    throw new Error(
      `Catalog SHA-256 mismatch (catalog=${catalog._dataHash}, live=${computedHash}). Run "npm run build" first.`
    );
  }

  return {
    schemaVersion: '1.0.0',
    readOnly: true,
    _dataHash: computedHash,
    _totalTerms: totalTerms,
    catalog,
    glossaries,
    sourceRaw
  };
}

function copySharedPluginPayload(targetDir, snapshotJsonText, options = {}) {
  const { includeAgentSkillsAlias = false, includeGithubSkillsAlias = false } = options;

  copyDir(path.join(PLUGIN_SRC, 'skills'), path.join(targetDir, 'skills'));
  if (includeAgentSkillsAlias) {
    copyDir(path.join(PLUGIN_SRC, 'skills'), path.join(targetDir, '.agents', 'skills'));
  }
  if (includeGithubSkillsAlias) {
    copyDir(path.join(PLUGIN_SRC, 'skills'), path.join(targetDir, '.github', 'skills'));
  }

  copyDir(path.join(PLUGIN_SRC, 'rules'), path.join(targetDir, 'rules'));
  copyDir(path.join(PLUGIN_SRC, 'agents'), path.join(targetDir, 'agents'));
  copyDir(path.join(PLUGIN_SRC, 'assets'), path.join(targetDir, 'assets'));
  copyFile(path.join(PLUGIN_SRC, 'package.json'), path.join(targetDir, 'package.json'));

  // Self-contained zero-dependency dwg stdio MCP server + read-only runtime & snapshot
  copyFile(path.join(PLUGIN_SRC, 'mcp', 'server.cjs'), path.join(targetDir, 'mcp', 'server.cjs'));
  copyFile(path.join(ROOT, 'app', 'js', 'semantic-engine.js'), path.join(targetDir, 'mcp', 'runtime', 'semantic-engine.js'));
  copyFile(path.join(ROOT, 'app', 'js', 'prompt-orientator.js'), path.join(targetDir, 'mcp', 'runtime', 'prompt-orientator.js'));
  writeText(path.join(targetDir, 'mcp', 'data', 'snapshot.json'), snapshotJsonText);
}

function writeInventory(targetDir, targetName) {
  const files = [];
  function walk(curr) {
    for (const entry of fs.readdirSync(curr, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(curr, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(full);
      } else if (entry.isFile() && entry.name !== 'MANIFEST_INVENTORY.json') {
        const rel = path.relative(targetDir, full).replace(/\\/g, '/');
        const buf = fs.readFileSync(full);
        files.push({
          path: rel,
          bytes: buf.length,
          sha256: crypto.createHash('sha256').update(buf).digest('hex')
        });
      }
    }
  }
  walk(targetDir);
  const doc = {
    package_target: targetName,
    name: PLUGIN_MANIFEST.name,
    version: VERSION,
    read_only_companion: true,
    file_count: files.length + 1,
    files
  };
  writeText(path.join(targetDir, 'MANIFEST_INVENTORY.json'), `${JSON.stringify(doc, null, 2)}\n`);
}

function buildAntigravityTarget(snapshotJsonText) {
  const dir = path.join(TARGETS_ROOT, 'antigravity');
  copySharedPluginPayload(dir, snapshotJsonText);
  copyFile(path.join(PLUGIN_SRC, 'plugin.json'), path.join(dir, 'plugin.json'));
  copyFile(path.join(PLUGIN_SRC, 'mcp_config.json'), path.join(dir, 'mcp_config.json'));
  copyFile(path.join(ROOT, 'README.md'), path.join(dir, 'README.md'));
  copyFile(path.join(ROOT, 'ANTIGRAVITY_HANDOFF.md'), path.join(dir, 'ANTIGRAVITY_HANDOFF.md'));
  writeInventory(dir, 'antigravity');
  return dir;
}

function buildOpencodeTarget(snapshotJsonText) {
  const dir = path.join(TARGETS_ROOT, 'opencode');
  copySharedPluginPayload(dir, snapshotJsonText, { includeAgentSkillsAlias: true });
  copyFile(path.join(PLUGIN_SRC, 'rules', 'AGENTS.md'), path.join(dir, 'AGENTS.md'));

  const opencodeConfig = {
    $schema: 'https://opencode.ai/config.json',
    mcp: {
      dwg: {
        type: 'local',
        command: ['node', 'mcp/server.cjs'],
        enabled: true
      }
    }
  };
  writeText(path.join(dir, 'opencode.json'), `${JSON.stringify(opencodeConfig, null, 2)}\n`);

  writeText(
    path.join(dir, '.opencode', 'agents', 'docweb-glossary.md'),
    `---
description: DocWeb MultiGlossary read-only companion agent for querying 9 ontological domains (317 terms), JSON-LD provenance, and 33-product prompt orientation via dwg MCP.
mode: subagent
permission:
  edit: deny
  bash: ask
  skill: allow
---

Load \`docweb-glossary-companion\` before proceeding and follow \`AGENTS.md\`. Use strictly read-only \`dwg_*\` tools (\`dwg_list_domains\`, \`dwg_search_terms\`, \`dwg_get_term\`, \`dwg_list_products\`, \`dwg_orient_prompt\`, \`dwg_verify_catalog\`). Never mutate source domain JSON files or convert the standalone \`file://\` web SPA into an MCP App iframe.
`
  );

  writeText(
    path.join(dir, '.opencode', 'commands', 'dwg.md'),
    `---
description: Query DocWeb MultiGlossary domains, canonical terms, JSON-LD, and AI prompt specifications (read-only).
agent: docweb-glossary
subtask: false
---

Use the \`docweb-glossary-companion\` skill and read-only \`dwg_*\` MCP tools to answer the user's terminology or prompt-orientation request without modifying any repository files.

User request: $ARGUMENTS
`
  );

  writeText(
    path.join(dir, 'README.md'),
    `# DocWeb MultiGlossary Companion ${VERSION} — Self-Contained OpenCode Target\n\n- [\`opencode.json\`](opencode.json)\n- [\`AGENTS.md\`](AGENTS.md)\n- [\`.opencode/agents/docweb-glossary.md\`](.opencode/agents/docweb-glossary.md)\n- [\`.opencode/commands/dwg.md\`](.opencode/commands/dwg.md)\n- [\`agents/docweb-glossary-master.md\`](agents/docweb-glossary-master.md)\n- [\`skills/docweb-glossary-companion/SKILL.md\`](skills/docweb-glossary-companion/SKILL.md)\n`
  );

  writeInventory(dir, 'opencode');
  return dir;
}

function buildGeminiCliTarget(snapshotJsonText) {
  const dir = path.join(TARGETS_ROOT, 'gemini-cli');
  copySharedPluginPayload(dir, snapshotJsonText);

  const ext = {
    name: PLUGIN_MANIFEST.name,
    version: VERSION,
    description: PLUGIN_MANIFEST.description,
    contextFileName: 'GEMINI.md',
    mcpServers: {
      dwg: {
        command: 'node',
        args: ['${extensionPath}/mcp/server.cjs']
      }
    },
    excludeTools: []
  };
  writeText(path.join(dir, 'gemini-extension.json'), `${JSON.stringify(ext, null, 2)}\n`);

  const rulesText = fs.readFileSync(path.join(PLUGIN_SRC, 'rules', 'AGENTS.md'), 'utf8');
  writeText(
    path.join(dir, 'GEMINI.md'),
    `# DocWeb MultiGlossary Companion ${VERSION} — Gemini CLI Extension Context\n\n${rulesText}\n`
  );

  writeText(
    path.join(dir, 'commands', 'dwg.toml'),
    `description = "Query DocWeb MultiGlossary 9 domains, 317 canonical terms, and 33-product prompt orientator (read-only)"\nprompt = """Use DocWeb MultiGlossary Companion following skills/docweb-glossary-companion/SKILL.md and rules/AGENTS.md. Operate strictly read-only via dwg_list_domains, dwg_search_terms, dwg_get_term, dwg_list_products, dwg_orient_prompt, and dwg_verify_catalog.\n\nRequest: {{args}}\n"""\n`
  );

  writeText(
    path.join(dir, 'README.md'),
    `# DocWeb MultiGlossary Companion ${VERSION} — Self-Contained Gemini CLI Target\n\n- [\`gemini-extension.json\`](gemini-extension.json)\n- [\`GEMINI.md\`](GEMINI.md)\n- [\`commands/dwg.toml\`](commands/dwg.toml)\n- [\`rules/AGENTS.md\`](rules/AGENTS.md)\n- [\`skills/docweb-glossary-companion/SKILL.md\`](skills/docweb-glossary-companion/SKILL.md)\n`
  );

  writeInventory(dir, 'gemini-cli');
  return dir;
}

function buildVscodeCodexTarget(snapshotJsonText) {
  const dir = path.join(TARGETS_ROOT, 'vscode-codex');
  copySharedPluginPayload(dir, snapshotJsonText, {
    includeAgentSkillsAlias: true,
    includeGithubSkillsAlias: true
  });

  const codexPlugin = {
    name: PLUGIN_MANIFEST.name,
    version: VERSION,
    description: PLUGIN_MANIFEST.description,
    author: PLUGIN_MANIFEST.author,
    keywords: PLUGIN_MANIFEST.keywords || [],
    skills: './skills',
    mcpServers: './.mcp.json',
    interface: {
      displayName: PLUGIN_MANIFEST.displayName || 'DocWeb MultiGlossary Companion',
      shortDescription: 'Read-only 9-domain ontological glossary & 33-product AI prompt orientator',
      longDescription: PLUGIN_MANIFEST.description,
      category: 'Productivity',
      capabilities: ['Interactive'],
      logo: './assets/logo.svg',
      composerIcon: './assets/logo.svg',
      defaultPrompt: PLUGIN_MANIFEST.suggestedPrompts || []
    }
  };
  writeText(path.join(dir, '.codex-plugin', 'plugin.json'), `${JSON.stringify(codexPlugin, null, 2)}\n`);

  const codexMcp = {
    mcpServers: {
      dwg: {
        command: 'node',
        args: ['./mcp/server.cjs']
      }
    }
  };
  writeText(path.join(dir, '.mcp.json'), `${JSON.stringify(codexMcp, null, 2)}\n`);

  const vscodeMcp = {
    servers: {
      dwg: {
        type: 'stdio',
        command: 'node',
        args: ['${workspaceFolder}/mcp/server.cjs']
      }
    }
  };
  writeText(path.join(dir, '.vscode', 'mcp.json'), `${JSON.stringify(vscodeMcp, null, 2)}\n`);

  copyFile(path.join(PLUGIN_SRC, 'rules', 'AGENTS.md'), path.join(dir, 'AGENTS.md'));

  const rulesText = fs.readFileSync(path.join(PLUGIN_SRC, 'rules', 'AGENTS.md'), 'utf8');
  writeText(
    path.join(dir, '.github', 'copilot-instructions.md'),
    `# DocWeb MultiGlossary Companion ${VERSION} — Copilot & Codex Instructions\n\n${rulesText}\n`
  );

  writeText(
    path.join(dir, 'README.md'),
    `# DocWeb MultiGlossary Companion ${VERSION} — Self-Contained VS Code Copilot & Codex Target\n\n- [\`.codex-plugin/plugin.json\`](.codex-plugin/plugin.json)\n- [\`.mcp.json\`](.mcp.json)\n- [\`.vscode/mcp.json\`](.vscode/mcp.json)\n- [\`AGENTS.md\`](AGENTS.md)\n- [\`.github/copilot-instructions.md\`](.github/copilot-instructions.md)\n- [\`agents/docweb-glossary-master.md\`](agents/docweb-glossary-master.md)\n- [\`skills/docweb-glossary-companion/SKILL.md\`](skills/docweb-glossary-companion/SKILL.md)\n`
  );

  writeInventory(dir, 'vscode-codex');
  return dir;
}

function main() {
  const snapshot = buildReadOnlySnapshotObject();
  const snapshotJsonText = JSON.stringify(snapshot);

  ensureDir(TARGETS_ROOT);
  const targets = ['antigravity', 'opencode', 'gemini-cli', 'vscode-codex'];
  for (const target of targets) {
    fs.rmSync(path.join(TARGETS_ROOT, target), { recursive: true, force: true });
  }

  const built = {
    antigravity: buildAntigravityTarget(snapshotJsonText),
    opencode: buildOpencodeTarget(snapshotJsonText),
    'gemini-cli': buildGeminiCliTarget(snapshotJsonText),
    'vscode-codex': buildVscodeCodexTarget(snapshotJsonText)
  };

  console.log(`[PASS] Built ${targets.length} self-contained read-only companion targets for ${PLUGIN_MANIFEST.name} v${VERSION} (${snapshot._totalTerms} terms, SHA-256 ${snapshot._dataHash.slice(0, 12)}...):`);
  for (const [name, dir] of Object.entries(built)) {
    console.log(`  - ${name}: ${path.relative(ROOT, dir).replace(/\\/g, '/')}`);
  }
}

main();
