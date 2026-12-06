import type { Role } from '../utils/roles';

/**
 * Single source of truth for navigation and route access. PRESENTATION ONLY: it decides what the app shows.
 * The security boundary is the database (RLS + RPC authorization) and Edge Functions; this table must agree with them
 * (schedule rules: master = none, area_manager = read-only, store_manager = manage own store, employee = own).
 */
export type IconName =
  | 'home' | 'dashboard' | 'people' | 'pin' | 'store' | 'clock' | 'calendar' | 'upload' | 'sliders' | 'report'
  | 'user' | 'settings' | 'mail' | 'userplus';

export type NavKey =
  | 'home' | 'employees' | 'areas' | 'stores' | 'attendance' | 'schedule' | 'scheduleUpload' | 'policy'
  | 'reports' | 'invitations' | 'profile' | 'settings' | 'areaNew' | 'storeNew' | 'excuses' | 'security' | 'notifications';

export type NavItem = { key: NavKey; route: string; icon: IconName; label: string }; // label = localization key

const ALL: Role[] = ['master', 'area_manager', 'store_manager', 'employee'];
const MANAGERS: Role[] = ['master', 'area_manager', 'store_manager'];

export const ITEMS: Record<NavKey, NavItem & { roles: Role[] }> = {
  home:           { key: 'home',           route: '/main',                     icon: 'dashboard', label: 'navDashboard',    roles: ALL },
  employees:      { key: 'employees',      route: '/main/employees',           icon: 'people',    label: 'navEmployees',    roles: MANAGERS },
  areas:          { key: 'areas',          route: '/main/areas',               icon: 'pin',       label: 'areasTitle',      roles: ['master'] },
  stores:         { key: 'stores',         route: '/main/stores',              icon: 'store',     label: 'navBranches',     roles: ['master', 'area_manager'] },
  // Own attendance (check-in, check-out, history): employee and store manager only. HR (master) and area managers have no check-in/out.
  attendance:     { key: 'attendance',     route: '/main/attendance',          icon: 'clock',     label: 'navAttendance',   roles: ['store_manager', 'employee'] },
  // Schedule: HR/master has NO schedule route (owner-approved final matrix).
  schedule:       { key: 'schedule',       route: '/main/schedule',            icon: 'calendar',  label: 'navSchedule',     roles: ['area_manager', 'store_manager', 'employee'] },
  scheduleUpload: { key: 'scheduleUpload', route: '/main/schedule-upload',     icon: 'upload',    label: 'scheduleUploadTitle', roles: ['store_manager'] },
  policy:         { key: 'policy',         route: '/main/attendance-settings', icon: 'sliders',   label: 'attSettingsTitle', roles: ['master'] },
  areaNew:        { key: 'areaNew',        route: '/main/area-new',            icon: 'pin',       label: 'addArea',         roles: ['master'] },
  storeNew:       { key: 'storeNew',       route: '/main/store-new',           icon: 'store',     label: 'addBranch',       roles: ['master', 'area_manager'] },
  // Excuses: employees and store managers submit; store managers and area managers approve. Employees reach it from My Attendance (not a menu entry). HR has none.
  excuses:        { key: 'excuses',        route: '/main/excuses',             icon: 'mail',      label: 'navExcuses',      roles: ['employee', 'store_manager', 'area_manager'] },
  reports:        { key: 'reports',        route: '/main/reports',             icon: 'report',    label: 'navReports',      roles: MANAGERS },
  invitations:    { key: 'invitations',    route: '/main/invitations',         icon: 'mail',      label: 'invitationsTitle', roles: MANAGERS },
  profile:        { key: 'profile',        route: '/main/profile',             icon: 'user',      label: 'navProfile',      roles: ALL },
  // Reached from Settings (not menu entries). Every role manages its own PIN, passkeys and notification preferences; the database scopes all data to the caller.
  security:       { key: 'security',       route: '/main/security',           icon: 'settings',  label: 'secTitle',        roles: ALL },
  notifications:  { key: 'notifications',  route: '/main/notifications',      icon: 'settings',  label: 'notifTitle',      roles: ALL },
  settings:       { key: 'settings',       route: '/main/settings',            icon: 'settings',  label: 'navSettings',     roles: ALL },
};

const pick = (role: Role, keys: NavKey[]): NavItem[] =>
  keys.filter((k) => ITEMS[k].roles.includes(role)).map((k) => { const { roles: _r, ...item } = ITEMS[k]; return item; });

// Add User / Invitations are reached from Settings (consolidated user management) instead of separate menu entries.
const DRAWER: Record<Role, NavKey[]> = {
  master:        ['home', 'areas', 'stores', 'employees', 'reports', 'policy', 'settings', 'profile'],
  area_manager:  ['home', 'stores', 'employees', 'schedule', 'excuses', 'reports', 'settings', 'profile'],
  store_manager: ['home', 'employees', 'schedule', 'scheduleUpload', 'attendance', 'excuses', 'reports', 'settings', 'profile'],
  employee:      ['home', 'schedule', 'attendance', 'settings', 'profile'],
};
const TABS: Record<Role, NavKey[]> = {
  master:        ['home', 'areas', 'stores', 'employees', 'reports'],
  area_manager:  ['home', 'stores', 'employees', 'schedule', 'reports'],
  store_manager: ['home', 'schedule', 'attendance', 'employees', 'reports'],
  employee:      ['home', 'schedule', 'attendance', 'profile'],
};

export const drawerItemsFor = (role: Role): NavItem[] => pick(role, DRAWER[role]);
export const tabItemsFor = (role: Role): NavItem[] => pick(role, TABS[role]);

const norm = (p: string) => { const q = p.split('?')[0].split('#')[0]; return q.length > 1 ? q.replace(/\/+$/, '') : q; };

/** Default-deny: only routes listed in ITEMS are reachable, and only by the listed roles. */
export function canAccessRoute(role: Role | null, pathname: string): boolean {
  if (!role) return false;
  const p = norm(pathname);
  const item = Object.values(ITEMS).find((i) => i.route === p);
  return !!item && item.roles.includes(role);
}

/** Which nav item is "active" for a pathname (used to highlight drawer and tabs). */
export function activeKey(pathname: string): NavKey | null {
  const p = norm(pathname);
  const k = Object.values(ITEMS).find((i) => i.route === p)?.key ?? null;
  return k === 'areaNew' ? 'areas' : k === 'storeNew' ? 'stores' : k; // form pages highlight their parent list
}
