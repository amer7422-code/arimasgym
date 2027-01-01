import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { CheckCircle2, Gift, Receipt, UserPlus } from '../../shared/ui/solidGlyphs';

// DASH-QA-001 (owner request, Dec 17): one "+" button on the dashboard opens the quick actions. Add member and
// invite a friend (REF-001) and add expense (EXP-01) work. A choice the reader's role does not hold stays off.

type Props = { isArabic: boolean; canAddMember: boolean; onAddMember: () => void; canInvite?: boolean; onInvite?: () => void; canAddExpense?: boolean; onAddExpense?: () => void; canAddTask?: boolean; onAddTask?: () => void };

export default function QuickAddMenu({ isArabic, canAddMember, onAddMember, canInvite = false, onInvite = () => undefined, canAddExpense = false, onAddExpense = () => undefined, canAddTask = false, onAddTask = () => undefined }: Props) {
  const t = text(isArabic);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const items = [
    { id: 'member', label: t.addMember, hint: t.addMemberHint, icon: UserPlus, ready: canAddMember, onClick: onAddMember },
    { id: 'expense', label: t.addExpense, hint: canAddExpense ? t.addExpenseHint : t.noExpenseRight, icon: Receipt, ready: canAddExpense, onClick: onAddExpense },
    { id: 'invite', label: t.invite, hint: canInvite ? t.inviteHint : t.noRight, icon: Gift, ready: canInvite, onClick: onInvite },
    // TASKS-01: only for a role that writes tasks.
    ...(canAddTask ? [{ id: 'task', label: t.addTask, hint: t.addTaskHint, icon: CheckCircle2, ready: true, onClick: onAddTask }] : []),
  ];

  return (
    <div className="relative self-start" ref={box}>
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t.open}
        className="primary-button grid h-12 w-12 place-items-center rounded-2xl p-0!"
        onClick={() => setOpen((v) => !v)}
        title={t.open}
        type="button"
      >
        <Plus aria-hidden="true" className={`h-6 w-6 shrink-0 transition ${open ? 'rotate-45' : ''}`} />
      </button>
      {open && (
        <div className="absolute start-0 z-30 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg" role="menu">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                aria-disabled={!item.ready}
                className={`flex w-full items-center gap-3 rounded-xl p-3 text-start ${item.ready ? 'hover:bg-slate-50' : 'cursor-not-allowed opacity-60'}`}
                disabled={!item.ready}
                key={item.id}
                onClick={() => { setOpen(false); item.onClick(); }}
                role="menuitem"
                type="button"
              >
                <span className="app-icon-tile grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700"><Icon aria-hidden="true" className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-slate-900">{item.label}</span>
                  <span className="block text-xs text-slate-500">{item.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function text(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  return {
    open: p('إضافة سريعة', 'Quick add'),
    addMember: p('إضافة عضو', 'Add member'),
    addMemberHint: p('تسجيل عضو جديد مع الصورة والاشتراك والدفع', 'Register a new member with photo, subscription and payment'),
    addExpense: p('إضافة منصرف', 'Add expense'),
    invite: p('دعوة صديق', 'Invite a friend'),
    addTask: p('مهمة جديدة', 'New task'),
    addTaskHint: p('كتابة ما يجب إنجازه ومن ينفذه ومتى', 'Write what to do, who does it and by when'),
    addExpenseHint: p('تسجيل ما صرفه الفرع: الفئة والمبلغ وطريقة الدفع', 'Record what the branch spent: category, amount and method'),
    noExpenseRight: p('يتطلب صلاحية تسجيل المصروفات', 'Needs the record expenses permission'),
    inviteHint: p('تسجيل صديق يدعوه عضو وإرسال دعوة واتساب', 'Save a friend a member invites and send a WhatsApp invitation'),
    noRight: p('يتطلب صلاحية العملاء المحتملين', 'Needs the leads permission'),
  };
}
