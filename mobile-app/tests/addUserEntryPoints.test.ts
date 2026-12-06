import { drawerItemsFor, ITEMS, tabItemsFor } from '../src/navigation/config';
import type { Role } from '../src/utils/roles';

declare const require: (id: string) => unknown;
const fs = require('fs') as { existsSync: (path: string) => boolean; readFileSync: (path: string, encoding: 'utf8') => string };
const path = require('path') as { join: (...parts: string[]) => string };
const proc = require('process') as { cwd: () => string };

const ROLES: Role[] = ['master', 'area_manager', 'store_manager', 'employee'];
const src = path.join(proc.cwd(), 'src');
const read = (file: string) => fs.readFileSync(path.join(src, file), 'utf8');

const pages = [
  ['Employees', 'app/main/employees.tsx'],
  ['Branches', 'app/main/stores.tsx'],
  ['Areas', 'app/main/areas.tsx'],
] as const;

describe('Add User entry points', () => {
  for (const [name, file] of pages) {
    it(`${name} renders the shared AddUserPanel exactly once`, () => {
      const source = read(file);
      expect(source).toContain("import { AddUserPanel } from '../../components/AddUserPanel';");
      expect(source.match(/<AddUserPanel\s*\/>/g) ?? []).toHaveLength(1);
      expect(source).not.toContain('invite-user');
      expect(source).not.toContain('/main/invite');
    });
  }

  it('the shared panel owns the button, form and invitation call', () => {
    const source = read('components/AddUserPanel.tsx');
    expect(source).toContain('t.addUser');
    expect(source).toContain('validateAddUser');
    expect(source).toContain('buildInvitePayload');
    expect(source).toContain("'invite-user'");
  });

  it('does not render Add User on the dashboard', () => {
    const source = read('screens/DashboardView.tsx');
    expect(source).not.toMatch(/t\.addUser|AddUserPanel|main\/invite|invite-user/);
  });

  it('has no standalone Add User route', () => {
    expect(fs.existsSync(path.join(src, 'app/main/invite.tsx'))).toBe(false);
    expect(Object.values(ITEMS).some((item) => item.route === '/main/invite')).toBe(false);
  });

  it('has no Add User drawer or tab entry', () => {
    for (const role of ROLES) {
      const items = [...drawerItemsFor(role), ...tabItemsFor(role)];
      expect(items.some((item) => item.route === '/main/invite')).toBe(false);
    }
  });

  it('removes the obsolete Add User action from legacy role homes', () => {
    const source = read('screens/shared.tsx');
    expect(source).not.toMatch(/t\.addUser|main\/invite/);
  });
});
