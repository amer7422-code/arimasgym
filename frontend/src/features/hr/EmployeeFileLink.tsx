import { useAuth } from '../../auth/AuthProvider';
import { employeeFileHash } from './staffScreensShared';

// HR-SCREENS-06: an employee's name that opens their file for whoever may read employee files, plain text otherwise.
export function EmployeeFileLink({ employeeProfileId, name }: { employeeProfileId: string; name: string }) {
  const auth = useAuth();
  if (!auth.hasPermission('hr.employee.read')) return <>{name}</>;
  return <a className="text-indigo-700 underline decoration-dotted underline-offset-2" href={employeeFileHash(employeeProfileId)}>{name}</a>;
}
