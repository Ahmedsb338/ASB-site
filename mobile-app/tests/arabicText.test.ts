import { shapeArabic, toVisualOrder } from '../src/utils/arabicText';

const s = (a: number[]) => a.map((c) => c.toString(16)).join(' ');
describe('arabicText', () => {
  it('shapes joining forms (محمد: initial, medial, medial, final)', () => { expect(s(shapeArabic('محمد'))).toBe('fee3 fea4 fee4 feaa'); });
  it('lam-alef ligature and isolated letters', () => { expect(s(shapeArabic('لا'))).toBe('fefb'); expect(s(shapeArabic('ب'))).toBe('fe8f'); expect(s(shapeArabic('كلا'))).toBe('fedb fefc'); });
  it('right-joining letters do not join the next letter', () => { expect(s(shapeArabic('دب'))).toBe('feaa fe8f'.replace('feaa', 'fea9')); });
  it('visual order: RTL run reversed, Latin and digits stay left-to-right', () => {
    expect(s(toVisualOrder('ab'))).toBe('61 62');
    const v = toVisualOrder('أحمد 12', true); // base RTL: digits run is drawn to the LEFT of the Arabic word
    expect(String.fromCharCode(...v.slice(0, 2))).toBe('12');
    const m = toVisualOrder('(ب)', true); expect(m[0]).toBe(0x28); // brackets mirrored inside RTL runs
  });
});
