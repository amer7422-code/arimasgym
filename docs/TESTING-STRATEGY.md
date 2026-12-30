# استراتيجية الاختبارات والتحقق (`TESTING-STRATEGY`)

> **آخر تحديث:** `2026-12-30` — مطابق لـ [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) و[`../package.json`](../package.json) و[`../frontend/package.json`](../frontend/package.json) و[`../playwright.config.cjs`](../playwright.config.cjs).
>
> **قاعدة إلزامية (`AGENTS.md` §7):** **لا يشغّل الوكلاء** أي أمر lint أو typecheck أو build أو اختبار أو CI (ولا ينفّذوا push يُشغّل CI) دون **موافقة صريحة من المالك**. الفحوص المحلية تُوسم دائماً **`LOCAL ONLY`** ولا تُقدَّم كبديل لـ CI.

---

## 1. طبقات الاختبار الحالية على `main @ 6fa1b61`

| الطبقة | الأداة | العدد الحالي | الأمر | ملاحظات |
|---|---|---:|---|---|
| **وحدة الخلفية** | Jest | **68** ملف `src/**/*.spec.ts` | `npm test` | منطق الخدمات، الصلاحيات، الحسابات، التحقق |
| **تكامل الخلفية (E2E)** | Jest + Supertest + PostgreSQL 18 | **59** ملف `test/*.e2e-spec.ts` | `npm run test:e2e` | **تمسح الجداول في `DATABASE_URL`!** لا تشغّلها أبداً على قاعدة الإنتاج |
| **وحدة الواجهة** | Vitest + jsdom | **114** ملف `frontend/src/**/*.test.*` | `npm run test --prefix frontend` | تتضمن فحص قاعدة تصميم Apple (`appleScreens.test.ts`) |
| **المتصفح والواجهة (UI)** | Playwright (Chromium) | **10** ملفات `test/ui/*.spec.cjs` | `npm run test:ui` | تخدم `admin-v2/` على `127.0.0.1:4173/admin/` مع API وهمي (mocked) وتعطيل Service Worker |
| **فحص مطابقة الـ API** | Node script | كل مسارات OpenAPI (`352/435`) | `npm run api:verify` | يتحقق أن كل مسار controller وصلاحيته يطابقان [`openapi.json`](openapi.json) |

---

## 2. بوابات CI (`.github/workflows/ci.yml`)

يعمل سير العمل على كل `push` إلى `main` وكل `pull_request` مع حاوية PostgreSQL 18 مؤقتة ومعزولة (`gym_ci`):

1. `npm ci` للخلفية و`npm ci --prefix frontend` للواجهة.
2. `npm audit --audit-level=moderate` لكل من الخلفية والواجهة.
3. فحص أنواع الواجهة (`typecheck`) واختباراتها (`test`) وبناؤها بـ `NODE_ENV=production`.
4. `prisma validate` → `prisma migrate deploy` على PostgreSQL 18 فارغة → `prisma migrate diff --exit-code`.
5. **فحص عدم وجود `tenant`:** يفشل CI إن ظهر `tenant` في `prisma/migrations/` أو في أسطر غير معلَّقة داخل `prisma/schema.prisma`.
6. `npm run lint` و`npm run typecheck` و`npm run api:verify`.
7. `npm run build` (بـ `NODE_ENV=production` و`npm_config_include=dev`).
8. `npm test` و`npm run test:e2e`.
9. تثبيت Chromium، فحص صياغة JS لملفات `admin-v2/assets/*.js` عبر `node --check`، ثم `npm run test:ui`.
10. عند الفشل فقط: رفع مخرجات `test-results/` كـ Artifact لمدة 5 أيام (تحتوي بيانات وهمية فقط).

---

## 3. قواعد الإبلاغ عن نتائج التحقق

- ميّز دائماً بين:
  - **مُنفَّذ (Implemented):** التغيير موجود في الفرع/PR.
  - **مُحقَّق (Verified):** يوجد دليل صريح على نفس الـ SHA الدقيق (مع ذكر رقم الـ run ونتائج passed/failed/skipped).
  - **بانتظار التحقق (Verification pending):** لم تُشغَّل الفحوص بعد — مع ذكر السبب، ودون اختراع أي أرقام.
- **مخرجات الفشل:** مجلد `test-results/` مستثنى في `.gitignore` ولا يُلتزم به في Git.
- **الاختبارات الأمنية:** عند إضافة أو تعديل مسار حساس، غطِّ حالات الرفض (نقص الصلاحية، فرع مختلف، بيانات غير صالحة) — وتجنّب استبدال ملف اختبار كامل لتعديل ضيق (`AGENTS.md` §5).
- **فحوصات الإنتاج الآمنة:** للفحص الحي بدون تعديل بيانات، استعمل `.github/workflows/render-readiness-smoke.yml` فقط (راجع [`RENDER-READINESS-VERIFICATION.md`](RENDER-READINESS-VERIFICATION.md)).
