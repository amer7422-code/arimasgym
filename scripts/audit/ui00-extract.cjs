#!/usr/bin/env node
'use strict';
/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- CommonJS Node CLI script. */
// Usage, from the repository root: node scripts/audit/<script> [git-ref]   (default origin/main)
// Writes into the OS temp directory (ui00.json, ui00-tree.md, ui00-elements.md).
const TMP = require('path').join(require('os').tmpdir(), '/');
const REPO = require('path').resolve(__dirname, '..', '..');
// UI-00: extract the current system tree from the code at a git ref (read-only).
// Console screen/function -> api() call -> route -> controller method -> service method -> Prisma models.
const { execFileSync } = require('child_process');
const fs = require('fs');
const ref = process.argv[2] || 'origin/main';
const git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 });
const show = (p) => git('show', `${ref}:${p}`);
const files = git('ls-tree', '-r', '--name-only', ref, 'src').split('\n').filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'));

// 1. Console: which function (screen) each api() call is in.
const app = show('admin/app.js').split('\n');
let fn = 'top';
const calls = [];
app.forEach((line, i) => {
  const f = /^\s{2}(?:async\s+)?function\s+(\w+)/.exec(line) || /^\s{2}const\s+(\w+)\s*=\s*(?:async\s*)?\(/.exec(line);
  if (f) fn = f[1];
  const re = /api\('(GET|POST|PATCH|PUT|DELETE)',\s*[`']([^`']+)[`']/g;
  let m;
  while ((m = re.exec(line))) calls.push({ fn, method: m[1], path: m[2], line: i + 1 });
  // Helper act('label', `/path`, body) posts to a path.
  const re3 = /act\('[^']*',\s*`([^`]+)`/g;
  while ((m = re3.exec(line))) calls.push({ fn, method: 'POST', path: m[1], line: i + 1 });
  // A path that picks between two actions at run time: /staff/${id}/${cond ? 'disable' : 'enable'}
  const re4 = /api\('(POST)',\s*`([^`$]*)\$\{(\w+)\.\w+\}\/\$\{[^?]+\?\s*'(\w+)'\s*:\s*'(\w+)'\}`/g;
  while ((m = re4.exec(line))) for (const a of [m[4], m[5]]) calls.push({ fn, method: 'POST', path: `${m[2]}\${id}/${a}`, line: i + 1 });
  const re2 = /fetch\('([^']+)'/g;
  while ((m = re2.exec(line))) calls.push({ fn, method: /logout/.test(m[1]) ? 'POST' : (/refresh/.test(m[1]) ? 'POST' : 'GET'), path: m[1], line: i + 1 });
});
const tabs = [...show('admin/app.js').matchAll(/\{ id: '(\w+)', label: '([^']+)', perm: '([^']+)', render: (\w+) \}/g)].map((m) => ({ id: m[1], label: m[2], perm: m[3], render: m[4] }));

// 2. Controllers: route -> handler -> service call.
const routes = [];
for (const f of files.filter((x) => x.endsWith('.controller.ts'))) {
  const src = show(f);
  for (const cls of src.split(/(?=@Controller\()/).slice(1)) {
    const prefix = (/@Controller\('([^']*)'\)/.exec(cls) || [])[1] || '';
    const name = (/export class (\w+)/.exec(cls) || [])[1];
    const re = /@(Get|Post|Patch|Put|Delete)\((?:'([^']*)')?\)[\s\S]*?\n\s+(?:async\s+)?(\w+)\(([\s\S]*?)\{([\s\S]*?)\n {2}\}/g;
    let m;
    while ((m = re.exec(cls))) {
      const svc = /this\.(\w+)\.(\w+)\(/.exec(m[5]);
      routes.push({ method: m[1].toUpperCase(), path: '/' + [prefix, m[2]].filter(Boolean).join('/'), controller: `${name}.${m[3]}`, service: svc ? `${svc[1]}.${svc[2]}` : null, file: f });
    }
  }
}

// 3. Services: method -> Prisma models touched (tx.model / this.prisma.model / db.model).
const models = {};
for (const f of files.filter((x) => /service\.ts$/.test(x))) {
  const src = show(f);
  const cls = (/export class (\w+)/.exec(src) || [])[1];
  const parts = src.split(/\n {2}(?:async\s+|private\s+async\s+|private\s+)?(?=\w+\([^)]*\)[^\n]*\{\n)/);
  for (const p of parts) {
    const name = (/^(\w+)\(/.exec(p) || [])[1];
    if (!name) continue;
    const touched = new Set([...p.matchAll(/(?:tx|this\.prisma|db|prisma)\.(\w+)\.(find\w*|create\w*|update\w*|upsert|delete\w*|count|aggregate|groupBy)/g)].map((x) => `${x[1]}.${x[2].replace(/Unique|First|Many|OrThrow/g, '')}`));
    models[`${cls}.${name}`] = { file: f, touched: [...touched].sort() };
  }
}

fs.writeFileSync(TMP + 'ui00.json', JSON.stringify({ ref, sha: git('rev-parse', '--short', ref).trim(), tabs, calls, routes, models }, null, 1));
console.log(`tabs ${tabs.length}, console api calls ${calls.length}, routes ${routes.length}, service methods ${Object.keys(models).length}`);
