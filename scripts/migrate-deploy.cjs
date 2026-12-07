#!/usr/bin/env node
// Runs `prisma migrate deploy` over a direct (non-pooled) connection.
//
// Migrations need a stable session (Prisma takes an advisory lock). Through a pooler in
// transaction mode they can fail with lock or prepared-statement errors. Order of preference:
//   1. DIRECT_URL, when set.
//   2. DATABASE_URL with a Neon pooler host (`<endpoint>-pooler.<region>...neon.tech`) turned into
//      Neon's direct host by dropping `-pooler` (Neon's documented direct endpoint).
//   3. DATABASE_URL unchanged.
// Only the host is printed, never the user, password or query string.
'use strict';

/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- CommonJS Node CLI script. */

const { spawnSync } = require('node:child_process');

function migrationUrl(env) {
  if (env.DIRECT_URL) return { url: env.DIRECT_URL, source: 'DIRECT_URL' };
  const raw = env.DATABASE_URL;
  if (!raw) return { url: undefined, source: 'none' };
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { url: raw, source: 'DATABASE_URL' };
  }
  const host = parsed.hostname;
  if (/\.neon\.tech$/i.test(host) && /^[^.]+-pooler\./i.test(host)) {
    parsed.hostname = host.replace(/^([^.]+)-pooler\./i, '$1.');
    return { url: parsed.toString(), source: 'DATABASE_URL (Neon direct host)' };
  }
  return { url: raw, source: 'DATABASE_URL' };
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unparseable';
  }
}

if (require.main === module) {
  const { url, source } = migrationUrl(process.env);
  if (!url) {
    console.error('migrate-deploy: DATABASE_URL is not set');
    process.exit(1);
  }
  console.log(`migrate-deploy: using ${source} at host ${hostOf(url)}`);
  const result = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
  process.exit(result.status === null ? 1 : result.status);
}

module.exports = { migrationUrl };
