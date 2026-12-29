# المعمارية من الألف إلى الياء: arimas-gym-one

> **الحالة:** مطابقة للكود في هذا المستودع بتاريخ 2026-12-04. كل ما يقال عنه «مبني» عليه اختبار في `src/**/*.spec.ts` أو `test/*.e2e-spec.ts`. ما لم يُبنَ مذكور صراحةً في القسم 16.
> **المصادر:** [`SCOPE.md`](SCOPE.md)، وحزمة المالك [`plan/`](plan/)، والمطابقة [`PLAN-RECONCILIATION.md`](PLAN-RECONCILIATION.md)، والمسح [`OPEN-SOURCE-SURVEY.md`](OPEN-SOURCE-SURVEY.md).

## 1. القرارات التي بُنيت عليها

| # | القرار | المصدر |
|---|---|---|
| A-1 | نادٍ واحد، مالك واحد، عدة فروع؛ لا tenants ولا `tenant_id` ولا RLS | المالك |
| A-2 | Modular Monolith: NestJS 11 + Prisma 6 + PostgreSQL (16 أصلاً؛ الإنتاج على Neon PostgreSQL 18 منذ 2026-12-06 وCI على 18) ، Node 22 | المالك |
| A-3 | دفتر أستاذ مزدوج القيد قبل المدفوعات، وصندوق لكل فرع (R-1) | توصيتي، اعتمدها المالك بقوله «لا تسأل فقط نفذ» |
| A-4 | خطة لفرع أو لمجموعة فروع أو لكل الفروع (R-2) | كذلك |
| A-5 | صلاحيات ثابتة في الكود مربوطة بالأدوار، بلا أدوار مخصصة (R-3) | كذلك |
| A-6 | QR موقّع، صالح 60 ثانية، يُقبل مرة واحدة (R-4) | كذلك |
| A-7 | كل محاولة دخول تُسجَّل، المقبولة والمرفوضة مع السبب (R-5) | كذلك |
| A-8 | مفتاح Idempotency إلزامي لكل بيع ودفع واسترداد (R-6) | كذلك |
| A-9 | نقل العضو بين الفروع دون هوية جديدة؛ الدمج لاحقاً (R-7) | كذلك |
| A-10 | Correlation ID وأدوار الفاعل في كل سطر تدقيق (R-8)، وESLint في CI (R-10) | كذلك |
| A-11 | دخول العضو بـ OTP عبر واجهة مزوّد قابلة للاستبدال؛ مُعطّل في الإنتاج حتى يُختار مزوّد | S-3 |
| A-12 | لوحة ويب للموظفين أولاً، عربية RTL، تُقدَّم من نفس الخادم على `/admin/` | S-5 |

## 2. الصورة العامة

```mermaid
flowchart LR
  subgraph Clients
    W["لوحة الموظفين /admin<br/>(HTML+JS، RTL)"]
    K["كشك الدخول<br/>(حساب KIOSK)"]
    M["تطبيق العضو<br/>(Flutter، لاحقاً)"]
  end
  subgraph API["NestJS API (Modular Monolith)"]
    G["Guards: Throttler → Auth (token + DB check) → Permissions"]
    I["Interceptor: Idempotency"]
    MODS["وحدات المجال"]
  end
  DB[("PostgreSQL 18 (Neon)<br/>Prisma + SQL triggers")]
  OTP["مزوّد OTP<br/>(واجهة OtpSender)"]
  W -->|"Bearer staff token"| G
  K -->|"Bearer staff token"| G
  M -->|"Bearer member token"| G
  G --> I --> MODS --> DB
  MODS -.-> OTP
```

**النشر:**
- خدمة Render واحدة تشغّل `node dist/main`.
- `prisma migrate deploy` قبل كل نشر.
- قاعدة PostgreSQL مُدارة.
- لا Redis ولا طوابير في هذا الإصدار؛ لا حاجة لهما بعد.

## 3. الوحدات وحدودها

