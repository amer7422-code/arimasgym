# arimas-gym-one

نظام لإدارة **نادٍ رياضي واحد له عدة فروع**. لا يوجد tenants ولا RLS: قاعدة بيانات واحدة لنادٍ واحد، والتقييد بالفرع يتم في طبقة التطبيق.

هذا المشروع منفصل تماماً عن منصة `arimasgym-platform` متعددة المستأجرين، ولا يشاركها كوداً ولا قاعدة بيانات.

> **الحالة (2026-12-04):** هيكل أولي فقط. الموجود: مخطط قاعدة البيانات وأول migration ونقطتا `/health`. لا توجد مصادقة ولا أي endpoint أعمال بعد. النطاق في [`docs/SCOPE.md`](docs/SCOPE.md) ومصفوفة الميزات في [`docs/FEATURE-MATRIX.md`](docs/FEATURE-MATRIX.md) ومسح المشاريع مفتوحة المصدر في [`docs/OPEN-SOURCE-SURVEY.md`](docs/OPEN-SOURCE-SURVEY.md) بانتظار اعتماد المالك قبل بناء الوحدات.

## المكدس

| العنصر | الإصدار |
|---|---|
| Node.js | 22 (CI: 22.23.5) |
| NestJS | 11.2.12 |
| TypeScript | 5.9.3 |
| Prisma / @prisma/client | 6.19.3 |
| PostgreSQL | 16 |

كل الإصدارات مثبتة بالضبط في `package.json` و`package-lock.json`.

## التشغيل محلياً

```bash
npm ci
cp .env.example .env          # ضع DATABASE_URL لقاعدة PostgreSQL محلية
npx prisma migrate deploy     # ينشئ الجداول
npm run start:dev
curl localhost:3000/health/live    # {"status":"ok"}
curl localhost:3000/health/ready   # {"status":"ok","database":"up"} أو 503
```

## الأوامر

| الأمر | ماذا يفعل |
|---|---|
| `npm run build` | يبني إلى `dist/` |
| `npm run start:prod` | يشغّل `dist/main.js` |
| `npm test` | اختبارات الوحدة (بدون قاعدة بيانات) |
| `npm run test:e2e` | اختبار تكاملي على `DATABASE_URL` حقيقي |
| `npm run typecheck` | فحص الأنواع |
| `npx prisma migrate deploy` | يطبّق الـ migrations |

## النقاط المتاحة

| Method | Path | الوصف |
|---|---|---|
| GET | `/health/live` | العملية تعمل. لا يلمس قاعدة البيانات |
| GET | `/health/ready` | قاعدة البيانات ترد خلال ثانيتين، وإلا 503 |

## نموذج البيانات (مختصر)

`branches` · `users` · `staff_assignments` (دور الموظف في فرع، أو كل الفروع عند `branch_id = null`) · `members` · `plans` · `subscriptions` (السعر والوصول منسوخان من الخطة وقت البيع) · `payments` · `check_ins` · `audit_logs`.

العملة الافتراضية SDG والمنطقة الزمنية Africa/Khartoum لكل فرع.

## CI

`.github/workflows/ci.yml` على كل push إلى `main` وكل PR: PostgreSQL 16 فارغ، ثم `prisma validate`، وتطبيق الـ migrations، والتحقق أن المخطط يطابق الـ migrations، وفحص عدم وجود أي عمود tenant، ثم typecheck وbuild واختبارات الوحدة والاختبار التكاملي.

## النشر على Render

- **Build:** `npm ci --include=dev && npm run build`
- **Pre-deploy:** `npx prisma migrate deploy`
- **Start:** `npm run start:prod`
- **Health check:** `/health/live`
- **Env:** `DATABASE_URL` و`CORS_ORIGINS` و`NODE_ENV=production`

`render.yaml` يحمل نفس القيم إن أردت Blueprint. الخدمة الحالية المنشأة من لوحة Render تحتفظ بإعداداتها، فطابقها يدوياً.
