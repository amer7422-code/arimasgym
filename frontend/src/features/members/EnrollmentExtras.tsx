import { Stepper } from '../../shared/ui/Stepper';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { CalendarClock, HeartPulse } from '../../shared/ui/solidGlyphs';
import { healthAnswered, type FollowUpChannel, type FollowUpStep, type HealthStep, type SubscriptionStep, type TimeOfDay } from './enrollmentForm';

// MEM-ADD-002: the parts of the add-member screen below the payment: extra preferences for the trainer,
// the next follow-up and the sport and health profile. Each one shows only to staff with its permission.

const field = 'block space-y-1.5';
const label = 'text-sm font-semibold text-slate-700';
const card = 'rounded-3xl border border-slate-200 bg-white shadow-sm';
const panelButton = 'flex w-full items-center justify-between gap-3 px-5 py-4 text-start';

export const GOALS = ['LOSE_WEIGHT', 'BUILD_MUSCLE', 'FITNESS', 'ENDURANCE', 'REHAB', 'OTHER'] as const;
export const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export const TIMES: TimeOfDay[] = ['MORNING', 'AFTERNOON', 'EVENING'];
export const CHANNELS: FollowUpChannel[] = ['CALL', 'WHATSAPP', 'VISIT', 'OTHER'];

/** The preferred training time in words; one this screen does not know is shown as it was written. */
export const preferredTimeText = (value: string, ar: boolean): string => extrasText(ar).time[value] ?? value;

export function extrasText(ar: boolean) {
  const pick = (a: string, e: string) => (ar ? a : e);
  return {
    preferences: pick('تفضيلات إضافية (اختياري)', 'Extra preferences (optional)'),
    preferencesHint: pick('وقت التدريب المفضل وملاحظة للمدرب.', 'Preferred training time and a note for the trainer.'),
    preferredTime: pick('الوقت المفضل للتدريب', 'Preferred training time'),
    trainerNote: pick('ملاحظة للمدرب', 'Note for the trainer'),
    any: pick('بدون تفضيل', 'No preference'),
    time: { MORNING: pick('صباحاً', 'Morning'), AFTERNOON: pick('ظهراً', 'Afternoon'), EVENING: pick('مساءً', 'Evening') } as Record<string, string>,
    followUp: pick('المتابعة القادمة (اختياري)', 'Next follow-up (optional)'),
    followUpHint: pick('موعد التواصل القادم مع العضو.', 'When to contact the member next.'),
    planFollowUp: pick('تحديد متابعة', 'Plan a follow-up'),
    date: pick('التاريخ', 'Date'),
    hour: pick('الوقت', 'Time'),
    channel: pick('طريقة التواصل', 'How'),
    channels: { CALL: pick('اتصال', 'Call'), WHATSAPP: pick('واتساب', 'WhatsApp'), VISIT: pick('زيارة', 'Visit'), OTHER: pick('أخرى', 'Other') } as Record<string, string>,
    assignee: pick('المسؤول عن المتابعة', 'Who follows up'),
    nobody: pick('غير محدد', 'Not assigned'),
    note: pick('ملاحظة', 'Note'),
    noFollowUpRight: pick('لا تملك صلاحية متابعات الأعضاء.', 'You cannot plan follow-ups.'),
    health: pick('الملف الرياضي والصحي', 'Sport and health profile'),
    progress: (n: number, total: number, done: boolean) => (ar ? `${n}/${total} - ${done ? 'مكتمل' : 'قيد الإدخال'}` : `${n}/${total} - ${done ? 'complete' : 'in progress'}`),
    healthRequired: pick('مطلوب: أجب عن الأسئلة الصحية الخمسة.', 'Required: answer the five health questions.'),
    noHealthRight: pick('لا تملك صلاحية إدخال البيانات الصحية.', 'You cannot enter health data.'),
    noHealthRightRequired: pick('الملف الصحي مطلوب ولا تملك صلاحية إدخاله؛ اطلب من مسؤول لديه الصلاحية إكمال التسجيل.', 'The health profile is required and you cannot enter it; ask someone who can to finish the registration.'),
    goal: pick('الهدف', 'Goal'),
    goals: {
      LOSE_WEIGHT: pick('خسارة الوزن', 'Lose weight'), BUILD_MUSCLE: pick('بناء العضلات', 'Build muscle'), FITNESS: pick('لياقة عامة', 'General fitness'),
      ENDURANCE: pick('تحمّل', 'Endurance'), REHAB: pick('تأهيل بعد إصابة', 'Rehabilitation'), OTHER: pick('أخرى', 'Other'),
    } as Record<string, string>,
    level: pick('مستوى اللياقة', 'Fitness level'),
    levels: { BEGINNER: pick('مبتدئ', 'Beginner'), INTERMEDIATE: pick('متوسط', 'Intermediate'), ADVANCED: pick('متقدم', 'Advanced') } as Record<string, string>,
    days: pick('أيام التدريب في الأسبوع', 'Training days a week'),
    height: pick('الطول (سم)', 'Height (cm)'),
    weight: pick('الوزن (كغ)', 'Weight (kg)'),
    injuries: pick('إصابات سابقة أو حالية', 'Past or current injuries'),
    conditions: pick('أمراض أو حالات صحية', 'Medical conditions'),
    medications: pick('أدوية', 'Medicines'),
    allergies: pick('حساسية', 'Allergies'),
    clearance: pick('إذن الطبيب بممارسة الرياضة', 'Doctor\'s clearance to exercise'),
    yes: pick('نعم', 'Yes'),
    no: pick('لا', 'No'),
    none: pick('لا يوجد', 'None'),
    noneButton: pick('لا يوجد', 'None'),
    sensitive: pick('بيانات صحية حساسة: تظهر فقط لمن لديه صلاحية عرض الملف الصحي.', 'Sensitive health data: shown only to staff allowed to view the health profile.'),
  };
}

