/**
 * Arabic text preparation for PDF output (pure TypeScript, no dependencies):
 *  1. shapeArabic: contextual joining (initial / medial / final / isolated forms) with lam-alef ligatures, mapped to Unicode Arabic Presentation Forms.
 *  2. toVisualOrder: simplified Unicode bidi (runs of Arabic / Latin / digits / neutrals) that returns code points in LEFT-TO-RIGHT drawing order,
 *     with bracket mirroring inside right-to-left runs.
 * The font must contain the presentation forms (the bundled DejaVu Sans subset does).
 */
type Forms = [number, number] | [number, number, number, number]; // [isolated, final] (right-joining) or [isolated, final, initial, medial] (dual-joining)
const F: Record<number, Forms> = {
  0x621: [0xfe80, 0xfe80], 0x622: [0xfe81, 0xfe82], 0x623: [0xfe83, 0xfe84], 0x624: [0xfe85, 0xfe86], 0x625: [0xfe87, 0xfe88],
  0x626: [0xfe89, 0xfe8a, 0xfe8b, 0xfe8c], 0x627: [0xfe8d, 0xfe8e], 0x628: [0xfe8f, 0xfe90, 0xfe91, 0xfe92], 0x629: [0xfe93, 0xfe94],
  0x62a: [0xfe95, 0xfe96, 0xfe97, 0xfe98], 0x62b: [0xfe99, 0xfe9a, 0xfe9b, 0xfe9c], 0x62c: [0xfe9d, 0xfe9e, 0xfe9f, 0xfea0], 0x62d: [0xfea1, 0xfea2, 0xfea3, 0xfea4],
  0x62e: [0xfea5, 0xfea6, 0xfea7, 0xfea8], 0x62f: [0xfea9, 0xfeaa], 0x630: [0xfeab, 0xfeac], 0x631: [0xfead, 0xfeae], 0x632: [0xfeaf, 0xfeb0],
  0x633: [0xfeb1, 0xfeb2, 0xfeb3, 0xfeb4], 0x634: [0xfeb5, 0xfeb6, 0xfeb7, 0xfeb8], 0x635: [0xfeb9, 0xfeba, 0xfebb, 0xfebc], 0x636: [0xfebd, 0xfebe, 0xfebf, 0xfec0],
  0x637: [0xfec1, 0xfec2, 0xfec3, 0xfec4], 0x638: [0xfec5, 0xfec6, 0xfec7, 0xfec8], 0x639: [0xfec9, 0xfeca, 0xfecb, 0xfecc], 0x63a: [0xfecd, 0xfece, 0xfecf, 0xfed0],
  0x640: [0x640, 0x640, 0x640, 0x640],
  0x641: [0xfed1, 0xfed2, 0xfed3, 0xfed4], 0x642: [0xfed5, 0xfed6, 0xfed7, 0xfed8], 0x643: [0xfed9, 0xfeda, 0xfedb, 0xfedc], 0x644: [0xfedd, 0xfede, 0xfedf, 0xfee0],
  0x645: [0xfee1, 0xfee2, 0xfee3, 0xfee4], 0x646: [0xfee5, 0xfee6, 0xfee7, 0xfee8], 0x647: [0xfee9, 0xfeea, 0xfeeb, 0xfeec], 0x648: [0xfeed, 0xfeee], 0x649: [0xfeef, 0xfef0],
  0x64a: [0xfef1, 0xfef2, 0xfef3, 0xfef4],
  0x67e: [0xfb56, 0xfb57, 0xfb58, 0xfb59], 0x686: [0xfb7a, 0xfb7b, 0xfb7c, 0xfb7d], 0x698: [0xfb8a, 0xfb8b], 0x6a9: [0xfb8e, 0xfb8f, 0xfb90, 0xfb91],
  0x6af: [0xfb92, 0xfb93, 0xfb94, 0xfb95], 0x6cc: [0xfbfc, 0xfbfd, 0xfbfe, 0xfbff],
};
const LAM = 0x644;
const LAM_ALEF: Record<number, [number, number]> = { 0x622: [0xfef5, 0xfef6], 0x623: [0xfef7, 0xfef8], 0x625: [0xfef9, 0xfefa], 0x627: [0xfefb, 0xfefc] };
const isMark = (c: number) => (c >= 0x64b && c <= 0x65f) || c === 0x670 || (c >= 0x6d6 && c <= 0x6dc) || (c >= 0x6df && c <= 0x6e4);
const dual = (c: number) => !!F[c] && F[c].length === 4;
const joinsNext = (c: number) => !!F[c] && c !== 0x621; // hamza (U+0621) never joins; can connect to the letter that follows (it is a letter that joins)
/** Reverse map used for the PDF text layer: presentation form -> logical letters. */
export const PRESENTATION_TO_BASE: Record<number, number[]> = (() => {
  const m: Record<number, number[]> = {};
  for (const [k, forms] of Object.entries(F)) for (const g of forms) if (g !== Number(k)) m[g] = [Number(k)];
  for (const [k, forms] of Object.entries(LAM_ALEF)) for (const g of forms) m[g] = [LAM, Number(k)];
  return m;
})();

