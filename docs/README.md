# فهرس وثائق ARIMAS GYM (`docs/`)

> **آخر مراجعة وتنظيم:** `2026-12-30` — مقارنةً بحالة `main @ 6fa1b61` (2026-12-25).
> **نطاق المنتج:** نادٍ رياضي **واحد** بعدة فروع (`arimas-gym-one`). لا يوجد `tenant_id` ولا RLS؛ عزل الفروع يُفرض في طبقة التطبيق والخادم. منفصل تماماً عن `arimasgym-platform`.

هذا الملف هو **نقطة الدخول الموحّدة** لكل وثائق المشروع. بقيت ملفات الوثائق في مساراتها الأصلية عمداً حفاظاً على الإشارات داخل الكود (`AppIcon.tsx`، `appleScreens.test.ts`، `openapi.json`)، وملف [`AGENTS.md`](../AGENTS.md)، وطلبات الدمج المفتوحة، وعدم كسر الروابط القائمة.

---

## من أين أبدأ؟

| الدور | مسار القراءة المقترح |
|---|---|
| **مالك / منتج** | [`CURRENT-STATE-2026-12.md`](CURRENT-STATE-2026-12.md) → [`MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`](MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md) → [`SCOPE.md`](SCOPE.md) → [`GLOSSARY.md`](GLOSSARY.md) |
| **مطوّر جديد** | [`../README.md`](../README.md) → [`DEVELOPMENT-GUIDE.md`](DEVELOPMENT-GUIDE.md) → [`ARCHITECTURE.md`](ARCHITECTURE.md) → [`TESTING-STRATEGY.md`](TESTING-STRATEGY.md) → [`../AGENTS.md`](../AGENTS.md) |
| **تطوير شاشات وواجهة** | [`../frontend/README.md`](../frontend/README.md) → [`features/APPLE-DESIGN-FOR-NEW-SCREENS.md`](features/APPLE-DESIGN-FOR-NEW-SCREENS.md) → [`UI-ICONS-03-icon-system.md`](UI-ICONS-03-icon-system.md) → [`UI-DS-01-design-tokens.md`](UI-DS-01-design-tokens.md) |
| **تكامل API / موبايل** | [`openapi.json`](openapi.json) → [`API-CONTRACT-CATALOG.md`](API-CONTRACT-CATALOG.md) → [`API-VERSIONING-DECISION.md`](API-VERSIONING-DECISION.md) → [`RBAC-PERMISSION-MATRIX.md`](RBAC-PERMISSION-MATRIX.md) |
| **تشغيل ونشر** | [`DEPLOYMENT-GUIDE.md`](DEPLOYMENT-GUIDE.md) → [`RENDER-READINESS-VERIFICATION.md`](RENDER-READINESS-VERIFICATION.md) → [`OWNER-BOOTSTRAP-RUNBOOK.md`](OWNER-BOOTSTRAP-RUNBOOK.md) |
| **وكيل برمجة (AI Agent)** | [`../AGENTS.md`](../AGENTS.md) → [`CURRENT-STATE-2026-12.md`](CURRENT-STATE-2026-12.md) → مواصفة الميزة في [`features/README.md`](features/README.md) |

---

## تسلسل المرجعية (عند أي تعارض)

1. **أحدث تعليمات صريحة من المالك** وقراراته المعتمدة.
2. **الكود والمخطط والاختبارات الفعلية على `main`** (`prisma/schema.prisma`، `src/`، `frontend/src/`، [`openapi.json`](openapi.json)).
3. **اتفاقية العمل المشتركة:** [`../AGENTS.md`](../AGENTS.md).
4. **المواصفة الهندسية الملزمة:** [`MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`](MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md).
5. **مواصفات الميزات المعتمدة في [`features/`](features/README.md)** والخرائط الحية أدناه.
6. **الوثائق التاريخية والمؤرخة والمقترحات والأرشيف** — تُقرأ للسياق والقرارات السابقة فقط، لا لإثبات الحالة الحالية.

