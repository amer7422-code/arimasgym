import { useId, type ReactNode } from 'react';
import { TriangleAlert, X } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info } from './solidGlyphs';

export type FormErrorItem = {
  fieldId: string;
  label: string;
  message: string;
};

type FormErrorSummaryProps = {
  errors: FormErrorItem[];
  title: string;
};

export function FormErrorSummary({ errors, title }: FormErrorSummaryProps) {
  const titleId = useId();
  if (errors.length === 0) return null;

  return (
    <section
      aria-labelledby={titleId}
      className="grid gap-2 rounded-ui-card border border-danger/25 bg-danger-subtle p-4 text-danger"
      role="alert"
    >
      <div className="flex items-start gap-2">
        <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
        <h2 className="text-sm font-bold" id={titleId}>{title}</h2>
      </div>
      <ul className="ms-7 grid list-disc gap-1 text-sm">
        {errors.map((error) => (
          <li key={error.fieldId}>
            <a className="font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring" href={`#${error.fieldId}`}>
              {error.label}: {error.message}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type FormNoticeTone = 'success' | 'error' | 'warning' | 'info';

type FormNoticeProps = {
  tone: FormNoticeTone;
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
};

const NOTICE_STYLES: Record<FormNoticeTone, { className: string; Icon: typeof Info; role: 'alert' | 'status' }> = {
  success: { className: 'border-success/25 bg-success-subtle text-success', Icon: CheckCircle2, role: 'status' },
  error: { className: 'border-danger/25 bg-danger-subtle text-danger', Icon: AlertCircle, role: 'alert' },
  warning: { className: 'border-warning/25 bg-warning-subtle text-warning', Icon: TriangleAlert, role: 'alert' },
  info: { className: 'border-info/25 bg-info-subtle text-info', Icon: Info, role: 'status' },
};

/** Shared, text-led feedback. It never implies an API operation succeeded on its own. */
export function FormNotice({ tone, title, children, onDismiss, dismissLabel }: FormNoticeProps) {
  const style = NOTICE_STYLES[tone];
  const Icon = style.Icon;

  return (
    <div className={`flex items-start gap-3 rounded-ui-card border p-4 text-sm ${style.className}`} role={style.role}>
      <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        <div className={title ? 'mt-1' : ''}>{children}</div>
      </div>
      {onDismiss && (
        <button
          aria-label={dismissLabel ?? 'Dismiss'}
          className="inline-grid min-h-9 min-w-9 shrink-0 place-items-center rounded-ui-control hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          onClick={onDismiss}
          type="button"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
