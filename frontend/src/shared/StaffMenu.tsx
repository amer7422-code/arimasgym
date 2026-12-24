import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Repeat2 } from 'lucide-react';
import { Building2, UserRound, KeyRound, Phone, BadgeCheck, LogOut } from './ui/solidGlyphs';
import type { AuthenticatedUser } from '../auth/AuthProvider';
import { systemRoleName } from '../features/roles/roleNames';
import AppearanceSelector from './AppearanceSelector';

/** One line of the staff file in the menu. Later staff details (targets, badges, goals and the like)
 * are added by returning more rows from staffMenuDetails, so the menu itself needs no change. */
export type StaffMenuDetail = { id: string; label: string; value: string; icon: ReactNode };

type StaffMenuProps = {
  user: AuthenticatedUser;
  isArabic: boolean;
  branchName?: string | null;
  /** Whether the club's colour style has a dark look. */
  liquidActive?: boolean;
  onSwitchAccount: () => void;
  onLogout: () => void;
};

export function staffJobTitle(user: Pick<AuthenticatedUser, 'roles'>, isArabic: boolean): string {
  const names = user.roles.map((role) => systemRoleName(role, isArabic));
  return names.length > 0 ? names.join(isArabic ? '، ' : ', ') : (isArabic ? 'موظف' : 'Staff');
}

export function staffInitials(fullName: string | null | undefined): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts.slice(0, 2).map((part) => Array.from(part)[0]).join('');
}

export function staffMenuDetails(user: AuthenticatedUser, isArabic: boolean, branchName?: string | null): StaffMenuDetail[] {
  const details: StaffMenuDetail[] = [
    { id: 'job', label: isArabic ? 'الوظيفة' : 'Job', value: staffJobTitle(user, isArabic), icon: <BadgeCheck className="h-4 w-4" aria-hidden="true" /> },
  ];
  if (branchName) details.push({ id: 'branch', label: isArabic ? 'الفرع' : 'Branch', value: branchName, icon: <Building2 className="h-4 w-4" aria-hidden="true" /> });
  if (user.phone) details.push({ id: 'phone', label: isArabic ? 'الهاتف' : 'Phone', value: user.phone, icon: <Phone className="h-4 w-4" aria-hidden="true" /> });
  details.push({
    id: 'permissions',
    label: isArabic ? 'الصلاحيات' : 'Permissions',
    value: isArabic ? `${user.permissions.length} صلاحية` : `${user.permissions.length} permissions`,
    icon: <KeyRound className="h-4 w-4" aria-hidden="true" />,
  });
  return details;
}

export function StaffAvatar({ fullName, size = 'md' }: { fullName?: string | null; size?: 'md' | 'lg' }) {
  return (
    <span aria-hidden="true" className={`staff-avatar relative grid shrink-0 place-items-center rounded-full font-extrabold text-white ${size === 'lg' ? 'h-14 w-14 text-lg' : 'h-10 w-10 text-sm'}`}>
      {staffInitials(fullName)}
      <span className="absolute bottom-0 end-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
    </span>
  );
}

export default function StaffMenu({ user, isArabic, branchName, liquidActive = true, onSwitchAccount, onLogout }: StaffMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const name = user.fullName?.trim() || (isArabic ? 'موظف' : 'Staff member');
  const job = staffJobTitle(user, isArabic);
  const details = staffMenuDetails(user, isArabic, branchName);

  useEffect(() => {
    if (!open) return;
    function closeOnOutside(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node | null)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('pointerdown', closeOnOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  function choose(action: () => void) {
    setOpen(false);
    action();
  }

  return (
    <div className="relative min-w-0" ref={rootRef}>
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={isArabic ? `قائمة الموظف: ${name}` : `Staff menu: ${name}`}
        className="staff-menu-trigger flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200 bg-white py-1.5 pe-2 ps-1.5 text-start transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 sm:pe-3"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <StaffAvatar fullName={user.fullName} />
        {/* On a phone the bar shows the photo only; the name and job are at the top of the menu. */}
        <span className="hidden min-w-0 sm:block">
          <span className="block max-w-36 truncate text-sm font-extrabold text-slate-900 sm:max-w-52">{name}</span>
          <span className="mt-0.5 inline-block max-w-36 truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 sm:max-w-52">{job}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div aria-label={isArabic ? 'قائمة الموظف' : 'Staff menu'} className="absolute start-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl" role="menu">
          <div className="staff-menu-head flex items-center gap-3 px-4 py-4 text-white">
            <StaffAvatar fullName={user.fullName} size="lg" />
            <div className="min-w-0">
              <p className="truncate font-extrabold">{name}</p>
              <p className="mt-1 truncate text-xs text-white/80">{job}</p>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-y-auto p-2">
            <p className="flex items-center gap-2 px-2 pb-1 pt-2 text-xs font-bold text-slate-500"><UserRound className="h-4 w-4" aria-hidden="true" />{isArabic ? 'ملف الموظف' : 'Staff file'}</p>
            <dl className="space-y-1 px-2 pb-2">
              {details.map((detail) => (
                <div className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm" data-detail={detail.id} key={detail.id}>
                  <span className="text-slate-400">{detail.icon}</span>
                  <dt className="text-slate-500">{detail.label}</dt>
                  <dd className="ms-auto max-w-[60%] truncate text-end font-semibold text-slate-800" dir="auto">{detail.value}</dd>
                </div>
              ))}
            </dl>

            <div className="my-1 h-px bg-slate-200" aria-hidden="true" />
            {/* APPLE-03: here too, because not everyone can open Settings. */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2">
              <span className="text-sm font-semibold text-slate-700">{isArabic ? 'المظهر' : 'Appearance'}</span>
              <AppearanceSelector isArabic={isArabic} liquidActive={liquidActive} />
            </div>
            <button className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => choose(onSwitchAccount)} role="menuitem" type="button">
              <span className="staff-menu-tile app-icon-tile grid h-9 w-9 place-items-center rounded-xl"><Repeat2 className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block">{isArabic ? 'تبديل الحساب' : 'Switch account'}</span>
                <span className="block text-xs font-normal text-slate-500">{isArabic ? 'الدخول بحساب موظف آخر' : 'Sign in as another staff member'}</span>
              </span>
            </button>
            <button className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start text-sm font-semibold text-rose-700 hover:bg-rose-50" onClick={() => choose(onLogout)} role="menuitem" type="button">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose-500 text-white"><LogOut className="h-5 w-5" aria-hidden="true" /></span>
              {isArabic ? 'تسجيل الخروج' : 'Log out'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