> **تنسيق مع الفروع النشطة:** يوجد فرع `docs/harness-engineering-governance` (غير مدموج في `main` وقت كتابة هذا الفهرس) يضم وثائق حوكمة الوكلاء والـ Harness وسجل التغييرات (`HARNESS-ENGINEERING-ARCHITECTURE.md`، `AGENT-CONTEXT-HANDOFF.md`، `DEVELOPMENT-CONTEXT-REGISTRY.md`، `EEP-001-v1.2.md`). لم تُنسخ تلك الوثائق هنا تفادياً للتكرار والتعارض.

---

## دليل الأدلة الجديدة والمحدّثة

| الملف | الوصف | الحالة |
|---|---|---|
| [`CURRENT-STATE-2026-12.md`](CURRENT-STATE-2026-12.md) | جرد حقيقي ومحدّث لـ `main @ 6fa1b61` (الوحدات، الـ API، قاعدة البيانات، الاختبارات، المتبقي) | **حيّ** |
| [`DEVELOPMENT-GUIDE.md`](DEVELOPMENT-GUIDE.md) | دليل إعداد بيئة التطوير، المتغيرات، الأوامر، هيكل المشروع، وقواعد العمل | **حيّ** |
| [`DEPLOYMENT-GUIDE.md`](DEPLOYMENT-GUIDE.md) | دليل النشر والتشغيل الموحّد (Render + Neon + `DIRECT_URL` + الفحوصات والتراجع) | **حيّ** |
| [`TESTING-STRATEGY.md`](TESTING-STRATEGY.md) | استراتيجية وجرد الاختبارات وبوابات CI وضوابط الموافقة على التشغيل | **حيّ** |
| [`GLOSSARY.md`](GLOSSARY.md) | معجم المصطلحات الموحّد (عربي / إنجليزي / رمز الكود) | **حيّ** |

---

## 1. المراجع العليا والنطاق

| الملف | المحتوى | الحالة |
|---|---|---|
| [`MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`](MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md) | الدستور الهندسي والمنتجي المعتمد (v1.2.1) | **مرجع معتمد** |
| [`SCOPE.md`](SCOPE.md) | النطاق المعتمد والقرارات الأولية (2026-12-04) | معتمد (تأسيسي) |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | المعمارية الشاملة من الألف إلى الياء (مع إشعار تحديث §16) | مرجع معماري (2026-12-06) |
| [`BLUEPRINT-v1.md`](BLUEPRINT-v1.md) | المعمارية المستهدفة وتدقيق المجالات (2026-12-05) | تاريخي / مرجع تصميم |
| [`FINANCIAL-ARCHITECTURE.md`](FINANCIAL-ARCHITECTURE.md) | تصميم الفواتير والإشعارات الدائنة وتوزيع الدفعات (بُنيت لاحقاً على `main`) | مرجع تصميم |
| [`FEATURE-MATRIX.md`](FEATURE-MATRIX.md) | مصفوفة 50 ميزة مقابل المنافسين والمشاريع المفتوحة (2026-12-05) | مرجع تخطيطي |
| [`OPEN-SOURCE-SURVEY.md`](OPEN-SOURCE-SURVEY.md) | مسح المشاريع مفتوحة المصدر وتراخيصها (2026-12-04) | مرجع تخطيطي |
| [`plan/README.md`](plan/README.md) | فهرس حزمة الخطة الأولية للمالك (6 وثائق بتاريخ 2026-12-04) | تخطيط أولي |
| [`MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.0-ARCHIVE.md`](MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.0-ARCHIVE.md) | النسخة السابقة من المواصفة (2048 سطراً) | **أرشيف فقط** |

## 2. العقود، الخرائط، والمصفوفات

