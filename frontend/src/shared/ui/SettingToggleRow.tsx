import { useId, type ReactNode } from 'react';

// UI-KIT-01: one row of a settings card: a title, an optional explanation and an on/off switch. When the row is
// about a field, it can also offer "required / optional", which is how the owner's rule "every button and field
// can be turned on or off and made required or optional from Settings" is shown everywhere in the same way.

export type FieldRequirement = 'required' | 'optional';

type SettingToggleRowProps = {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Give both to show the required / optional choice; it is only offered while the switch is on. */
  requirement?: FieldRequirement;
  onRequirementChange?: (requirement: FieldRequirement) => void;
  isArabic?: boolean;
  /** Extra controls that belong to this setting, shown under it while the switch is on. */
  children?: ReactNode;
};

export function SettingToggleRow({
  label, description, checked, onChange, disabled = false, requirement, onRequirementChange, isArabic = true, children,
}: SettingToggleRowProps) {
  const id = useId();
  const descriptionId = description ? `${id}-description` : undefined;
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const showRequirement = checked && requirement !== undefined && onRequirementChange !== undefined;

  return (
    <div className="setting-toggle-row border-b border-slate-100 py-3 last:border-b-0">
      <div className={`flex justify-between gap-4 ${description ? 'items-start' : 'items-center'}`}>
        <label className="min-w-0 flex-1 cursor-pointer" htmlFor={id}>
          <span className="block text-sm font-bold text-slate-900">{label}</span>
          {description && <span className="mt-1 block text-xs leading-5 text-slate-500" id={descriptionId}>{description}</span>}
        </label>
        <input
          aria-describedby={descriptionId}
          checked={checked}
          className="kit-switch mt-0.5"
          disabled={disabled}
          id={id}
          onChange={(event) => onChange(event.target.checked)}
          role="switch"
          type="checkbox"
        />
      </div>
      {showRequirement && (
        <fieldset className="mt-2 flex flex-wrap items-center gap-3 text-xs" disabled={disabled}>
          <legend className="sr-only">{pick(`${label}: إلزامي أم اختياري`, `${label}: required or optional`)}</legend>
          {(['required', 'optional'] as const).map((value) => (
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-600" key={value}>
              <input
                checked={requirement === value}
                name={`${id}-requirement`}
                onChange={() => onRequirementChange(value)}
                type="radio"
                value={value}
              />
              {value === 'required' ? pick('إلزامي', 'Required') : pick('اختياري', 'Optional')}
            </label>
          ))}
        </fieldset>
      )}
      {checked && children && <div className="mt-3">{children}</div>}
    </div>
  );
}
