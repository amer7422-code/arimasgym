import type { ReactNode } from 'react';
import { useAuth } from '../../auth/AuthProvider';
import { Monogram } from '../../shared/ui/Shapes';
import { employeeFileHash } from './staffScreensShared';

// HR-SCREENS-06: an employee's name that opens their file for whoever may read employee files, plain text otherwise.
// APPLE-05: beside the circle of their first letter, with an optional line under the name.
export function EmployeeFileLink({ employeeProfileId, name, note }: { employeeProfileId: string; name: string; note?: ReactNode }) {
  const auth = useAuth();
  return (
    <span className="person-name">
      <Monogram name={name} />
      <span>
        {auth.hasPermission('hr.employee.read')
          ? <a className="text-indigo-700 underline decoration-dotted underline-offset-2" href={employeeFileHash(employeeProfileId)}>{name}</a>
          : name}
        {note && <span className="block text-xs font-normal text-slate-500">{note}</span>}
      </span>
    </span>
  );
}
