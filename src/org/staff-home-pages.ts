// HR-STAFF-02: the screens a staff member's default home page can be. Each key is a screen of the admin app
// (frontend/src/App.tsx, DashboardSection); the app opens it after sign-in only when the person may open that screen,
// and shows the dashboard otherwise.
export const STAFF_HOME_PAGES = [
  'home',
  'reception',
  'members',
  'memberCreate',
  'subscriptions',
  'followUps',
  'expiring',
  'leads',
  'cash',
  'invoices',
  'pos',
  'reports',
  'staffUsers',
  'tasks',
  'shiftRequests',
  'targets',
  'reviews',
  'accounting',
  'offers',
  'commissions',
  'advances',
  'payExtras',
  'trainerTargets',
  'calls',
  'salesTeam',
] as const;

export type StaffHomePage = (typeof STAFF_HOME_PAGES)[number];
