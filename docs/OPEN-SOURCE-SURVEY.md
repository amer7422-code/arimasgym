# مسح المشاريع مفتوحة المصدر

> **التاريخ:** 2026-12-04. **الطريقة:** بحث GitHub بعدة عبارات (gym management، fitness club، gym membership، class booking، access control، POS، CRM، workout، nutrition، exercise database، odoo/erpnext gym، nestjs gym). استنسختُ أبرز النتائج وقرأتُ الـ README وملف الترخيص في كل منها. لم أشغّل أي مشروع منها.
> **حدود المسح:**
> - الميزات المذكورة منقولة مما يقوله كل مشروع عن نفسه، ولم أتحقق أنها تعمل.
> - عدد النجوم وتاريخ آخر تحديث مأخوذان من GitHub في هذا اليوم.
> - استبعدتُ مستودعات بيئات Reinforcement Learning التي تحمل كلمة «gym».
> - استبعدتُ مستودعات HTML حديثة قليلة المحتوى عناوينها تسويقية (مثل «2026 AI Fitness Club»)، ومشاريع التخرج الصغيرة التي لا تضيف ميزة جديدة.

## 1. قاعدة الاستفادة: الترخيص يحدد الطريقة

مشروعنا مغلق المصدر (`UNLICENSED`). لذلك:

| الترخيص | ماذا نأخذ منه |
|---|---|
| MIT | الأفكار والتصميم، ويجوز نسخ كود مع الإبقاء على إشعار الترخيص |
| GPL-3.0 / AGPL-3.0 | **الأفكار والميزات فقط.** نسخ أي كود يُلزمنا بفتح مصدر مشروعنا. وAGPL يسري حتى عند تقديم الخدمة عبر الشبكة |
| ترخيص خاص يمنع الدمج (GYM One) | الأفكار فقط |
| بيانات بشروط خاصة (صور وGIF التمارين) | لا نستخدمها قبل قراءة الشروط كاملة وقبول المالك |

الميزة نفسها، أي فكرة «تجميد الاشتراك» مثلاً، ليست محمية. الكود والصور والنصوص هي المحمية.

## 2. أنظمة إدارة الأندية

