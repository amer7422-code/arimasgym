# arimas-gym-one

نظام لإدارة **نادٍ رياضي واحد له عدة فروع**. لا يوجد tenants ولا RLS: قاعدة بيانات واحدة لنادٍ واحد، والتقييد بالفرع يتم في طبقة التطبيق. منفصل تماماً عن منصة `arimasgym-platform` متعددة المستأجرين.

> **ملاحظة الحالة:** هذا الملف يشرح التشغيل والمراجع، وليس شهادة اكتمال للمنتج. المرجع الفعلي لما هو موجود هو `main`؛ أما المجالات والميزات المستقبلية في المواصفة وخريطة الميزات فتبقى مخططة حتى يثبت تنفيذها بعقود API وصلاحيات واختبارات قبول.

## المرجع الهندسي المعتمد

> **المرجع الحالي الملزم:** [ARIMAS GYM Master Specification v1.2.1](docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md). النسخة v1.0 محفوظة للأرشيف فقط ولا تُستخدم كمرجع تنفيذ حالي.
>
> - [مطابقة المواصفة مع main](docs/MAIN-RECONCILIATION-v1.2.1.md)
> - [Execution Backlog v1.2.1](docs/EXECUTION-BACKLOG-v1.2.1.md)

## الوثائق

| الملف | المحتوى |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | المعمارية كاملة: الوحدات، نموذج البيانات، الصلاحيات، الدفتر، قواعد الدخول |
| [`docs/FINANCIAL-ARCHITECTURE.md`](docs/FINANCIAL-ARCHITECTURE.md) | تصميم الفواتير والإشعارات الدائنة وتوزيع الدفعات (غير مبني بعد) |
| [`docs/BLUEPRINT-v1.md`](docs/BLUEPRINT-v1.md) | المعمارية المستهدفة: تدقيق كل مجال (مبني/جزئي/ناقص)، الربط مع arimasgym-platform، الأولويات، قرارات المالك |
| [`docs/SCOPE.md`](docs/SCOPE.md) | النطاق المعتمد والقرارات وسجل التنفيذ |
| [`docs/FEATURE-MATRIX.md`](docs/FEATURE-MATRIX.md) | 50 ميزة مقابل المنافسين والمشاريع المفتوحة، مع الحالة |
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

يعرّف `.github/workflows/ci.yml` تشغيل خط CI عند push إلى `main` وعند فتح/تحديث PR. **لكن توفر التشغيل الفعلي يعتمد على حالة GitHub Actions والفوترة في الحساب**؛ راجع حالة التشغيل الحالية قبل اعتبار أي تغيير متحققاً. خطوات الـ workflow المعرّفة:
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

إعدادات البناء الموثقة في `render.yaml` تعكس خدمة Render التي أُنشئت أصلاً من لوحة التحكم؛ **الملف لا يغيّر إعدادات الخدمة الحية تلقائياً**. راجع لوحة Render عند تغيير إعداد فعلي.

| الإعداد | القيمة/السلوك الحالي في المستودع |
|---|---|
| Build Command | `npm ci && npm run prisma:generate && npm run build` |
| Frontend build | `build:frontend` ينفذ `npm ci --include=dev --prefix frontend` حتى تتوفر Vite وأدوات البناء عندما تكون `NODE_ENV=production` |
| Start Command | `npm run start:prod`؛ ينفذ Prisma migrations قبل تشغيل الخادم |
| Health check | `/health/ready` يفحص اتصال قاعدة البيانات؛ `/health/live` يفحص أن العملية تعمل |
| Dashboard | React يُبنى إلى `admin-v2/` ويُقدّم من NestJS على `/admin/` من نفس النطاق |
| Auto deploy | `render.yaml` يحدد الفرع `main` و`autoDeploy: true`؛ يجب تأكيد الإعداد الحي في لوحة Render |


- **قاعدة البيانات:** قاعدة v1 القديمة فيها جداول بأسماء يستخدمها النظام الجديد بشكل مختلف (`users`، `memberships`...). الـ migrations تحتاج قاعدة **فارغة**.
- **بعد أول نشر:** شغّل مرة واحدة `OWNER_PHONE=... OWNER_PASSWORD=... npm run owner:create`.
- **لوحة الموظفين:** `https://<النطاق>/admin/`.
- **`OTP_SENDER`:** يبقى `disabled` حتى يُربط مزوّد رسائل.