type T = ReturnType<typeof extrasText>;

export function PreferencesPanel({ t, sub, open, onToggle, onChange }: {
  t: T; sub: SubscriptionStep; open: boolean; onToggle: () => void; onChange: (patch: Partial<SubscriptionStep>) => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300">
      <button aria-expanded={open} className="flex w-full items-center justify-between px-4 py-3 text-sm font-bold" onClick={onToggle} type="button">
        <span><SlidersHorizontal className="me-2 inline h-4 w-4 text-teal-700" />{t.preferences}</span><ChevronDown className="h-4 w-4" />
      </button>
      {open && (
        <div className="grid gap-3 border-t border-slate-100 p-4 md:grid-cols-[12rem_minmax(0,1fr)]">
          <label className={field}><span className={label}>{t.preferredTime}</span>
            <select className="form-control" onChange={(e) => onChange({ preferredTime: e.target.value as SubscriptionStep['preferredTime'] })} value={sub.preferredTime}>
              <option value="">{t.any}</option>
              {TIMES.map((time) => <option key={time} value={time}>{t.time[time]}</option>)}
            </select>
          </label>
          <label className={field}><span className={label}>{t.trainerNote}</span><input className="form-control" maxLength={500} onChange={(e) => onChange({ trainerNote: e.target.value })} value={sub.trainerNote} /></label>
          <p className="text-xs text-slate-500 md:col-span-2">{t.preferencesHint}</p>
        </div>
      )}
    </div>
  );
}

export function FollowUpSection({ t, followUp, staff, allowed, onChange }: {
  t: T; followUp: FollowUpStep; staff: { id: string; name: string }[]; allowed: boolean; onChange: (patch: Partial<FollowUpStep>) => void;
}) {
  return (
    <section className={card} aria-labelledby="follow-up">
      <div className={panelButton}>
        <div>
          <h2 className="font-extrabold" id="follow-up"><CalendarClock className="me-2 inline h-5 w-5 text-teal-700" />{t.followUp}</h2>
          <p className="text-sm text-slate-500">{allowed ? t.followUpHint : t.noFollowUpRight}</p>
        </div>
        {allowed && (
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input checked={followUp.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} role="switch" type="checkbox" />{t.planFollowUp}
          </label>
        )}
      </div>
      {allowed && followUp.enabled && (
        <div className="grid gap-4 border-t border-slate-100 p-5 md:grid-cols-4">
          <label className={field}><span className={label}>{t.date}</span><input className="form-control" onChange={(e) => onChange({ date: e.target.value })} type="date" value={followUp.date} /></label>
          <label className={field}><span className={label}>{t.hour}</span><input className="form-control" onChange={(e) => onChange({ time: e.target.value })} type="time" value={followUp.time} /></label>
          <label className={field}><span className={label}>{t.channel}</span>
            <select className="form-control" onChange={(e) => onChange({ channel: e.target.value as FollowUpChannel })} value={followUp.channel}>
              {CHANNELS.map((c) => <option key={c} value={c}>{t.channels[c]}</option>)}
            </select>
          </label>
          <label className={field}><span className={label}>{t.assignee}</span>
            <select className="form-control" onChange={(e) => onChange({ assignedToId: e.target.value })} value={followUp.assignedToId}>
              <option value="">{t.nobody}</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className={`${field} md:col-span-4`}><span className={label}>{t.note}</span><input className="form-control" maxLength={500} onChange={(e) => onChange({ note: e.target.value })} value={followUp.note} /></label>
        </div>
      )}
    </section>
  );
}

