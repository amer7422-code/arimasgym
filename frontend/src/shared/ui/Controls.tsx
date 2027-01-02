import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { statusSymbol } from './statusSymbols';

type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
};

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border border-brand-primary bg-brand-primary text-brand-on-primary hover:border-brand-primary-hover hover:bg-brand-primary-hover',
  secondary: 'border border-border-default bg-surface text-text-primary hover:bg-surface-muted',
  tertiary: 'border border-transparent bg-transparent text-text-secondary hover:bg-surface-muted hover:text-text-primary',
  danger: 'border border-danger bg-danger text-on-danger hover:border-danger hover:bg-danger',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3 text-xs',
  md: 'min-h-11 px-4 text-sm',
  lg: 'min-h-12 px-5 text-base',
};

/** Shared action control. Loading disables repeat activation until the caller finishes. */
export function Button({
  children,
  className = '',
  disabled = false,
  loading = false,
  size = 'md',
  type = 'button',
  variant = 'primary',
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-ui-control font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-60 ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]} ${className}`.trim()}
      disabled={disabled || loading}
      type={type}
    >
      {loading && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  label: string;
  helpText?: string;
  error?: string;
};

const FIELD_CLASS = 'min-h-11 w-full rounded-ui-control border border-border-default bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-disabled aria-[invalid=true]:border-danger';

export function TextField({ id, label, helpText, error, required, className = '', ...props }: TextFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const helpId = helpText ? `${fieldId}-help` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label className="text-sm font-semibold text-text-primary" htmlFor={fieldId}>
        {label}{required && <span aria-hidden="true" className="ms-1 text-danger">*</span>}
      </label>
      <input
        {...props}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={`${FIELD_CLASS} ${error ? 'aria-[invalid=true]:focus-visible:outline-danger' : ''} ${className}`.trim()}
        id={fieldId}
        required={required}
      />
      {helpText && <p className="text-xs text-text-muted" id={helpId}>{helpText}</p>}
      {error && <p className="text-xs font-medium text-danger" id={errorId}>{error}</p>}
    </div>
  );
}

export type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> & {
  label: string;
  helpText?: string;
  error?: string;
  children: ReactNode;
};

export function SelectField({ id, label, helpText, error, required, className = '', children, ...props }: SelectFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const helpId = helpText ? `${fieldId}-help` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label className="text-sm font-semibold text-text-primary" htmlFor={fieldId}>
        {label}{required && <span aria-hidden="true" className="ms-1 text-danger">*</span>}
      </label>
      <select
        {...props}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={`${FIELD_CLASS} ${className}`.trim()}
        id={fieldId}
        required={required}
      >
        {children}
      </select>
      {helpText && <p className="text-xs text-text-muted" id={helpId}>{helpText}</p>}
      {error && <p className="text-xs font-medium text-danger" id={errorId}>{error}</p>}
    </div>
  );
}

export type StatusBadgeProps = {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  children: ReactNode;
  /** The state itself (ACTIVE, FROZEN ...): it chooses the drawing. Without it the tone does. */
  status?: string | null;
  /** Another drawing, or null for none. */
  icon?: LucideIcon | null;
  className?: string;
};

const STATUS_TONES: Record<NonNullable<StatusBadgeProps['tone']>, string> = {
  neutral: 'border-border-default bg-surface-muted text-text-secondary',
  success: 'border-success/20 bg-success-subtle text-success',
  warning: 'border-warning/20 bg-warning-subtle text-warning',
  danger: 'border-danger/20 bg-danger-subtle text-danger',
  info: 'border-info/20 bg-info-subtle text-info',
};

/** A visible text label is required; tone is supplementary and never carries status alone. */
export function StatusBadge({ tone = 'neutral', status, children, icon, className = '' }: StatusBadgeProps) {
  const Icon = icon === undefined ? statusSymbol(status, tone) : icon;
  return (
    <span className={`inline-flex min-h-7 items-center gap-1.5 rounded-ui-pill border px-2.5 py-1 text-xs font-semibold ${STATUS_TONES[tone]} ${className}`.trim()}>
      {Icon && <Icon aria-hidden="true" className="status-symbol h-3.5 w-3.5 shrink-0 text-current" />}
      {children}
    </span>
  );
}


export type TextAreaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'size'> & {
  label: string;
  helpText?: string;
  error?: string;
};

export function TextAreaField({ id, label, helpText, error, required, className = '', ...props }: TextAreaFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const helpId = helpText ? `${fieldId}-help` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label className="text-sm font-semibold text-text-primary" htmlFor={fieldId}>
        {label}{required && <span aria-hidden="true" className="ms-1 text-danger">*</span>}
      </label>
      <textarea
        {...props}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={`${FIELD_CLASS} min-h-24 resize-y ${className}`.trim()}
        id={fieldId}
        required={required}
      />
      {helpText && <p className="text-xs text-text-muted" id={helpId}>{helpText}</p>}
      {error && <p className="text-xs font-medium text-danger" id={errorId}>{error}</p>}
    </div>
  );
}

export type CheckboxFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: ReactNode;
  helpText?: string;
  error?: string;
};

export function CheckboxField({ id, label, helpText, error, required, className = '', ...props }: CheckboxFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const helpId = helpText ? `${fieldId}-help` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <div className="flex min-h-11 items-start gap-2">
        <input
          {...props}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          className={`mt-1 h-4 w-4 shrink-0 rounded border-border-strong accent-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${className}`.trim()}
          id={fieldId}
          required={required}
          type="checkbox"
        />
        {/* The words stand level with the box, and what explains them right under. */}
        <div className="grid min-w-0 gap-0.5 pt-1">
          <label className="text-sm font-semibold text-text-primary" htmlFor={fieldId}>
            {label}{required && <span aria-hidden="true" className="ms-1 text-danger">*</span>}
          </label>
          {helpText && <p className="text-xs text-text-muted" id={helpId}>{helpText}</p>}
          {error && <p className="text-xs font-medium text-danger" id={errorId}>{error}</p>}
        </div>
      </div>
    </div>
  );
}