| الوحدة | المجلد | تملك الجداول | المسارات |
|---|---|---|---|
| Health | `src/health` | — | `/health/live`، `/health/ready` |
| Auth (الموظفون) | `src/auth` | `users` (كلمة المرور)، `refresh_tokens` | `/auth/*` |
| Org | `src/org` | `branches`، `staff_assignments` | `/branches`، `/staff` |
| Members + Leads | `src/members` | `members`، `leads`، `lead_follow_ups` | `/members`، `/leads` |
| Plans + Subscriptions | `src/subscriptions` | `plans`، `plan_branches`، `subscriptions`، `subscription_freezes` | `/plans`، `/subscriptions` |
| Finance | `src/finance` | `ledger_accounts`، `journal_entries`، `journal_lines`، `payments`، `cash_sessions`، `branch_counters` | `/payments`، `/cash-sessions` |
| Attendance | `src/attendance` | `access_decisions`، `used_qr_nonces` | `/check-ins` |
| Entitlements | `src/entitlements` | — (دالة نقية تقرأ شروط الاشتراك المنسوخة وقت البيع) | — |
| Member app | `src/member-app` | `otp_challenges` | `/member/*` |
| Reports + Audit | `src/reports`، `src/audit` | `audit_logs` (كتابة عبر AuditService فقط) | `/reports/*`، `/audit-logs` |
| Imports | `src/imports` | — (تكتب عبر جداول الأعضاء والاشتراكات والدفتر) | `/imports/members` |
| Common | `src/common` | `idempotency_keys` | — |

**قاعدتان:**
- لا تكتب وحدة في جداول وحدة أخرى إلا عبر خدمتها.
- الدفتر يُكتب فقط من `LedgerService`.

## 4. نموذج البيانات

```mermaid
erDiagram
  branches ||--o{ staff_assignments : "دور في فرع"
  users ||--o{ staff_assignments : ""
  users ||--o| members : "حساب العضو"
  users ||--o{ refresh_tokens : ""
  branches ||--o{ members : "الفرع الأساسي"
  branches ||--o{ plans : "خطة فرع (أو null = كل الفروع)"
  plans ||--o{ plan_branches : "SELECTED_BRANCHES"
  members ||--o{ subscriptions : ""
  plans ||--o{ subscriptions : "نسخة السعر والوصول وقت البيع"
  subscriptions ||--o{ subscription_freezes : ""
  members ||--o{ payments : ""
  payments ||--o| payments : "استرداد من"
  cash_sessions ||--o{ payments : "نقد"
  journal_entries ||--|{ journal_lines : "متوازن"
  journal_entries ||--o| journal_entries : "قيد عكسي"
  members ||--o{ journal_lines : "ذمم العضو 1100"
  payments ||--|| journal_entries : ""
  members ||--o{ access_decisions : ""
  branches ||--o{ access_decisions : ""
  branches ||--o{ leads : ""
  leads ||--o{ lead_follow_ups : ""
  leads |o--o| members : "تحويل"
```

**ضمانات قاعدة البيانات (migration `20261204180000_operations_finance`):**

| الضمان | الآلية |
|---|---|
| القيود والسطور وسجل التدقيق وقرارات الدخول لا تُعدَّل ولا تُحذف | Trigger `forbid_change` على UPDATE/DELETE |
| كل قيد متوازن وله سطران على الأقل | Constraint triggers مؤجلة حتى COMMIT |
| السطر إما مدين أو دائن، ولا سالب | CHECK `journal_lines_one_side_chk` |
| مبلغ الدفعة موجب؛ سعر البيع ≤ سعر الخطة؛ النهاية ≥ البداية؛ الجلسات ≥ 0 | CHECK على `payments` و`subscriptions` |
| صندوق مفتوح واحد لكل فرع | UNIQUE (`branch_id`, `open_marker`)، و`open_marker` = 'OPEN' أو NULL |
| الدفعات والمرتجعات لا تُعدَّل ولا تُحذف (migration `20261207120000_payment_cash_session_immutability`) | Trigger `forbid_change` على `payments` |
| الصندوق يتغيّر مرة واحدة فقط: إغلاق كامل (الحقول كلها، `difference` = المعدود − المتوقع، `open_marker` = NULL)؛ بعد الإغلاق لا تعديل، ولا حذف أبداً | Trigger `guard_cash_session_change` على `cash_sessions` |
| رقم إيصال فريد لكل فرع | عدّاد `branch_counters` بـ `INSERT … ON CONFLICT … RETURNING` |
| رمز QR لا يُستخدم مرتين | PK على `used_qr_nonces.nonce` |
| لا عمود tenant | فحص في CI |

