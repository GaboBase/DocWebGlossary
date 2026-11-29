#!/usr/bin/env node
/**
 * DocWeb MultiGlossary Companion — Multi-Host Package & Read-Only Invariant Validator
 * File: scripts/validate-packages.cjs
 *
 * Enforces:
 * 1. plugins/docweb-glossary/ layout + dist/targets/{antigravity,opencode,gemini-cli,vscode-codex}.
 * 2. skills/docweb-glossary-companion/SKILL.md valid YAML frontmatter, body <= 24,000 bytes.
 * 3. rules/AGENTS.md plain markdown (no YAML frontmatter) <= 24,000 bytes.
 * 4. agents/docweb-glossary-master.md valid YAML frontmatter with subagent: true and <= 24,000 bytes.
 * 5. assets/logo.svg exists, relative path in plugin.json, square >= 128x128 SVG.
 * 6. mcp_config.json uses ${PLUGIN_ROOT}, no relative cwd, no disallowed ${VAR} placeholders, no "type": "stdio".
 * 7. All dwg MCP tool names satisfy ^[a-zA-Z0-9_-]{1,64}$ when qualified as mcp_docweb-glossary_dwg_<toolName>,
 *    use snake_case, and enforce readOnlyHint: true / destructiveHint: false.
 * 8. 0 broken relative Markdown links and 0 private local path leaks across plugins/ and all targets.
 * 9. Live stdio MCP smoke test in an isolated temp cwd covering initialize, notifications/initialized,
 *    tools/list, all 6 read-only tools, resources/list, resources/read, and EOF stdin draining.
 * 10. Web release purity invariant: tools/build_release.js PRODUCTION_FILES strictly remains 26 files
 *     with zero plugins/, dist/targets/, or scripts/ contamination.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN_SRC = path.join(ROOT, 'plugins', 'docweb-glossary');
const TARGETS_ROOT = path.join(ROOT, 'dist', 'targets');
const MAX_BODY_BYTES = 24_000;

const EXPECTED_SKILLS = ['docweb-glossary-companion'];
const EXPECTED_TOOLS = [
  'dwg_list_domains',
  'dwg_search_terms',
  'dwg_get_term',
  'dwg_list_products',
  'dwg_orient_prompt',
  'dwg_verify_catalog'
];

const errors = [];

function walkFiles(dir, skipDirs = new Set(['.git', 'node_modules'])) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, skipDirs));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    errors.push(`Missing JSON file: ${label}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${label}: ${err.message}`);
    return null;
  }
}

function assertRelativeAsset(baseDir, relPath, label) {
  if (!relPath || typeof relPath !== 'string') {
    errors.push(`Missing relative path in ${label}`);
    return null;
  }
  if (/^(https?:|file:|\/|\\|[A-Za-z]:)/.test(relPath)) {
    errors.push(`Asset path must be relative in ${label}, got "${relPath}"`);
    return null;
  }
  const resolved = path.resolve(baseDir, relPath);
  if (!fs.existsSync(resolved)) {
    errors.push(`Missing referenced relative asset "${relPath}" in ${label}`);
    return null;
  }
  return resolved;
}

function checkLogoSvg(logoPath, label) {
  if (!logoPath) return;
  const svg = fs.readFileSync(logoPath, 'utf8');
  const wMatch = svg.match(/\bwidth="(\d+)"/);
  const hMatch = svg.match(/\bheight="(\d+)"/);
  const vbMatch = svg.match(/\bviewBox="0\s+0\s+(\d+)\s+(\d+)"/);
  const w = Number(wMatch?.[1] || vbMatch?.[1] || 0);
  const h = Number(hMatch?.[1] || vbMatch?.[2] || 0);
  if (!svg.includes('<svg') || w < 128 || h < 128 || w !== h) {
    errors.push(`${label} must be a square SVG >= 128x128 (observed ${w}x${h})`);
  }
}

function checkMarkdownLinks(baseDir, targetName, fileList) {
  const mdFiles = fileList.filter((f) => f.endsWith('.md'));
  const linkRegex = /\[[^\]]+\]\(([^)#\s]+)(?:#[^)\s]+)?\)/g;
  for (const file of mdFiles) {
    const text = fs.readFileSync(file, 'utf8');
    const dir = path.dirname(file);
    let m;
    while ((m = linkRegex.exec(text)) !== null) {
      const target = m[1].trim();
      if (/^(https?:|mailto:|file:|customization:|conversation:|ui:)/.test(target)) continue;
      if (target.startsWith('<')) continue;
      const resolved = path.resolve(dir, target);
      if (!fs.existsSync(resolved)) {
        errors.push(`[${targetName}] Broken relative link "${target}" in ${path.relative(baseDir, file)}`);
      }
    }
  }
}

function checkPrivatePathLeaks(baseDir, targetName, fileList) {
  const forbidden = /(?:^|[^A-Za-z0-9_])[A-Za-z]:(?![/\\]{2})[/\\]+(?:Users[/\\]+[A-Za-z0-9._-]+|CODESPACES[/\\]+DocWebGlossary)/i;
  for (const file of fileList) {
    const ext = path.extname(file).toLowerCase();
    if (['.png', '.jpg', '.ico', '.zip', '.map'].includes(ext)) continue;
    const rel = path.relative(baseDir, file).replace(/\\/g, '/');
    if (rel === 'mcp/data/snapshot.json' || rel === 'MANIFEST_INVENTORY.json') continue;
    const content = fs.readFileSync(file, 'utf8');
    if (forbidden.test(content)) {
      errors.push(`[${targetName}] Private local path leak in ${rel}`);
    }
  }
}

function checkSkillsRulesAndAgent(baseDir, targetName, skillsSubdir) {
  const rulesPath = path.join(baseDir, 'rules', 'AGENTS.md');
  if (!fs.existsSync(rulesPath)) {
    errors.push(`[${targetName}] Missing rules/AGENTS.md`);
  } else {
    const rulesText = fs.readFileSync(rulesPath, 'utf8');
    if (/^---\s*\r?\n/.test(rulesText)) {
      errors.push(`[${targetName}] rules/AGENTS.md must be plain markdown without YAML frontmatter`);
    }
    const rulesBytes = Buffer.byteLength(rulesText, 'utf8');
    if (rulesBytes > MAX_BODY_BYTES) {
      errors.push(`[${targetName}] rules/AGENTS.md exceeds ${MAX_BODY_BYTES} bytes (${rulesBytes})`);
    }
  }

  for (const skill of EXPECTED_SKILLS) {
    const skillPath = path.join(baseDir, skillsSubdir, skill, 'SKILL.md');
    if (!fs.existsSync(skillPath)) {
      errors.push(`[${targetName}] Missing ${skillsSubdir}/${skill}/SKILL.md`);
      continue;
    }
    const text = fs.readFileSync(skillPath, 'utf8');
    const fmMatch = text.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
    if (!fmMatch) {
      errors.push(`[${targetName}] Missing YAML frontmatter in ${skillsSubdir}/${skill}/SKILL.md`);
      continue;
    }
    const fm = fmMatch[1];
    if (!new RegExp(`^name:\\s*${skill}\\s*$`, 'm').test(fm)) {
      errors.push(`[${targetName}] Frontmatter name mismatch in ${skillsSubdir}/${skill}/SKILL.md`);
    }
    const body = text.slice(fmMatch[0].length);
    const bodyBytes = Buffer.byteLength(body, 'utf8');
    if (bodyBytes > MAX_BODY_BYTES) {
      errors.push(`[${targetName}] ${skillsSubdir}/${skill}/SKILL.md body exceeds ${MAX_BODY_BYTES} bytes (${bodyBytes})`);
    }
  }

  const agentPath = path.join(baseDir, 'agents', 'docweb-glossary-master.md');
  if (!fs.existsSync(agentPath)) {
    errors.push(`[${targetName}] Missing agents/docweb-glossary-master.md`);
  } else {
    const agentText = fs.readFileSync(agentPath, 'utf8');
    const totalBytes = Buffer.byteLength(agentText, 'utf8');
    if (totalBytes > MAX_BODY_BYTES) {
      errors.push(`[${targetName}] agents/docweb-glossary-master.md exceeds ${MAX_BODY_BYTES} bytes (${totalBytes})`);
    }
    const fmMatch = agentText.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
    if (!fmMatch) {
      errors.push(`[${targetName}] Missing YAML frontmatter in agents/docweb-glossary-master.md`);
    } else {
      const fm = fmMatch[1];
      if (!/^name:\s*docweb-glossary-master\s*$/m.test(fm)) {
        errors.push(`[${targetName}] agents/docweb-glossary-master.md frontmatter name must be docweb-glossary-master`);
      }
      if (!/^subagent:\s*true\s*$/m.test(fm)) {
        errors.push(`[${targetName}] agents/docweb-glossary-master.md must set subagent: true`);
      }
    }
  }
}

function checkMcpConfig(baseDir, targetName) {
  const cfgPath = path.join(baseDir, 'mcp_config.json');
  const cfg = readJson(cfgPath, `${targetName}/mcp_config.json`);
  if (!cfg) return null;

  const entries = Object.entries(cfg.mcpServers || {});
  if (entries.length === 0) {
    errors.push(`[${targetName}] mcp_config.json must declare at least one server`);
    return null;
  }

  for (const [serverKey, serverCfg] of entries) {
    if (serverKey !== 'dwg') {
      errors.push(`[${targetName}] mcp_config.json serverKey must be "dwg", got "${serverKey}"`);
    }
    if (serverCfg.type !== undefined) {
      errors.push(`[${targetName}] mcp_config.json server "${serverKey}" must not declare redundant "type" field`);
    }
    if (serverCfg.cwd !== undefined && !path.isAbsolute(String(serverCfg.cwd))) {
      errors.push(`[${targetName}] mcp_config.json server "${serverKey}" must not specify relative cwd "${serverCfg.cwd}"`);
    }
    const args = Array.isArray(serverCfg.args) ? serverCfg.args : [];
    if (!args.some((a) => typeof a === 'string' && a.includes('${PLUGIN_ROOT}'))) {
      errors.push(`[${targetName}] mcp_config.json server "${serverKey}" args must reference \${PLUGIN_ROOT}`);
    }
    const allowedPlaceholders = new Set(['PLUGIN_ROOT', 'PLUGIN_DATA']);
    for (const val of [...args, ...Object.values(serverCfg.env || {})]) {
      if (typeof val !== 'string') continue;
      for (const [, ph] of val.matchAll(/\$\{([^}]+)\}/g)) {
        if (!allowedPlaceholders.has(ph)) {
          errors.push(`[${targetName}] mcp_config.json server "${serverKey}" uses disallowed placeholder \${${ph}}`);
        }
      }
    }
  }
  return Object.keys(cfg.mcpServers)[0];
}

function runMcpStdioSmoke(targetDir, pluginName, serverKey, targetLabel) {
  return new Promise((resolveDone) => {
    const tempCwd = fs.mkdtempSync(path.join(os.tmpdir(), `dwg-mcp-smoke-${targetLabel}-`));
    const entry = path.join(targetDir, 'mcp', 'server.cjs');
    const child = spawn(process.execPath, [entry], {
      cwd: tempCwd,
      env: { ...process.env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });

    const responses = new Map();
    let stdoutBuf = '';
    let stderrBuf = '';
    let settled = false;
    let requestsSent = false;
    let closingExpected = false;

    const finish = (errMsg) => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch {}
      try { fs.rmSync(tempCwd, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 }); } catch {}
      if (errMsg) errors.push(errMsg);
      resolveDone();
    };

    const timer = setTimeout(() => {
      finish(`[${targetLabel}] Timed out waiting for dwg MCP stdio responses. stderr: ${stderrBuf}`);
    }, 10000);

    child.stderr.on('data', (d) => { stderrBuf += d.toString('utf8'); });

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      let nl;
      while ((nl = stdoutBuf.indexOf('\n')) !== -1) {
        const line = stdoutBuf.slice(0, nl).trim();
        stdoutBuf = stdoutBuf.slice(nl + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id !== undefined && msg.id !== null) {
            responses.set(msg.id, msg);
          } else {
            errors.push(`[${targetLabel}] MCP server emitted unexpected response without id: ${line.slice(0, 120)}`);
          }
        } catch {
          clearTimeout(timer);
          return finish(`[${targetLabel}] MCP server emitted non-JSON line: ${line.slice(0, 120)}`);
        }
      }

      if (responses.has(1) && !requestsSent) {
        requestsSent = true;
        // Send JSON-RPC notification (must receive NO reply)
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'dwg_list_domains', arguments: {} } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'dwg_search_terms', arguments: { query: 'montaje', limit: 5 } } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'dwg_get_term', arguments: { slug: 'montaje', domain: 'audiovisual-production' } } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'dwg_list_products', arguments: {} } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'dwg_orient_prompt', arguments: { product: 'trailer', attributes: { aspectRatio: '2.39:1' } } } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'dwg_verify_catalog', arguments: { workspace_dir: ROOT } } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'resources/list', params: {} }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'resources/read', params: { uri: 'dwg://catalog/summary.json' } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'dwg_orient_prompt', arguments: { product: 'constructor' } } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'dwg_orient_prompt', arguments: { product: '__proto__' } } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'dwg_orient_prompt', arguments: { product: 'text-to-video-diffusion' } } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 14, method: 'tools/call', params: { name: 'dwg_search_terms', arguments: { query: 'montaje', limit: null } } }) + '\n');
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 15, method: 'tools/call', params: { name: 'dwg_list_domains', arguments: 'bad-string' } }) + '\n');
      }

      if (
        responses.has(1) && responses.has(2) && responses.has(3) &&
        responses.has(4) && responses.has(5) && responses.has(6) &&
        responses.has(7) && responses.has(8) && responses.has(9) &&
        responses.has(10) && responses.has(11) && responses.has(12) &&
        responses.has(13) && responses.has(14) && responses.has(15)
      ) {
        clearTimeout(timer);

        const initRes = responses.get(1)?.result;
        if (!initRes || initRes.serverInfo?.name !== 'docweb-glossary-dwg') {
          errors.push(`[${targetLabel}] Invalid MCP initialize serverInfo`);
        }

        const tools = responses.get(2)?.result?.tools || [];
        const toolNames = tools.map((t) => t.name);
        for (const expected of EXPECTED_TOOLS) {
          if (!toolNames.includes(expected)) {
            errors.push(`[${targetLabel}] Missing expected MCP tool "${expected}"`);
          }
        }
        for (const tool of tools) {
          if (!/^[a-z][a-z0-9_]*$/.test(tool.name)) {
            errors.push(`[${targetLabel}] Tool name "${tool.name}" must be snake_case`);
          }
          const qualified = `mcp_${pluginName}_${serverKey}_${tool.name}`;
          if (!/^[a-zA-Z0-9_-]{1,64}$/.test(qualified)) {
            errors.push(`[${targetLabel}] Qualified tool name violates ^[a-zA-Z0-9_-]{1,64}$: "${qualified}" (len=${qualified.length})`);
          }
          if (!tool.annotations?.readOnlyHint || tool.annotations?.destructiveHint !== false) {
            errors.push(`[${targetLabel}] Tool "${tool.name}" must declare readOnlyHint: true and destructiveHint: false`);
          }
        }

        const domainsPayload = responses.get(3)?.result?.structuredContent;
        if (!domainsPayload || domainsPayload.totalDomains !== 9 || domainsPayload.totalTerms !== 317) {
          errors.push(`[${targetLabel}] dwg_list_domains expected 9 domains and 317 terms`);
        }

        const searchPayload = responses.get(4)?.result?.structuredContent;
        if (!searchPayload || !Array.isArray(searchPayload.results) || searchPayload.results.length === 0) {
          errors.push(`[${targetLabel}] dwg_search_terms("montaje") returned no matches`);
        }

        const termPayload = responses.get(5)?.result?.structuredContent;
        if (!termPayload || termPayload.term?.id !== 'urn:term:audiovisual-production:montaje' || !termPayload.jsonLd) {
          errors.push(`[${targetLabel}] dwg_get_term("montaje") missing canonical URN or JSON-LD`);
        }

        const productsPayload = responses.get(6)?.result?.structuredContent;
        if (!productsPayload || productsPayload.totalProducts !== 33) {
          errors.push(`[${targetLabel}] dwg_list_products expected 33 products, got ${productsPayload?.totalProducts}`);
        }

        const orientPayload = responses.get(7)?.result?.structuredContent;
        if (!orientPayload || !orientPayload.positivePrompt?.includes('2.39:1')) {
          errors.push(`[${targetLabel}] dwg_orient_prompt failed to embed 2.39:1 in positivePrompt`);
        }

        const verifyPayload = responses.get(8)?.result?.structuredContent;
        if (!verifyPayload?.bundledSnapshot?.valid || !verifyPayload?.workspaceVerification?.valid || !verifyPayload?.workspaceVerification?.matchesBundledSnapshot) {
          errors.push(`[${targetLabel}] dwg_verify_catalog failed snapshot/workspace SHA-256 parity check`);
        }

        const resList = responses.get(9)?.result?.resources || [];
        if (!resList.some((r) => r.uri === 'dwg://catalog/summary.json')) {
          errors.push(`[${targetLabel}] resources/list missing dwg://catalog/summary.json`);
        }

        const resReadText = responses.get(10)?.result?.contents?.[0]?.text || '';
        if (!resReadText.includes('DOCWEB MULTIGLOSSARY')) {
          errors.push(`[${targetLabel}] resources/read returned unexpected catalog summary`);
        }

        if (responses.get(11)?.result?.isError !== true) {
          errors.push(`[${targetLabel}] dwg_orient_prompt("constructor") must fail with isError: true`);
        }
        if (responses.get(12)?.result?.isError !== true) {
          errors.push(`[${targetLabel}] dwg_orient_prompt("__proto__") must fail with isError: true`);
        }
        const t2vPayload = responses.get(13)?.result?.structuredContent;
        if (responses.get(13)?.result?.isError !== false || t2vPayload?.product !== 'text-to-video-diffusion') {
          errors.push(`[${targetLabel}] dwg_orient_prompt("text-to-video-diffusion") failed`);
        }
        const nullLimitPayload = responses.get(14)?.result?.structuredContent;
        if (!nullLimitPayload || nullLimitPayload.returnedCount !== 25) {
          errors.push(`[${targetLabel}] dwg_search_terms(limit: null) expected default returnedCount 25, got ${nullLimitPayload?.returnedCount}`);
        }
        if (responses.get(15)?.error?.code !== -32602) {
          errors.push(`[${targetLabel}] tools/call with non-object arguments must return -32602`);
        }

        // Verify clean EOF draining when stdin closes
        closingExpected = true;
        child.stdin.end();
        return;
      }
    });

    child.on('exit', (code) => {
      if (!settled) {
        clearTimeout(timer);
        if (closingExpected && code === 0) {
          finish(null);
        } else if (closingExpected) {
          finish(`[${targetLabel}] MCP server exited with code ${code} on EOF. stderr: ${stderrBuf}`);
        } else {
          finish(`[${targetLabel}] MCP server exited prematurely with code ${code}. stderr: ${stderrBuf}`);
        }
      }
    });

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'dwg-package-validator', version: '1.0.0' }
        }
      }) + '\n'
    );
  });
}

function runMcpEofTrailingLineCheck(targetDir, targetLabel) {
  return new Promise((resolveDone) => {
    const tempCwd = fs.mkdtempSync(path.join(os.tmpdir(), `dwg-mcp-eof-${targetLabel}-`));
    const entry = path.join(targetDir, 'mcp', 'server.cjs');
    const child = spawn(process.execPath, [entry], {
      cwd: tempCwd,
      env: { ...process.env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });

    let stdoutBuf = '';
    let settled = false;
    const finish = (errMsg) => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch {}
      try { fs.rmSync(tempCwd, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 }); } catch {}
      if (errMsg) errors.push(errMsg);
      resolveDone();
    };

    const timer = setTimeout(() => {
      finish(`[${targetLabel}] EOF trailing-line test timed out`);
    }, 8000);

    child.stdout.on('data', (d) => { stdoutBuf += d.toString('utf8'); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        return finish(`[${targetLabel}] EOF trailing-line exit code ${code}`);
      }
      const lines = stdoutBuf.trim().split(/\r?\n/).filter(Boolean);
      if (lines.length !== 1) {
        return finish(`[${targetLabel}] Expected 1 JSON response (notification must be silent), got ${lines.length}`);
      }
      try {
        const msg = JSON.parse(lines[0]);
        if (msg.id !== 42 || !msg.result) {
          return finish(`[${targetLabel}] Unexpected EOF trailing response payload`);
        }
      } catch (e) {
        return finish(`[${targetLabel}] Invalid JSON in EOF trailing response: ${e.message}`);
      }
      finish(null);
    });

    // Write a notification with newline + a ping WITHOUT trailing newline, then immediately close stdin!
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'ping', params: {} }));
  });
}

function checkWebReleaseBoundary() {
  const { PRODUCTION_FILES } = require(path.join(ROOT, 'tools', 'build_release.js'));
  if (!Array.isArray(PRODUCTION_FILES) || PRODUCTION_FILES.length !== 26) {
    errors.push(`tools/build_release.js PRODUCTION_FILES must contain exactly 26 files (got ${PRODUCTION_FILES?.length})`);
    return;
  }
  for (const rel of PRODUCTION_FILES) {
    if (/^(plugins|scripts|tools|dist)\//.test(rel)) {
      errors.push(`tools/build_release.js must never package "${rel}" in web release ZIP`);
    }
  }
}

async function main() {
  // 1. Validate source plugin layout (plugins/docweb-glossary)
  const rootPlugin = readJson(path.join(PLUGIN_SRC, 'plugin.json'), 'plugins/docweb-glossary/plugin.json');
  if (rootPlugin) {
    if (rootPlugin.name !== 'docweb-glossary') errors.push('plugins/docweb-glossary/plugin.json name must be "docweb-glossary"');
    if (rootPlugin.version !== '1.0.0') errors.push(`plugin.json version mismatch (${rootPlugin.version} !== 1.0.0)`);
    const logoAbs = assertRelativeAsset(PLUGIN_SRC, rootPlugin.logo, 'plugins/docweb-glossary/plugin.json logo');
    checkLogoSvg(logoAbs, 'plugins/docweb-glossary/assets/logo.svg');
  }
  const rootServerKey = checkMcpConfig(PLUGIN_SRC, 'plugins/docweb-glossary');
  checkSkillsRulesAndAgent(PLUGIN_SRC, 'plugins/docweb-glossary', 'skills');
  const pluginSrcFiles = walkFiles(PLUGIN_SRC);
  checkMarkdownLinks(PLUGIN_SRC, 'plugins/docweb-glossary', pluginSrcFiles);
  checkPrivatePathLeaks(PLUGIN_SRC, 'plugins/docweb-glossary', pluginSrcFiles);

  if (!fs.existsSync(path.join(ROOT, 'ANTIGRAVITY_HANDOFF.md'))) {
    errors.push('[root] Missing ANTIGRAVITY_HANDOFF.md');
  } else {
    checkPrivatePathLeaks(ROOT, 'root', [path.join(ROOT, 'ANTIGRAVITY_HANDOFF.md')]);
  }

  checkWebReleaseBoundary();

  // 2. Validate built self-contained host targets
  const requiredTargets = ['antigravity', 'opencode', 'gemini-cli', 'vscode-codex'];
  for (const target of requiredTargets) {
    const dir = path.join(TARGETS_ROOT, target);
    if (!fs.existsSync(dir)) {
      errors.push(`Missing built target directory: dist/targets/${target} (run node scripts/build-host-packages.cjs)`);
      continue;
    }

    const files = walkFiles(dir);
    checkSkillsRulesAndAgent(dir, target, 'skills');
    checkMarkdownLinks(dir, target, files);
    checkPrivatePathLeaks(dir, target, files);

    for (const reqMcpFile of ['mcp/server.cjs', 'mcp/data/snapshot.json', 'mcp/runtime/semantic-engine.js', 'mcp/runtime/prompt-orientator.js']) {
      if (!fs.existsSync(path.join(dir, reqMcpFile))) {
        errors.push(`[${target}] Missing self-contained MCP file: ${reqMcpFile}`);
      }
    }

    if (target === 'antigravity') {
      const m = readJson(path.join(dir, 'plugin.json'), 'dist/targets/antigravity/plugin.json');
      if (m) {
        checkLogoSvg(assertRelativeAsset(dir, m.logo, 'dist/targets/antigravity/plugin.json logo'), 'antigravity logo');
      }
      const agyServerKey = checkMcpConfig(dir, 'antigravity') || rootServerKey || 'dwg';
      if (!fs.existsSync(path.join(dir, 'ANTIGRAVITY_HANDOFF.md'))) errors.push('[antigravity] Missing ANTIGRAVITY_HANDOFF.md');
      await runMcpStdioSmoke(dir, m?.name || 'docweb-glossary', agyServerKey, 'antigravity');
      await runMcpEofTrailingLineCheck(dir, 'antigravity');
    }

    if (target === 'opencode') {
      const oc = readJson(path.join(dir, 'opencode.json'), 'dist/targets/opencode/opencode.json');
      if (oc) {
        const dwgMcp = oc.mcp?.dwg;
        if (!dwgMcp || dwgMcp.type !== 'local' || !Array.isArray(dwgMcp.command) || !dwgMcp.command.includes('mcp/server.cjs')) {
          errors.push('[opencode] opencode.json must configure mcp.dwg with type "local" and mcp/server.cjs');
        }
      }
      for (const reqFile of ['AGENTS.md', '.opencode/agents/docweb-glossary.md', '.opencode/commands/dwg.md', '.agents/skills/docweb-glossary-companion/SKILL.md']) {
        if (!fs.existsSync(path.join(dir, reqFile))) errors.push(`[opencode] Missing ${reqFile}`);
      }
    }

    if (target === 'gemini-cli') {
      const ext = readJson(path.join(dir, 'gemini-extension.json'), 'dist/targets/gemini-cli/gemini-extension.json');
      if (ext) {
        if (ext.name !== 'docweb-glossary') errors.push('[gemini-cli] gemini-extension.json name mismatch');
        if (ext.contextFileName !== 'GEMINI.md') errors.push('[gemini-cli] contextFileName must be GEMINI.md');
        const args = ext.mcpServers?.dwg?.args || [];
        if (!args.includes('${extensionPath}/mcp/server.cjs')) {
          errors.push('[gemini-cli] gemini-extension.json mcpServers.dwg must reference ${extensionPath}/mcp/server.cjs');
        }
      }
      if (!fs.existsSync(path.join(dir, 'GEMINI.md'))) errors.push('[gemini-cli] Missing GEMINI.md');
      if (!fs.existsSync(path.join(dir, 'commands', 'dwg.toml'))) errors.push('[gemini-cli] Missing commands/dwg.toml');
    }

    if (target === 'vscode-codex') {
      const codex = readJson(path.join(dir, '.codex-plugin', 'plugin.json'), 'dist/targets/vscode-codex/.codex-plugin/plugin.json');
      if (codex) {
        assertRelativeAsset(dir, codex.skills, 'vscode-codex .codex-plugin/plugin.json skills');
        assertRelativeAsset(dir, codex.mcpServers, 'vscode-codex .codex-plugin/plugin.json mcpServers');
        assertRelativeAsset(dir, codex.interface?.logo, 'vscode-codex .codex-plugin/plugin.json logo');
        assertRelativeAsset(dir, codex.interface?.composerIcon, 'vscode-codex .codex-plugin/plugin.json composerIcon');
      }
      const codexMcp = readJson(path.join(dir, '.mcp.json'), 'dist/targets/vscode-codex/.mcp.json');
      if (codexMcp && !codexMcp.mcpServers?.dwg?.args?.includes('./mcp/server.cjs')) {
        errors.push('[vscode-codex] .mcp.json must configure mcpServers.dwg with ./mcp/server.cjs');
      }
      const vscodeMcp = readJson(path.join(dir, '.vscode', 'mcp.json'), 'dist/targets/vscode-codex/.vscode/mcp.json');
      if (vscodeMcp && !vscodeMcp.servers?.dwg?.args?.includes('${workspaceFolder}/mcp/server.cjs')) {
        errors.push('[vscode-codex] .vscode/mcp.json must configure servers.dwg with ${workspaceFolder}/mcp/server.cjs');
      }
      for (const reqFile of ['AGENTS.md', '.github/copilot-instructions.md', '.agents/skills/docweb-glossary-companion/SKILL.md', '.github/skills/docweb-glossary-companion/SKILL.md']) {
        if (!fs.existsSync(path.join(dir, reqFile))) errors.push(`[vscode-codex] Missing ${reqFile}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error(`[FAIL] docweb-glossary companion validation FAILED (${errors.length} error(s)):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log(`[PASS] docweb-glossary companion validation SUCCEEDED across plugins/docweb-glossary + ${requiredTargets.length} self-contained targets (antigravity, opencode, gemini-cli, vscode-codex).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
