# الحالة الفعلية للنظام (`main @ 6fa1b61` — ديسمبر 2026)

> **تاريخ الجرد:** `2026-12-30`
> **نوع المرجع:** **مُحقَّق من الكود والمخطط و`docs/openapi.json` على `main`** (وليس تدقيقاً لبيئة الإنتاج الحية أو نتائج تشغيل CI جديدة).
> **نطاق المنتج:** نادٍ رياضي واحد بعدة فروع — لا `tenant_id` ولا RLS.
> للعودة إلى الفهرس: [`README.md`](README.md).

---

## 1. ملخص الأرقام الرئيسية

| البند | القيمة الفعلية على `main` | المصدر |
|---|---|---|
| آخر commit على `main` | `6fa1b61` (`2026-12-25`, `INV-01`) | `git log` |
| وحدات الخلفية في `AppModule` | **31 وحدة** + `HealthController` (عبر `32` مجلداً تحت `src/`) | [`../src/app.module.ts`](../src/app.module.ts) |
| ملفات Controllers | **52** ملف `*.controller.ts` | `src/` |
| مسارات وعمليات OpenAPI | **352 مساراً** / **435 عملية** عبر **24 تصنيفاً** | [`openapi.json`](openapi.json) |
| نماذج قاعدة البيانات | **125 model** و**64 enum** | [`../prisma/schema.prisma`](../prisma/schema.prisma) |
| الـ Migrations | **94** (`20261204000000_init` حتى `20261225070000_inv_01_costs_suppliers_purchases_transfers`) | `prisma/migrations/` |
| الصلاحيات والأدوار النظامية | **159 صلاحية**، **6 أدوار نظامية** (`OWNER`، `BRANCH_MANAGER`، `RECEPTIONIST`، `ACCOUNTANT`، `TRAINER`، `KIOSK`) + أدوار مخصّصة | [`../src/common/permissions.ts`](../src/common/permissions.ts) و`src/roles/` |
| وحدات الواجهة (`frontend/`) | **27** مجلداً تحت `frontend/src/features/`، تُخدم على `/admin/` | [`../frontend/README.md`](../frontend/README.md) |
| ملفات الاختبارات | **68** وحدة خلفية + **59** E2E + **114** وحدة واجهة + **10** Playwright UI | [`TESTING-STRATEGY.md`](TESTING-STRATEGY.md) |

---

## 2. وحدات الخلفية (`src/`)

| المجلد | Controllers | Services | Unit specs | الدور |
|---|---:|---:|---:|---|
| `approvals` | 1 | 1 | 0 | مركز الموافقات (الإلغاء والتحويل والطلبات المعتمدة) |
| `attendance` | 4 | 4 | 4 | تسجيل الدخول، QR، التقويم، التحليلات، إعدادات الدخول، جلسات المدربين |
| `audit` | 0 | 1 | 1 | سجل التدقيق المركزي غير القابل للتعديل |
| `auth` | 1 | 2 | 5 | دخول الموظفين، JWT، Refresh rotation، تغيير كلمة المرور، الحراس |
| `branding` | 1 | 1 | 0 | الهوية البصرية للنادي |
| `catalog` | 2 | 3 | 2 | كتالوج المتجر والمنتجات والفئات والوحدات والمخزون |
| `cli` | 0 | 0 | 0 | أداة إنشاء المالك الأول (`create-owner.ts`) |
| `common` | 0 | 0 | 1 | الصلاحيات، الاستثناءات، الـ Idempotency، سياق الطلب |
| `config` | 0 | 0 | 2 | التحقق من المتغيرات البيئية (`env.ts`) |
| `dashboard-customization` | 2 | 2 | 2 | تخصيص بطاقات ولوحة التحكم |
| `enrollment` | 1 | 1 | 2 | مسار إضافة العضو والاشتراك وإعدادات الاشتراك والأسباب المالية |
| `entitlements` | 0 | 0 | 2 | حساب الاستحقاقات ومزايا الباقة |
| `events` | 2 | 2 | 6 | Transactional Outbox والعامل الخلفي (`outbox-worker.ts`) |
| `finance` | 4 | 5 | 3 | الصندوق، الدفعات، الاسترداد، `LedgerService`، الفواتير، التوزيع، الفترات المالية، المصروفات |
| `health` | 1 | 0 | 1 | `/health` و`/health/live` و`/health/ready` |
| `hr` | 8 | 8 | 3 | الموظفون، الفرق، العقود، الورديات، الإجازات، الرواتب، تقارير الموظفين |
| `imports` | 1 | 1 | 0 | استيراد الأعضاء بملف CSV |
| `member-app` | 2 | 2 | 3 | API تطبيق العضو وOTP وQR وسجل الزيارات |
| `member-care` | 1 | 1 | 0 | المتابعات والملف الرياضي والصحي للعضو |
| `members` | 4 | 7 | 4 | الأعضاء، العملاء المحتملون، التقييمات والدعوات، نقاط المكافآت |
| `membership-policies` | 2 | 2 | 1 | سياسات العضوية وقدراتها |
| `notifications` | 1 | 1 | 1 | الإشعارات والتنبيهات وإعداداتها ومصادرها |
| `org` | 1 | 2 | 2 | الفروع ومواعيدها والموظفون والتعيينات |
| `pos` | 1 | 1 | 2 | نقطة البيع والطلبات المعلّقة ومحاولات البيع |
| `prisma` | 0 | 1 | 0 | طبقة اتصال Prisma |
| `purchasing` | 1 | 2 | 1 | الموردون، المشتريات، التحويلات بين الفروع، سعر التكلفة |
| `reports` | 1 | 4 | 3 | الملخصات، الإجماليات الموحدة، القوائم التفصيلية، تقرير الأسباب |
| `roles` | 1 | 1 | 0 | تخصيص صلاحيات الأدوار والأدوار المخصّصة |
| `screen-layouts` | 1 | 1 | 0 | تخصيص تخطيط الشاشات |
| `services` | 4 | 4 | 1 | كتالوج الخدمات، الحجوزات، الربط، وحجز العضو |
| `subscriptions` | 3 | 7 | 10 | الخطط، الاشتراكات، التجميد، التحويل، التغيير، الإلغاء، الأقساط، لوحة المدربين |
| `whatsapp` | 1 | 6 | 6 | إعداد WhatsApp، الربط والموافقة، الطابور، الأتمتة، أرقام الفروع، الملخص اليومي |

