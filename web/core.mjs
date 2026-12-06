export const ROLE_ORDER = ['master', 'area_manager', 'store_manager', 'employee'];
export const pickRole = (roles) => ROLE_ORDER.find((role) => roles.includes(role)) ?? null;
export const routeAllowed = (role, routes, route) => !!role && !!routes[route]?.roles?.includes(role);
export const isOffScheduleEntry = (entry) => entry?.leave_status === 'OFF';
export const offScheduleWriteAllowed = () => false; // Migration 0020 is not applied per the supplied deployment record.
export const csvCell = (value) => {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};
