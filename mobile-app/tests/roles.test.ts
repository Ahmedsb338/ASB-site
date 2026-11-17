import { pickRole } from '../src/utils/roles';

describe('pickRole', () => {
  it('prefers the highest-privilege role', () => {
    expect(pickRole(['employee', 'store_manager'])).toBe('store_manager');
    expect(pickRole(['employee', 'master', 'area_manager'])).toBe('master');
  });
  it('returns null without an active role', () => { expect(pickRole([])).toBeNull(); expect(pickRole(['hacker'])).toBeNull(); });
});
