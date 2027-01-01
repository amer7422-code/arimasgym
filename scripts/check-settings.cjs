#!/usr/bin/env node
// Checks the server's settings before `prisma migrate deploy` runs.
//
// The server checks the same settings when it starts, but that is after the migrations. With a wrong setting a deploy
// could then change the database and stop, while the release before it no longer starts on the changed database
// (permission_catalog has to match the code). That took the site down on 2027-01-01. Checked first, a wrong setting
// stops the deploy with the database untouched and the running release still up.
// It uses the built server's own rules and prints only what is wrong, never a value.
'use strict';

/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- CommonJS Node CLI script. */

function settingErrors(env, parseEnv) {
  const parsed = parseEnv(env);
  return parsed.ok ? [] : parsed.errors;
}

if (require.main === module) {
  const { parseEnv } = require('../dist/config/env.js');
  const errors = settingErrors(process.env, parseEnv);
  for (const error of errors) console.error(`check-settings: ${error}`);
  if (errors.length > 0) {
    console.error('check-settings: stopped before any database change');
    process.exit(1);
  }
  console.log('check-settings: ok');
}

module.exports = { settingErrors };
