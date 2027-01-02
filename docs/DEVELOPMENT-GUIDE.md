# دليل التطوير (`DEVELOPMENT-GUIDE`)

> **آخر تحديث:** `2026-12-30` — مطابق لـ `main @ 6fa1b61`.
> للعودة إلى الفهرس: [`README.md`](README.md).

---

## 1. المتطلبات الأساسية

- **Node.js:** الإصدار `22` (المثبّت في CI وRender هو `22.23.5`، والنطاق المسموح في `package.json`: `>=22 <23`).
- **npm:** يأتي مع Node 22.
- **PostgreSQL:** الإصدار `18` (نفس إصدار Neon في الإنتاج وCI).
- **اختياري لاختبارات المتصفح:** Chromium عبر Playwright (`npx playwright install --with-deps chromium`).

---

## 2. هيكل المستودع

```text
arimasgym/
├── AGENTS.md                 # اتفاقية العمل المشتركة وقواعد الموافقات وتصميم Apple
├── CLAUDE.md                 # يُحيل إلى AGENTS.md
├── README.md                 # مدخل المشروع المختصر
├── render.yaml               # مرآة إعدادات خدمة Render الإنتاجية
├── .env.example              # نموذج المتغيرات البيئية (لا ترفع .env أبداً)
├── .github/workflows/        # ci.yml و render-readiness-smoke.yml
├── prisma/
│   ├── schema.prisma         # المصدر المعتمد للبيانات (125 نموذجاً، 64 enum)
│   └── migrations/           # 94 migration
├── scripts/
│   ├── check-settings.cjs    # فحص الإعدادات قبل migrations عند التشغيل في الإنتاج
│   ├── migrate-deploy.cjs    # تشغيل migrations عبر DIRECT_URL أو رابط Neon المباشر
│   └── verify-openapi-routes.cjs  # فحص مطابقة المسارات والصلاحيات مع docs/openapi.json
├── src/                      # الخلفية (NestJS 11 — 32 مجلداً، 52 controller)
│   ├── app.module.ts         # تسجيل الوحدات
│   ├── app.setup.ts          # CSP، الترويسات الأمنية، وخدمة admin-v2/ على /admin/
│   ├── config/env.ts         # قراءة والتحقق من المتغيرات البيئية
│   ├── cli/create-owner.ts   # إنشاء حساب المالك الأول
│   └── events/outbox-worker.ts  # عامل الـ Transactional Outbox
├── frontend/                 # لوحة الموظفين (React 19 + Vite 8 + Tailwind 4)
│   ├── README.md
│   └── src/features/         # 27 وحدة ميزة
├── admin-v2/                 # ناتج بناء frontend/ (مستثنى من Git)
├── test/                     # 59 اختبار E2E + مجلد test/ui/ (10 اختبارات Playwright)
└── docs/                     # 158+ وثيقة — ابدأ من docs/README.md
```

---

## 3. الإعداد والتشغيل المحلي

```bash
# 1) تثبيت الاعتماديات للخلفية والواجهة
npm ci
npm ci --prefix frontend

# 2) إعداد البيئة المحلية
cp .env.example .env
# عدّل DATABASE_URL وولّد JWT_ACCESS_SECRET بـ: openssl rand -base64 48

# 3) تطبيق migrations على قاعدة محلية/فارغة
npx prisma migrate deploy

# 4) بناء الواجهة والخلفية (يبني React إلى admin-v2/ ثم الخلفية إلى dist/)
npm run build

# 5) إنشاء حساب المالك الأول (مرة واحدة فقط)
OWNER_PHONE=+249912345678 OWNER_PASSWORD='كلمة-مرور-طويلة-وفريدة' npm run owner:create

# 6) تشغيل الخلفية بوضع التطوير
npm run start:dev
```

- الواجهة والخلفية تُخدمان من نفس المنفذ: `http://localhost:3000/admin/`.
- لتطوير الواجهة بسرعة مع Hot Reload: `npm run dev --prefix frontend`.
- لتشغيل عامل الأحداث (Outbox Worker) في عملية منفصلة عند الحاجة: `npm run start:outbox-worker`.

