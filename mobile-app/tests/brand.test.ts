import { ASB_BLUE, ON_ASB_BLUE, contrastRatio } from '../src/theme/brand';
import { DEFAULT_LANG, resolveLang } from '../src/localization/language';

describe('ASB header color', () => {
  it('is the existing brand blue (#2D59EE) with AA contrast for the header icons and text', () => {
    expect(ASB_BLUE).toBe('#2D59EE'); expect(ON_ASB_BLUE).toBe('#FFFFFF');
    expect(contrastRatio(ASB_BLUE, ON_ASB_BLUE) >= 4.5).toBe(true);
  });
});
describe('default language', () => {
  it('English is the default when nothing is saved or the saved value is unknown', () => {
    expect(DEFAULT_LANG).toBe('en');
    for (const v of [null, undefined, '', 'fr', 'EN', 'AR', 'x']) expect(resolveLang(v as never)).toBe('en');
  });
  it('an explicitly saved language is respected (Arabic stays Arabic)', () => { expect(resolveLang('ar')).toBe('ar'); expect(resolveLang('en')).toBe('en'); });
});