**المال والتواريخ:**
- المبالغ `NUMERIC` وتُنقل كنصوص `"15000.00"`، ولا float.
- تواريخ الاشتراك `DATE` بتوقيت الفرع.
- «اليوم» يُحسب بـ `Africa/Khartoum` أو منطقة الفرع، لا بـ UTC.

## 5. الهوية والجلسات

| | الموظف | العضو |
|---|---|---|
| الدخول | هاتف أو بريد + كلمة مرور (scrypt) | رمز OTP من 6 أرقام، صالح 5 دقائق، 5 محاولات، 5 رموز/ساعة |
| Access token | JWT HS256، `aud=staff`، 15 دقيقة | JWT HS256، `aud=member`، 15 دقيقة |
| Refresh token | عشوائي، يُخزَّن SHA-256، يُدوَّر في كل تجديد | نفس الآلية، `audience=MEMBER` |
| إعادة استخدام توكن مستهلك | تُبطل العائلة كلها وتُسجَّل في التدقيق | نفس الشيء |
| كل طلب | تُقرأ الحالة والأدوار والفروع من القاعدة | تُقرأ حالة العضو والمستخدم |
| حد المحاولات | 5/دقيقة/IP للدخول | 5/دقيقة لطلب الرمز، 10 للتحقق |

**قواعد مشتركة:**
- توكن الموظف لا يفتح مسارات العضو، والعكس.
- `trust proxy = 1` كي يُحسب IP العميل خلف Render.
- إنشاء المالك الأول: `npm run owner:create`. يعمل مرة واحدة ويستخدم advisory lock.

## 6. الأدوار والصلاحيات والنطاق

| الصلاحية | OWNER | BRANCH_MANAGER | RECEPTIONIST | ACCOUNTANT | TRAINER | KIOSK |
|---|---|---|---|---|---|---|
| branch.manage، plan.manage | ✓ | | | | | |
| staff.manage | ✓ | ✓ (استقبال/مدرب/كشك في فروعه فقط) | | | | |
| member.read | ✓ | ✓ | ✓ | ✓ | ✓ | |
| member.finance.read | ✓ | ✓ | ✓ | ✓ | | |
| member.write، lead.manage | ✓ | ✓ | ✓ | | | |
| subscription.sell، subscription.freeze | ✓ | ✓ | ✓ | | | |
| subscription.cancel، discount.apply | ✓ | ✓ | | | | |
| payment.collect، cash.session | ✓ | ✓ | ✓ | ✓ | | |
| payment.refund، report.view، audit.read | ✓ | ✓ | | ✓ | | |
| import.run | ✓ | ✓ | | | | |
| checkin.history.read | ✓ | ✓ | ✓ | | | |
| checkin.record | ✓ | ✓ | ✓ | | | ✓ |

