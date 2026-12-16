-- HR-02D: branch-scoped employee and employment management permissions.
-- Existing User, StaffAssignment, EmployeeProfile, EmploymentPeriod and EmploymentPlacement models remain unchanged.
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.employee.read', 'BRANCH', false),
  ('hr.employee.manage', 'BRANCH', false),
  ('hr.employment.manage', 'BRANCH', false),
  ('hr.employment.approve', 'BRANCH', false);
