// FIN-PAGES-01: the refusals a person can meet while matching the bank, keeping assets and writing budgets, in Arabic. They are read
// by accountingError, which shows anything else as the server wrote it. Each is known by how it starts.
export const FINANCE_REFUSALS: [start: string, ar: string][] = [
  // The bank.
  ["It cannot end before it starts", "تاريخ النهاية قبل تاريخ البداية."],
  ["A statement cannot end in the future", "لا ينتهي الكشف في يوم قادم."],
  [
    "Choose a bank, card or wallet account",
    "اختر حساب بنك أو بطاقات أو محفظة. درج النقد يُعد عند إغلاقه.",
  ],
  [
    "Close the open statement of this account",
    "لهذا الحساب كشف مفتوح. أغلقه أولاً.",
  ],
  [
    "This account is matched up to",
    "طُوبق هذا الحساب حتى يوم بعد هذه البداية. ابدأ من اليوم الذي يليه.",
  ],
  [
    "The last statement ended with",
    "يبدأ الكشف بالرصيد الذي انتهى به الكشف السابق.",
  ],
  [
    "It begins with the balance",
    "يبدأ الكشف بالرصيد الذي انتهى به الكشف السابق.",
  ],
  ["Untie its lines first", "فك ربط أسطر الكشف أولاً."],
  ["Untie this line first", "فك ربط هذا السطر أولاً."],
  ["This line is already tied", "رُبط هذا السطر قبل قليل. حدّثتُ الصفحة."],
  ["This line is not tied", "هذا السطر غير مربوط."],
  [
    "The bank shows more than these entries",
    "في البنك أكثر من مجموع ما اخترته. اختر القيود الناقصة.",
  ],
  [
    "The two sides differ by",
    "المبلغان غير متساويين. اختر قيوداً أخرى أو سجّل الفرق رسوماً بنكية.",
  ],
  [
    "Choose what this line is in the books",
    "اختر ما يقابل هذا السطر في الدفاتر.",
  ],
  [
    "These entries do not cancel out",
    "مجموع القيود التي اخترتها لا يساوي صفراً.",
  ],
  [
    "An entry is already tied",
    "أحد القيود رُبط قبل قليل. حدّث الصفحة وأعد الاختيار.",
  ],
  [
    "The lines leave",
    "أسطر الكشف لا تفسر الفرق بين رصيديه. أضف الأسطر الناقصة أو صحّح الرصيد.",
  ],
  ["A difference of", "بقي فرق. اكتب سببه ثم أغلق الكشف."],
  ["This statement is closed", "الكشف مغلق. افتحه أولاً."],
  ["This statement is open", "الكشف مفتوح."],
  [
    "Only the latest statement of an account",
    "يُفتح آخر كشف للحساب فقط. افتح الأحدث أولاً.",
  ],
  // Assets.
  ["cost must be greater than zero", "اكتب تكلفة أكبر من صفر."],
  [
    "What it will still be worth",
    "ما يبقى من قيمة الأصل وما فقده لا يزيدان معاً على تكلفته.",
  ],
  ["An asset cannot be bought in the future", "لا يُشترى أصل في يوم قادم."],
  ["It cannot be in use before", "لا يبدأ استخدام الأصل قبل يوم شرائه."],
  ["Unknown or switched-off asset category", "نوع الأصل متوقف. اختر نوعاً آخر."],
  [
    "It cannot keep more than",
    "القيمة المتبقية أكبر من قيمة الأصل الآن في الدفاتر.",
  ],
  [
    "A month of this asset is posted",
    "سُجّل إهلاك شهر لهذا الأصل. سجّل بيعه أو استبعاده بدلاً من حذفه.",
  ],
  ["This asset is already under maintenance", "هذا الأصل في الصيانة الآن."],
  ["A sale says for how much", "اكتب مبلغ البيع وطريقة الدفع."],
  [
    "Something written off brings no money",
    "الاستبعاد بلا مبلغ. إن قُبض ثمن فسجّله بيعاً.",
  ],
  [
    "End its maintenance first",
    "أنهِ صيانة الأصل أولاً ثم سجّل بيعه أو استبعاده.",
  ],
  ["It cannot leave in the future", "لا يُسجَّل بيع أو استبعاد بتاريخ قادم."],
  [
    "It can leave at most",
    "التاريخ أقدم مما تسمح به إعدادات المحاسبة، أو قبل شراء الأصل.",
  ],
  ["This asset was not sold", "لم يُبع هذا الأصل ولم يُستبعد."],
  ["Only an approved expense", "يصبح المصروف أصلاً بعد الموافقة عليه."],
  [
    "This expense paid a supplier for goods",
    "هذا المصروف ثمن بضاعة للمخزون، وليس أصلاً.",
  ],
  ["Below ", "المبلغ أقل من حد الأصول في إعدادات المالية، فيبقى مصروفاً."],
  ["This expense has only", "المبلغ أكبر مما بقي من هذا المصروف."],
  ["This asset was removed", "حُذف هذا الأصل قبل قليل. حدّثتُ القائمة."],
  ["This asset was sold", "بِيع هذا الأصل أو استُبعد قبل قليل. حدّثتُ القائمة."],
  ["Write its serial number", "اكتب الرقم التسلسلي."],
  ["Write where it stands", "اكتب مكان الأصل."],
  ["Choose its supplier", "اختر المورد."],
  ["Unknown or switched-off supplier", "المورد متوقف. اختر مورداً آخر."],
  [
    "Maintenance is written once",
    "تُكتب الصيانة حين تبدأ أو تنتهي، لا قبل ذلك.",
  ],
  [
    "It was not the club's on that day",
    "لم يكن الأصل لدى النادي في هذا اليوم.",
  ],
  [
    "The next maintenance comes after",
    "موعد الصيانة القادمة يأتي بعد هذه الصيانة.",
  ],
  [
    "Choose an approved expense of the same branch",
    "اختر مصروفاً معتمداً من الفرع نفسه.",
  ],
  ["No month waits for depreciation", "لا يوجد شهر ينتظر تسجيل إهلاكه."],
  [
    "The depreciation changed since",
    "تغيّر الإهلاك منذ أن قرأته. حدّثتُ الأرقام، راجعها ثم سجّل.",
  ],
  ["This month was already taken back", "أُلغي إهلاك هذا الشهر قبل قليل."],
  ["Only the latest month can be taken back", "يُلغى إهلاك آخر شهر مسجّل فقط."],
  [
    "An asset of this month was sold",
    "بِيع أصل من هذا الشهر أو استُبعد بعده. ألغِ ذلك أولاً.",
  ],
  // Budgets.
  ["A month is copied to other months", "اختر شهراً آخر لتنسخ إليه."],
  ["This month has no budget to copy", "لا ميزانية في هذا الشهر لنسخها."],
];
