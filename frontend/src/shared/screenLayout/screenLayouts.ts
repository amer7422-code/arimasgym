import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';

// UI-KIT-02: which fields, buttons and table columns each screen shows, and which fields must be filled, as the
// club set them in Settings. The server holds the layouts (GET /screen-layouts) and enforces what is required; this
// module reads them once, shares them between screens and keeps the labels Settings shows for each item.

export type FieldMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export type ShowMode = 'SHOWN' | 'HIDDEN';

export type ScreenLayout = {
  screen: string;
  fields: Record<string, FieldMode>;
  buttons: Record<string, ShowMode>;
  columns: Record<string, ShowMode>;
  canManage: boolean;
};

type Label = { ar: string; en: string };
export type ScreenCatalogEntry = {
  title: Label;
  description: Label;
  fields: Record<string, Label>;
  buttons: Record<string, Label>;
  columns: Record<string, Label>;
  // SET-LAYOUT-04: a screen whose shown/hidden parts are not table columns names that group itself.
  columnsTitle?: Label;
  // TASKS-01: fields the server only hides or shows, so their page does not offer "required".
  neverRequired?: readonly string[];
};

// Labels for each registered screen. Keys match the server's registry (src/screen-layouts/screen-layouts.ts).
export const SCREEN_CATALOG: Record<string, ScreenCatalogEntry> = {
  leads: {
    title: { ar: 'تخصيص شاشة العملاء المحتملين', en: 'Customise the leads screen' },
    description: { ar: 'الاسم والهاتف يظهران دائماً وهما إلزاميان.', en: 'Name and phone always show and are always required.' },
    fields: {
      source: { ar: 'حقل المصدر', en: 'Source field' },
      nextFollowUpAt: { ar: 'حقل موعد المتابعة', en: 'Follow-up date field' },
      assignedTo: { ar: 'حقل موظف المتابعة', en: 'Staff member field' },
    },
    buttons: {
      followUp: { ar: 'زر تسجيل متابعة', en: 'Record follow-up button' },
      convert: { ar: 'زر التحويل إلى عضو', en: 'Convert to member button' },
      markLost: { ar: 'زر «غير مهتم»', en: 'Mark lost button' },
      importLeads: { ar: 'زر الاستيراد من ملف (يحتاج صلاحية الاستيراد)', en: 'Import a file button (needs the import permission)' },
      assign: { ar: 'أزرار إسناد العميل إلى موظف (الإسناد إلى غيره يحتاج صلاحية التوزيع)', en: 'Give a lead to staff (giving it to others needs the assign permission)' },
    },
    columns: {
      board: { ar: 'عرض المراحل', en: 'Stages view' },
      calendar: { ar: 'عرض التقويم', en: 'Calendar view' },
      funnel: { ar: 'عرض التقرير', en: 'Report view' },
      source: { ar: 'عمود المصدر', en: 'Source column' },
      followDate: { ar: 'عمود موعد المتابعة', en: 'Follow-up date column' },
      invite: { ar: 'عمود الدعوة (من دعا وحالة التذكرة)', en: 'Invitation column (who invited, pass state)' },
      assignedTo: { ar: 'عمود موظف المتابعة والتصفية به', en: 'Staff member column and filter' },
      staffReport: { ar: 'مقارنة الموظفين في التقرير', en: 'Staff comparison in the report' },
    },
  },
  members: {
    title: { ar: 'تخصيص شاشة الأعضاء', en: 'Customise the members screen' },
    description: { ar: 'الاسم ورقم العضو يظهران دائماً. بقية بطاقات ملف العضو تتبع الصلاحيات.', en: 'Name and member number always show. The other profile cards follow permissions.' },
    fields: {},
    buttons: {
      quickAdd: { ar: 'زر الإضافة السريعة', en: 'Quick add button' },
      edit: { ar: 'زر تعديل بيانات العضو', en: 'Edit member button' },
      branchTransfer: { ar: 'زر النقل إلى فرع آخر', en: 'Move to another branch button' },
      statement: { ar: 'زر كشف الحساب', en: 'Account statement button' },
      trainerSession: { ar: 'زر «اكتملت الجلسة» لجلسات المدرب', en: 'Trainer session completed button' },
      // SMALL-01.
      exportMembers: { ar: 'زر تنزيل قائمة الأعضاء', en: 'Download the members list button' },
      duplicates: { ar: 'زر مراجعة المكرر', en: 'Review of duplicates button' },
    },
    columns: {
      phone: { ar: 'عمود الهاتف', en: 'Phone column' },
      branch: { ar: 'عمود الفرع', en: 'Branch column' },
      mergedFiles: { ar: 'الملفات المدموجة في ملف العضو', en: 'The merged files in a member file' },
    },
  },
  staff: {
    title: { ar: 'تخصيص شاشة الموظفين', en: 'Customise the staff screen' },
    description: { ar: 'الاسم والهاتف والأدوار وزر التعديل تظهر دائماً.', en: 'Name, phone, roles and the edit button always show.' },
    fields: {},
    buttons: {
      addToHr: { ar: 'زر «إضافة إلى الموارد البشرية»', en: 'Add to HR button' },
      resetPassword: { ar: 'زر إعادة تعيين كلمة المرور', en: 'Reset password button' },
      toggleStatus: { ar: 'زر التفعيل والإيقاف', en: 'Activate and deactivate button' },
    },
    columns: {
      staffType: { ar: 'نوع الموظف', en: 'Staff type' },
      jobAndTeams: { ar: 'المسمى الوظيفي والفرق', en: 'Job title and teams' },
      status: { ar: 'الحالة', en: 'Status' },
      joined: { ar: 'تاريخ الإضافة', en: 'Date added' },
    },
  },
  reception: {
    title: { ar: 'تخصيص شاشة الاستقبال', en: 'Customise the reception screen' },
    description: { ar: 'خانة المسح ونتيجة الدخول وسببها تظهر دائماً. الإخفاء هنا لا يغيّر قرار الدخول.', en: 'The scan box, the result and its reason always show. Hiding a line here does not change who may enter.' },
    fields: {},
    buttons: {},
    columnsTitle: { ar: 'ما يظهر في الشاشة', en: 'What shows on the screen' },
    columns: {
      subscription: { ar: 'سطر انتهاء الاشتراك والحصص المتبقية في النتيجة', en: 'Subscription end and sessions left in the result' },
      balance: { ar: 'سطر الرصيد المستحق في النتيجة', en: 'Balance due in the result' },
      reason: { ar: 'عمود السبب في حضور اليوم', en: 'Reason column in today\'s check-ins' },
    },
  },
  pos: {
    title: { ar: 'تخصيص شاشة نقطة البيع', en: 'Customise the point of sale' },
    description: { ar: 'السلة والمجموع وزر الدفع تظهر دائماً. الخصم يحتاج صلاحيته، والطلب المعلّق الذي فيه عميل أو خصم يظهره دائماً.', en: 'The cart, totals and pay button always show. A discount still needs its permission, and a held order with a customer or a discount always shows it.' },
    fields: {},
    buttons: {
      hold: { ar: 'زر تعليق الطلب', en: 'Hold order button' },
      clear: { ar: 'زر تفريغ السلة', en: 'Clear cart button' },
      orders: { ar: 'زر الطلبات', en: 'Orders button' },
    },
    columnsTitle: { ar: 'أقسام الطلب', en: 'Order sections' },
    columns: {
      customer: { ar: 'قسم ربط الطلب بعضو', en: 'Link to a member section' },
      discount: { ar: 'قسم الخصم', en: 'Discount section' },
    },
  },
  invoices: {
    title: { ar: 'تخصيص شاشة الفواتير', en: 'Customise the invoices screen' },
    description: { ar: 'رقم الفاتورة والمجموع وزر التفاصيل تظهر دائماً. شكل الورقة في إعدادات «الفاتورة المطبوعة».', en: 'Invoice number, total and the detail button always show. The look of the paper is in the printed invoice settings.' },
    fields: {},
    buttons: {
      print: { ar: 'زر الطباعة', en: 'Print button' },
    },
    columns: {
      member: { ar: 'عمود العميل', en: 'Customer column' },
      date: { ar: 'عمود التاريخ', en: 'Date column' },
      outstanding: { ar: 'عمود المتبقي', en: 'Outstanding column' },
      currency: { ar: 'عمود العملة', en: 'Currency column' },
    },
  },
  dashboard: {
    title: { ar: 'تخصيص لوحة التحكم', en: 'Customise the dashboard' },
    description: { ar: 'يسري على كل موظفي النادي. كل جزء يحتاج صلاحيته أولاً، ويستطيع من له حق التخصيص إخفاء أي قسم لنفسه.', en: 'Applies to every staff member. Each part needs its own permission first, and people who may customise can hide any section for themselves.' },
    fields: {},
    buttons: {
      addMember: { ar: 'زر إضافة عميل', en: 'Add a member button' },
      newSubscription: { ar: 'زر اشتراك جديد', en: 'New subscription button' },
      checkIn: { ar: 'زر تسجيل حضور', en: 'Record a check-in button' },
      payment: { ar: 'زر تسجيل دفعة', en: 'Record a payment button' },
    },
    columnsTitle: { ar: 'أجزاء اللوحة', en: 'Dashboard parts' },
    columns: {
      revenueGlance: { ar: 'بطاقة لمحة الإيرادات', en: 'Revenue card' },
      cardNumbers: { ar: 'الأرقام على البطاقات، وبطاقتا الاشتراكات المنتهية والمجمّدة', en: 'Numbers on the cards, and the ended and frozen subscription cards' },
      alertsPanel: { ar: 'لوحة الإشعارات والتنبيهات', en: 'Notifications and alerts panel' },
      brightColours: { ar: 'الألوان الزاهية (مع نمط الزجاج السائل)', en: 'Bright colours (with the liquid glass style)' },
    },
  },
  reportLists: {
    title: { ar: 'تخصيص قوائم التقارير', en: 'Customise the report lists' },
    description: { ar: 'يسري على كل من يفتح التقارير. مقارنة البائعين تحتاج صلاحية عرض المبيعات أيضاً.', en: 'Applies to everyone who opens the reports. The sellers list also needs a sales permission.' },
    fields: {},
    buttons: {
      export: { ar: 'زر تنزيل القائمة', en: 'Download button' },
    },
    columnsTitle: { ar: 'القوائم وما يظهر فيها', en: 'Lists and what they show' },
    columns: {
      instalments: { ar: 'قائمة الأقساط', en: 'Instalments list' },
      absent: { ar: 'قائمة الأعضاء الغائبين', en: 'Members who stopped coming' },
      refunds: { ar: 'قائمة الاستردادات', en: 'Refunds list' },
      sellers: { ar: 'مقارنة البائعين', en: 'Sellers compared' },
      subscriptions: { ar: 'قائمة الاشتراكات المباعة', en: 'Subscriptions sold' },
      phone: { ar: 'رقم هاتف العضو في القوائم والملف', en: 'Member phone in the lists and the file' },
    },
  },
  trainers: {
    title: { ar: 'تخصيص صفحة المدربين', en: 'Customise the trainers page' },
    description: { ar: 'يسري على صفحة المدربين وملف كل مدرب. فتح الصفحة ونقل الأعضاء يحتاجان صلاحية تعديل الاشتراك، ولكتابة الملف وحجز الجلسات صلاحياتهما.', en: "Applies to the trainers page and each trainer's file. Opening the page and moving members need the permission to edit a subscription; writing the file and planning sessions have their own." },
    fields: {
      bio: { ar: 'نبذة المدرب', en: "Trainer's introduction" },
      experienceSince: { ar: 'سنة بداية التدريب', en: 'Year they started training' },
      certificateIssuer: { ar: 'الجهة المانحة للشهادة', en: 'Who gave the certificate' },
      certificateDates: { ar: 'تاريخا إصدار الشهادة وانتهائها', en: "The certificate's two dates" },
      sessionNote: { ar: 'ملاحظة على الجلسة المحجوزة', en: 'Note on a planned session' },
    },
    buttons: {
      move: { ar: 'نقل الأعضاء بين المدربين', en: 'Move members between trainers' },
      export: { ar: 'زر التنزيل', en: 'Download button' },
      plan: { ar: 'حجز الجلسات ونقلها وإلغاؤها', en: 'Plan, move and cancel sessions' },
      repeat: { ar: 'تكرار الجلسة كل أسبوع', en: 'Repeat a session every week' },
      decide: { ar: 'تسجيل أن الجلسة تمت أو فاتت', en: 'Mark a session done or missed' },
      makeUp: { ar: 'موعد بديل للجلسة الفائتة', en: 'Another time for a missed session' },
      print: { ar: 'طباعة التقرير الشهري', en: 'Print the monthly report' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      load: { ar: 'الأعضاء والعبء', en: 'Members and load' },
      unassigned: { ar: 'تنبيه الاشتراكات التي بلا مدرب', en: 'Notice about subscriptions with no trainer' },
      today: { ar: 'اليوم عند كل مدرب', en: "Each trainer's day" },
      schedule: { ar: 'جدول الجلسات', en: 'Schedule' },
      sessions: { ar: 'سجل الجلسات', en: 'Sessions' },
      missed: { ar: 'الجلسات الفائتة', en: 'Missed sessions' },
      hours: { ar: 'أوقات الازدحام', en: 'Busy hours' },
      compare: { ar: 'مقارنة المدربين', en: 'Trainers compared' },
      profile: { ar: 'ملف المدرب: التخصص والنبذة', en: 'Trainer file: specialities and introduction' },
      certificates: { ar: 'ملف المدرب: الشهادات', en: 'Trainer file: certificates' },
      report: { ar: 'ملف المدرب: التقرير الشهري', en: 'Trainer file: monthly report' },
      workspace: { ar: 'جدولي في مساحة المدرب', en: "The schedule in the trainer's own workspace" },
      memberFile: { ar: 'المواعيد المحجوزة في ملف العضو', en: "Planned sessions in the member's file" },
    },
  },
  inventory: {
    title: { ar: 'تخصيص صفحة المخزون والمشتريات', en: 'Customise inventory and purchases' },
    description: { ar: 'يسري على كل من يفتح الصفحة، ولكل جزء صلاحيته أيضاً. الحقول هي حقول الشراء الجديد، والمورد مطلوب ما لم تغيّره هنا.', en: 'Applies to everyone who opens the page, and each part keeps its own permission. The fields belong to a new purchase; the supplier is required unless you change it here.' },
    fields: {
      supplier: { ar: 'المورد', en: 'Supplier' },
      supplierInvoiceNo: { ar: 'رقم فاتورة المورد', en: "Supplier's invoice number" },
      note: { ar: 'ملاحظة على الشراء', en: 'Note on the purchase' },
    },
    buttons: {
      buy: { ar: 'شراء جديد', en: 'New purchase' },
      pay: { ar: 'الدفع للمورد', en: 'Pay the supplier' },
      send: { ar: 'نقل بضاعة إلى فرع آخر', en: 'Send goods to another branch' },
      count: { ar: 'الجرد', en: 'Count the stock' },
      setCost: { ar: 'تعديل سعر التكلفة', en: 'Set the cost price' },
      export: { ar: 'زر التنزيل', en: 'Download button' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      stock: { ar: 'المخزون', en: 'Stock' },
      value: { ar: 'سعر التكلفة وقيمة المخزون', en: 'Cost price and stock value' },
      purchases: { ar: 'المشتريات', en: 'Purchases' },
      suppliers: { ar: 'الموردون', en: 'Suppliers' },
      transfers: { ar: 'النقل بين الفروع', en: 'Transfers between branches' },
      profit: { ar: 'ربح المنتجات', en: 'Product profit' },
    },
  },
  people: {
    title: { ar: 'تخصيص شؤون الموظفين', en: 'Customise staff affairs' },
    description: { ar: 'يسري على كل من يفتح الصفحة، ولكل جزء صلاحيته أيضاً. الحقول هي حقول المتقدم والمستند والإنذار.', en: 'Applies to everyone who opens the page, and each part keeps its own permission. The fields belong to an applicant, a document and a warning.' },
    fields: {
      applicantEmail: { ar: 'بريد المتقدم', en: "Applicant's e-mail" },
      applicantSource: { ar: 'كيف عرف المتقدم بالوظيفة', en: 'How the applicant heard of it' },
      applicantCv: { ar: 'السيرة الذاتية', en: 'CV' },
      documentFile: { ar: 'ملف المستند', en: "The document's file" },
      warningAction: { ar: 'المطلوب من الموظف في الإنذار', en: 'What a warning asks the employee to do' },
      warningEndsOn: { ar: 'آخر يوم يسري فيه الإنذار', en: 'The last day a warning counts' },
    },
    buttons: {
      addOpening: { ar: 'وظيفة شاغرة جديدة', en: 'New vacancy' },
      addApplicant: { ar: 'متقدم جديد', en: 'New applicant' },
      hire: { ar: 'التعيين', en: 'Hire' },
      addDocument: { ar: 'مستند جديد', en: 'New document' },
      issueWarning: { ar: 'إنذار جديد', en: 'New warning' },
      assignTraining: { ar: 'تكليف بدورة', en: 'Give a course' },
      publish: { ar: 'إعلان جديد', en: 'New announcement' },
      export: { ar: 'زر التنزيل', en: 'Download button' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      hiring: { ar: 'التوظيف', en: 'Hiring' },
      documents: { ar: 'المستندات', en: 'Documents' },
      warnings: { ar: 'الإنذارات', en: 'Warnings' },
      training: { ar: 'التدريب', en: 'Training' },
      announcements: { ar: 'الإعلانات', en: 'Announcements' },
    },
  },
  fitness: {
    title: { ar: 'تخصيص التمارين والتغذية', en: 'Customise workouts and nutrition' },
    description: { ar: 'يسري على كل من يفتح الصفحة وعلى بطاقة الخطط في ملف العضو، ولكل جزء صلاحيته أيضاً. الحقول هي حقول خطة العضو.', en: "Applies to everyone who opens the page and to the plans card in the member's file, and each part keeps its own permission. The fields belong to a member's plan." },
    fields: {
      goal: { ar: 'هدف الخطة', en: "The plan's goal" },
      note: { ar: 'ملاحظة للعضو', en: 'Note for the member' },
      endsOn: { ar: 'آخر يوم في الخطة', en: "The plan's last day" },
    },
    buttons: {
      assign: { ar: 'خطة جديدة', en: 'New plan' },
      addTemplate: { ar: 'قالب جديد', en: 'New template' },
      addToLibrary: { ar: 'تمرين جديد ووجبة جديدة', en: 'New exercise and new meal' },
      importLibrary: { ar: 'استيراد المكتبة من ملف', en: 'Import the library from a file' },
      print: { ar: 'طباعة الخطة', en: 'Print the plan' },
      copy: { ar: 'نسخ الخطة كنص', en: 'Copy the plan as text' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      workouts: { ar: 'التمارين', en: 'Workouts' },
      meals: { ar: 'التغذية', en: 'Nutrition' },
      plans: { ar: 'خطط الأعضاء', en: "Members' plans" },
      without: { ar: 'أعضاء بلا خطة', en: 'Members with no plan' },
      templates: { ar: 'القوالب', en: 'Templates' },
      library: { ar: 'المكتبة', en: 'Library' },
      figures: { ar: 'الأرقام فوق خطط الأعضاء', en: "Figures above the members' plans" },
      analytics: { ar: 'التحليلات', en: 'Analytics' },
      moreFilters: { ar: 'التصفية بالتاريخ والسعرات والفيديو', en: 'Filters by date, calories and video' },
      weight: { ar: 'الوزن في سطر التمرين', en: 'Weight on an exercise line' },
      rest: { ar: 'الراحة في سطر التمرين', en: 'Rest on an exercise line' },
      lineNote: { ar: 'ملاحظة على كل سطر', en: 'A note on each line' },
    },
  },
  feedback: {
    title: { ar: 'تخصيص الشكاوى والمقترحات', en: 'Customise complaints and suggestions' },
    description: { ar: 'يسري على كل من يفتح الصفحة وعلى بطاقتها في ملف العضو، ولكل خطوة صلاحيتها أيضاً. الحقول هي حقول نموذج التسجيل.', en: "Applies to everyone who opens the page and to its card in the member's file, and each step keeps its own permission. The fields belong to the recording form." },
    fields: {
      contactPhone: { ar: 'هاتف الزائر', en: "Visitor's phone" },
      aboutStaff: { ar: 'الموظف المعني', en: 'Staff member concerned' },
      assignee: { ar: 'المسؤول عن المتابعة', en: 'Who handles it' },
      dueOn: { ar: 'موعد الرد', en: 'Answer by' },
    },
    buttons: {
      record: { ar: 'تسجيل شكوى أو مقترح', en: 'Record a complaint or suggestion' },
      recordFromMember: { ar: 'التسجيل من ملف العضو', en: "Recording from the member's file" },
      rate: { ar: 'تسجيل رأي صاحبها في الرد', en: 'Recording what they think of the answer' },
      reopen: { ar: 'إعادة الفتح بعد الإغلاق', en: 'Reopening a closed one' },
      export: { ar: 'زر التنزيل', en: 'Download button' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      figures: { ar: 'الأرقام أعلى الصفحة', en: 'Figures at the top' },
      analytics: { ar: 'التحليلات', en: 'Analytics' },
      moreFilters: { ar: 'التصفية بالتصنيف والأولوية والمسؤول والتاريخ', en: 'Filters by category, priority, handler and date' },
      memberFile: { ar: 'البطاقة في ملف العضو', en: "The card in the member's file" },
      memberApp: { ar: 'إرسالها من تطبيق الأعضاء', en: "Sending them from the members' app" },
    },
  },
  tasks: {
    title: { ar: 'تخصيص مهام الفريق', en: 'Customise team tasks' },
    description: { ar: 'يسري على كل من يفتح الصفحة وعلى المهام في ملف العضو والشكاوى، ولكل خطوة صلاحيتها أيضاً. الحقول هي حقول نموذج المهمة.', en: "Applies to everyone who opens the page and to the tasks in the member's file and on complaints, and each step keeps its own permission. The fields belong to the task form." },
    fields: {
      details: { ar: 'التفاصيل', en: 'Details' },
      assignee: { ar: 'من ينفذها', en: 'Who does it' },
      dueOn: { ar: 'الموعد', en: 'Due on' },
      repeat: { ar: 'التكرار', en: 'Repeating' },
      steps: { ar: 'الخطوات', en: 'Steps' },
      member: { ar: 'العضو', en: 'Member' },
    },
    neverRequired: ['repeat', 'steps', 'member'],
    buttons: {
      add: { ar: 'مهمة جديدة', en: 'New task' },
      addFromMember: { ar: 'كتابة مهمة من ملف العضو', en: "Writing a task from the member's file" },
      addFromFeedback: { ar: 'كتابة مهمة من الشكوى أو المقترح', en: 'Writing a task from a complaint or suggestion' },
      reopen: { ar: 'إعادة الفتح بعد الإغلاق', en: 'Reopening a closed one' },
      export: { ar: 'زر التنزيل', en: 'Download button' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      figures: { ar: 'الأرقام أعلى الصفحة', en: 'Figures at the top' },
      team: { ar: 'مقارنة الفريق', en: 'Comparison of the team' },
      moreFilters: { ar: 'التصفية بالموعد والأولوية والتكرار', en: 'Filters by day, priority and repeating' },
      memberFile: { ar: 'المهام في ملف العضو', en: "Tasks in the member's file" },
      feedbackCase: { ar: 'المهام في صفحة الشكوى أو المقترح', en: 'Tasks on a complaint or suggestion' },
      stepsFirst: { ar: 'منع إنهاء المهمة قبل خطواتها', en: 'No finishing before the steps are done' },
    },
  },
  // SHIFT-SWAP-01: a kind of request switched off here is refused by the server too.
  // REVIEWS-01: what is required here is asked for when a review is shared, not when a draft is saved.
  reviews: {
    title: { ar: 'تخصيص تقييمات الفريق', en: 'Customise team reviews' },
    description: { ar: 'يسري على كل الموظفين. من يكتب التقييمات ومن يراها يُحدد من الأدوار. الإلزامي يُطلب عند المشاركة لا عند حفظ المسودة.', en: 'Applies to all staff. Who writes reviews and who sees them is set in Roles. What is required is asked for when a review is shared, not when a draft is saved.' },
    fields: {
      strengths: { ar: 'نقاط القوة', en: 'What they do well' },
      improvements: { ar: 'ما يحتاج تحسيناً', en: 'What to work on' },
      scoreNote: { ar: 'مثال أو سبب لكل درجة', en: 'An example or a reason for each score' },
      privateNote: { ar: 'ملاحظة للإدارة لا يراها الموظف', en: 'Note for the management, hidden from the employee' },
      reply: { ar: 'رد الموظف عند القراءة', en: 'The reply when the employee reads it' },
    },
    neverRequired: ['scoreNote', 'privateNote', 'reply'],
    buttons: {
      export: { ar: 'تنزيل القائمة', en: 'Download the list' },
    },
    columnsTitle: { ar: 'أرقام الشهر وأماكن الظهور', en: "The month's figures and where reviews show" },
    columns: {
      attendance: { ar: 'الحضور والتأخير', en: 'Attendance and lateness' },
      tasks: { ar: 'المهام المنجزة', en: 'Tasks finished' },
      target: { ar: 'نسبة هدف المبيعات', en: 'Share of the sales target' },
      sessions: { ar: 'جلسات التدريب', en: 'Trainer sessions' },
      warnings: { ar: 'الإنذارات', en: 'Warnings' },
      history: { ar: 'آخر ستة أشهر', en: 'The last six months' },
      employeeFile: { ar: 'البطاقة في ملف الموظف', en: 'The card in the employee file' },
      myRecords: { ar: 'البطاقة في صفحة «حضوري»', en: 'The card in "My attendance"' },
    },
  },
  // WA-010.
  whatsappInbox: {
    title: { ar: 'تخصيص صندوق رسائل واتساب', en: 'Customise the WhatsApp inbox' },
    description: { ar: 'يسري على كل الموظفين. من يقرأ المحادثات ومن يرد عليها يُحدد من الأدوار. تشغيل الصندوق ومدة حفظ الرسائل من إعدادات واتساب.', en: 'Applies to all staff. Who reads the conversations and who answers is set in Roles. Turning the inbox on and how long messages are kept are in the WhatsApp settings.' },
    fields: {},
    buttons: {
      texts: { ar: 'النصوص الجاهزة', en: 'Ready texts' },
      assign: { ar: 'إسناد المحادثة إلى موظف', en: 'Giving a conversation to somebody' },
      close: { ar: 'إغلاق المحادثة وفتحها', en: 'Closing and opening a conversation' },
      addLead: { ar: 'إضافة عميل محتمل', en: 'Add as a lead' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      branch: { ar: 'الفرع ونقل المحادثة إليه', en: 'The branch, and moving a conversation to it' },
      number: { ar: 'رقم النادي الذي وصلت إليه', en: "The club's number it came to" },
      automatic: { ar: 'الرسائل التلقائية داخل المحادثة', en: 'Automatic messages inside the conversation' },
      memberFile: { ar: 'رابط ملف العضو', en: 'The link to the member file' },
    },
  },
  // POINTS-01.
  staffPoints: {
    title: { ar: 'تخصيص النقاط والشارات', en: 'Customise points and badges' },
    description: { ar: 'يسري على كل الموظفين. من يرى نقاط الفريق ومن يمنح الشارات يُحدد من الأدوار. تشغيل النقاط وقيمة كل بند من زر «قواعد النقاط» في الصفحة.', en: 'Applies to all staff. Who sees the points of the team and who gives badges is set in Roles. Starting the points and what each thing is worth are under "Point rules" on the page.' },
    fields: {},
    buttons: {
      give: { ar: 'منح شارة', en: 'Give a badge' },
      export: { ar: 'تنزيل القائمة', en: 'Download the list' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة وأماكن الظهور', en: 'Parts of the page and where points show' },
    columns: {
      badges: { ar: 'الشارات', en: 'The badges' },
      history: { ar: 'آخر ستة أشهر', en: 'The last six months' },
      employeeFile: { ar: 'البطاقة في ملف الموظف', en: 'The card in the employee file' },
      myRecords: { ar: 'البطاقة في صفحة «حضوري»', en: 'The card in "My attendance"' },
      rankForStaff: { ar: 'الترتيب لكل موظف، بالمجموع والشارات فقط', en: 'The ranking for everybody on the staff, by total and badges only' },
    },
  },
  // TARGETS-01.
  targets: {
    title: { ar: 'تخصيص أهداف المبيعات', en: 'Customise sales targets' },
    description: { ar: 'يسري على كل الموظفين. من يكتب الأهداف ومن يراها كلها يُحدد من الأدوار.', en: 'Applies to all staff. Who writes the targets and who sees them all is set in Roles.' },
    fields: {
      counts: { ar: 'ما يُحسب في الهدف', en: 'What counts toward the target' },
      bonus: { ar: 'مكافأة تحقيق الهدف (إخفاؤها يُبقي ما كُتب)', en: 'Bonus for reaching the target (hiding it keeps what is written)' },
      note: { ar: 'ملاحظة الهدف', en: 'Note on the target' },
    },
    neverRequired: ['counts', 'bonus', 'note'],
    buttons: {
      copy: { ar: 'نسخ أهداف الشهر السابق', en: 'Copy the month before' },
      export: { ar: 'تنزيل القائمة', en: 'Download the list' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      parts: { ar: 'الاشتراكات والمتجر والخدمات كل على حدة', en: 'Subscriptions, shop and services apart' },
      pace: { ar: 'المقارنة بأيام الشهر والمطلوب كل يوم', en: 'The comparison with the days of the month' },
      history: { ar: 'آخر ستة أشهر', en: 'The last six months' },
      withoutTarget: { ar: 'من يبيع وليس له هدف', en: 'Sellers without a target' },
      dashboardCard: { ar: 'البطاقة في لوحة التحكم', en: 'The card on the dashboard' },
      employeeFile: { ar: 'البطاقة في ملف الموظف', en: 'The card in the employee file' },
      branchForSellers: { ar: 'هدف الفرع لكل بائع', en: 'The branch target for every seller' },
    },
  },
  // SMALL-01.
  offers: {
    title: { ar: 'تخصيص العروض والكوبونات', en: 'Customise offers and coupons' },
    description: { ar: 'يسري على كل الموظفين. إخفاء خانة الكوبون يوقف كتابة الرموز عند البيع، وتبقى الكوبونات محفوظة.', en: 'Applies to all staff. Hiding the coupon box stops codes from being typed in a sale; the coupons stay saved.' },
    fields: {
      note: { ar: 'ملاحظة للفريق', en: 'Note for the team' },
    },
    neverRequired: ['note'],
    buttons: {
      export: { ar: 'تنزيل القائمة', en: 'Download the list' },
      couponInSale: { ar: 'خانة الكوبون عند بيع الاشتراك', en: 'The coupon box when a subscription is sold' },
    },
    columns: {
      uses: { ar: 'عدد مرات الاستخدام', en: 'Number of uses' },
      given: { ar: 'ما خُصم حتى الآن', en: 'What was taken off so far' },
    },
  },
  guides: {
    title: { ar: 'تخصيص مكتبة الشروحات', en: 'Customise the how-to library' },
    description: { ar: 'يسري على كل الموظفين. من يكتب الشروحات يُحدد من الأدوار.', en: 'Applies to all staff. Who writes the guides is set in Roles.' },
    fields: {
      section: { ar: 'القسم', en: 'Section' },
      videoUrl: { ar: 'رابط الفيديو', en: 'Video link' },
    },
    neverRequired: ['section', 'videoUrl'],
    buttons: {},
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      updatedAt: { ar: 'تاريخ آخر تعديل', en: 'The day of the last change' },
    },
  },
  // TRN-TARGETS-01.
  trainerTargets: {
    title: { ar: 'تخصيص أهداف المدربين', en: "Customise the trainers' targets" },
    description: { ar: 'يسري على كل الموظفين. من يكتب الأهداف ومن يرى المكافآت يُحدد من الأدوار. إخفاء خانة يُبقي ما كُتب فيها.', en: 'Applies to all staff. Who writes the targets and who sees the bonuses is set in Roles. Hiding a field keeps what was written in it.' },
    fields: {
      renewal: { ar: 'نسبة التجديد', en: 'Renewal percentage' },
      bonus: { ar: 'المكافأة', en: 'Bonus' },
      note: { ar: 'ملاحظة الهدف', en: 'Note on the target' },
    },
    neverRequired: ['renewal', 'bonus', 'note'],
    buttons: {
      copy: { ar: 'نسخ أهداف الشهر السابق', en: 'Copy the month before' },
      export: { ar: 'تنزيل القائمة', en: 'Download the list' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      pace: { ar: 'المقارنة بأيام الشهر والمطلوب كل يوم', en: 'The comparison with the days of the month' },
      ranking: { ar: 'عمود الترتيب', en: 'The place of each trainer' },
      history: { ar: 'آخر ستة أشهر', en: 'The last six months' },
      withoutTarget: { ar: 'المدربون بلا هدف', en: 'Trainers without a target' },
      workspace: { ar: 'البطاقة في مساحة المدرب', en: 'The card in the trainer workspace' },
      trainerFile: { ar: 'البطاقة في ملف المدرب', en: "The card in the trainer's file" },
      rankingForTrainers: { ar: 'ترتيب المدربين لكل مدرب، دون المكافآت', en: 'Every trainer sees where each of them stands, without bonuses' },
    },
  },
  // SALES-TEAM-01.
  salesTeam: {
    title: { ar: 'تخصيص فريق المبيعات', en: 'Customise the sales team' },
    description: { ar: 'يسري على كل الموظفين. من يرى الفريق ومن ينقل العملاء يُحدد من الأدوار.', en: 'Applies to all staff. Who sees the team and who hands over customers is set in Roles.' },
    fields: {},
    buttons: {
      handover: { ar: 'نقل العملاء بين البائعين', en: 'Hand over customers between sellers' },
      export: { ar: 'تنزيل القائمة', en: 'Download the list' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      ranking: { ar: 'الترتيب حسب نسبة الهدف', en: 'The ranking by share of the target' },
      sales: { ar: 'مبلغ المبيعات', en: 'The amount sold' },
      contacts: { ar: 'مرات التواصل', en: 'Contacts' },
      onTime: { ar: 'المتابعات في موعدها', en: 'Follow-ups on time' },
      leads: { ar: 'العملاء المحتملون', en: 'Leads' },
      tasks: { ar: 'المهام', en: 'Tasks' },
      review: { ar: 'تقييم الشهر', en: "The month's review" },
      attendance: { ar: 'الحضور في بطاقة الأداء', en: 'Attendance on the performance card' },
      history: { ar: 'آخر ستة أشهر في بطاقة الأداء', en: 'The last six months on the performance card' },
      rankingForSellers: { ar: 'الترتيب لكل بائع، بالنسبة دون المبالغ', en: 'The ranking for every seller, by percentage without amounts' },
    },
  },
  // FOLLOW-UP-01.
  followUp: {
    title: { ar: 'تخصيص المكالمات والمتابعة', en: 'Customise calls and follow-up' },
    description: { ar: 'يسري على كل الموظفين، في العملاء المحتملين وملف العضو وقائمة المتابعات. إخفاء نتيجة يُبقي ما سُجّل بها.', en: "Applies to all staff, on the leads, in a member's file and in the follow-up list. Hiding a result keeps what was recorded with it." },
    fields: {
      channel: { ar: 'طريقة التواصل', en: 'How the contact was made' },
      result: { ar: 'النتيجة', en: 'What came of it' },
      note: { ar: 'الملاحظة', en: 'Note' },
      nextDate: { ar: 'الموعد القادم', en: 'Next contact' },
    },
    neverRequired: ['channel', 'nextDate'],
    buttons: {
      call: { ar: 'اتصال', en: 'Call' },
      whatsapp: { ar: 'فتح واتساب', en: 'Open WhatsApp' },
      readyText: { ar: 'النص الجاهز', en: 'Ready text' },
      recordContact: { ar: 'تسجيل التواصل مع العضو', en: 'Record a contact with a member' },
      startSteps: { ar: 'بدء الخطوات وإيقافها', en: 'Start and stop the steps' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة والنتائج', en: 'Parts of the page, and the results' },
    columns: {
      log: { ar: 'السجل', en: 'Log' },
      templates: { ar: 'النصوص الجاهزة', en: 'Ready texts' },
      steps: { ar: 'خطوات المتابعة', en: 'Follow-up steps' },
      onTime: { ar: 'الالتزام', en: 'On time' },
      funnel: { ar: 'قمع المبيعات', en: 'Sales funnel' },
      answered: { ar: 'النتيجة: رد وتحدثنا', en: 'Result: answered' },
      interested: { ar: 'النتيجة: مهتم', en: 'Result: interested' },
      callLater: { ar: 'النتيجة: طلب التواصل لاحقاً', en: 'Result: asked for later' },
      visitBooked: { ar: 'النتيجة: حدد موعد زيارة', en: 'Result: visit arranged' },
      notInterested: { ar: 'النتيجة: غير مهتم', en: 'Result: not interested' },
      messageSent: { ar: 'النتيجة: أُرسلت رسالة', en: 'Result: message sent' },
      noAnswer: { ar: 'النتيجة: لم يرد', en: 'Result: no answer' },
      wrongNumber: { ar: 'النتيجة: رقم خاطئ', en: 'Result: wrong number' },
    },
  },
  // COMM-01.
  commissions: {
    title: { ar: 'تخصيص العمولات', en: 'Customise commissions' },
    description: { ar: 'يسري على كل الموظفين. من يرى كل العمولات ومن يكتب النسب يُحدد من الأدوار. الإخفاء لا يغيّر ما يُحسب.', en: 'Applies to all staff. Who sees every commission and who writes the rates is set in Roles. Hiding changes nothing that is counted.' },
    fields: {},
    buttons: {
      rates: { ar: 'نسب العمولة', en: 'Commission rates' },
      export: { ar: 'تنزيل القائمة', en: 'Download the list' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      kinds: { ar: 'الاشتراكات والتجديدات والمتجر والخدمات والجلسات كل على حدة', en: 'Subscriptions, renewals, shop, services and sessions apart' },
      states: { ar: 'ما دخل كشف الراتب وما ينتظر', en: 'What is on a payslip and what waits' },
      waiting: { ar: 'عمولات لا كشف راتب لأصحابها', en: 'Commissions of people without a payslip' },
      details: { ar: 'تفاصيل كل مبلغ وكل جلسة', en: 'Every payment and every session' },
      myRates: { ar: 'عرض النسب للموظف', en: 'The rates shown to each person' },
    },
  },
  // ACC-02.
  accounting: {
    title: { ar: 'تخصيص صفحة المحاسبة', en: 'Customise the accounting page' },
    description: { ar: 'يسري على كل الموظفين، ولكل خطوة صلاحيتها أيضاً. تشغيل القيود والإيرادات وإغلاق الأشهر في إعدادات المحاسبة.', en: 'Applies to all staff, and each step keeps its own permission. Journals, other income and closing months are switched on in the accounting settings.' },
    fields: {
      payer: { ar: 'ممن استُلم الإيراد', en: 'Who the income came from' },
      incomeNote: { ar: 'ملاحظة الإيراد', en: 'Note on the income' },
      lineDescription: { ar: 'بيان كل سطر في القيد', en: 'A note on each journal line' },
    },
    neverRequired: ['lineDescription'],
    buttons: {
      export: { ar: 'تنزيل القوائم', en: 'Download the lists' },
      openingBalances: { ar: 'الأرصدة الافتتاحية', en: 'Opening balances' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      trend: { ar: 'إيرادات آخر ستة أشهر', en: 'Revenue of the last six months' },
      cashAccounts: { ar: 'أين المال الآن', en: 'Where the money is' },
      entriesTab: { ar: 'القيود', en: 'Entries' },
      accountsTab: { ar: 'دليل الحسابات', en: 'Accounts' },
      ledgerTab: { ar: 'دفتر الأستاذ', en: 'Ledger' },
      statementsTab: { ar: 'القوائم المالية', en: 'Statements' },
      incomeTab: { ar: 'إيرادات أخرى', en: 'Other income' },
      monthsTab: { ar: 'إغلاق الأشهر', en: 'Closing months' },
    },
  },
  // FIN-PAGES-01.
  bank: {
    title: { ar: 'تخصيص مطابقة البنك', en: 'Customise bank matching' },
    description: { ar: 'يسري على كل الموظفين، ولكل خطوة صلاحيتها أيضاً. اليوم والمبلغ يظهران دائماً.', en: 'Applies to all staff, and each step keeps its own permission. The day and the amount always show.' },
    fields: {
      description: { ar: 'بيان سطر الكشف', en: 'Description of a statement line' },
      reference: { ar: 'مرجع سطر الكشف', en: 'Reference of a statement line' },
      note: { ar: 'ملاحظة الكشف', en: 'Note on the statement' },
    },
    buttons: {
      autoMatch: { ar: 'المطابقة التلقائية', en: 'Match automatically' },
      importLines: { ar: 'إضافة الأسطر من ملف', en: 'Add lines from a file' },
      bankCharge: { ar: 'تسجيل رسوم البنك', en: 'Record a bank charge' },
      offset: { ar: 'قيود تلغي بعضها', en: 'Entries that cancel out' },
      export: { ar: 'تنزيل الكشف', en: 'Download the statement' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      balances: { ar: 'رصيد كل حساب', en: 'The balance of each account' },
    },
  },
  assets: {
    title: { ar: 'تخصيص صفحة الأصول', en: 'Customise the assets page' },
    description: { ar: 'يسري على كل الموظفين، ولكل خطوة صلاحيتها أيضاً. أقل تكلفة وأنواع الأصول في إعدادات «الأصول والميزانيات».', en: 'Applies to all staff, and each step keeps its own permission. The least cost and the kinds are in the assets and budgets settings.' },
    fields: {
      serialNo: { ar: 'الرقم التسلسلي', en: 'Serial number' },
      location: { ar: 'المكان', en: 'Place' },
      supplier: { ar: 'المورد', en: 'Supplier' },
      note: { ar: 'الملاحظة', en: 'Note' },
    },
    buttons: {
      maintenance: { ar: 'سجل الصيانة', en: 'Maintenance' },
      export: { ar: 'تنزيل القائمة', en: 'Download the list' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      totals: { ar: 'مجموع التكلفة والقيمة', en: 'Cost and value in total' },
      location: { ar: 'عمود المكان', en: 'Place column' },
      cost: { ar: 'عمود التكلفة', en: 'Cost column' },
      bookValue: { ar: 'عمود القيمة الآن', en: 'Value now column' },
      monthly: { ar: 'عمود الإهلاك الشهري', en: 'Monthly depreciation column' },
      depreciationTab: { ar: 'تبويب الإهلاك', en: 'Depreciation tab' },
    },
  },
  budgets: {
    title: { ar: 'تخصيص صفحة الميزانيات', en: 'Customise the budgets page' },
    description: { ar: 'يسري على كل الموظفين، ولكل خطوة صلاحيتها أيضاً. نسبة التنبيه في إعدادات «الأصول والميزانيات».', en: 'Applies to all staff, and each step keeps its own permission. When a budget warns is in the assets and budgets settings.' },
    fields: {},
    buttons: {
      copy: { ar: 'نسخ الميزانية إلى أشهر أخرى', en: 'Copy a budget to other months' },
      export: { ar: 'تنزيل الشهر', en: 'Download the month' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      waiting: { ar: 'المصروفات المنتظرة', en: 'Expenses that wait' },
      previous: { ar: 'مصروف الشهر السابق', en: 'The month before' },
      year: { ar: 'أشهر السنة', en: 'The months of the year' },
      expenseForm: { ar: 'الباقي من الميزانية في نموذج المصروف', en: 'What is left, in the expense form' },
    },
  },
  shiftRequests: {
    title: { ar: 'تخصيص طلبات الورديات', en: 'Customise shift requests' },
    description: { ar: 'يسري على كل الموظفين، ولكل خطوة صلاحيتها أيضاً. إيقاف نوع يمنع طلبه، وتبقى الطلبات السابقة. حدود الأذونات ومهلة التبديل في «الحضور والورديات».', en: 'Applies to all staff, and each step keeps its own permission. Switching a kind off stops new requests; earlier ones stay. The limits of permits and the notice for swaps are in Attendance and shifts.' },
    fields: {
      reason: { ar: 'سبب الطلب', en: 'Reason of the request' },
    },
    buttons: {
      swap: { ar: 'تبديل وردية بوردية', en: 'A shift for a shift' },
      cover: { ar: 'زميل يغطي الوردية', en: 'A colleague covers the shift' },
      permitLate: { ar: 'إذن تأخير', en: 'Late arrival permit' },
      permitEarly: { ar: 'إذن خروج مبكر', en: 'Early leave permit' },
      permitOut: { ar: 'إذن خروج مؤقت', en: 'Going out permit' },
      permitForOthers: { ar: 'إذن يكتبه المدير لموظف', en: 'A permit written by a manager' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      history: { ar: 'السجل', en: 'History' },
      myAttendance: { ar: 'البطاقة في صفحة «حضوري»', en: 'The card in "My attendance"' },
      planner: { ar: 'الزر في مخطط الأسبوع', en: 'The button in the weekly planner' },
    },
  },
  // ADV-01.
  advances: {
    title: { ar: 'تخصيص صفحة السلف', en: 'Customise the advances page' },
    description: { ar: 'يسري على كل الموظفين. من يوافق ومن يصرف يُحدد من الأدوار، والنسبة والأيام من إعدادات السلف. الإخفاء لا يغيّر ما يُخصم.', en: 'Applies to all staff. Who approves and who pays is set in Roles, the percentage and the days in the advance settings. Hiding changes nothing that is taken from a salary.' },
    fields: {},
    buttons: {
      record: { ar: 'تسجيل سلفة لموظف', en: 'Record an advance' },
      ask: { ar: 'طلب سلفة', en: 'Ask for an advance' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      mine: { ar: 'سلفتي والمتاح منها', en: 'My advances and what is left' },
      figures: { ar: 'أرقام الفرع وما على الموظفين', en: "The branch's figures and what the staff owe" },
      requested: { ar: 'من سجّل ومن صرف ومتى', en: 'Who recorded and who paid, and when' },
      payslip: { ar: 'الراتب الذي خُصمت منه', en: 'The salary it is taken from' },
    },
  },
  // PAY-EXTRAS-01.
  payExtras: {
    title: { ar: 'تخصيص صفحة البدلات والإضافي', en: 'Customise the allowances and overtime page' },
    description: { ar: 'يسري على كل الموظفين. من يكتب ومن يوافق يُحدد من الأدوار، والتشغيل والنسب من إعدادات البدلات والإضافي. الإخفاء لا يغيّر ما يُصرف.', en: 'Applies to all staff. Who writes and who approves is set in Roles, the switches and percentages in the allowance and overtime settings. Hiding changes nothing that is paid.' },
    fields: {},
    buttons: {
      record: { ar: 'بدل جديد', en: 'New allowance' },
    },
    columnsTitle: { ar: 'أجزاء الصفحة', en: 'Parts of the page' },
    columns: {
      mine: { ar: 'إضافيّ وبدلاتي', en: 'My overtime and allowances' },
      figures: { ar: 'أرقام الشهر', en: "The month's figures" },
      clock: { ar: 'وقت نهاية الوردية والانصراف', en: 'The end of the shift and the clock-out' },
      dayNight: { ar: 'دقائق النهار والليل ونسبتها', en: 'Minutes by day and by night, and what they add' },
      decided: { ar: 'من كتب ومن قرر', en: 'Who wrote and who decided' },
      payslip: { ar: 'الراتب الذي يدخله الإضافي', en: 'The salary the overtime joins' },
    },
  },
};

// Until the layouts load (or if they cannot), every screen shows as it always did.
export function defaultLayout(screen: string): ScreenLayout {
  const entry = SCREEN_CATALOG[screen];
  const all = <T extends string>(labels: Record<string, Label> | undefined, value: T) => Object.fromEntries(Object.keys(labels ?? {}).map((key) => [key, value])) as Record<string, T>;
  return { screen, fields: all<FieldMode>(entry?.fields, 'OPTIONAL'), buttons: all<ShowMode>(entry?.buttons, 'SHOWN'), columns: all<ShowMode>(entry?.columns, 'SHOWN'), canManage: false };
}

let cache: ScreenLayout[] | null = null;
let pending: Promise<ScreenLayout[]> | null = null;
const listeners = new Set<(layouts: ScreenLayout[]) => void>();

function publish(layouts: ScreenLayout[]) {
  cache = layouts;
  listeners.forEach((listener) => listener(layouts));
}

export function loadScreenLayouts(force = false): Promise<ScreenLayout[]> {
  if (cache && !force) return Promise.resolve(cache);
  if (pending && !force) return pending;
  pending = apiRequest<ScreenLayout[]>('/screen-layouts')
    .then((layouts) => { publish(layouts); return layouts; })
    .finally(() => { pending = null; });
  return pending;
}

export async function saveScreenLayout(screen: string, change: Partial<Pick<ScreenLayout, 'fields' | 'buttons' | 'columns'>>): Promise<ScreenLayout> {
  const saved = await apiRequest<ScreenLayout>(`/screen-layouts/${encodeURIComponent(screen)}`, { method: 'PUT', body: change });
  const current = cache ?? [];
  publish(current.some((layout) => layout.screen === screen) ? current.map((layout) => (layout.screen === screen ? saved : layout)) : [...current, saved]);
  return saved;
}

// Test helper: forget what was loaded.
export function resetScreenLayouts() {
  cache = null;
  pending = null;
}

function pickLayout(layouts: ScreenLayout[] | null, screen: string): ScreenLayout {
  return layouts?.find((layout) => layout.screen === screen) ?? defaultLayout(screen);
}

export function useScreenLayout(screen: string): ScreenLayout {
  const [layout, setLayout] = useState<ScreenLayout>(() => pickLayout(cache, screen));
  useEffect(() => {
    let active = true;
    const listener = (layouts: ScreenLayout[]) => { if (active) setLayout(pickLayout(layouts, screen)); };
    listeners.add(listener);
    loadScreenLayouts().then(listener).catch(() => { /* keep the defaults; the screen still works */ });
    return () => { active = false; listeners.delete(listener); };
  }, [screen]);
  return layout;
}

export const isShown = (layout: ScreenLayout, group: 'buttons' | 'columns', key: string) => layout[group][key] !== 'HIDDEN';
export const fieldShown = (layout: ScreenLayout, key: string) => layout.fields[key] !== 'HIDDEN';
export const fieldRequired = (layout: ScreenLayout, key: string) => layout.fields[key] === 'REQUIRED';