**النطاق:**
- **المالك:** المالك، أو أي تعيين بلا فرع، يرى كل الفروع. غيرهما يرى اتحاد فروعه.
- **الكتابة باسم فرع خارج النطاق:** ترجع 403.
- **قراءة كيان خارج النطاق بمعرّفه:** ترجع 404 حتى لا تُكشف المعرّفات (IDOR). مختبر في `operations.e2e-spec.ts`.
- **حماية المالك:** لا يمكن تعطيل آخر مالك، ولا يغيّر الموظف أدواره بنفسه.
- **تعديل الموظف** (منذ 2026-12-05، P0-2 في [`BLUEPRINT-v1.md`](BLUEPRINT-v1.md)):
  - `PATCH /staff/:id`: تعديل بيانات حساب موظف آخر فقط؛ الهاتف والبريد فريدان (409).
  - `PATCH /staff/me`: تعديل الاسم والهاتف والبريد للحساب الحالي بصلاحية `staff.self.update` فقط. لا يغيّر الدور أو التكليف أو الحالة أو كلمة المرور.
  - كلا المسارين يستخدمان `AuditService` وحدث Outbox لا يحمل القيم الشخصية؛ يُسجَّل `STAFF_UPDATED` بالحقول التي تغيّرت فقط.
  - `POST /staff/:id/password`: كلمة مرور مؤقتة لموظف آخر، وتُنهى كل جلساته (refresh). لا يعمل على النفس (403)؛ كلمة مرورك عبر `POST /auth/password`. يُسجَّل `STAFF_PASSWORD_RESET` بلا الكلمة.
  - كلاهما في حدود من يستطيع إدارته: المدير لا يصل إلى المالك ولا إلى أدوار المالك (404).
  - حد معروف: access token الصادر قبل إعادة التعيين يبقى صالحاً حتى انتهاء مدته (15 دقيقة)، كما في التعطيل.
  - في اللوحة: زر «تعديل» لكل موظف يفتح البيانات، والدور والفرع (لموظف بدور واحد غير المالك)، وكلمة المرور المؤقتة.

## 7. الأعضاء والعملاء المحتملون

- **ملف العضو:** واحد لكل شخص، والهاتف بصيغة E.164 فريد. التكرار ممنوع من القاعدة.
- **الفرع الأساسي:** يحدد من يدير العضو. استخدام فروع أخرى يحكمه وصول الاشتراك عند الباب.
- **النقل:** `POST /members/:id/transfer` يغيّر الفرع الأساسي، ويحتفظ بالرقم والتاريخ والرصيد.
- **كشف الحساب:** `GET /members/:id/statement` يعرض كل حركة على حساب ذمم العضو مع الرصيد الجاري.
- **العملاء المحتملون (F-32):** مراحلهم: جديد ← تم التواصل ← تجربة ← عضو، أو مفقود. التحويل لعضو في معاملة واحدة، ولا يتكرر.

## 8. الخطط والاشتراكات

```mermaid
stateDiagram-v2
  [*] --> UPCOMING: بيع بتاريخ مستقبلي
  [*] --> ACTIVE: بيع
  UPCOMING --> ACTIVE: بلوغ تاريخ البدء
  ACTIVE --> FROZEN: تجميد
  FROZEN --> ACTIVE: إلغاء التجميد (+ أيام التجميد حتى الحد)
  ACTIVE --> EXPIRED: مرور تاريخ النهاية
  ACTIVE --> CANCELLED: إلغاء (قيد عكسي للبيع)
  FROZEN --> CANCELLED
  UPCOMING --> CANCELLED
```

- **حالة EXPIRED:** لا تُخزَّن، بل تُحسب من التاريخ عند القراءة. لذلك لا توجد مهمة ليلية قد تفشل.
- **التجديد:** إن لم يُحدَّد تاريخ البدء، يبدأ الاشتراك الجديد في اليوم التالي لنهاية الاشتراك الحالي.
- **الخصم:** سعر أقل من سعر الخطة يحتاج `discount.apply`، ولا يُقبل سعر أعلى منها.
- **التجميد:** حتى `maxFreezeDays` من الخطة، والافتراضي 30 يوماً. تاريخ النهاية يتحرك بعدد أيام التجميد الفعلية.

## 9. المالية

| الحدث | القيد |
|---|---|
| بيع اشتراك | مدين 1100 ذمم العضو / دائن 4000 إيراد الاشتراكات |
| دفعة | مدين 1000/1010/1020/1030 حسب الطريقة / دائن 1100 |
| استرداد | مدين 1100 / دائن حساب الطريقة الأصلية |
| إلغاء اشتراك | قيد عكسي لقيد البيع؛ المدفوع يبقى رصيداً دائناً للعضو حتى يُسترد |
| عجز/زيادة الصندوق | مدين/دائن 5900 مقابل 1000 بالفرق |
| رصيد افتتاحي (استيراد) | مدين 1100 / دائن 3000 |