export function HealthSection({ t, health, mode, allowed, open, onToggle, onChange }: {
  t: T; health: HealthStep; mode: 'OFF' | 'OPTIONAL' | 'REQUIRED'; allowed: boolean; open: boolean; onToggle: () => void; onChange: (patch: Partial<HealthStep>) => void;
}) {
  if (mode === 'OFF') return null;
  const progress = healthAnswered(health);
  const required = mode === 'REQUIRED';
  const text = (key: 'injuries' | 'medicalConditions' | 'medications' | 'allergies', caption: string) => (
    <div className={field}>
      <span className={label}>{caption}{required ? ' *' : ''}</span>
      <div className="flex gap-2">
        <input className="form-control" maxLength={500} onChange={(e) => onChange({ [key]: e.target.value } as Partial<HealthStep>)} value={health[key]} />
        <button className="shrink-0 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-600 hover:bg-slate-50" onClick={() => onChange({ [key]: t.none } as Partial<HealthStep>)} type="button">{t.noneButton}</button>
      </div>
    </div>
  );
  return (
    <section className={card} aria-labelledby="health-profile">
      <button aria-expanded={open && allowed} className={panelButton} disabled={!allowed} onClick={onToggle} type="button">
        <div>
          <h2 className="font-extrabold" id="health-profile"><HeartPulse className="me-2 inline h-5 w-5 text-rose-600" />{t.health}</h2>
          <p className="text-sm text-slate-500">{allowed ? (required ? t.healthRequired : t.sensitive) : (required ? t.noHealthRightRequired : t.noHealthRight)}</p>
        </div>
        {allowed && (
          <span className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${progress.questionsAnswered ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
            {t.progress(progress.answered, progress.total, progress.answered === progress.total)}
          </span>
        )}
      </button>
      {allowed && open && (
        <div className="grid gap-4 border-t border-slate-100 p-5 md:grid-cols-3">
          <label className={field}><span className={label}>{t.goal}</span>
            <select className="form-control" onChange={(e) => onChange({ goal: e.target.value })} value={health.goal}>
              <option value="">—</option>
              {GOALS.map((g) => <option key={g} value={g}>{t.goals[g]}</option>)}
            </select>
          </label>
          <label className={field}><span className={label}>{t.level}</span>
            <select className="form-control" onChange={(e) => onChange({ fitnessLevel: e.target.value })} value={health.fitnessLevel}>
              <option value="">—</option>
              {LEVELS.map((l) => <option key={l} value={l}>{t.levels[l]}</option>)}
            </select>
          </label>
          <label className={field}><span className={label}>{t.preferredTime}</span>
            <select className="form-control" onChange={(e) => onChange({ preferredTime: e.target.value })} value={health.preferredTime}>
              <option value="">—</option>
              {TIMES.map((time) => <option key={time} value={time}>{t.time[time]}</option>)}
            </select>
          </label>
          <label className={field}><span className={label}>{t.days}</span><Stepper><input className="form-control tabular-nums" inputMode="numeric" max={7} min={1} onChange={(e) => onChange({ daysPerWeek: e.target.value })} type="number" value={health.daysPerWeek} /></Stepper></label>
          <label className={field}><span className={label}>{t.height}</span><input className="form-control tabular-nums" inputMode="numeric" max={260} min={50} onChange={(e) => onChange({ heightCm: e.target.value })} type="number" value={health.heightCm} /></label>
          <label className={field}><span className={label}>{t.weight}</span><input className="form-control tabular-nums" inputMode="decimal" onChange={(e) => onChange({ weightKg: e.target.value })} placeholder="72.5" value={health.weightKg} /></label>
          {text('injuries', t.injuries)}
          {text('medicalConditions', t.conditions)}
          {text('medications', t.medications)}
          {text('allergies', t.allergies)}
          <fieldset className={field}>
            <legend className={label}>{t.clearance}{required ? ' *' : ''}</legend>
            <div className="mt-1.5 grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200">
              {(['yes', 'no'] as const).map((v) => (
                <button aria-pressed={health.doctorClearance === v} className={`px-3 py-2 text-sm font-bold ${health.doctorClearance === v ? 'bg-teal-700 text-white' : 'bg-white text-slate-600'}`} key={v} onClick={() => onChange({ doctorClearance: health.doctorClearance === v ? '' : v })} type="button">
                  {v === 'yes' ? t.yes : t.no}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </section>
  );
}