export function shapeArabic(input: string): number[] {
  const cps = Array.from(input, (ch) => ch.codePointAt(0) as number);
  const out: number[] = [];
  const prevBase = (i: number): number => { for (let j = i - 1; j >= 0; j--) { if (isMark(cps[j])) continue; return cps[j]; } return -1; };
  const nextBase = (i: number): number => { for (let j = i + 1; j < cps.length; j++) { if (isMark(cps[j])) continue; return cps[j]; } return -1; };
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i];
    if (!F[c]) { out.push(c); continue; }
    const p = prevBase(i); const n = nextBase(i);
    const fromPrev = c !== 0x621 && p !== -1 && dual(p); // previous letter connects forward to this one
    if (c === LAM && n !== -1 && LAM_ALEF[n]) { // lam + alef ligature (marks between them are not supported: they are kept after the ligature)
      const j = cps.indexOf(n, i + 1);
      out.push(LAM_ALEF[n][fromPrev ? 1 : 0]);
      for (let k = i + 1; k < j; k++) out.push(cps[k]);
      i = j; continue;
    }
    const forms = F[c];
    const toNext = forms.length === 4 && n !== -1 && joinsNext(n);
    if (forms.length === 4) out.push(fromPrev && toNext ? forms[3] : fromPrev ? forms[1] : toNext ? forms[2] : forms[0]);
    else out.push(fromPrev ? forms[1] : forms[0]);
  }
  return out;
}

type Cls = 'R' | 'L' | 'N';
const clsOf = (c: number): Cls => {
  if ((c >= 0x600 && c <= 0x6ff && !(c >= 0x660 && c <= 0x669) && !(c >= 0x6f0 && c <= 0x6f9)) || (c >= 0xfb50 && c <= 0xfdff) || (c >= 0xfe70 && c <= 0xfeff)) return 'R';
  if ((c >= 0x30 && c <= 0x39) || (c >= 0x660 && c <= 0x669) || (c >= 0x6f0 && c <= 0x6f9) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0xc0 && c <= 0x24f)) return 'L';
  return 'N';
};
const MIRROR: Record<number, number> = { 0x28: 0x29, 0x29: 0x28, 0x5b: 0x5d, 0x5d: 0x5b, 0x7b: 0x7d, 0x7d: 0x7b, 0x3c: 0x3e, 0x3e: 0x3c };

/** Shapes and reorders a logical string into code points in left-to-right drawing order. `baseRtl` undefined = decide from the first strong character. */
export function toVisualOrder(input: string, baseRtl?: boolean): number[] {
  const cps = shapeArabic(input);
  const cls = cps.map(clsOf);
  if (!cls.includes('R')) return cps; // pure left-to-right text: nothing to do
  const rtl = baseRtl ?? (cls.find((c) => c !== 'N') === 'R');
  const base: Cls = rtl ? 'R' : 'L';
  // neutrals take the direction of their neighbours when both agree, otherwise the paragraph direction
  const dir: Cls[] = cls.map((c) => (c === 'N' ? 'N' : c));
  for (let i = 0; i < dir.length; i++) {
    if (dir[i] !== 'N') continue;
    let a = i; while (a < dir.length && dir[a] === 'N') a++;
    const before = i > 0 ? dir[i - 1] : base; const after = a < dir.length ? dir[a] : base;
    const d = before === after ? before : base;
    for (let k = i; k < a; k++) dir[k] = d;
    i = a - 1;
  }
  const runs: { d: Cls; cps: number[] }[] = [];
  cps.forEach((c, i) => { const last = runs[runs.length - 1]; if (last && last.d === dir[i]) last.cps.push(c); else runs.push({ d: dir[i], cps: [c] }); });
  const ordered = rtl ? runs.reverse() : runs;
  return ordered.flatMap((r) => (r.d === 'R' ? r.cps.slice().reverse().map((c) => MIRROR[c] ?? c) : r.cps));
}
export const hasArabic = (s: string) => /[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufeff]/.test(s);
