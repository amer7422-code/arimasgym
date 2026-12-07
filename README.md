# arimas-gym-one

نظام لإدارة **نادٍ رياضي واحد له عدة فروع**. لا يوجد tenants ولا RLS: قاعدة بيانات واحدة لنادٍ واحد، والتقييد بالفرع يتم في طبقة التطبيق. منفصل تماماً عن منصة `arimasgym-platform` متعددة المستأجرين.

> **حالة التخطيط (2026-12-07):** النواة التشغيلية الحالية موجودة في main، لكن اكتمال كل رحلة تشغيلية والإطلاق المحصّن ما زالا يخضعان لبوابات القبول أدناه. لا تُقرأ هذه الحالة على أنها إعلان اكتمال المنتج.
> **غير مكتمل/غير متحقق:** تطبيقا Flutter، مزود OTP الإنتاجي، النسخ والاستعادة، المراقبة والتنبيهات وبعض تدفقات الواجهة والمالية. التفاصيل والحالات بالدليل في [Master Feature Catalog](docs/MASTER-FEATURE-CATALOG.md) و[خطة التسليم والمعمارية](docs/MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md).

## المراجع الهندسية والتخطيطية

- **المرجع الهندسي الملزم:** [ARIMAS GYM Master Specification v1.2.1](docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md). النسخة v1.0 محفوظة للأرشيف.
- **ترتيب الإصدارات والمعمارية المستقبلية:** [Master Delivery & Architecture Plan v1.0](docs/MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md).
- **حالة الميزات والأدلة:** [Master Feature Catalog](docs/MASTER-FEATURE-CATALOG.md).
- **مطابقة main:** [MAIN Reconciliation v1.2.1](docs/MAIN-RECONCILIATION-v1.2.1.md) — يجب تحديث baseline قبل الاعتماد على الحالات القديمة.
- **مهام التنفيذ التفصيلية:** [Execution Backlog v1.2.1](docs/EXECUTION-BACKLOG-v1.2.1.md).

## الوثائق

| الملف | المحتوى |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | المعمارية الحالية: الوحدات، نموذج البيانات، الصلاحيات، الدفتر، قواعد الدخول |
| [`docs/FRONTEND-DESIGN-SYSTEM.md`](docs/FRONTEND-DESIGN-SYSTEM.md) | قرار React + TypeScript + Vite + Tailwind وخطة الانتقال التدريجي من `/admin/` إلى `/admin-v2/` |
| [`docs/FINANCIAL-ARCHITECTURE.md`](docs/FINANCIAL-ARCHITECTURE.md) | قواعد الفواتير والإشعارات الدائنة والتوزيعات؛ التنفيذ الحالي جزئي وتبقى تدفقات إصدار ومطابقة لإكمالها |
| [`docs/BLUEPRINT-v1.md`](docs/BLUEPRINT-v1.md) | تدقيق تاريخي عند baseline أقدم؛ لا يُستخدم وحده لتحديد حالة main الحالية |
| [`docs/SCOPE.md`](docs/SCOPE.md) | النطاق المعتمد والقرارات وسجل التنفيذ |
| [`docs/FEATURE-MATRIX.md`](docs/FEATURE-MATRIX.md) | مقارنة سوقية تاريخية؛ حالة التنفيذ المرجعية في Master Feature Catalog |
| [`docs/OPEN-SOURCE-SURVEY.md`](docs/OPEN-SOURCE-SURVEY.md) | المشاريع مفتوحة المصدر وتراخيصها |
| [`docs/plan/`](docs/plan/) و[`docs/PLAN-RECONCILIATION.md`](docs/PLAN-RECONCILIATION.md) | خطة المالك ومطابقتها |

## المكدس

Node 22 · NestJS 11.2.12 · TypeScript 5.9.3 · Prisma 6.19.3 · PostgreSQL 18 (Neon في الإنتاج، ونفس الإصدار في CI). كل الإصدارات مثبتة بالضبط في `package.json` و`package-lock.json`.

## التشغيل محلياً

```bash
npm ci
cp .env.example .env              # DATABASE_URL و JWT_ACCESS_SECRET (32 حرفاً على الأقل)
npx prisma migrate deploy
npm run build
OWNER_PHONE=+249912345678 OWNER_PASSWORD='كلمة-مرور-طويلة' npm run owner:create   # مرة واحدة
npm run start:dev
```

ثم افتح `http://localhost:3000/admin/` وادخل بحساب المالك. ابدأ من تبويب **الإدارة**: أضف فرعاً ثم خطط الاشتراك ثم الموظفين.

## الأوامر