---

## 3. توزيع مسارات OpenAPI (`docs/openapi.json`)

**الإجمالي:** `352` مساراً / `435` عملية (`GET: 191`, `POST: 165`, `PUT: 38`, `PATCH: 29`, `DELETE: 12`).

| التصنيف (Tag) | العمليات | التصنيف (Tag) | العمليات |
|---|---:|---|---:|
| `HR` | 74 | `Inventory` | 10 |
| `Subscriptions` | 57 | `Membership Policies` | 9 |
| `Services` | 38 | `Roles` | 9 |
| `Organization` | 32 | `Authentication` | 5 |
| `Finance` | 29 | `Dashboard` | 4 |
| `WhatsApp` | 29 | `Health` | 3 |
| `Members` | 27 | `Outbox` | 3 |
| `Catalog` | 19 | `Dashboard customization` | 2 |
| `CRM` | 18 | `Audit` | 1 |
| `Access` | 14 | `Imports` | 1 |
| `Purchasing` | 14 | `Member App` | 13 |
| `Reports` | 13 | `Point of Sale` | 11 |

---

## 4. وحدات الواجهة (`frontend/src/features/`)

تُبنى الواجهة إلى `admin-v2/` وتُخدم على `/admin/` (لوحة JS القديمة أُزيلت بالكامل):

`administration` · `approvals` · `attendance` · `audit` · `cash` · `dashboard` · `expenses` · `hr` · `imports` · `inventory` · `inviteRating` · `invoices` · `leads` · `members` · `membership-policies` · `packages` · `reception` · `reports` · `roles` · `services` · `settings` · `shared` · `staff` · `store` · `subscriptions` · `trainers` · `whatsapp`.

---

## 5. ما لم يُبنَ بعد (المتبقي الحقيقي)

- **تطبيقا Flutter** للعضو والموظف (الـ API الخلفي جاهز في `member-app` وباقي الوحدات).
- **مزوّد OTP خارجي للإنتاج** (`OTP_SENDER` مقفول على `disabled` في الإنتاج).
- **النسخ الاحتياطي الآلي واختبار الاستعادة** (تحديد RPO/RTO وإثبات الاستعادة).
- **مراقبة الأخطاء المركزية والسجلات المنظّمة** (مثل Sentry أو ما يماثلها).
- **المصادقة الثنائية للموظفين (2FA)** واستعادة كلمة المرور الذاتية.
- **دمج الأعضاء المكررين بمراجعة** (`R-7`).
- **بوابات الدفع الإلكتروني والأجهزة المادية والطباعة الحرارية** والموقع العام.
- **مراجعة أمنية مستقلة واختبار تحمّل** قبل إعلان الجاهزية التشغيلية الكاملة.

---

## 6. تنسيق الفروع والعمل الجاري (كما رُصد في `2026-12-30`)

- توجد طلبات دمج مفتوحة حالياً لا تُعد مدموجة على `main` بعد (منها اختبارات صلاحيات P0 وميزات HR/Tasks/Care/Targets/Fitness/Leads). تحقق من GitHub دائماً قبل بدء أي مهمة (`AGENTS.md` §4).
- يوجد فرع `docs/harness-engineering-governance` يحتوي مقترحات حوكمة وسجل سياق الوكلاء — غير مدموج في `main` وقت كتابة هذه الوثيقة.
