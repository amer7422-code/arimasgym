#!/usr/bin/env node
'use strict';

// Verifies that the checked-in OpenAPI path/method/auth metadata matches the
// actual NestJS controller decorators. TypeScript is already a project dependency.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const specPath = path.join(root, 'docs', 'openapi.json');
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const actual = new Map();

function decoratorsOf(node) {
  return ts.canHaveDecorators(node) ? (ts.getDecorators(node) || []) : [];
}
function callDecorator(node) {
  if (!ts.isCallExpression(node.expression)) return null;
  const expression = node.expression.expression;
  const name = ts.isIdentifier(expression) ? expression.text :
    ts.isPropertyAccessExpression(expression) ? expression.name.text : null;
  return name ? { name, args: node.expression.arguments } : null;
}
function stringValues(arg) {
  if (!arg) return [''];
  if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) return [arg.text];
  if (ts.isArrayLiteralExpression(arg)) {
    return arg.elements.filter(ts.isStringLiteralLike).map((item) => item.text);
  }
  return [];
}
function normalize(prefix, suffix) {
  const joined = [prefix, suffix].filter(Boolean).join('/');
  return '/' + joined.split('/').filter(Boolean).join('/');
}
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith('.controller.ts')) inspect(full);
  }
}
function inspect(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement)) continue;
    const classDecs = decoratorsOf(statement).map(callDecorator).filter(Boolean);
    const controller = classDecs.find((d) => d.name === 'Controller');
    if (!controller) continue;
    const prefix = stringValues(controller.args[0])[0] || '';
    const classPublic = classDecs.some((d) => d.name === 'Public');
    const classMember = classDecs.some((d) => d.name === 'MemberRoute');
    const classPermission = classDecs.find((d) => d.name === 'RequirePermission');
    for (const member of statement.members) {
      if (!ts.isMethodDeclaration(member) || !member.name) continue;
      const decs = decoratorsOf(member).map(callDecorator).filter(Boolean);
      const route = decs.find((d) => ['Get', 'Post', 'Put', 'Patch', 'Delete', 'Options', 'Head'].includes(d.name));
      if (!route) continue;
      const method = route.name.toLowerCase();
      const paths = stringValues(route.args[0]);
      const publicRoute = classPublic || decs.some((d) => d.name === 'Public');
      const memberRoute = !publicRoute && (classMember || decs.some((d) => d.name === 'MemberRoute'));
      const mode = publicRoute ? 'public' : memberRoute ? 'member' : 'staff';
      const permission = decs.find((d) => d.name === 'RequirePermission') || classPermission;
      const permissions = permission ? permission.args.filter(ts.isStringLiteralLike).map((x) => x.text) : [];
      for (const suffix of paths) {
        const routePath = normalize(prefix, suffix);
        const key = method + ' ' + routePath;
        if (actual.has(key)) throw new Error('Duplicate controller route: ' + key);
        actual.set(key, { mode, permissions, file: path.relative(root, file) });
      }
    }
  }
}
walk(path.join(root, 'src'));

const documented = new Map();
for (const [routePath, pathItem] of Object.entries(spec.paths || {})) {
  for (const [method, operation] of Object.entries(pathItem)) {
    if (!['get', 'post', 'put', 'patch', 'delete', 'options', 'head'].includes(method)) continue;
    documented.set(method + ' ' + routePath, operation);
  }
}
const errors = [];
for (const [key, route] of actual) {
  const operation = documented.get(key);
  if (!operation) { errors.push('Missing OpenAPI operation: ' + key + ' (' + route.file + ')'); continue; }
  if (operation['x-auth-mode'] !== route.mode) errors.push(key + ': x-auth-mode expected ' + route.mode);
  const expected = [...route.permissions].sort();
  const got = [...(operation['x-required-permissions'] || [])].sort();
  if (JSON.stringify(expected) !== JSON.stringify(got)) errors.push(key + ': required permissions expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(got));
}
for (const key of documented.keys()) {
  if (!actual.has(key)) errors.push('OpenAPI operation has no controller route: ' + key);
}
if (errors.length) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('OpenAPI route/auth drift check passed: ' + actual.size + ' controller operations matched.\n');
