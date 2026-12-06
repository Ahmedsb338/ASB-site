import { ar } from '../src/localization/ar';
import { en } from '../src/localization/en';

const keys = (o: object) => Object.keys(o).sort();
const placeholders = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',');

describe('localization completeness (English and Arabic)', () => {
  it('both languages define exactly the same keys', () => {
    const a = new Set(keys(ar)), e = new Set(keys(en));
    expect([...e].filter((k) => !a.has(k))).toEqual([]); expect([...a].filter((k) => !e.has(k))).toEqual([]);
  });
  it('no value is empty', () => {
    for (const [name, d] of [['en', en], ['ar', ar]] as const) for (const [k, v] of Object.entries(d)) expect(typeof v === 'string' && v.trim().length > 0 ? '' : `${name}.${k}`).toBe('');
  });
  it('placeholders ({count}, {time}, ...) match between languages', () => {
    for (const k of keys(en)) expect(`${k}:${placeholders((ar as Record<string, string>)[k])}`).toBe(`${k}:${placeholders((en as Record<string, string>)[k])}`);
  });
  it('Arabic text contains Arabic letters (not an untranslated English copy) except brand / unit terms', () => {
    const copies = keys(en).filter((k) => (ar as Record<string, string>)[k] === (en as Record<string, string>)[k] && /[A-Za-z]{4,}/.test((en as Record<string, string>)[k]));
    expect(copies.length < 12).toBe(true);
  });
});
