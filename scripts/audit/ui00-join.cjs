#!/usr/bin/env node
'use strict';
/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- CommonJS Node CLI script. */
// Usage, from the repository root: node scripts/audit/<script> [git-ref]   (default origin/main)
// Writes into the OS temp directory (ui00.json, ui00-tree.md, ui00-elements.md).
const TMP = require('path').join(require('os').tmpdir(), '/');
const REPO = require('path').resolve(__dirname, '..', '..');
// UI-00: join console calls -> routes -> services -> models, find gaps both ways, and print a markdown report.
const { execFileSync } = require('child_process');
const fs = require('fs');
const d = JSON.parse(fs.readFileSync(TMP + 'ui00.json', 'utf8'));
const spec = JSON.parse(execFileSync('git', ['show', `${d.ref}:docs/openapi.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 }));

// Every documented operation (authoritative list, checked by api:verify in CI).
const ops = [];
for (const [p, item] of Object.entries(spec.paths)) for (const [m, op] of Object.entries(item)) {
  if (!['get', 'post', 'put', 'patch', 'delete'].includes(m)) continue;
  ops.push({ method: m.toUpperCase(), path: p, auth: op['x-auth-mode'], perms: (op['x-required-permissions'] || []).join(', ') || '—', summary: op.summary });
}
const norm = (p) => p.replace(/:(\w+)/g, '{$1}').replace(/\{[^}]+\}/g, '{}').replace(/\/$/, '');
const routeFor = (method, path) => d.routes.find((r) => r.method === method && norm(r.path) === norm(path));

// Console call path -> template: ${x} -> {}, strip query string.
const callKey = (c) => `${c.method} ${norm(c.path.split('?')[0].replace(/\$\{[^}]+\}/g, '{}'))}`;
const opKey = (o) => `${o.method} ${norm(o.path)}`;
const used = new Map();
for (const c of d.calls) {
  const k = callKey(c);
  if (!used.has(k)) used.set(k, new Set());
  used.get(k).add(c.fn);
}

const rows = ops.map((o) => {
  const r = routeFor(o.method, o.path);
  const svc = r && r.service ? r.service : null;
  const svcClass = svc ? Object.keys(d.models).find((k) => k.endsWith('.' + svc.split('.')[1]) && k.toLowerCase().includes(svc.split('.')[0].toLowerCase().replace(/s$/, ''))) : null;
  const touched = svcClass ? d.models[svcClass].touched : [];
  const screens = used.get(opKey(o));
  return { ...o, controller: r ? r.controller : '?', service: svcClass || svc || '?', tables: [...new Set(touched.map((t) => t.split('.')[0]))].join(', ') || '—', screens: screens ? [...screens].join(', ') : '' };
});

const staffOps = rows.filter((r) => r.auth !== 'member');
const unusedByConsole = staffOps.filter((r) => !r.screens && r.auth === 'staff');
const consoleNoRoute = [...used.keys()].filter((k) => !ops.some((o) => opKey(o) === k) && !k.includes('$'));

let out = '';
out += `Baseline: \`${d.ref} @ ${d.sha}\` · ${ops.length} API operations (OpenAPI, CI-verified) · ${d.calls.length} API calls in the console · ${d.tabs.length} console tabs\n\n`;
out += '### A. Console tabs (current navigation)\n\n| Tab | Label | Permission to see it | Render function |\n|---|---|---|---|\n';
for (const t of d.tabs) out += `| ${t.id} | ${t.label} | \`${t.perm}\` | \`${t.render}\` |\n`;
out += '\n### B. Operation tree: route → controller → service → tables → console screen\n\n| Method | Route | Audience | Permission | Controller | Service | Tables touched | Used by console function |\n|---|---|---|---|---|---|---|---|\n';
for (const r of rows.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method))) {
  out += `| ${r.method} | \`${r.path}\` | ${r.auth} | ${r.perms} | ${r.controller.replace(/Controller\./, '.')} | ${r.service.split('.').pop()} | ${r.tables} | ${r.screens || (r.auth === 'staff' ? '**not in console**' : '—')} |\n`;
}
out += `\n### C. Staff API operations with no console screen (${unusedByConsole.length})\n\n`;
for (const r of unusedByConsole) out += `- \`${r.method} ${r.path}\` — ${r.summary}\n`;
out += `\n### D. Console calls with no documented route (${consoleNoRoute.length})\n\n`;
out += consoleNoRoute.length ? consoleNoRoute.map((k) => `- \`${k}\``).join('\n') + '\n' : '- none\n';
fs.writeFileSync(TMP + 'ui00-tree.md', out);
console.log(out.split('\n').filter((l) => /^###|^- /.test(l)).join('\n'));
