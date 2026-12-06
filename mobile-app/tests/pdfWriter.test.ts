import { buildPdf } from '../src/utils/pdfWriter';

const bin = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

describe('pdfWriter (embedded TrueType fonts)', () => {
  const doc = { title: 'Report', subtitle: ['Period: a'], tables: [{ heading: 'H', headers: ['A', 'B'], rows: [['x1', 'y1'], ['أحمد علي', 'y2']] }] };
  it('produces a structurally valid PDF with embedded fonts and a text layer', () => {
    const pdf = bin(buildPdf(doc));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    for (const k of ['/Subtype /Type0', '/FontFile2', '/CIDToGIDMap /Identity', '/ToUnicode', 'beginbfchar']) expect(pdf).toContain(k);
    const xref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(xref, xref + 4)).toBe('xref');
  });
  it('xref offsets point at the objects', () => {
    const pdf = bin(buildPdf(doc)); const xref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    const lines = pdf.slice(xref).split('\n').slice(3); // skip "xref", "0 N", free entry
    let checked = 0;
    for (let i = 0; i < lines.length && /^\d{10} 00000 n/.test(lines[i]); i++) { const off = Number(lines[i].slice(0, 10)); const head = `${i + 1} 0 obj\n`; expect(pdf.slice(off, off + head.length)).toBe(head); checked++; }
    expect(checked).toBeGreaterThan(10);
  });
  it('paginates long tables', () => {
    const rows = Array.from({ length: 200 }, (_, i) => [`R${i}`, 'v']);
    const pdf = bin(buildPdf({ title: 'T', tables: [{ headers: ['H', 'B'], rows }] }));
    expect(Number(/\/Count (\d+)/.exec(pdf)?.[1])).toBeGreaterThan(2);
  });
  it('rtl documents render', () => { expect(buildPdf({ ...doc, rtl: true, pageLabel: 'صفحة' }).length).toBeGreaterThan(1000); });
});