---

## 4. المتغيرات البيئية (`src/config/env.ts`)

| المتغير | إلزامي؟ | الافتراضي / القواعد |
|---|---|---|
| `NODE_ENV` | لا | `development` \| `test` \| `production` |
| `PORT` | لا | `3000` (عدد صحيح بين `1` و`65535`) |
| `DATABASE_URL` | للتشغيل الفعلي | يبدأ بـ `postgresql://` أو `postgres://`. غير مطلوب لإقلاع `/health/live` |
| `DIRECT_URL` | لا | يُستخدم فقط بواسطة `scripts/migrate-deploy.cjs` لتجاوز الـ pooler عند تطبيق migrations |
| `JWT_ACCESS_SECRET` | **نعم** | `32` حرفاً على الأقل؛ التطبيق لا يقلع بدونه |
| `ACCESS_TOKEN_TTL_SECONDS` | لا | `900` (بين `60` و`3600`) |
| `REFRESH_TOKEN_TTL_DAYS` | لا | `30` (بين `1` و`90`) |
| `OTP_SENDER` | لا | `disabled` في الإنتاج (إلزامي!)، `log` في التطوير، `memory` في الاختبار |
| `CORS_ORIGINS` | لا | أصول مفصولة بفاصلة بصيغة `https://host` بدون مسار أو شرطة مائلة أخيرة (يتقدم على `FRONTEND_DOMAIN`) |
| `FRONTEND_DOMAIN` | لا | اسم قديم للتوافق مع v1 عند غياب `CORS_ORIGINS` |
| `WHATSAPP_CLOUD_ACCESS_TOKEN` | لا | يتحقق النظام فقط من وجوده (لا يُخزَّن ولا يُسجَّل) |
| `WHATSAPP_WEB_ENABLED` | لا | `false` افتراضياً؛ عند `true` يعمل ربط الأرقام |
| `WHATSAPP_SESSION_KEY` | لا | 32 بايت عشوائي بصيغة base64 (44 حرفاً). عند تركه فارغاً يُشتق المفتاح من `JWT_ACCESS_SECRET` — تغيير المفتاح المستخدم يفك ربط كل الأرقام |

---

## 5. قواعد التطوير الأساسية

1. **نادٍ واحد، عدة فروع:** لا تُضف أي عمود `tenant_id` أو كلمة `tenant` في `prisma/schema.prisma` أو `prisma/migrations/` — يفحص CI ذلك تلقائياً ويفشل عند وجوده.
2. **ملكية الجداول والدفتر المالي:** كل وحدة تكتب في جداولها فقط. الكتابة في الدفتر المحاسبي تتم حصراً عبر `LedgerService` (`src/finance/`).
3. **لا تُلغِ التوافق مع OpenAPI:** أي إضافة أو تعديل لمسار controller أو صلاحية `@RequirePermission` يستوجب تحديث [`openapi.json`](openapi.json) والتحقق عبر `npm run api:verify`.
4. **CSP صارمة:** لا تُضف سكربتات مضمّنة (`inline scripts`) أو `style=""` أو استثناءات CSP في `frontend/`.
5. **قاعدة تصميم Apple (`AGENTS.md` §12):** قبل بناء أو تعديل أي شاشة، اقرأ [`features/APPLE-DESIGN-FOR-NEW-SCREENS.md`](features/APPLE-DESIGN-FOR-NEW-SCREENS.md) واستخدم المكونات المشتركة (يتحقق منه `frontend/src/shared/ui/appleScreens.test.ts`).
6. **الأمان والموافقة:** تغييرات المال، الدفتر، الصلاحيات، المصادقة، الـ migrations، الأسرار، وتشغيل الاختبارات/CI تتطلب موافقة صريحة من المالك وفق [`../AGENTS.md`](../AGENTS.md) §2 و§7 و§8.
7. **عدم تتبع نواتج التشغيل:** لا تلتزم بملفات `.env` أو `dist/` أو `admin-v2/` أو `test-results/`.