| رمز | المشروع | الترخيص | ★ | آخر تحديث | المكدس | أبرز ما يقدّمه | ماذا نأخذ |
|---|---|---|---|---|---|---|---|
| G1 | [lubusIN/gymie](https://github.com/lubusIN/gymie) | MIT (في README وcomposer.json؛ لا يوجد ملف LICENSE في الفرع الافتراضي) | 514 | 2026-12-04 | Laravel 13 + Filament | أعضاء، خطط وخدمات، اشتراكات، فواتير وحركاتها، مصروفات، استفسارات العملاء المحتملين ومتابعتها، حضور الأعضاء، حضور الموظفين وإجازاتهم، قوالب الرسائل وأتمتتها، استيراد وتصدير مع سجل الصفوف الفاشلة، سجل نشاط، صلاحيات | نموذج الاستفسارات والمتابعة، المصروفات، حضور الموظفين، سجل أخطاء الاستيراد |
| G2 | [johndavedecano/laragym](https://github.com/johndavedecano/laragym) | MIT (في README فقط) | 364 | 2026-05-14 | Laravel API + SvelteKit | باقات بدورات فوترة (سنوي، أسبوعي، يومي، ثابت)، أعضاء بأرقام حسابات، حضور **لكل فرع**، تعدد فروع، سجل نشاط، لوحة موظفين، PWA للعضو | الأقرب لنموذجنا (فروع بلا tenants)؛ دورات الفوترة |
| G3 | [mayerbalintdev/GYM-One](https://github.com/mayerbalintdev/GYM-One) | ترخيص خاص يمنع دمجه في برنامج آخر | 224 | 2026-06-15 | PHP + MySQL | تذاكر (يومي، شهري)، جدولة حصص مع حجز إلكتروني، تتبع المدفوعات، تقارير، بريد تذكير | أفكار فقط |
| G4 | [maxlevels-ae/gymos](https://github.com/maxlevels-ae/gymos) | GPL-3.0 | 2 | 2026-08-21 | Node/Express + SQLite | **الأشمل:** QR لكل عضو، خطط بمدة وجلسات وتجربة ودخول يومي، تجديد تلقائي، تجميد بقواعد وتسعير، مؤشرات الخطر والاحتفاظ، الإشغال الحي وخرائط الذروة، بوابات ZKTeco ووجه وبصمة، منع الدخول عند وجود دين، حصص بسعة وقوائم انتظار، تدريب شخصي، مكتبة تمارين، برامج حسب المستوى، محاسبة، أوامر شراء، POS كافتيريا بجلسات صندوق، موارد بشرية، أتمتة رسائل WhatsApp/SMS، تسجيل ذاتي بـ QR مع اعتماد، PWA للعضو بـ OTP وPWA للموظف، وحدات قابلة للتركيب، **عربي/إنجليزي RTL** | قائمة الميزات كمرجع رئيسي؛ لا كود (GPL) |
| G5 | [Booyaka101/studio-os](https://github.com/Booyaka101/studio-os) | MIT | 4 | 2026-11-27 | Node + EJS/HTMX | جدول عام وحجز بلا كلمة مرور مع توقيع إقرار، باقات رصيد وعضويات وحضور منفرد، سعة ذرّية وقائمة انتظار بترقية تلقائية، نافذة إلغاء، بوابة للمدرب، **استيراد CSV قابل للتجربة وغير مكرِّر** | منطق الحجز والانتظار، تصميم الاستيراد التجريبي |
| G6 | [TaylorONeal/tandava](https://github.com/TaylorONeal/tandava) | AGPL-3.0 | 3 | 2026-12-04 | Supabase + TS | حصص متكررة واستبدال المدرب، باقات حصص، إقرارات، أجور المدربين وتوفرهم وأداؤهم، **كشك تسجيل حضور** وQR، لوحات الاحتفاظ، الفعاليات وورش العمل، استيراد من منافسين | أفكار فقط |
| G7 | [xScherpschutter/ActioLift](https://github.com/xScherpschutter/ActioLift) | MIT | 10 | 2026-01-09 | Go (Wails) + Preact | عملاء وعضويات، نقطة بيع، مخزون مكملات ومعدات، لوحة تحليلات | فكرة POS والمخزون |
| G8 | [furkankayam/fullstack-gym-iot-app](https://github.com/furkankayam/fullstack-gym-iot-app) | MIT | 14 | 2024-11-27 | Spring + PostgreSQL | **بطاقات NFC** للدخول، عدد الموجودين الآن، قياسات الجسم، الأيام المتبقية للعضو | فكرة NFC والإشغال |
| G9 | [anwarpatelnoori/Gym-Management-System](https://github.com/anwarpatelnoori/Gym-Management-System) | MIT | 8 | 2024-02-03 | ERPNext | **صيانة المعدات**، حصص، تتبع تقدّم العضو | فكرة صيانة المعدات |
| G10 | [andrearcaina/vivid](https://github.com/andrearcaina/vivid) | MIT | 12 | 2026-02-28 | JS | رسائل داخلية وإعلانات، مصروفات وديون، رواتب المدربين، طلبات عضوية تُعتمد | فكرة الرسائل والإعلانات |

### 2.1 مشاريع أضافها المالك (حزمة `docs/plan/`، 2026-12-04)

استنسختُها في نفس اليوم وفحصتُ ملف الترخيص والـ README لكل منها.

| رمز | المشروع | الترخيص كما وجدته | آخر commit | أبرز ما يقدّمه | ماذا نأخذ |
|---|---|---|---|---|---|
| G11 | [cordel-app/gymdesk](https://github.com/cordel-app/gymdesk) | MIT (ملف LICENSE) | 2026-12-04 | عضويات، أدوار لكل نادٍ، فوترة دورية ليلية، حجوزات متكررة، بوابة عضو، صفحة دفع، Swagger | مرجع قوي بترخيص MIT؛ معماريته multi-tenant (`gym_id`) وMySQL وClerk، فنأخذ الوظائف لا البنية |
| G12 | [DojoUK/Dojo](https://github.com/DojoUK/Dojo) | AGPL-3.0 | 2026-11-24 | أعضاء بجهات طوارئ وأولياء أمور، حصص بسعة وانتظار، كشف الأعضاء المعرّضين للانقطاع، تسجيل عام يُعتمد، فواتير تلقائية وتذكير بالمتأخرات، روابط «ادفع الآن»، صلاحيات إضافية لكل مدرب، **مصادقة ثنائية** ورموز استرداد، خروج بعد خمول، تتبع رخص الموظفين، مفاتيح تشغيل الميزات، سجل تغييرات كامل | أفكار فقط (AGPL) |
| G13 | [prakamy05/proline](https://github.com/prakamy05/proline) | لا يوجد ملف ترخيص | 2026-07-07 | تشغيل متعدد الفروع، Flutter | أفكار فقط |
| G14 | [Parzi02/Sports-Academy-Management](https://github.com/Parzi02/Sports-Academy-Management) | لا يوجد ملف ترخيص | 2026-10-04 | Flutter + Node + Prisma، أعضاء وحضور وفعاليات | أفكار فقط |
| G15 | [amir-hdri/Lumi-Wellness](https://github.com/amir-hdri/Lumi-Wellness) | لا يوجد ملف ترخيص | 2026-12-04 | بوابات عضو ومدرب وإدارة، QR، برامج، رسائل | أفكار فقط |
| G16 | [achrefmaddouri/GYM-Management-Platform](https://github.com/achrefmaddouri/GYM-Management-Platform) | README: «proprietary and confidential» | 2026-02-12 | Next.js + NestJS + Flutter + Prisma | **لا شيء من الكود**؛ مغلق صراحةً |
| G17 | [ravitej18/GymFlow](https://github.com/ravitej18/GymFlow) | لا يوجد ملف ترخيص | 2026-09-03 | PWA، تجديد، عمل دون اتصال | أفكار فقط |
| G18 | [astr1cs/Fittrack-Gym-Management](https://github.com/astr1cs/Fittrack-Gym-Management) | README: «educational and portfolio purposes» | 2026-09-14 | NestJS + PostgreSQL + Next.js | أفكار فقط |
| G19 | [DilaksanGunabala/Gym-management-system](https://github.com/DilaksanGunabala/Gym-management-system) | README: «Private and Confidential» | 2026-01-30 | مديرو فروع ولوحات أعضاء | **لا شيء من الكود** |

مستودع عام بلا ترخيص لا يمنح أي حق في إعادة استخدام كوده. لذلك G13 إلى G19 مراجع وظيفية فقط.

## 3. التدريب والتغذية

| رمز | المشروع | الترخيص | ★ | آخر تحديث | أبرز ما يقدّمه | ماذا نأخذ |
|---|---|---|---|---|---|---|
| W1 | [wger-project/wger](https://github.com/wger-project/wger) + [تطبيق Flutter](https://github.com/wger-project/flutter) | AGPL-3.0 (الكود)؛ بيانات التمارين والأطعمة Creative Commons لكل عنصر | 7,358 / 1,005 | 2026-12-04 | برامج تدريب بتدرّج تلقائي في الأوزان، تتبع الوزن والقياسات، تغذية بقاعدة أطعمة، صور التقدّم، موسوعة تمارين، REST API، «ميزات إدارة نادٍ أساسية» | فكرة البرامج والتغذية؛ ربما بيانات التمارين CC بعد فحص كل عنصر |
| W2 | [Snouzy/workout-cool](https://github.com/Snouzy/workout-cool) | MIT | 8,731 | 2026-11-24 | منصة تدريب: خطط تمارين، تتبع التقدّم، استيراد قاعدة تمارين | مرجع لتصميم منشئ البرامج |
| W3 | [DuarteSantos8/openGym](https://github.com/DuarteSantos8/openGym) | AGPL-3.0 | 25,475 | 2026-12-04 | خطط أسبوعية ودوّارة، supersets وdrop sets، قواعد تدرّج (خطي، double progression)، 1RM مقدّر، خريطة عضلات، حساب الأقراص، بديل عند انشغال الجهاز، Passkeys، استيراد من Strong/Hevy | أفكار تجربة العضو في التمرين |
| W4 | [InlitX/GymMane](https://github.com/InlitX/GymMane) | GPL-3.0 | 2,070 | 2026-12-04 | سجل تمارين Android يعمل بلا إنترنت | فكرة العمل دون اتصال |

## 4. بيانات التمارين

| رمز | المصدر | الشروط | ملاحظة |
|---|---|---|---|
| D1 | [ExerciseDB/exercisedb-api](https://github.com/ExerciseDB/exercisedb-api) | AGPL-3.0 | 778 ★؛ API |
| D2 | [RepDB/exercise-dataset](https://github.com/RepDB/exercise-dataset) | الكود MIT؛ البيانات بترخيص خاص يمنع إعادة التوزيع (`LICENSE-DATA.md`) | 708 تمرين JSON وصور |
| D3 | [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) | الكود MIT؛ الـ GIF «© Gym visual» بشروط منفصلة | 1,324 تمرين؛ **لا نستخدم الوسائط** دون ترخيص من صاحبها |

**توصيتي:** مكتبة تمارين خاصة بنا بنصوص عربية، ثم شراء وسائط مرخّصة أو تصويرها، بدل الاعتماد على D2 وD3.

## 5. ما لم يدخل المسح

- **جيد لكن خارج نطاقنا:** [jovandeginste/workout-tracker](https://github.com/jovandeginste/workout-tracker) يتتبع الجري والدراجات عبر GPX، وتطبيقات التغذية المستقلة (nutritrace وopenCalory وغيرهما).
- **وحدات Odoo:** كلها صغيرة (أقل من 3 نجوم) وأغلبها بلا ترخيص.
- **مشاريع NestJS للأندية:** كلها تجريبية (أقل من 20 نجمة) ولا تضيف ميزة.
- **[cristianmarint/MotionGym](https://github.com/cristianmarint/MotionGym):** ترخيص MIT، استنسختُه ولم أقرأ ميزاته.
- **لم أبحث خارج GitHub** (GitLab وCodeberg وSourceForge).

## 6. الخلاصة

- **أشمل قائمة ميزات:** G4 (GymOS)، وهو الوحيد المدعوم بالعربية وRTL ومعه أجهزة الدخول. لكنه GPL، فنأخذ منه القائمة لا الكود.
- **الأقرب لنموذجنا** (نادٍ واحد بفروع): G2 (LaraGym)، ثم G1 (Gymie) للعمليات المالية والموظفين.
- **أفضل منطق حجز حصص:** G5 (studio-os) بترخيص MIT.
- **التدريب والتغذية:** W1 وW3 مرجع للتجربة، وكلاهما AGPL.
- الميزات الجديدة التي ظهرت من هذا المسح أُضيفت إلى [`FEATURE-MATRIX.md`](FEATURE-MATRIX.md) من F-29 إلى F-50.