| الملف | المحتوى | الحالة |
|---|---|---|
| [`openapi.json`](openapi.json) | جرد OpenAPI 3.1.0 الآلي (**352 مساراً / 435 عملية / 24 تصنيفاً**) — يتحقق منه `npm run api:verify` | **مصدر حقيقة حيّ** |
| [`API-CONTRACT-CATALOG.md`](API-CONTRACT-CATALOG.md) | كتالوج عقود الـ API وقواعد التوثيق (لقطته التفصيلية من 84 عملية بتاريخ 2026-12-05) | مرجع + لقطة مؤرخة |
| [`RBAC-PERMISSION-MATRIX.md`](RBAC-PERMISSION-MATRIX.md) | مصفوفة الأدوار والصلاحيات (159 صلاحية في `src/common/permissions.ts` + الأدوار المخصّصة) | مرجع أمني |
| [`DATABASE-RELATIONSHIP-MAP.md`](DATABASE-RELATIONSHIP-MAP.md) | خريطة علاقات قاعدة البيانات (لقطتها حتى 6 migrations؛ الحالي: 125 نموذجاً و94 migration) | لقطة مؤرخة |
| [`DOMAIN-RELATIONSHIP-MAP.md`](DOMAIN-RELATIONSHIP-MAP.md) | خريطة العلاقات بين المجالات وحدود الملكية (2026-12-13) | مرجع معماري |
| [`SYSTEM-INTEGRATION-MATRIX.md`](SYSTEM-INTEGRATION-MATRIX.md) | مصفوفة التكامل بين الوحدات والأنظمة (2026-12-07) | لقطة مؤرخة |
| [`MASTER-FEATURE-CATALOG.md`](MASTER-FEATURE-CATALOG.md) | كتالوج الميزات الشامل `DOC-002` (2026-12-07) | لقطة مؤرخة |
| [`ADMIN-ACTION-CATALOG.md`](ADMIN-ACTION-CATALOG.md) | كتالوج إجراءات لوحة الموظفين | لقطة مؤرخة |
| [`DASHBOARD-SCREEN-MAP.md`](DASHBOARD-SCREEN-MAP.md) | خريطة شاشات لوحة الموظفين (مع إشعار إلغاء لوحة JS القديمة) | لقطة مؤرخة |
| [`MEMBER-APP-SCREEN-MAP.md`](MEMBER-APP-SCREEN-MAP.md) | خريطة شاشات تطبيق العضو المستهدف (Flutter — غير مبني بعد) | تخطيط |
| [`STAFF-APP-SCREEN-MAP.md`](STAFF-APP-SCREEN-MAP.md) | خريطة شاشات تطبيق الموظف المستهدف (Flutter — غير مبني بعد) | تخطيط |
| [`END-TO-END-WORKFLOWS.md`](END-TO-END-WORKFLOWS.md) | كتالوج مسارات العمل الكاملة من البداية للنهاية | مرجع تشغيلي |
| [`EVENT-CATALOG.md`](EVENT-CATALOG.md) | كتالوج الأحداث والتدقيق (Outbox & Audit) | مرجع معماري |
| [`REQUIREMENTS-TRACEABILITY.md`](REQUIREMENTS-TRACEABILITY.md) | مصفوفة تتبّع المتطلبات (2026-12-08) | لقطة مؤرخة |

## 3. القرارات المعمارية (ADRs / Decisions)

| الملف | القرار | التاريخ |
|---|---|---|
| [`API-VERSIONING-DECISION.md`](API-VERSIONING-DECISION.md) | سياسة إصدارات الـ API والتوافق الرجعي (المسارات تبقى بلا بادئة `/v1` حالياً) | 2026-12-07 |
| [`NOTIFICATIONS-ARCHITECTURE-DECISION.md`](NOTIFICATIONS-ARCHITECTURE-DECISION.md) | قرار معمارية الإشعارات | 2026-12 |
| [`SEC-004-AUTH-SESSION-DECISION.md`](SEC-004-AUTH-SESSION-DECISION.md) | قرار المصادقة والجلسات واسترداد الحسابات | 2026-12-06 |
| [`SUBSCRIPTION-LIFECYCLE-DECISION.md`](SUBSCRIPTION-LIFECYCLE-DECISION.md) | قرار عقد دورة حياة الاشتراك (`CORE-002`) | 2026-12-06 |
| [`TRIAL-BALANCE-CURRENCY-DECISION.md`](TRIAL-BALANCE-CURRENCY-DECISION.md) | فصل العملات في ميزان المراجعة (`FIN-INV-004`) | 2026-12-06 |

