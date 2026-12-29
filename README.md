# arimas-gym-one

نظام لإدارة **نادٍ رياضي واحد له عدة فروع**. لا يوجد tenants ولا RLS: قاعدة بيانات واحدة لنادٍ واحد، والتقييد بالفرع يتم في طبقة التطبيق. منفصل تماماً عن منصة `arimasgym-platform` متعددة المستأجرين.

> **لقطة تاريخية وليست حالة التنفيذ الحالية (2026-12-04):** سجّلت هذه الملاحظة أن وحدات الإصدار الأول العشر كانت مبنية ومختبرة، مع واجهة API ولوحة موظفين عربية على `/admin/`، وأن تطبيقَي Flutter ومزوّد OTP والنسخ الاحتياطي والمراقبة لم تكن مبنية حينها. لا تستخدم هذه اللقطة لإثبات الحالة الحالية؛ راجع ملفات المصدر والاختبارات وأدلة النشر على SHA محدد. تفاصيل تلك اللقطة في [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §16.

## واجهة الموظفين الحالية

مصدر واجهة الموظفين هو frontend/ (React + TypeScript + Vite + Tailwind CSS v4)، وتُقدَّم مخرجات البناء من admin-v2/ تحت /admin/. أي وصف لـ Vanilla JS/HTML/CSS في وثائق أقدم يُقرأ كسياق تاريخي لا كتعريف للمصدر الحالي. وجود ملفات أو إعدادات البناء لا يثبت وحده حالة النشر أو الإتاحة في الإنتاج؛ راجع دليل النشر وأدلة البيئة المستهدفة.

## مرجعية الوثائق وترتيبها

اتبع ترتيب المرجعية التالي، مع بقاء أحدث قرار صريح للمالك هو الحاكم:

1. **قرارات المالك وقرارات ADR المعتمدة:** تحسم القرارات الجوهرية وتوثق أسبابها.
2. **[Master System Execution Specification v1.2.1](docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md):** دستور المنتج والمعمارية والنطاق وقواعد المجالات الأساسية.
3. **[EEP-001 v1.2](docs/EEP-001-v1.2.md):** مسودة مقترحة لمعيار طريقة اكتشاف العمل وتنفيذه والتحقق منه ومراجعته وتسليمه؛ لا تصبح معياراً نافذاً إلا بعد استعادة أصل v1.1 ومطابقته واعتماد المالك.
4. **مواصفات المجالات والوظائف والعقود:** تحدد سلوك الوظيفة وواجهات API والبيانات والصلاحيات والتكاملات في نطاقها.
5. **الحالة والأدلة:** [MAIN Reconciliation](docs/MAIN-RECONCILIATION-v1.2.1.md) و[Execution Backlog](docs/EXECUTION-BACKLOG-v1.2.1.md) و[Requirements Traceability](docs/REQUIREMENTS-TRACEABILITY.md) تحتوي إضافات تدقيق بتاريخ 29 ديسمبر 2026 على `main @ 6fa1b61`؛ أما الجداول التفصيلية القديمة فتبقى تاريخية حتى إتمام مطابقة صف-بصف على SHA حديث.
6. **أدلة التحقق والإصدار:** نتائج CI والاختبارات على SHA محدد، ثم سجلات النشر والتحقق الإنتاجي كلٌ على حدة.

### فهرس الوثائق الأساسية

| الوثيقة | الاختصاص | لا تستخدمها من أجل |
|---|---|---|
| Owner decisions / approved ADRs | قرارات المالك وأسباب القرارات المعمارية ضمن نطاقها | منح صلاحيات تنفيذ ضمنية أو استبدال الدستور |
| Master Specification | المنتج والمعمارية والقواعد الأساسية وسلوك النظام | متابعة كل مهمة يومية أو إثبات حالة التنفيذ |
| EEP-001 (مقترحة) | مسودة منهجية الهندسة والجودة والتتبع والتحقق والتسليم؛ غير نافذة قبل الاعتماد | إعادة تعريف الدومينات أو المعمارية أو منح صلاحيات أو اعتبارها سياسة معتمدة |
| AGENTS.md v2 (مقترحة) | مسودة اتفاق تشغيل الوكلاء والمساهمين وحدود التفويض والتحقق؛ لا تستبدل تعليمات المالك الحالية قبل اعتمادها | إعادة تعريف متطلبات المنتج أو افتراض اعتماد v2 |
| Harness Architecture | تصميم بيئة العمل المنضبطة حول الوكلاء | الادعاء بوجود أتمتة runtime غير منفذة |
| Agent Context Handoff | سجل تسليم السياق والأدلة لكل مهمة | منح تفويض جديد أو استبدال سجل التغييرات |
| Development Context Registry | فهرس موحد للتغييرات والتسليمات عبر الفروع والميزات مع SHA والأدلة والقرارات | استبدال مواصفات الميزات أو خرائط API/RBAC أو ADRs أو إثبات حالة غير متحقق منها |
| Feature Specs / API Contracts / Permission Matrix / Workflows | تفاصيل وظيفة أو عقد محدد | إعادة تعريف النظام بأكمله |
| MAIN Reconciliation / Backlog / Traceability | إضافات تدقيق 29 ديسمبر 2026 على `main @ 6fa1b61` مع جداول تاريخية لم تُحدّث صفاً بصف | إثبات اكتمال كل المتطلبات أو حالة الإنتاج دون أدلة مستقلة |
| CI / Test / Release Evidence | ما تم التحقق منه على SHA وبيئة محددين | منح موافقة المالك |

هذه البنية خريطة مقترحة لاختصاص الوثائق وليست بذاتها قرار اعتماد. لا تعني أن كل سجل مذكور مكتمل أو حاضر حالياً. تبقى EEP-001 وAGENTS v2 مقترحتين حتى اعتماد المالك.

## الوثائق

| الملف | المحتوى |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | وصف معماري ولقطة مطابقة تاريخية؛ المرجع المستهدف هو Master Specification والحالة الحالية تُراجع مع الكود |
| [`docs/HARNESS-ENGINEERING-ARCHITECTURE.md`](docs/HARNESS-ENGINEERING-ARCHITECTURE.md) | حوكمة Harness Engineering للوكلاء: الصلاحيات، التنفيذ، التحقق، الإصلاح والتسليم |
| [`docs/EEP-001-v1.2.md`](docs/EEP-001-v1.2.md) | معيار الهندسة والجودة والتنفيذ والتسليم — v1.2 مقترحة، ومطابقة v1.1 الأصلية معلقة |
| [`docs/FINANCIAL-ARCHITECTURE.md`](docs/FINANCIAL-ARCHITECTURE.md) | تصميم تاريخي للفواتير والإشعارات الدائنة وتوزيع الدفعات على baseline 2026-12-05؛ لا يثبت حالة التنفيذ أو السياسة المالية الحالية |
| [`docs/BLUEPRINT-v1.md`](docs/BLUEPRINT-v1.md) | مراجعة وتوصيات معمارية تاريخية على baseline ديسمبر 2026؛ لا تثبت الحالة الحالية |
| [`docs/SCOPE.md`](docs/SCOPE.md) | خط أساس النطاق والقرارات المعتمدة تاريخياً في 2026-12-04؛ Master Specification هو مرجع النطاق الحالي |
| [`docs/FEATURE-MATRIX.md`](docs/FEATURE-MATRIX.md) | مقارنة سوقية تاريخية؛ حالات التنفيذ فيها ليست مرجعاً حالياً، والمرجع هو Master Feature Catalog |
| [`docs/OPEN-SOURCE-SURVEY.md`](docs/OPEN-SOURCE-SURVEY.md) | المشاريع مفتوحة المصدر وتراخيصها |
| [`docs/AGENT-CONTEXT-HANDOFF.md`](docs/AGENT-CONTEXT-HANDOFF.md) | قالب تسليم السياق والأدلة لكل مهمة بين المبرمجين والوكلاء |
| [`docs/DEVELOPMENT-CONTEXT-REGISTRY.md`](docs/DEVELOPMENT-CONTEXT-REGISTRY.md) | الفهرس الموحد للتغييرات عبر الفروع والميزات؛ يربط السجلات والأدلة دون تكرار خرائط المنتج أو العقود |
| [`docs/MAIN-RECONCILIATION-v1.2.1.md`](docs/MAIN-RECONCILIATION-v1.2.1.md) | سجل المطابقة: إضافة تدقيق 29 ديسمبر 2026، مع لقطة تاريخية مفصولة بوضوح |
| [`docs/EXECUTION-BACKLOG-v1.2.1.md`](docs/EXECUTION-BACKLOG-v1.2.1.md) | سجل تخطيط تاريخي مع إضافة مهام التدقيق الحالية والاعتماديات |
| [`docs/REQUIREMENTS-TRACEABILITY.md`](docs/REQUIREMENTS-TRACEABILITY.md) | مصفوفة التتبع التاريخية مع دلتا تدقيق حديثة ومتطلبات الأدلة |
| [`docs/plan/`](docs/plan/) و[`docs/PLAN-RECONCILIATION.md`](docs/PLAN-RECONCILIATION.md) | خطة المالك ومطابقة تاريخية بتاريخ 2026-12-04؛ لا تثبت حالة التنفيذ الحالية |

## خرائط المنتج والتكامل والتشغيل

هذه روابط إلى الوثائق الحية الاثنتي عشرة المحددة في Master Specification. كل وثيقة تملك اختصاصها؛ لا تُنشئ نسخة موازية من أي خريطة أو سجل:

- [Master Feature Catalog](docs/MASTER-FEATURE-CATALOG.md)
- [Domain Relationship Map](docs/DOMAIN-RELATIONSHIP-MAP.md)
- [System Integration Matrix](docs/SYSTEM-INTEGRATION-MATRIX.md)
- [Database Relationship Map](docs/DATABASE-RELATIONSHIP-MAP.md)
- [API Contract Catalog](docs/API-CONTRACT-CATALOG.md)
- [Event Catalog](docs/EVENT-CATALOG.md)
- [Dashboard Screen Map](docs/DASHBOARD-SCREEN-MAP.md)
- [Member App Screen Map](docs/MEMBER-APP-SCREEN-MAP.md)
- [Staff App Screen Map](docs/STAFF-APP-SCREEN-MAP.md)
- [RBAC Permission Matrix](docs/RBAC-PERMISSION-MATRIX.md)
- [End-to-End Workflows](docs/END-TO-END-WORKFLOWS.md)
- [Requirements Traceability](docs/REQUIREMENTS-TRACEABILITY.md)

> **حالة المطابقة:** أُضيفت إلى الوثائق ذات الصلة تنبيهات baseline بتاريخ 29 ديسمبر 2026. وجود التنبيه لا يعني أن كل صف أو مسار أو شاشة أُعيد تدقيقها؛ راجع نطاق كل وثيقة وإضافة التدقيق الحالية قبل اتخاذ قرار تنفيذ.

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
| الفروع والموظفون | `GET/POST /branches`، `PATCH /branches/:id`، `GET/POST /staff`، `PATCH /staff/me` (بيانات الحساب الحالي)، `PATCH /staff/:id` (حساب آخر فقط)، `PUT /staff/:id/assignments`، `POST /staff/:id/password`، `POST /staff/:id/disable` و`/enable` |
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