| الأمر | ماذا يفعل |
|---|---|
| `npm run build` / `npm run start:prod` | بناء وتشغيل الإنتاج |
| `npm run lint` / `npm run typecheck` | ESLint وفحص الأنواع |
| `npm test` | اختبارات الوحدة |
| `npm run test:e2e` | اختبارات تكاملية على `DATABASE_URL` حقيقي. **تمسح الجداول**، فلا تشغّلها على قاعدة الإنتاج |
| `npm run owner:create` | ينشئ المالك الأول؛ يرفض إن وُجد مالك |

## واجهة الـ API (مختصر)

كل المسارات تحتاج `Authorization: Bearer <accessToken>` ما عدا `/health/*`، و`/admin/*`، ومسارات الدخول والتجديد والخروج. مسارات البيع والدفع والاسترداد تحتاج أيضاً ترويسة `Idempotency-Key`.

| المجال | المسارات |
|---|---|
| الصحة | `GET /health/live`، `GET /health/ready` |
| دخول الموظفين | `POST /auth/staff/login`، `/auth/refresh`، `/auth/logout`، `/auth/password`، `GET /auth/me` |
| الفروع والموظفون | `GET/POST /branches`، `PATCH /branches/:id`، `GET/POST /staff`، `PUT /staff/:id/assignments`، `POST /staff/:id/disable` و`/enable` |
| الأعضاء | `GET/POST /members`، `GET/PATCH /members/:id`، `POST /members/:id/transfer`، `GET /members/:id/statement` |
| العملاء المحتملون | `GET/POST /leads`، `PATCH /leads/:id`، `POST /leads/:id/follow-ups`، `POST /leads/:id/convert` |
| الخطط والاشتراكات | `GET/POST /plans`، `PATCH /plans/:id`، `POST /subscriptions`، `GET /subscriptions/:id`، `POST /subscriptions/:id/freeze`، `/unfreeze`، `/cancel` |
| المالية | `GET /cash-sessions`، `POST /cash-sessions/open`، `POST /cash-sessions/:id/close`، `GET/POST /payments`، `GET /payments/:id`، `POST /payments/:id/refund` |
| الحضور | `POST /check-ins`، `GET /check-ins?branchId=` |
| التقارير والتدقيق | `GET /reports/summary`، `/reports/expiring`، `/reports/debtors`، `/reports/trial-balance`، `GET /audit-logs` |
| الاستيراد | `POST /imports/members` |
| تطبيق العضو | `POST /member/auth/otp/request`، `/verify`، `/refresh`، `/logout`، `GET /member/me`، `/member/me/qr`، `/member/me/visits` |

## CI

يعمل `.github/workflows/ci.yml` على كل push إلى `main` وكل PR، بالخطوات التالية:
1. تشغيل PostgreSQL 18 فارغ.
2. `prisma validate`.
3. تطبيق الـ migrations.
4. التحقق أن المخطط يطابق الـ migrations.
5. فحص عدم وجود tenant.
6. ESLint.
7. typecheck.
8. build.
9. اختبارات الوحدة.
10. الاختبارات التكاملية.

## النشر

الكود الجديد يعمل بإعدادات خدمة v1 القديمة كما هي (المرجع: `git show 4dbdc77:DEPLOYMENT.md`)، دون تعديل أي قيمة:

| الإعداد | القيمة القديمة | ماذا يحدث الآن |
|---|---|---|
| Build Command | `npm ci && npx prisma generate && npm run build` | ينجح حتى مع `NODE_ENV=production`، لأن أدوات البناء في `dependencies` |
| Start Command | `npm run start:prod` | يطبّق الـ migrations ثم يشغّل الخادم |
| Health check | `/health` | يرد `{"status":"ok"}`؛ و`/health/ready` يفحص قاعدة البيانات |
| `DATABASE_URL`، `JWT_ACCESS_SECRET`، `PORT`، `NODE_ENV` | كما هي | مستخدمة كما هي؛ المفتاح يجب أن يكون 32 حرفاً على الأقل |
| `FRONTEND_DOMAIN` | `https://arimasgym.com` | يُستخدم لـ CORS إن لم يوجد `CORS_ORIGINS` |
| `JWT_REFRESH_SECRET`، `API_DOMAIN`، `TZ`، `JWT_*_EXPIRATION` | | لم تعد مستخدمة؛ لا ضرر من بقائها |

- **قاعدة البيانات:** قاعدة v1 القديمة فيها جداول بأسماء يستخدمها النظام الجديد بشكل مختلف (`users`، `memberships`...). الـ migrations تحتاج قاعدة **فارغة**.
- **بعد أول نشر:** شغّل مرة واحدة `OWNER_PHONE=... OWNER_PASSWORD=... npm run owner:create`.
- **لوحة الموظفين:** `https://<النطاق>/admin/`.
- **`render.yaml`:** يحمل نفس القيم إن أردت Blueprint.
- **`OTP_SENDER`:** يبقى `disabled` حتى يُربط مزوّد رسائل.
