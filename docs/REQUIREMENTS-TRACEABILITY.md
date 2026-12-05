# مصفوفة تتبع المتطلبات — ARIMAS GYM

تربط كل قدرة بالواجهة وAPI والخدمة والبيانات والصلاحيات والاختبارات. لا تعني كتابة المسار أن القدرة منشورة أو متحققة تشغيلياً.

| المعرّف | القدرة | الواجهة | API | المجال / البيانات | الصلاحية | الاختبار | الحالة الحالية |
|---|---|---|---|---|---|---|---|
| AUTH-07 | تغيير كلمة المرور الذاتية | زر كلمة المرور في لوحة الويب | `POST /auth/password` | Auth / `users`, `refresh_tokens`, `audit_logs` | جلسة الموظف نفسه | `operations.e2e-spec.ts` | CI verified على فرع التنفيذ |
| IAM-10 | تغيير دور وفرع الموظف | الإدارة > الموظفون > تعديل | `PUT /staff/:id/assignments` | Org / `staff_assignments` | `staff.manage` مع قواعد المنح | `operations.e2e-spec.ts` | CI verified على فرع التنفيذ |
| ORG-15 | تعديل/إيقاف فرع | الإدارة > الفروع > تعديل | `PATCH /branches/:id` | Org / `branches`, `audit_logs` | `branch.manage` | `operations.e2e-spec.ts` + `test/ui/admin.spec.cjs` | CI + Browser E2E verified على فرع التنفيذ؛ غير منشور |
| MEM-17 | تعديل ملف العضو | الأعضاء > تفاصيل العضو > تعديل | `PATCH /members/:id` | Members / `members`, `audit_logs` | `member.write` + نطاق الفرع | `operations.e2e-spec.ts` + `test/ui/admin.spec.cjs` | CI + Browser E2E verified على فرع التنفيذ؛ غير منشور |
| MEM-18 | نقل العضو بين الفروع | الأعضاء > تفاصيل العضو > نقل | `POST /members/:id/transfer` | Members / `members`, `audit_logs`, ledger read | `member.write` + فرعا المصدر والهدف ضمن النطاق | `operations.e2e-spec.ts` + `test/ui/admin.spec.cjs` | CI + Browser E2E verified على فرع التنفيذ؛ غير منشور |
| SUB-23 | تجديد الاشتراك بعد الحالي | الأعضاء > الاشتراكات | `POST /subscriptions` | Subscriptions / `subscriptions`, `journal_entries`, `journal_lines` | `subscription.sell` + Idempotency-Key | `operations.e2e-spec.ts` | CI verified على فرع التنفيذ |
| RPT-39 | تقرير الاشتراكات المنتهية | التقارير > تنتهي خلال 7 أيام | `GET /reports/expiring` | Reports / `subscriptions`, `members`, `branches` | `report.view` + نطاق الفرع | `operations.e2e-spec.ts` | CI verified على فرع التنفيذ |
| RPT-41 | ميزان المراجعة | التقارير > ميزان المراجعة | `GET /reports/trial-balance` | Reports / `journal_entries`, `journal_lines` | `report.view` | `operations.e2e-spec.ts` + `test/ui/admin.spec.cjs` | واجهة وBrowser E2E verified على فرع التنفيذ؛ غير منشور |
| AUD-43 | عرض سجل التدقيق | التقارير > سجل التدقيق | `GET /audit-logs` | Audit / `audit_logs` | `audit.read` + نطاق الفرع | `operations.e2e-spec.ts` + `test/ui/admin.spec.cjs` | واجهة وBrowser E2E verified على فرع التنفيذ؛ غير منشور |

| FIN-CURRENCY | فصل ذمم العضو حسب العملة | ملف العضو، كشف الحساب، المدينون، الاستقبال | `GET /members/:id`, `GET /members/:id/statement`, `GET /reports/debtors`, `POST /check-ins`, `POST /payments`, `POST /subscriptions` | Finance / `journal_entries`, `journal_lines`, `payments` | صلاحية المجال + نطاق الفرع | `operations.e2e-spec.ts` + `test/ui/admin.spec.cjs` | CI + API E2E + Browser E2E verified على فرع التنفيذ؛ غير منشور |\n\n## قواعد الربط

- كل عملية كتابة تمر عبر خدمة المجال المالكة للبيانات، ولا تكتب الواجهة مباشرة إلى قاعدة البيانات.
- `LedgerService` هو الكاتب الوحيد للقيود المالية؛ لا تنشأ جداول أو خدمات دفتر أستاذ موازية.
- الأرقام المالية `Decimal/NUMERIC` وتُنقل كسلاسل نصية؛ لا تستخدم JavaScript `Number` في الحسابات المالية.
- كل قراءة أو كتابة مرتبطة بفرع تفرض نطاق الفرع على الخادم، لا على إخفاء عناصر الواجهة فقط.
- لا `tenant_id` في النواة التشغيلية الحالية؛ SaaS Control Plane يبقى منفصلاً.
- أي ميزة لا تملك اختباراً آلياً، وصلاحيات، ومعيار قبول واضحاً لا تُصنّف `DONE`.

## حالات غير مثبتة

- أضيفت أربعة اختبارات Playwright للوحة: تعديل الفرع، تعديل/نقل العضو، عرض التقارير، وإظهار الدين متعدد العملات في الاستقبال. تستخدم API mocks؛ اختبارات Backend/DB منفصلة في `operations.e2e-spec.ts`. اجتازت المجموعة مع بقية CI على commit `ada32242`.
- واجهات Flutter للعضو والموظف غير مبنية.
- واجهة OTP العضو موجودة كـ API فقط، ومزود الإرسال الإنتاجي معطل وفق D-4.
- التحقق التشغيلي من هذه التغييرات يتطلب نشرًا لاحقاً وخطوات قبول مقصودة؛ لم يحدث هنا.