- **رصيد العضو:** مجموع المدين ناقص الدائن على 1100 لهذا العضو. إن كان موجباً فعلى العضو دين، والدخول يُرفض (F-37).
- **النقد:** أي عملية نقدية تحتاج صندوقاً مفتوحاً في الفرع.
- **إغلاق الصندوق:** المتوقع = رصيد البداية + النقد المقبوض − النقد المسترد. الفرق يُرحَّل تلقائياً.
- **ميزان المراجعة:** `GET /reports/trial-balance` يعرض كل فرع ولكل عملة على حدة؛ لا تُجمع SDG وUSD أو غيرهما في إجمالي واحد، ويجب أن يتوازن كل صف فرع/عملة مستقلاً.

## 10. الحضور والدخول

```mermaid
flowchart TD
  S[مسح QR أو رقم عضوية] --> Q{QR؟}
  Q -->|نعم| V{التوقيع والصلاحية}
  V -->|فاشل| D1[DENIED: INVALID_QR / QR_EXPIRED]
  V -->|سليم| N{nonce جديد؟}
  N -->|لا| D2[DENIED: QR_REUSED]
  N -->|نعم| M
  Q -->|لا| M{العضو موجود ونشط؟}
  M -->|لا| D3[DENIED: MEMBER_NOT_FOUND / MEMBER_INACTIVE]
  M -->|نعم| R{دخل هنا خلال دقيقتين؟}
  R -->|نعم| A1[ALLOWED: DUPLICATE_RECENT بلا خصم جلسة]
  R -->|لا| B{عليه دين؟}
  B -->|نعم| D4[DENIED: OUTSTANDING_BALANCE]
  B -->|لا| SUB{اشتراك ساري اليوم؟}
  SUB -->|لا| D5[DENIED: NO_VALID_SUBSCRIPTION]
  SUB -->|مجمّد فقط| D6[DENIED: SUBSCRIPTION_FROZEN]
  SUB -->|نعم| BR{يشمل هذا الفرع؟}
  BR -->|لا| D7[DENIED: BRANCH_NOT_ALLOWED]
  BR -->|نعم| SE{جلسات متبقية؟}
  SE -->|لا| D8[DENIED: NO_SESSIONS_LEFT]
  SE -->|نعم| OK[ALLOWED: OK، خصم جلسة إن كانت محدودة]
```

- **القواعد:** دالة نقية `decideAccess` ولها اختبارات وحدة.
  - تحكم هي قواعد العضو: موجود ونشط، المسح المكرر، الدين.
  - حكم الاشتراكات (من «اشتراك ساري اليوم؟» إلى «جلسات متبقية؟») في `evaluateEntitlement` (`src/entitlements/evaluate.ts`، منذ 2026-12-05). الحجز وPT والخدمات ستُضاف إليها إجراءاتٍ جديدة، حتى لا تختلف القرارات بين الشاشات والأجهزة.
  - اختبار تكافؤ في `src/entitlements/evaluate.spec.ts` يقارن الباب بالقواعد قبل الاستخراج في أكثر من 22 ألف حالة.
- **التسلسل:** المسح يقفل صف العضو (`FOR UPDATE`) حتى لا يُخصم مسحان متزامنان مرتين.
- **التسجيل:** كل قرار يُحفظ في `access_decisions`، وهو جدول لا يُعدَّل.
- **الكشك (F-42):** حساب موظف بدور KIOSK، لا يملك إلا تسجيل الدخول.

## 11. تطبيق العضو (API جاهز، التطبيق لاحقاً)

| المسار | الوصف |
|---|---|
| `POST /member/auth/otp/request` | يرد 202 دائماً، حتى لغير الأعضاء (لا يكشف من هو عضو) |
| `POST /member/auth/otp/verify` | زوج توكنات بـ `aud=member` |
| `POST /member/auth/refresh` و`/logout` | |
| `GET /member/me` | الملف والاشتراكات والرصيد |
| `GET /member/me/qr` | رمز دخول جديد صالح 60 ثانية |
| `GET /member/me/visits` | آخر 50 زيارة |

