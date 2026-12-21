#!/usr/bin/env node
'use strict';

/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- CommonJS Node CLI script. */

// Verifies the checked-in OpenAPI inventory against NestJS controller metadata.
// Uses TypeScript already present in the project's devDependencies.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const spec = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'openapi.json'), 'utf8'));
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
  if (ts.isArrayLiteralExpression(arg)) return arg.elements.filter(ts.isStringLiteralLike).map((item) => item.text);
  return [];
}
function normalize(prefix, suffix) {
  return '/' + [prefix, suffix].filter(Boolean).join('/').split('/').filter(Boolean).join('/').replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}
function httpCode(decs, method) {
  const explicit = decs.find((d) => d.name === 'HttpCode');
  if (!explicit) return method === 'post' ? 201 : 200;
  const arg = explicit.args[0];
  if (arg && ts.isNumericLiteral(arg)) return Number(arg.text);
  if (arg && ts.isPropertyAccessExpression(arg)) {
    return ({ OK: 200, CREATED: 201, ACCEPTED: 202, NO_CONTENT: 204 })[arg.name.text] ?? null;
  }
  return null;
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
      if (!ts.isMethodDeclaration(member)) continue;
      const decs = decoratorsOf(member).map(callDecorator).filter(Boolean);
      const route = decs.find((d) => ['Get', 'Post', 'Put', 'Patch', 'Delete', 'Options', 'Head'].includes(d.name));
      if (!route) continue;
      const method = route.name.toLowerCase();
      const publicRoute = classPublic || decs.some((d) => d.name === 'Public');
      const memberRoute = !publicRoute && (classMember || decs.some((d) => d.name === 'MemberRoute'));
      const mode = publicRoute ? 'public' : memberRoute ? 'member' : 'staff';
      const permission = decs.find((d) => d.name === 'RequirePermission') || classPermission;
      const permissions = permission ? permission.args.filter(ts.isStringLiteralLike).map((x) => x.text) : [];
      const bodyParam = member.parameters.find((parameter) =>
        decoratorsOf(parameter).some((decorator) => {
          const d = callDecorator(decorator);
          return d?.name === 'Body';
        }),
      );
      const bodyDto = bodyParam && bodyParam.type && ts.isTypeReferenceNode(bodyParam.type) && ts.isIdentifier(bodyParam.type.typeName)
        ? bodyParam.type.typeName.text : null;
      const idempotent = decs.some((d) => d.name === 'Idempotent');
      const successStatus = httpCode(decs, method);
      for (const suffix of stringValues(route.args[0])) {
        const routePath = normalize(prefix, suffix);
        const key = method + ' ' + routePath;
        if (actual.has(key)) throw new Error('Duplicate controller route: ' + key);
        actual.set(key, { mode, permissions, bodyDto, idempotent, successStatus, file: path.relative(root, file) });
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
  const actualSecurity = operation.security || [];
  if (route.mode === 'member' && key.slice(key.indexOf(' ') + 1).startsWith('/member/notifications') && JSON.stringify(actualSecurity) !== JSON.stringify([{ MemberBearer: [] }])) {
    errors.push(key + ': member routes must require MemberBearer, got ' + JSON.stringify(actualSecurity));
  }
  const expected = [...route.permissions].sort();
  const got = [...(operation['x-required-permissions'] || [])].sort();
  if (JSON.stringify(expected) !== JSON.stringify(got)) errors.push(key + ': required permissions expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(got));
  const documentedDto = operation.requestBody?.content?.['application/json']?.schema?.$ref?.split('/').pop() || null;
  if (route.bodyDto !== documentedDto) errors.push(key + ': request DTO expected ' + (route.bodyDto || 'none') + ', got ' + (documentedDto || 'none'));
  if (route.idempotent !== (operation['x-idempotency'] === 'required')) errors.push(key + ': Idempotent decorator metadata does not match OpenAPI');
  if (route.successStatus === null || !operation.responses[String(route.successStatus)]) {
    errors.push(key + ': expected success status ' + route.successStatus + ' is missing from OpenAPI');
  }
}
for (const key of documented.keys()) {
  if (!actual.has(key)) errors.push('OpenAPI operation has no controller route: ' + key);
}

const paginatedRoutes = [
  'get /members',
  'get /leads',
  'get /payments',
  'get /invoices',
  'get /cash-sessions',
  'get /check-ins',
  'get /audit-logs',
  'get /subscriptions',
];
for (const key of paginatedRoutes) {
  const operation = documented.get(key);
  if (!operation) { errors.push('Missing paginated OpenAPI route: ' + key); continue; }
  for (const name of ['page', 'pageSize']) {
    if (!(operation.parameters || []).some((parameter) => parameter.in === 'query' && parameter.name === name)) {
      errors.push(key + ': missing pagination query parameter ' + name);
    }
  }
  const success = Object.keys(operation.responses || {}).find((status) => ['200', '201', '202', '204'].includes(status));
  const expectedPageSchemas = {
    'get /members': 'MemberPageResponse',
    'get /payments': 'PaymentPageResponse',
    'get /invoices': 'InvoicePageResponse',
    'get /cash-sessions': 'CashSessionPageResponse',
    'get /leads': 'LeadPageResponse',
    'get /check-ins': 'CheckInPageResponse',
    'get /audit-logs': 'AuditLogPageResponse',
    'get /subscriptions': 'SubscriptionRegisterResponse',
  };
  const expectedPageSchema = expectedPageSchemas[key] || 'PageResult';
  if (operation.responses?.[success]?.content?.['application/json']?.schema?.$ref !== '#/components/schemas/' + expectedPageSchema) {
    errors.push(key + ': success response must reference ' + expectedPageSchema);
  }
}
const typedMemberResponses = [
  ['get', '/members', 'MemberPageResponse'],
  ['post', '/members', 'MemberListItem'],
  ['get', '/members/{id}', 'MemberDetailResponse'],
  ['patch', '/members/{id}', 'MemberDetailResponse'],
  ['post', '/members/{id}/transfer', 'MemberDetailResponse'],
];
for (const [method, routePath, schemaName] of typedMemberResponses) {
  const operation = spec.paths?.[routePath]?.[method];
  const status = method === 'post' && routePath === '/members' || method === 'post' && routePath.endsWith('/transfer') ? '201' : '200';
  const responseSchema = operation?.responses?.[status]?.content?.['application/json']?.schema;
  if (responseSchema?.$ref !== '#/components/schemas/' + schemaName) {
    errors.push(method.toUpperCase() + ' ' + routePath + ': success response must reference ' + schemaName);
  }
  if (!spec.components?.schemas?.[schemaName]) errors.push(schemaName + ': response schema is missing');
}
const memberStatementSchema = spec.paths?.['/members/{id}/statement']?.get?.responses?.['200']?.content?.['application/json']?.schema;
if (memberStatementSchema?.type !== 'array' || memberStatementSchema?.items?.$ref !== '#/components/schemas/MemberStatementLine') {
  errors.push('GET /members/{id}/statement: success response must be an array of MemberStatementLine');
}
const typedAuditImportResponses = [
 ['get','/audit-logs','200','AuditLogPageResponse'],
 ['post','/imports/members','200','ImportMembersResponse'],
 ['get','/outbox/dead-letters','200','DeadLetterListResponse'],
 ['post','/outbox/dead-letters/{eventId}/replay','200','ReplayDeadLetterResponse'],
 ['get','/outbox/workers','200','WorkerHeartbeatListResponse'],
];
for(const [method,routePath,status,schemaName] of typedAuditImportResponses){
 const responseSchema=spec.paths?.[routePath]?.[method]?.responses?.[status]?.content?.['application/json']?.schema;
 if(responseSchema?.$ref!=='#/components/schemas/'+schemaName)errors.push(method.toUpperCase()+' '+routePath+': success response must reference '+schemaName);
 if(!spec.components?.schemas?.[schemaName])errors.push(schemaName+': response schema is missing');
}
const typedAuthMemberHealthResponses = [
 ['get','/health','200','HealthLiveResponse'],['get','/health/live','200','HealthLiveResponse'],['get','/health/ready','200','HealthReadyResponse'],
 ['post','/auth/staff/login','200','TokenPair'],['post','/auth/refresh','200','TokenPair'],['get','/auth/me','200','MeResponse'],
 ['post','/member/auth/otp/request','202','MemberOtpRequestResponse'],['post','/member/auth/otp/verify','200','TokenPair'],['post','/member/auth/refresh','200','TokenPair'],
 ['get','/member/me','200','MemberAppProfileResponse'],['get','/member/me/qr','200','MemberQrResponse'],['get','/member/me/visits','200','array:MemberVisitResponse'],
];
for(const [method,routePath,status,expected] of typedAuthMemberHealthResponses){
 const schema=spec.paths?.[routePath]?.[method]?.responses?.[status]?.content?.['application/json']?.schema;
 const array=expected.startsWith('array:');const schemaName=array?expected.slice(6):expected;
 const matches=array?schema?.type==='array'&&schema?.items?.$ref==='#/components/schemas/'+schemaName:schema?.$ref==='#/components/schemas/'+schemaName;
 if(!matches)errors.push(method.toUpperCase()+' '+routePath+': success response must match '+expected);
 if(!spec.components?.schemas?.[schemaName])errors.push(schemaName+': response schema is missing');
}
const typedOrganizationResponses = [
 ['get','/branches','200','array','BranchResponse'],['post','/branches','201','ref','BranchResponse'],
 ['patch','/branches/{id}','200','ref','BranchResponse'],['get','/staff','200','array','StaffResponse'],
 ['post','/staff','201','ref','StaffResponse'],['patch','/staff/me','200','ref','StaffResponse'],['patch','/staff/{userId}','200','ref','StaffResponse'],
 ['post','/staff/{userId}/password','200','ref','ResetStaffPasswordResponse'],
 ['put','/staff/{userId}/assignments','200','ref','StaffResponse'],
 ['post','/staff/{userId}/disable','200','ref','StaffResponse'],['post','/staff/{userId}/enable','200','ref','StaffResponse'],
];
for(const [method,routePath,status,shape,schemaName] of typedOrganizationResponses){
 const responseSchema=spec.paths?.[routePath]?.[method]?.responses?.[status]?.content?.['application/json']?.schema;
 const matches=shape==='array'?responseSchema?.type==='array'&&responseSchema?.items?.$ref==='#/components/schemas/'+schemaName:responseSchema?.$ref==='#/components/schemas/'+schemaName;
 if(!matches)errors.push(method.toUpperCase()+' '+routePath+': success response must match '+schemaName);
 if(!spec.components?.schemas?.[schemaName])errors.push(schemaName+': response schema is missing');
}
const typedLeadAttendanceResponses = [
 ['get','/leads','200','LeadPageResponse'],['post','/leads','201','LeadResponse'],
 ['patch','/leads/{id}','200','LeadResponse'],['post','/leads/{id}/follow-ups','201','LeadWithFollowUpsResponse'],
 ['post','/leads/{id}/convert','201','MemberListItem'],['post','/check-ins','201','CheckInResponse'],
 ['get','/check-ins','200','CheckInPageResponse'],
];
for (const [method, routePath, status, schemaName] of typedLeadAttendanceResponses) {
 const responseSchema=spec.paths?.[routePath]?.[method]?.responses?.[status]?.content?.['application/json']?.schema;
 if(responseSchema?.$ref !== '#/components/schemas/'+schemaName) errors.push(method.toUpperCase()+' '+routePath+': success response must reference '+schemaName);
 if(!spec.components?.schemas?.[schemaName]) errors.push(schemaName+': response schema is missing');
}
const typedSubscriptionResponses = [
  ['get', '/plans', '200', 'array', 'PlanResponse'],
  ['post', '/plans', '201', 'ref', 'PlanResponse'],
  ['patch', '/plans/{id}', '200', 'ref', 'PlanResponse'],
  ['get', '/subscriptions', '200', 'ref', 'SubscriptionRegisterResponse'],
  ['post', '/subscriptions', '201', 'ref', 'SubscriptionSaleResponse'],
  ['get', '/subscriptions/{id}', '200', 'ref', 'SubscriptionResponse'],
  ['post', '/subscriptions/{id}/freeze', '200', 'ref', 'SubscriptionResponse'],
  ['post', '/subscriptions/{id}/unfreeze', '200', 'ref', 'SubscriptionResponse'],
  ['post', '/subscriptions/{id}/cancel', '200', 'ref', 'SubscriptionCancelResponse'],
];
for (const [method, routePath, status, shape, schemaName] of typedSubscriptionResponses) {
  const responseSchema = spec.paths?.[routePath]?.[method]?.responses?.[status]?.content?.['application/json']?.schema;
  const matches = shape === 'array'
    ? responseSchema?.type === 'array' && responseSchema?.items?.$ref === '#/components/schemas/' + schemaName
    : responseSchema?.$ref === '#/components/schemas/' + schemaName;
  if (!matches) errors.push(method.toUpperCase() + ' ' + routePath + ': success response must match ' + schemaName);
  if (!spec.components?.schemas?.[schemaName]) errors.push(schemaName + ': response schema is missing');
}
const typedMembershipPolicyResponses = [
  ['get', '/membership-policies', 'MembershipPolicyPageResponse', '200'],
  ['post', '/membership-policies', 'MembershipPolicyResponse', '201'],
  ['get', '/membership-policies/{id}', 'MembershipPolicyResponse', '200'],
  ['get', '/membership-policies/{id}/versions', 'MembershipPolicyVersionResponse[]', '200'],
  ['post', '/membership-policies/{id}/versions', 'MembershipPolicyResponse', '201'],
];
for (const [method, routePath, schemaName, status] of typedMembershipPolicyResponses) {
  const responseSchema = spec.paths?.[routePath]?.[method]?.responses?.[status]?.content?.['application/json']?.schema;
  const arrayResponse = schemaName.endsWith('[]');
  const baseName = arrayResponse ? schemaName.slice(0, -2) : schemaName;
  const matches = arrayResponse
    ? responseSchema?.type === 'array' && responseSchema?.items?.$ref === '#/components/schemas/' + baseName
    : responseSchema?.$ref === '#/components/schemas/' + baseName;
  if (!matches) errors.push(method.toUpperCase() + ' ' + routePath + ': success response must reference ' + schemaName);
  if (!spec.components?.schemas?.[baseName]) errors.push(baseName + ': response schema is missing');
}
const typedFinanceResponses = [
  ['get', '/finance/periods', 'FinancialPeriodResponse[]', '200'],
  ['post', '/finance/periods', 'FinancialPeriodResponse', '201'],
  ['get', '/finance/periods/settings/{branchId}', 'FinancialPeriodSettingsResponse', '200'],
  ['put', '/finance/periods/settings/{branchId}', 'FinancialPeriodSettingsResponse', '200'],
  ['post', '/finance/periods/{id}/review', 'FinancialPeriodResponse', '201'],
  ['post', '/finance/periods/{id}/close', 'FinancialPeriodResponse', '201'],
  ['post', '/finance/periods/{id}/reopen', 'FinancialPeriodResponse', '201'],
  ['get', '/cash-sessions', 'CashSessionPageResponse', '200'],
  ['post', '/cash-sessions/open', 'CashSessionResponse', '201'],
  ['post', '/cash-sessions/{id}/close', 'CashSessionResponse', '200'],
  ['get', '/payments', 'PaymentPageResponse', '200'],
  ['post', '/payments', 'PaymentCollectionResponse', '201'],
  ['get', '/payments/{id}', 'PaymentDetailResponse', '200'],
  ['post', '/payments/{id}/allocations', 'PaymentAllocationResult', '200'],
  ['post', '/payments/{id}/refund', 'PaymentRefundResponse', '201'],
  ['post', '/payment-allocations/{id}/reverse', 'PaymentAllocationReversalResponse', '200'],
  ['get', '/invoices', 'InvoicePageResponse', '200'],
  ['get', '/invoices/{id}', 'InvoiceDetailResponse', '200'],
];
for (const [method, routePath, schemaName, status] of typedFinanceResponses) {
  const responseSchema = spec.paths?.[routePath]?.[method]?.responses?.[status]?.content?.['application/json']?.schema;
  const arrayResponse = schemaName.endsWith('[]');
  const baseName = arrayResponse ? schemaName.slice(0, -2) : schemaName;
  const matches = arrayResponse
    ? responseSchema?.type === 'array' && responseSchema?.items?.$ref === '#/components/schemas/' + baseName
    : responseSchema?.$ref === '#/components/schemas/' + baseName;
  if (!matches) errors.push(method.toUpperCase() + ' ' + routePath + ': success response must match ' + schemaName);
  if (!spec.components?.schemas?.[baseName]) errors.push(baseName + ': response schema is missing');
}
const typedReportResponses = {
  '/reports/expiring': 'ExpiringSubscriptionReportRow',
  '/reports/debtors': 'DebtorReportRow',
  '/reports/trial-balance': 'TrialBalanceReportRow',
};
for (const [routePath, schemaName] of Object.entries(typedReportResponses)) {
  const responseSchema = spec.paths?.[routePath]?.get?.responses?.['200']?.content?.['application/json']?.schema;
  if (responseSchema?.type !== 'array' || responseSchema?.items?.$ref !== '#/components/schemas/' + schemaName) {
    errors.push('GET ' + routePath + ': success response must be an array of ' + schemaName);
  }
  if (!spec.components?.schemas?.[schemaName]) errors.push(schemaName + ': response schema is missing');
}
const reportSummaryRef = spec.paths?.['/reports/summary']?.get?.responses?.['200']?.content?.['application/json']?.schema?.$ref;
if (reportSummaryRef !== '#/components/schemas/ReportSummaryResponse') {
  errors.push('GET /reports/summary: success response must reference ReportSummaryResponse');
}
const reportSummarySchema = spec.components?.schemas?.ReportSummaryResponse;
if (!reportSummarySchema || JSON.stringify(reportSummarySchema.required || []) !== JSON.stringify(['from', 'to', 'branches', 'total'])) {
  errors.push('ReportSummaryResponse: required response fields are incomplete');
}
const reportBranchSchema = spec.components?.schemas?.ReportSummaryBranch;
for (const field of ['revenueByCurrency', 'collectionsByCurrency', 'revenueCurrency', 'collectionsCurrency']) {
  if (!reportBranchSchema?.properties?.[field]) errors.push('ReportSummaryBranch: missing currency contract field ' + field);
}
if (errors.length) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('OpenAPI contract drift check passed: ' + actual.size + ' controller operations matched (paths, auth, permissions, request DTOs, idempotency and success status).\n');