## 4. التدقيق الأمني والمطابقات التاريخية

| الملف | المحتوى | التاريخ |
|---|---|---|
| [`SEC-001-BRANCH-SCOPE-AUDIT.md`](SEC-001-BRANCH-SCOPE-AUDIT.md) | تدقيق عزل الفروع | 2026-12-05 |
| [`SEC-003-AUDIT-INTEGRITY-REVIEW.md`](SEC-003-AUDIT-INTEGRITY-REVIEW.md) | مراجعة نزاهة سجل التدقيق وذريّة العمليات | 2026-12-06 |
| [`AUD-001-PR6-RECONCILIATION.md`](AUD-001-PR6-RECONCILIATION.md) | مطابقة PR #6 مع `main` | 2026-12-05 (تاريخي) |
| [`AUD-001-PR7-RECONCILIATION.md`](AUD-001-PR7-RECONCILIATION.md) | مطابقة PR #7 (الفوترة) مع `main` | 2026-12-05 (تاريخي) |
| [`PLAN-RECONCILIATION.md`](PLAN-RECONCILIATION.md) | مطابقة حزمة `docs/plan/` مع `SCOPE.md` | 2026-12-04 (تاريخي) |
| [`MAIN-RECONCILIATION-v1.2.1.md`](MAIN-RECONCILIATION-v1.2.1.md) | مطابقة المواصفة v1.2.1 مع `main @ 4226731` | 2026-12-05 (تاريخي) |
| [`EXECUTION-BACKLOG-v1.2.1.md`](EXECUTION-BACKLOG-v1.2.1.md) | سجل المهام التاريخي (لا يُعد سجل المهام الوحيد وفق `AGENTS.md` §3) | 2026-12-07 (تاريخي) |
| [`UI-00-CATALOG-RECONCILIATION.md`](UI-00-CATALOG-RECONCILIATION.md) | مطابقة كتالوج لوحة التحكم | 2026-12-07 (تاريخي) |
| [`UI-00-CURRENT-STATE-AND-DASHBOARD-BLUEPRINT-2026-12-12.md`](UI-00-CURRENT-STATE-AND-DASHBOARD-BLUEPRINT-2026-12-12.md) | تدقيق حالة الواجهة ومخطط لوحة التحكم | 2026-12-12 (تاريخي) |
| [`UI-001-ADMIN-CONSOLE-AUDIT.md`](UI-001-ADMIN-CONSOLE-AUDIT.md) | مطابقة لوحة الإدارة القديمة | 2026-12-06 (تاريخي) |

## 5. نظام التصميم، الواجهة، والأيقونات

> **القاعدة الإلزامية لكل شاشة جديدة:** [`features/APPLE-DESIGN-FOR-NEW-SCREENS.md`](features/APPLE-DESIGN-FOR-NEW-SCREENS.md) (وفق [`../AGENTS.md`](../AGENTS.md) §12).