**مزوّد OTP:**
- القيمة `OTP_SENDER=disabled` افتراضية في الإنتاج: دخول العضو يرد 503 حتى يُربط مزوّد SMS أو WhatsApp.
- القيمتان `log` و`memory` للتطوير والاختبار فقط، والتطبيق يرفض الإقلاع بهما في الإنتاج.

## 12. التقارير والتدقيق

- **`/reports/summary`:** لكل فرع: الإيراد، وصافي التحصيل حسب الطريقة، والحضور المقبول والمرفوض، والأعضاء والاشتراكات الجدد. يُحسب الإجمالي من نفس الأرقام فيطابق مجموع الفروع، وهذا مختبر.
- **تقارير أخرى:**
  - `/reports/expiring`: الاشتراكات المنتهية قريباً.
  - `/reports/debtors`: الأعضاء المدينون.
  - `/reports/trial-balance`: ميزان المراجعة لكل فرع وعملة، مع مجموع مدين/دائن وحالة التوازن لكل عملة.
- **سطر التدقيق:** يحمل الفاعل وأدواره والفرع ومعرّف الطلب `X-Request-Id`، وأحياناً القيم قبل وبعد. لا يحفظ أبداً كلمة مرور ولا توكن.

## 13. الاستيراد

**المسار:** `POST /imports/members` مع `{branchId, dryRun, csv}`.

**الأعمدة:** `full_name`، `phone`، `gender`، `plan_name`، `start_date`، `end_date`، `remaining_sessions`، `opening_balance`.

**القواعد:**
- يُفحص كل صف قبل الحفظ. إن وُجد خطأ واحد لا يُحفظ شيء، ويعود تقرير بالصف والحقل والسبب.
- الاشتراك المستورد مدفوع في النظام القديم، فلا يولّد قيد بيع.
- الرصيد الافتتاحي يولّد قيداً.

## 14. Idempotency

**المسارات:** `POST /subscriptions`، و`POST /payments`، و`POST /payments/:id/refund`. كلها تتطلب ترويسة `Idempotency-Key`.

**السلوك:**
- **التكرار بنفس المفتاح والجسم:** يعيد نفس الرد مع `Idempotent-Replay: true` دون تنفيذ ثانٍ.
- **نفس المفتاح بجسم مختلف:** يرد 422.
- **أثناء تنفيذ الطلب الأول:** يرد 409.
- **إن فشل الطلب الأول:** يُحذف المفتاح فيمكن إعادة المحاولة.

**الحد المعروف:** إن توقف الخادم بين حجز المفتاح وتنفيذ الطلب، يبقى المفتاح «قيد التنفيذ». على العميل حينها استخدام مفتاح جديد، ولا يُحتسب شيء مرتين.

## 15. الجودة والتشغيل

**CI (`.github/workflows/ci.yml`):**
1. PostgreSQL 18 فارغ.
2. `prisma validate`.
3. تطبيق كل الـ migrations.
4. التحقق أن المخطط يطابق الـ migrations.
5. فحص tenant.
6. ESLint.
7. typecheck.
8. build.
9. اختبارات الوحدة.
10. الاختبارات التكاملية على قاعدة حقيقية.

**الأمن في الطبقة:**
- تحقق DTO برفض الحقول غير المعروفة.
- `X-Frame-Options: DENY` و`nosniff` و`Referrer-Policy`.
- `Content-Security-Policy` صارمة على كل الردود (`script-src 'self'`، `style-src 'self'`، `connect-src 'self'`، `frame-ancestors 'none'`، بلا `unsafe-inline` ولا `unsafe-eval`). لوحة الموظفين لا تستخدم سكربت أو تنسيقاً مضمَّناً، فأي سكربت محقون لا يعمل، والرمز المسروق لا يُرسل إلى نطاق آخر.
- `Permissions-Policy` تمنع الكاميرا والميكروفون والموقع والدفع وUSB، و`Cross-Origin-Opener-Policy: same-origin`.
- `Strict-Transport-Security` (سنة، مع النطاقات الفرعية) في الإنتاج فقط.
- CORS بقائمة محددة.
- التطبيق لا يقلع بدون `JWT_ACCESS_SECRET` (32 حرفاً على الأقل).

