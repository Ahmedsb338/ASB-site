import test from 'node:test';
import assert from 'node:assert/strict';
import { pickRole, routeAllowed, isOffScheduleEntry, offScheduleWriteAllowed, csvCell } from './core.mjs';

const routes = {
  schedule: { roles: ['area_manager', 'store_manager', 'employee'] },
  attendance: { roles: ['store_manager', 'employee'] },
  excuses: { roles: ['employee', 'store_manager', 'area_manager'] },
};

test('role resolution follows the mobile app privilege precedence', () => {
  assert.equal(pickRole(['employee', 'store_manager']), 'store_manager');
  assert.equal(pickRole(['area_manager', 'master']), 'master');
  assert.equal(pickRole([]), null);
});

test('navigation matrix omits HR schedule and area manager attendance', () => {
  assert.equal(routeAllowed('master', routes, 'schedule'), false);
  assert.equal(routeAllowed('area_manager', routes, 'schedule'), true);
  assert.equal(routeAllowed('area_manager', routes, 'attendance'), false);
  assert.equal(routeAllowed('employee', routes, 'attendance'), true);
});

test('OFF is distinct from leave and recognized as a non-working schedule entry', () => {
  assert.equal(isOffScheduleEntry({ leave_status: 'OFF' }), true);
  assert.equal(isOffScheduleEntry({ leave_status: 'ANNUAL_LEAVE' }), false);
  assert.equal(isOffScheduleEntry({ shift_id: 'shift-id', leave_status: null }), false);
  assert.equal(offScheduleWriteAllowed(), false);
});

test('CSV export neutralizes spreadsheet formulas and quotes fields', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('normal, value'), '"normal, value"');
});
