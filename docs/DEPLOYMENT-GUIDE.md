# دليل النشر والتشغيل الموحّد (`DEPLOYMENT-GUIDE`)

> **آخر تحديث:** `2026-12-30` — موحّد من [`../render.yaml`](../render.yaml) و[`../scripts/migrate-deploy.cjs`](../scripts/migrate-deploy.cjs) و[`RENDER-READINESS-VERIFICATION.md`](RENDER-READINESS-VERIFICATION.md) و[`OWNER-BOOTSTRAP-RUNBOOK.md`](OWNER-BOOTSTRAP-RUNBOOK.md).
> **تنبيه صلاحيات (`AGENTS.md` §2 و§7):** أي نشر، أو تغيير إعدادات إنتاج، أو تطبيق migration على قاعدة الإنتاج، أو تشغيل يدوي لسير عمل، أو وصول لبيانات الإنتاج يتطلب **موافقة صريحة من المالك**.

---

## 1. البنية الإنتاجية

| المكوّن | الإعداد | ملاحظات |
|---|---|---|
| **الاستضافة** | Render Web Service (`arimasgym`، `srv-dcan75e8bjmc73anv25g`، Frankfurt) | أُنشئت من لوحة Render؛ [`../render.yaml`](../render.yaml) مرآة لها — أبقِ الاثنين متطابقين |
| **النطاق** | `https://www.arimasgym.com` (`arimasgym.com` يحوّل `301`) | API ولوحة `/admin/` يُخدمان من نفس الأصل (لا يُستخدم `api.arimasgym.com`) |
| **قاعدة البيانات** | Neon PostgreSQL 18 (`eu-central-1`) | التطبيق يستخدم رابط الـ pooler عبر `DATABASE_URL` |
| **الإصدار** | Node `22.23.5` | مع `NODE_ENV=production` |
| **النشر التلقائي** | فرع `main` (`autoDeploy: true`) | **كل دمج إلى `main` ينشر تلقائياً ويشغّل الـ migrations!** |

---

## 2. أوامر البناء والتشغيل

- **Build Command:** `npm install && npm run prisma:generate && npm run build`
  - يبني `frontend/` (React) إلى `admin-v2/` ثم يبني الخلفية إلى `dist/`.
  - أدوات البناء اللازمة موجودة بما ينجح تحت `NODE_ENV=production` (في CI يُضبط `npm_config_include=dev` لضمان عدم سقوط `vite`/`typescript`).
- **Start Command:** `npm run start:prod`
  - ينفّذ `node scripts/check-settings.cjs && node scripts/migrate-deploy.cjs && node dist/main`.
  - يفحص `scripts/check-settings.cjs` الإعدادات أولاً، فإن كان أحدها غير صحيح توقف النشر قبل أي تغيير في قاعدة البيانات وبقيت النسخة السابقة تعمل.
  - يختار `scripts/migrate-deploy.cjs` الاتصال المباشر (غير الـ pooler) بالترتيب التالي:
    1. `DIRECT_URL` إذا كان مضبوطاً.
    2. تحويل مضيف Neon pooler (`<endpoint>-pooler.<region>…neon.tech`) إلى المضيف المباشر تلقائياً.
    3. وإلا استخدام `DATABASE_URL` كما هو.
  - لا يطبع السكربت أي سر أو كلمة مرور؛ يطبع اسم المضيف فقط.
- **Health Check Path:** `/health/ready` (يتحقق من اتصال PostgreSQL بمهلة `2000ms`؛ بينما `/health/live` و`/health` يفحصان حياة العملية فقط دون لمس القاعدة).

---

## 3. المتغيرات البيئية المطلوبة في الإنتاج

| المتغير | الحالة في الإنتاج |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22.23.5` |
| `DATABASE_URL` | رابط Neon PostgreSQL (في لوحة Render فقط — لا يُحفظ في Git) |
| `DIRECT_URL` | اختياري وموصى به إذا تغيّر مزوّد الـ pooler |
| `JWT_ACCESS_SECRET` | سر عشوائي قوي `32` حرفاً على الأقل (مولَّد في Render) |
| `CORS_ORIGINS` | `https://www.arimasgym.com,https://arimasgym.com` |
| `OTP_SENDER` | **`disabled`** إلزامياً (الكود يرفض الإقلاع في الإنتاج بغير ذلك) |
| `WHATSAPP_WEB_ENABLED` / `WHATSAPP_SESSION_KEY` | اختياريان؛ المفتاح 32 بايت عشوائياً بصيغة base64 (44 حرفاً)، وأي صيغة أخرى توقف النشر؛ عند تركه فارغاً يُشتق من `JWT_ACCESS_SECRET`؛ تغيير المفتاح المستخدم يفك ربط جميع الأرقام |

---

## 4. الأدلة التشغيلية المتخصصة

تجنّباً للتكرار، التفاصيل الإجرائية الحساسة محفوظة في ملفاتها المتخصصة:

- **إنشاء حساب المالك الأول:** [`OWNER-BOOTSTRAP-RUNBOOK.md`](OWNER-BOOTSTRAP-RUNBOOK.md) (أمر لمرة واحدة من Render Shell بكلمة مرور مخفية وتفعيل `mustChangePassword=true`).
- **التحقق من الجاهزية دون تعديل بيانات:** [`RENDER-READINESS-VERIFICATION.md`](RENDER-READINESS-VERIFICATION.md) عبر سير العمل اليدوي `.github/workflows/render-readiness-smoke.yml`.
- **تاريخ نقل لوحة التحكم إلى `/admin/`:** [`ADMIN-V2-CUTOVER-CHECKLIST.md`](ADMIN-V2-CUTOVER-CHECKLIST.md).

---

## 5. مخاطر وقواعد أمان قبل كل دمج أو نشر

1. **خطر الـ migrations التلقائية:** بما أن `autoDeploy: true` و`start:prod` يشغّل `prisma migrate deploy`، فإن أي PR يحتوي migration يُعد تغييراً إنتاجياً فور دمجه على `main`. يجب توثيق التوافق وخطة التراجع والنسخ الاحتياطي قبل الموافقة (`AGENTS.md` §8).
2. **التراجع (Rollback):**
   - تغييرات الكود فقط: أعد نشر الإصدار السابق من Render أو ارجع الـ commit عبر PR.
   - تغييرات قاعدة البيانات: الـ migrations في Prisma أمامية فقط؛ استخدم استراتيجية Expand/Contract ولا تعتمد على الحذف العكسي التلقائي.
3. **قاعدة البيانات الفارغة عند أول تأسيس:** كانت قاعدة v1 القديمة تستخدم أسماء جداول مختلفة؛ بيئة جديدة تحتاج قاعدة فارغة لتطبيق الـ 94 migration بنجاح.
4. **عامل الـ Outbox:** عند تفعيل المعالجة الخلفية في بيئة منفصلة، يُشغَّل عبر `npm run start:outbox-worker` (راجع [`features/EVT-002-worker-operations-readiness.md`](features/EVT-002-worker-operations-readiness.md)).
5. **فجوات جاهزية متبقية قبل التشغيل الكامل:** النسخ الاحتياطي الآلي مع اختبار الاستعادة (RPO/RTO)، ومراقبة الأخطاء المركزية، واختبار التحمّل (راجع [`CURRENT-STATE-2026-12.md`](CURRENT-STATE-2026-12.md) §5).
