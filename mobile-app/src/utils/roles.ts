export type Role = 'master' | 'area_manager' | 'store_manager' | 'employee';
const PRECEDENCE: Role[] = ['master', 'area_manager', 'store_manager', 'employee'];

/** Highest-privilege active role wins. Returns null when there is no active role. */
export function pickRole(roles: ReadonlyArray<string>): Role | null {
  for (const r of PRECEDENCE) if (roles.includes(r)) return r;
  return null;
}