| الملف | المحتوى |
|---|---|
| [`FRONTEND-DESIGN-SYSTEM.md`](FRONTEND-DESIGN-SYSTEM.md) | نظام تصميم الواجهة والانتقال إلى React |
| [`UI-002-DASHBOARD-INFORMATION-ARCHITECTURE.md`](UI-002-DASHBOARD-INFORMATION-ARCHITECTURE.md) | معمارية المعلومات للوحة التحكم |
| [`UI-02-DESIGN-SYSTEM-SPECIFICATION.md`](UI-02-DESIGN-SYSTEM-SPECIFICATION.md) | مواصفة نظام التصميم (2026-12-07) |
| [`UI-03-REACT-FOUNDATION.md`](UI-03-REACT-FOUNDATION.md) | أساس حزمة React في `frontend/` |
| [`UI-04-RECEPTION-WORKFLOW.md`](UI-04-RECEPTION-WORKFLOW.md) | ترحيل مسار الاستقبال |
| [`UI-DS-01-design-tokens.md`](UI-DS-01-design-tokens.md) | الرموز الدلالية للتصميم (Design Tokens) |
| [`UI-DS-02-shared-component-library.md`](UI-DS-02-shared-component-library.md) | مكتبة المكونات المشتركة |
| [`UI-DS-03-form-validation-feedback.md`](UI-DS-03-form-validation-feedback.md) | النماذج والتحقق ورسائل التنبيه |
| [`UI-DS-04-loading-empty-states.md`](UI-DS-04-loading-empty-states.md) | حالات التحميل والفراغ والحالات غير المتزامنة |
| [`UI-DS-06-rtl-accessibility.md`](UI-DS-06-rtl-accessibility.md) | خط الأساس لدعم RTL/LTR وإتاحة الوصول |
| [`UI-DS-07-analytics-events.md`](UI-DS-07-analytics-events.md) | أحداث تحليلات الواجهة الآمنة للخصوصية |
| [`UI-DS-08-consistency-performance-regression.md`](UI-DS-08-consistency-performance-regression.md) | الاتساق والأداء ومنع التراجع البصري |
| [`UI-ICONS-02-icon-rules.md`](UI-ICONS-02-icon-rules.md) | قواعد الأيقونات الإلزامية (مشار إليه في `AppIcon.tsx`) |
| [`UI-ICONS-03-icon-system.md`](UI-ICONS-03-icon-system.md) | نظام الأيقونات (المربعات الزجاجية والسجل والمكونات) |
| [`UI-ICONS-03-icon-inventory.md`](UI-ICONS-03-icon-inventory.md) | الجرد الآلي لـ 162 أيقونة مستخدمة في `frontend/src/` |
| [`UI-KPI-01-kpi-stat-cards.md`](UI-KPI-01-kpi-stat-cards.md) | بطاقات مؤشرات الأداء (KPI) |

## 6. التشغيل والنشر (Runbooks)

| الملف | المحتوى |
|---|---|
| [`DEPLOYMENT-GUIDE.md`](DEPLOYMENT-GUIDE.md) | الدليل الموحّد للنشر والبيئة الإنتاجية |
| [`RENDER-READINESS-VERIFICATION.md`](RENDER-READINESS-VERIFICATION.md) | التحقق من جاهزية Render وNeon وفحص `/health/ready` |
| [`OWNER-BOOTSTRAP-RUNBOOK.md`](OWNER-BOOTSTRAP-RUNBOOK.md) | دليل إنشاء حساب المالك الأول بأمان |
| [`ADMIN-V2-CUTOVER-CHECKLIST.md`](ADMIN-V2-CUTOVER-CHECKLIST.md) | قائمة تحقق نقل لوحة الموظفين إلى React على `/admin/` |

## 7. مواصفات الميزات التفصيلية

انظر الفهرس الكامل والمصنّف لـ **90 وثيقة ميزة** + الأصول المرئية في [`features/README.md`](features/README.md).

---

## قواعد الحفاظ على نظافة الوثائق

- **لا تنشئ خرائط متنافسة:** حدّث الخريطة المعتمدة بدلاً من إنشاء ملف جديد لنفس المجال (`AGENTS.md` §3).
- **فرّق بوضوح بين الحقائق:** *مُحقَّق على `main`* / *قرار معتمد من المالك* / *مقترح* / *يحتاج تحققاً*.
- **عند إضافة ميزة أو تغيير عقد:** حدّث مواصفة الميزة في `docs/features/`، وأضفها إلى [`features/README.md`](features/README.md)، وتحقق من [`openapi.json`](openapi.json) (`npm run api:verify` بعد موافقة المالك).
- **لا تحفظ مخرجات اختبار أو أسراراً في Git:** ملفات `test-results/` مستثناة في `.gitignore`.
