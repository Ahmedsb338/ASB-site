import { activeKey, canAccessRoute, drawerItemsFor, ITEMS, tabItemsFor } from '../src/navigation/config';
import type { Role } from '../src/utils/roles';

const ROLES: Role[] = ['master', 'area_manager', 'store_manager', 'employee'];

describe('schedule access in navigation (owner-approved final matrix)', () => {
  it('master / HR has no schedule route, drawer item or tab', () => {
    expect(canAccessRoute('master', '/main/schedule')).toBe(false);
    expect(canAccessRoute('master', '/main/schedule-upload')).toBe(false);
    expect(drawerItemsFor('master').some((i) => i.key === 'schedule' || i.key === 'scheduleUpload')).toBe(false);
    expect(tabItemsFor('master').some((i) => i.key === 'schedule')).toBe(false);
  });
  it('area manager can view but never upload', () => {
    expect(canAccessRoute('area_manager', '/main/schedule')).toBe(true);
    expect(canAccessRoute('area_manager', '/main/schedule-upload')).toBe(false);
    expect(drawerItemsFor('area_manager').some((i) => i.key === 'scheduleUpload')).toBe(false);
  });
  it('store manager can view and upload', () => {
    expect(canAccessRoute('store_manager', '/main/schedule')).toBe(true);
    expect(canAccessRoute('store_manager', '/main/schedule-upload')).toBe(true);
  });
  it('employee can view own schedule only and never upload', () => {
    expect(canAccessRoute('employee', '/main/schedule')).toBe(true);
    expect(canAccessRoute('employee', '/main/schedule-upload')).toBe(false);
    expect(canAccessRoute('employee', '/main/reports')).toBe(false);
    expect(canAccessRoute('employee', '/main/employees')).toBe(false);
  });
});

describe('other role boundaries', () => {
  it('attendance policy and areas are master only', () => {
    for (const r of ROLES) {
      expect(canAccessRoute(r, '/main/attendance-settings')).toBe(r === 'master');
      expect(canAccessRoute(r, '/main/areas')).toBe(r === 'master');
    }
  });
  it('stores/branches: master and area manager only', () => {
    for (const r of ROLES) expect(canAccessRoute(r, '/main/stores')).toBe(r === 'master' || r === 'area_manager');
  });
  it('every role reaches home, attendance, profile and settings', () => {
    for (const r of ROLES) for (const p of ['/main', '/main/attendance', '/main/profile', '/main/settings']) expect(canAccessRoute(r, p)).toBe(true);
  });
  it('is default-deny for unknown routes, null role and tricky paths', () => {
    expect(canAccessRoute('master', '/main/unknown')).toBe(false);
    expect(canAccessRoute(null, '/main')).toBe(false);
    expect(canAccessRoute('master', '/main/schedule/')).toBe(false);
    expect(canAccessRoute('store_manager', '/main/schedule/')).toBe(true); // trailing slash normalized
    expect(canAccessRoute('store_manager', '/main/schedule?x=1')).toBe(true);
    expect(canAccessRoute('master', '/main/../main/schedule')).toBe(false);
  });
});

describe('menus match route access (no item leads to a denied route)', () => {
  it('every drawer and tab item is reachable by its role', () => {
    for (const r of ROLES) for (const i of [...drawerItemsFor(r), ...tabItemsFor(r)]) expect(canAccessRoute(r, i.route)).toBe(true);
  });
  it('bottom navigation has at most 5 tabs', () => { for (const r of ROLES) expect(tabItemsFor(r).length <= 5).toBe(true); });
  it('route table has unique routes and active key resolves', () => {
    const routes = Object.values(ITEMS).map((i) => i.route); expect(new Set(routes).size).toBe(routes.length);
    expect(activeKey('/main/schedule')).toBe('schedule'); expect(activeKey('/main/nope')).toBeNull();
  });
});

describe('HR (master) Add Area / Add Branch access', () => {
  it('master reaches the Add Area and Add Branch forms; no other role reaches Add Area', () => {
    for (const r of ROLES) { expect(canAccessRoute(r, '/main/area-new')).toBe(r === 'master'); }
  });
  it('Add Branch is for master and area manager only (server: rpc_create_store)', () => {
    for (const r of ROLES) expect(canAccessRoute(r, '/main/store-new')).toBe(r === 'master' || r === 'area_manager');
  });
  it('form pages highlight their parent list and are not shown in menus', () => {
    expect(activeKey('/main/area-new')).toBe('areas'); expect(activeKey('/main/store-new')).toBe('stores');
    for (const r of ROLES) expect([...drawerItemsFor(r), ...tabItemsFor(r)].some((i) => i.key === 'areaNew' || i.key === 'storeNew')).toBe(false);
  });
  it('master still has no schedule access after the new routes were added', () => {
    expect(Object.values(ITEMS).filter((i) => i.roles.includes('master')).some((i) => /schedule/.test(i.route))).toBe(false);
  });
});
