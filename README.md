# arimas-gym-one

نظام لإدارة **نادٍ رياضي واحد له عدة فروع**. لا يوجد tenants ولا RLS: قاعدة بيانات واحدة لنادٍ واحد، والتقييد بالفرع يتم في طبقة التطبيق. منفصل تماماً عن منصة `arimasgym-platform` متعددة المستأجرين.

> **الحالة (2026-12-05):** النواة التشغيلية ولوحة الموظفين موجودتان. فرع التنفيذ الحالي يضيف إغلاق P0-7 (اختبارات API وواجهة لوحة الويب)، سجلات JSON منظمة، وفحوص Playwright. التغييرات في PR #6 ولم تُدمج أو تُنشر بعد.
> **ما لم يُبنَ/يُفعّل بعد:** تطبيقا Flutter، مزود OTP الإنتاجي، الفوترة وتخصيص الدفعات، والنسخ الاحتياطي والاستعادة. المراقبة الخارجية لم تُربط بعد.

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
| [`docs/EXECUTION-LOG.md`](docs/EXECUTION-LOG.md) | سجل التغييرات ونتائج CI وحدود النشر |
| [`docs/REQUIREMENTS-TRACEABILITY.md`](docs/REQUIREMENTS-TRACEABILITY.md) | ربط المتطلبات بالواجهة وAPI والبيانات والصلاحيات والاختبارات |
| [`docs/DASHBOARD-SCREEN-MAP.md`](docs/DASHBOARD-SCREEN-MAP.md) | خريطة شاشات لوحة الموظفين |
| [`docs/MEMBER-APP-SCREEN-MAP.md`](docs/MEMBER-APP-SCREEN-MAP.md) و[`docs/STAFF-APP-SCREEN-MAP.md`](docs/STAFF-APP-SCREEN-MAP.md) | خرائط التطبيقات المستقبلية وحالتها |
| [`docs/END-TO-END-WORKFLOWS.md`](docs/END-TO-END-WORKFLOWS.md) | تدفقات العمل من الدخول إلى المالية والحضور والتقارير |
| [`docs/OPERATIONS-AND-OBSERVABILITY.md`](docs/OPERATIONS-AND-OBSERVABILITY.md) | المراقبة والسجلات والنسخ الاحتياطي والاستعادة |

## المكدس

Node 22 · NestJS 11.2.12 · TypeScript 5.9.3 · Prisma 6.19.3 · PostgreSQL 16. كل الإصدارات مثبتة بالضبط في `package.json` و`package-lock.json`.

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
| `npm install --no-save --package-lock=false @playwright/test@1.65.0` ثم `npx playwright install chromium` و`npx playwright test` | فحوص لوحة الويب؛ API mocked في المتصفح، بينما اختبارات E2E أعلاه تختبر Backend/DB |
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
1. تشغيل PostgreSQL 16 فارغ.
2. `prisma validate`.
3. تطبيق الـ migrations.
4. التحقق أن المخطط يطابق الـ migrations.
5. فحص عدم وجود tenant.
6. ESLint.
7. typecheck.
8. build.
9. اختبارات الوحدة.
10. الاختبارات التكاملية.
11. فحص JavaScript للوحة الموظفين.
12. تثبيت Playwright وChromium وتشغيل اختبارات المتصفح الثلاثة.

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
