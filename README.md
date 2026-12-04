# arimas-gym-one

نظام لإدارة **نادٍ رياضي واحد له عدة فروع**. لا يوجد tenants ولا RLS: قاعدة بيانات واحدة لنادٍ واحد، والتقييد بالفرع يتم في طبقة التطبيق.

هذا المشروع منفصل تماماً عن منصة `arimasgym-platform` متعددة المستأجرين، ولا يشاركها كوداً ولا قاعدة بيانات.

> **الحالة (2026-12-04):** النطاق في [`docs/SCOPE.md`](docs/SCOPE.md) معتمد. الوحدة 1 من 10 (مصادقة الموظفين والأدوار وتقييد الفروع) مبنية. لا توجد بعد endpoints للأعضاء أو الاشتراكات أو المدفوعات. انظر أيضاً:
> - [`docs/FEATURE-MATRIX.md`](docs/FEATURE-MATRIX.md) و[`docs/OPEN-SOURCE-SURVEY.md`](docs/OPEN-SOURCE-SURVEY.md).
> - خطة المالك في [`docs/plan/`](docs/plan/) ومطابقتها في [`docs/PLAN-RECONCILIATION.md`](docs/PLAN-RECONCILIATION.md).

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
cp .env.example .env          # ضع DATABASE_URL وJWT_ACCESS_SECRET (32 حرفاً على الأقل)
npx prisma migrate deploy     # ينشئ الجداول
npm run build
OWNER_PHONE=+249912345678 OWNER_PASSWORD='كلمة-مرور-طويلة' npm run owner:create   # مرة واحدة فقط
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
| `npm run test:e2e` | اختبارات تكاملية على `DATABASE_URL` حقيقي (**تمسح الجداول**؛ لا تشغّلها على قاعدة الإنتاج) |
| `npm run owner:create` | ينشئ المالك الأول من `OWNER_PHONE` و`OWNER_PASSWORD` (12 حرفاً على الأقل) و`OWNER_EMAIL` الاختياري؛ يرفض إن وُجد مالك |
| `npm run typecheck` | فحص الأنواع |
| `npx prisma migrate deploy` | يطبّق الـ migrations |

## النقاط المتاحة

| Method | Path | الوصف |
|---|---|---|
| GET | `/health/live` | العملية تعمل. لا يلمس قاعدة البيانات |
| GET | `/health/ready` | قاعدة البيانات ترد خلال ثانيتين، وإلا 503 |
| POST | `/auth/staff/login` | `{login, password}`؛ `login` هاتف بصيغة دولية أو بريد. 5 محاولات في الدقيقة لكل IP |
| POST | `/auth/refresh` | `{refreshToken}` ← زوج توكنات جديد؛ التوكن القديم يُستهلك |
| POST | `/auth/logout` | `{refreshToken}` ← ينهي الجلسة، 204 دائماً |
| GET | `/auth/me` | الموظف الحالي وأدواره وفروعه |
| GET | `/branches` | الفروع التي يحق للموظف رؤيتها |

كل المسارات غير `/health` و`/auth/staff/login` و`/auth/refresh` و`/auth/logout` تحتاج `Authorization: Bearer <accessToken>`.

**قواعد المصادقة:**
- **التوكنات:** Access token مدته 15 دقيقة. Refresh token مدته 30 يوماً، يُخزَّن مُجزَّأً ويُدوَّر في كل تجديد. إعادة استخدام توكن مستهلك تُنهي الجلسة كلها.
- **الصلاحيات:** الحالة والأدوار والفروع تُقرأ من قاعدة البيانات في كل طلب، فتعطيل الموظف يسري فوراً. المالك وأي تعيين بلا فرع يرى كل الفروع، وغيرهما يرى فروعه فقط.

## نموذج البيانات (مختصر)

`branches` · `users` · `staff_assignments` (دور الموظف في فرع، أو كل الفروع عند `branch_id = null`) · `members` · `plans` · `subscriptions` (السعر والوصول منسوخان من الخطة وقت البيع) · `payments` · `check_ins` · `audit_logs` · `refresh_tokens`.

العملة الافتراضية SDG والمنطقة الزمنية Africa/Khartoum لكل فرع.

## CI

`.github/workflows/ci.yml` على كل push إلى `main` وكل PR: PostgreSQL 16 فارغ، ثم `prisma validate`، وتطبيق الـ migrations، والتحقق أن المخطط يطابق الـ migrations، وفحص عدم وجود أي عمود tenant، ثم typecheck وbuild واختبارات الوحدة والاختبار التكاملي.

## النشر على Render

- **Build:** `npm ci --include=dev && npm run build`
- **Pre-deploy:** `npx prisma migrate deploy`
- **Start:** `npm run start:prod`
- **Health check:** `/health/live`
- **Env:** `DATABASE_URL` و`JWT_ACCESS_SECRET` (إلزامي؛ التطبيق لا يقلع بدونه) و`CORS_ORIGINS` و`NODE_ENV=production`
- **بعد أول نشر:** من Shell الخدمة شغّل `OWNER_PHONE=... OWNER_PASSWORD=... npm run owner:create` مرة واحدة

`render.yaml` يحمل نفس القيم إن أردت Blueprint. الخدمة الحالية المنشأة من لوحة Render تحتفظ بإعداداتها، فطابقها يدوياً.
