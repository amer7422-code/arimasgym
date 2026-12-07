#!/usr/bin/env node
'use strict';
/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- CommonJS Node CLI script. */
// Usage, from the repository root: node scripts/audit/<script> [git-ref]   (default origin/main)
// Writes into the OS temp directory (ui00.json, ui00-tree.md, ui00-elements.md).
const TMP = require('path').join(require('os').tmpdir(), '/');
const REPO = require('path').resolve(__dirname, '..', '..');
// UI-00: count interactive elements per console function (screen), from the code at a ref.
const { execFileSync } = require('child_process');
const src = execFileSync('git', ['show', `${process.argv[2] || 'origin/main'}:admin/app.js`], { cwd: REPO, encoding: 'utf8' }).split('\n');
const stats = {};
let fn = 'top';
for (const line of src) {
  const f = /^\s{2}(?:async\s+)?function\s+(\w+)/.exec(line);
  if (f) fn = f[1];
  const s = (stats[fn] ||= { lines: 0, buttons: 0, forms: 0, inputs: 0, selects: 0, tables: 0, confirms: 0 });
  s.lines += 1;
  s.buttons += (line.match(/h\('button'/g) || []).length;
  s.forms += (line.match(/h\('form'/g) || []).length;
  s.inputs += (line.match(/h\('input'|h\('textarea'/g) || []).length;
  s.selects += (line.match(/h\('select'/g) || []).length;
  s.tables += (line.match(/h\('table'/g) || []).length;
  s.confirms += (line.match(/confirm\(/g) || []).length;
}
let out = '| Console function | Lines | Buttons | Forms | Inputs | Selects | Tables | Confirmations |\n|---|---|---|---|---|---|---|---|\n';
const tot = { lines: 0, buttons: 0, forms: 0, inputs: 0, selects: 0, tables: 0, confirms: 0 };
for (const [k, v] of Object.entries(stats).filter(([, v]) => v.buttons + v.forms + v.tables > 0).sort((a, b) => b[1].lines - a[1].lines)) {
  out += `| \`${k}\` | ${v.lines} | ${v.buttons} | ${v.forms} | ${v.inputs} | ${v.selects} | ${v.tables} | ${v.confirms} |\n`;
  for (const t of Object.keys(tot)) tot[t] += v[t];
}
out += `| **Total** | ${tot.lines} | ${tot.buttons} | ${tot.forms} | ${tot.inputs} | ${tot.selects} | ${tot.tables} | ${tot.confirms} |\n`;
require('fs').writeFileSync(TMP + 'ui00-elements.md', out);
console.log(out);