**الإعدادات:**
- `.env.example`: كل المتغيرات.
- `render.yaml`: إعدادات النشر.

## 16. ما لم يُبنَ (بالترتيب المقترح)

| # | البند | السبب |
|---|---|---|
| 1 | مزوّد SMS/WhatsApp لرموز العضو | لم يُختر مزوّد؛ الواجهة جاهزة |
| 2 | تطبيقا Flutter للعضو والموظف | الـ API جاهز؛ الواجهة لاحقاً (P3) |
| 3 | النسخ الاحتياطي واختبار الاستعادة (RPO/RTO) | قرار تشغيلي عند اختيار قاعدة الإنتاج؛ شرط قبل الإطلاق في حزمة المالك |
| 4 | مراقبة الأخطاء (Sentry أو ما يماثله) والسجلات المنظّمة | غير مختار |
| 5 | المصادقة الثنائية للموظفين؛ واستعادة كلمة المرور ذاتياً (إعادة التعيين بيد المدير/المالك مبنية منذ 2026-12-05) | R-11، اختياري |
| 6 | دمج الأعضاء المكررين بمراجعة | R-7، لاحقاً |
| 7 | الحصص والتدريب الشخصي والموارد البشرية ونقطة البيع | P4 |
| 8 | بوابات الدفع والأجهزة والطباعة والعمل دون اتصال | P5 |
| 9 | التسويق والولاء والموقع العام | P6 |
| 10 | مراجعة أمنية مستقلة واختبار تحمّل | قبل أي ادعاء بالجاهزية للإنتاج |


## 17. Harness Engineering and controlled agent work

The repository's agent operating model is defined in `/AGENTS.md` (v2 proposed), [Harness Engineering Architecture](HARNESS-ENGINEERING-ARCHITECTURE.md), and the reusable [Agent Context and Change Handoff](AGENT-CONTEXT-HANDOFF.md). The broader engineering quality and delivery standard is [EEP-001 v1.2](EEP-001-v1.2.md), currently proposed pending reconciliation with the full v1.1 source and owner adoption.

Harness Engineering is a governance and verification model around coding agents, not a claim that a runtime agent orchestrator, autonomous repair service or centralized agent audit platform is currently implemented. Agents operate per mission with explicit capability grants; read/analyze/propose are distinct from file edits, commits, pushes, PR operations, merge, deployment, migrations and production access. The owner retains every merge decision and all reserved sensitive/production approvals.

A mission records its baseline SHA, scope, decisions, actions, exact validation evidence, untested areas, risks and handoff. Existing CI evidence is inspected by default; local checks or CI runs require the authorization stated in `AGENTS.md`. Implementation and verification remain separate states.
## Current-baseline reconciliation note

This document contains historical descriptions and dated snapshots. Do not treat its 2026-12-04 snapshot, module inventory, UI diagram or deployment notes as proof of the current implementation or production state. For current repository facts, inspect the exact main SHA and current source/configuration.

The current employee UI source is frontend/ (React + TypeScript + Vite + Tailwind CSS v4); its built output is served from admin-v2/ at /admin/. Earlier Vanilla JS/HTML/CSS descriptions in this document are historical and must not be used to identify the current UI source. The presence of source/build wiring does not establish production deployment or availability.

The supported database baseline in current repository configuration is PostgreSQL 18. The parenthetical PostgreSQL 16 statement in the older A-2 decision row is historical and is not the current supported baseline. The current product remains one organization with multiple branches; future SaaS readiness or the separate arimasgym-platform initiative does not mean multi-tenant isolation, tenant_id, RLS or a SaaS control plane exists here.
