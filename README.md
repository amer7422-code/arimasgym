# arimas-gym-one

نظام متكامل لإدارة **نادٍ رياضي واحد له عدة فروع**. لا يوجد tenants ولا RLS: قاعدة بيانات تشغيلية واحدة لنادٍ واحد، ويُفرض العزل بين الفروع في طبقة التطبيق والخادم. منفصل تماماً عن منصة `arimasgym-platform` متعددة المستأجرين.

> **الحالة الحالية (مراجعة `2026-12-30` على `main @ 6fa1b61`):**
> - **الواجهة الخلفية:** NestJS + Prisma + PostgreSQL 18 — **31 وحدة تطبيق** (+ `HealthController`)، **52** ملف controller، **125** نموذج Prisma عبر **94** migration، و**352** مساراً / **435** عملية موثّقة آلياً في [`docs/openapi.json`](docs/openapi.json).
> - **لوحة الموظفين:** تطبيق React 19 + Vite + Tailwind في [`frontend/`](frontend/) يضم **27** وحدة ميزة، يُبنى إلى `admin-v2/` ويُخدم مباشرةً على **`/admin/`** (مع تحويل `301` من `/admin-v2/`). تم إيقاف لوحة JavaScript القديمة.
> - **غير مبني بعد:** تطبيقا Flutter (للعضو والموظف)، مزوّد OTP خارجي للإنتاج، النسخ الاحتياطي الآلي مع اختبار الاستعادة، مراقبة الأخطاء المركزية، المصادقة الثنائية، واختبار التحمل والمراجعة الأمنية المستقلة. التفاصيل في [`docs/CURRENT-STATE-2026-12.md`](docs/CURRENT-STATE-2026-12.md).

## نقطة الدخول للوثائق

ابدأ من **[فهرس الوثائق الموحّد (`docs/README.md`)](docs/README.md)**.

| الدليل | الغرض |
|---|---|
| [`AGENTS.md`](AGENTS.md) | اتفاقية العمل المشتركة، حدود الصلاحيات، بوابات الموافقة، وقاعدة تصميم Apple للشاشات الجديدة |
| [`docs/CURRENT-STATE-2026-12.md`](docs/CURRENT-STATE-2026-12.md) | الجرد الفعلي المحدّث لكل وحدات الخلفية والواجهة والـ API وقاعدة البيانات |
| [`docs/DEVELOPMENT-GUIDE.md`](docs/DEVELOPMENT-GUIDE.md) | إعداد بيئة التطوير المحلية، المتغيرات البيئية، الأوامر، وهيكل المشروع |
| [`docs/DEPLOYMENT-GUIDE.md`](docs/DEPLOYMENT-GUIDE.md) | دليل النشر على Render وNeon (يشمل `DIRECT_URL` وفحوصات الجاهزية) |
| [`docs/TESTING-STRATEGY.md`](docs/TESTING-STRATEGY.md) | جرد الاختبارات وبوابات CI وضوابط الموافقة على التشغيل |
| [`docs/GLOSSARY.md`](docs/GLOSSARY.md) | معجم المصطلحات الموحّد (عربي / إنجليزي / كود) |
| [`docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`](docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md) | المرجع الهندسي والمنتجي الملزم (`v1.2.1` — `v1.0` للأرشيف فقط) |
| [`docs/features/README.md`](docs/features/README.md) | فهرس **90** مواصفة ميزة تفصيلية مصنّفة حسب المجال |
| [`docs/openapi.json`](docs/openapi.json) | عقد OpenAPI 3.1.0 الحيّ (**352** مساراً / **435** عملية) |

## المجالات المبنية على `main`

- **الأساس والهوية والصلاحيات:** الصحة، المصادقة وتجديد الجلسات، الفروع والموظفون، الأدوار النظامية الستة + الأدوار المخصّصة (`159` صلاحية في `src/common/permissions.ts`)، سجل التدقيق.
- **الأعضاء والقبول والاشتراكات:** العملاء المحتملون، الأعضاء ورموزهم وملفهم الصحي والمتابعات، إضافة العضو والاشتراك، الباقات وسياسات العضوية، التجميد/التحويل/التغيير/الإلغاء/التجديد/الأقساط/النقاط، العروض والكوبونات، دمج الأعضاء المكررين وتصدير القائمة، مركز الموافقات.
- **الحضور والخدمات والمدربون:** تسجيل الدخول وQR وتحليلات الحضور وحدود أيام الباقة، كتالوج الخدمات وحجوزاتها وربطها بتطبيق العضو، جلسات المدربين ولوحة المدربين، ملف المدرب وشهاداته وجدوله وتقريره الشهري.
- **المتجر ونقطة البيع والمشتريات:** الكتالوج والمنتجات، المخزون، نقطة البيع والطلبات المعلّقة، الموردون والمشتريات والتحويلات بين الفروع.
- **المالية والتقارير:** جلسات الصندوق، الدفعات والاسترداد، دفتر القيود (`LedgerService`)، طرق الدفع لكل فرع، الفواتير وتوزيع الدفعات، الفترات المالية، المصروفات وحد الاعتماد لكل فرع، المحاسبة (القيود والحسابات والقوائم المالية وإغلاق الأشهر)، التقارير والقوائم التفصيلية، الاستيراد بـ CSV.
- **الموارد البشرية (HR):** ملفات الموظفين، التصنيفات والفرق، العقود، الورديات والحضور، الإجازات والأرصدة، الرواتب الشهرية، تقارير الموظفين، مكتبة الشروحات.
- **التكاملات والتخصيص:** الـ Transactional Outbox والعامل الخلفي (`start:outbox-worker`)، الإشعارات، وحدة WhatsApp (الإعداد، الربط، الطابور، الأتمتة، أرقام الفروع، الملخص اليومي)، تخصيص الهوية واللوحة وتخطيط الشاشات، API تطبيق العضو.

