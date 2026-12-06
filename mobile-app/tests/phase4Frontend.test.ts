import { cairoMonth, cairoToday } from '../src/utils/dates';

declare const require: (id: string) => unknown;
const fs = require('fs') as { readFileSync: (path: string, encoding: 'utf8') => string };
const path = require('path') as { join: (...parts: string[]) => string };
const proc = require('process') as { cwd: () => string };

const src = path.join(proc.cwd(), 'src');
const read = (file: string) => fs.readFileSync(path.join(src, file), 'utf8');

describe('Cairo business date', () => {
  it('uses the Cairo calendar day around UTC midnight', () => {
    expect(cairoToday(new Date('2026-01-31T22:30:00Z'))).toBe('2026-02-01');
    expect(cairoToday(new Date('2026-01-31T21:30:00Z'))).toBe('2026-01-31');
  });

  it('builds calendar month boundaries independently of the device time zone', () => {
    const now = new Date('2026-01-31T22:30:00Z');
    expect(cairoMonth(-1, now)).toEqual({ year: 2026, month: 1, from: '2026-01-01', to: '2026-01-31', days: 31 });
    expect(cairoMonth(0, now)).toEqual({ year: 2026, month: 2, from: '2026-02-01', to: '2026-02-28', days: 28 });
    expect(cairoMonth(0, new Date('2024-02-10T12:00:00Z'))).toEqual({ year: 2024, month: 2, from: '2024-02-01', to: '2024-02-29', days: 29 });
  });
});

describe('Phase 4 frontend cleanup', () => {
  it('has no dashboard quick actions or Add User entry', () => {
    const source = read('screens/DashboardView.tsx');
    expect(source).not.toMatch(/quickActions|t\.addArea|t\.addBranch|main\/area-new|main\/store-new|AddUserPanel|main\/invite|invite-user/);
  });

  it('uses Cairo months for employee and manager schedules', () => {
    expect(read('screens/employee/MyScheduleCard.tsx')).toContain('cairoMonth(offset)');
    expect(read('app/main/schedule.tsx')).toContain('cairoMonth(offset)');
  });

  it('keeps caller capitalization settings in TextField', () => {
    const source = read('components/ui.tsx');
    expect(source).toContain("autoCapitalize = 'none'");
    expect(source).toContain('autoCapitalize={autoCapitalize}');
    expect(source).not.toContain('autoCapitalize="none"');
  });

  it('keeps employee history read-only and sends manager actions through the audited RPCs', () => {
    const employee = read('app/main/attendance.tsx');
    expect(employee).toContain(".from('business_justifications')");
    expect(employee).toContain("status: 'pending' | 'escalated' | 'approved' | 'rejected'");
    expect(employee).not.toMatch(/rpc_(review|escalate)_justification/);

    const manager = read('app/main/justifications.tsx');
    expect(manager).toContain("rpc_list_justifications");
    expect(manager).toContain("rpc_review_justification");
    expect(manager).toContain("rpc_escalate_justification");
    expect(manager).toContain('can_review');
    expect(manager).toContain('can_escalate');
    expect(manager).not.toMatch(/\.from\('business_justifications'\)\s*\.update|\.update\(/);
  });
});
