import { band, tabsFor } from '../src/utils/segments';
describe('dashboard segments (presentation helpers)', () => {
  it('areas tab exists only when the server says so (HR and area manager); store managers get branches and employees', () => {
    expect(tabsFor({ show_areas: true })).toEqual(['areas', 'branches', 'employees']);
    expect(tabsFor({ show_areas: false })).toEqual(['branches', 'employees']);
  });
  it('punctuality bands', () => { expect(band(null)).toBe('none'); expect(band(95)).toBe('good'); expect(band(90)).toBe('good'); expect(band(80)).toBe('warn'); expect(band(74.9)).toBe('bad'); });
});