## المكدس التقني

- **الخلفية:** Node 22 (`22.23.5` في CI وRender) · NestJS 11.2.12 · TypeScript 5.9.3 · Prisma 6.19.3 · PostgreSQL 18 (Neon في الإنتاج وCI).
- **الواجهة (`frontend/`):** React 19.3.1 · Vite 8.4.0 · TypeScript 6.0.2 · Tailwind CSS 4.3.5 · React Router 7.18.7 · Lucide React 1.85.0.
- **الاختبارات:** Jest (وحدة + E2E) · Vitest (وحدة الواجهة) · Playwright Chromium (اختبارات المتصفح).

## التشغيل السريع محلياً

```bash
npm ci
npm ci --prefix frontend
cp .env.example .env              # اضبط DATABASE_URL و JWT_ACCESS_SECRET (32 حرفاً على الأقل)
npx prisma migrate deploy
npm run build                     # يبني React إلى admin-v2/ ثم الخلفية إلى dist/
OWNER_PHONE=+249912345678 OWNER_PASSWORD='كلمة-مرور-طويلة' npm run owner:create   # مرة واحدة
npm run start:dev
```

لتطوير الواجهة بالتوازي: `npm run dev --prefix frontend` (راجع التفاصيل في [`docs/DEVELOPMENT-GUIDE.md`](docs/DEVELOPMENT-GUIDE.md) و[`frontend/README.md`](frontend/README.md)).

ثم افتح `http://localhost:3000/admin/` وادخل بحساب المالك.

## الأوامر الأساسية

| الأمر | الوصف |
|---|---|
| `npm run build` / `npm run start:prod` | بناء الواجهة والخلفية / فحص الإعدادات عبر `scripts/check-settings.cjs` ثم تشغيل migrations عبر `scripts/migrate-deploy.cjs` ثم تشغيل الخادم |
| `npm run start:outbox-worker` | تشغيل عامل الـ Transactional Outbox |
| `npm run lint` / `npm run typecheck` | ESLint وفحص أنواع الخلفية |
| `npm run api:verify` | مطابقة كل مسارات الـ controllers وصلاحياتها مع `docs/openapi.json` |
| `npm test` / `npm run test:e2e` | اختبارات الوحدة / اختبارات التكامل على PostgreSQL (تمسح الجداول!) |
| `npm run test:ui` | اختبارات Playwright للواجهة على `/admin/` |
| `npm run typecheck --prefix frontend` / `npm run test --prefix frontend` | فحص الأنواع واختبارات وحدة الواجهة |
| `npm run owner:create` | إنشاء المالك الأول لمرة واحدة |

> **مهم (`AGENTS.md` §7):** لا تُشغَّل أوامر التحقق والاختبارات أو CI تلقائياً من قِبل الوكلاء إلا بعد موافقة صريحة من المالك.

## النشر وCI

- **CI:** يعمل [`.github/workflows/ci.yml`](.github/workflows/ci.yml) على كل push إلى `main` وكل PR (PostgreSQL 18، `npm audit`، فحص الواجهة وبناؤها، `prisma validate` و`migrate deploy` و`migrate diff`، فحص عدم وجود `tenant`، `lint`، `typecheck`، `api:verify`، `build`، `test`، `test:e2e`، و`test:ui`).
- **الإنتاج:** Render (`arimasgym`، Frankfurt، `autoDeploy` من `main`) مع Neon PostgreSQL. كل دمج إلى `main` يشغّل `prisma migrate deploy` تلقائياً عبر `start:prod` (باستخدام `DIRECT_URL` إن وُجد أو تحويل رابط Neon pooler تلقائياً). التفاصيل الكاملة في [`docs/DEPLOYMENT-GUIDE.md`](docs/DEPLOYMENT-GUIDE.md) و[`docs/RENDER-READINESS-VERIFICATION.md`](docs/RENDER-READINESS-VERIFICATION.md).
- **`OTP_SENDER`:** يبقى `disabled` إلزامياً في الإنتاج (`src/config/env.ts` يرفض غير ذلك).
