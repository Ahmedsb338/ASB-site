/**
 * Dependency-free PDF writer for tabular reports (PDF 1.4, A4 landscape). Text is drawn with EMBEDDED TrueType fonts (bundled DejaVu Sans subsets,
 * Type0 / Identity-H) so Latin and Arabic both render; Arabic is shaped and bidi-ordered by ./arabicText. For `rtl` documents the column order is
 * reversed (first column at the right), cells are right-aligned and titles are right-aligned. Supports: title block, several titled tables,
 * column widths, repeated header row on every page, zebra rows, page numbers, and a searchable text layer (ToUnicode).
 * Pure TypeScript (no React Native imports) so it is unit-tested in Node.
 */
import { DEJAVU_BOLD_B64 } from '../assets/fonts/dejavu-bold';
import { DEJAVU_REGULAR_B64 } from '../assets/fonts/dejavu-regular';
import { PRESENTATION_TO_BASE, toVisualOrder } from './arabicText';

export type PdfTable = { heading?: string; headers: string[]; rows: string[][]; widths?: number[] };
export type PdfDoc = { title: string; subtitle?: string[]; tables: PdfTable[]; footer?: string; rtl?: boolean; pageLabel?: string };

const PW = 842, PH = 595, M = 36, FS = 8, HS = 9, ROW = 14;

function fromBase64(b64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; const lut = new Int16Array(128).fill(-1); for (let i = 0; i < 64; i++) lut[chars.charCodeAt(i)] = i;
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, ''); const out = new Uint8Array(Math.floor((clean.length * 3) / 4)); let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = lut[clean.charCodeAt(i)], b = lut[clean.charCodeAt(i + 1)], c = i + 2 < clean.length ? lut[clean.charCodeAt(i + 2)] : 0, d = i + 3 < clean.length ? lut[clean.charCodeAt(i + 3)] : 0;
    out[o++] = (a << 2) | (b >> 4); if (i + 2 < clean.length) out[o++] = ((b & 15) << 4) | (c >> 2); if (i + 3 < clean.length) out[o++] = ((c & 3) << 6) | d;
  }
  return out;
}

class Font {
  upm: number; adv: number[] = []; cmap = new Map<number, number>(); bbox: number[]; ascent: number; descent: number; used = new Map<number, number[]>(); // gid -> unicode
  constructor(public name: string, public data: Uint8Array) {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength); const n = dv.getUint16(4); const tab: Record<string, [number, number]> = {};
    for (let i = 0; i < n; i++) { const o = 12 + i * 16; tab[String.fromCharCode(data[o], data[o + 1], data[o + 2], data[o + 3])] = [dv.getUint32(o + 8), dv.getUint32(o + 12)]; }
    const head = tab.head[0]; this.upm = dv.getUint16(head + 18); this.bbox = [dv.getInt16(head + 36), dv.getInt16(head + 38), dv.getInt16(head + 40), dv.getInt16(head + 42)];
    const hhea = tab.hhea[0]; this.ascent = dv.getInt16(hhea + 4); this.descent = dv.getInt16(hhea + 6); const nh = dv.getUint16(hhea + 34); const hm = tab.hmtx[0]; const ng = dv.getUint16(tab.maxp[0] + 4);
    for (let g = 0; g < ng; g++) this.adv.push(dv.getUint16(hm + 4 * Math.min(g, nh - 1)));
    const cm = tab.cmap[0]; const nt = dv.getUint16(cm + 2); let sub = -1;
    for (let i = 0; i < nt; i++) { const pid = dv.getUint16(cm + 4 + i * 8), eid = dv.getUint16(cm + 6 + i * 8), off = dv.getUint32(cm + 8 + i * 8); if ((pid === 3 && (eid === 1 || eid === 10)) || pid === 0) { const fmt = dv.getUint16(cm + off); if (fmt === 4 || fmt === 12) { sub = cm + off; if (fmt === 12) break; } } }
    if (sub < 0) throw new Error('font has no usable cmap');
    if (dv.getUint16(sub) === 4) {
      const sc = dv.getUint16(sub + 6) / 2; const endO = sub + 14, startO = endO + sc * 2 + 2, deltaO = startO + sc * 2, rangeO = deltaO + sc * 2;
      for (let s = 0; s < sc; s++) {
        const end = dv.getUint16(endO + s * 2), start = dv.getUint16(startO + s * 2), delta = dv.getInt16(deltaO + s * 2), ro = dv.getUint16(rangeO + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g = 0; if (ro === 0) g = (c + delta) & 0xffff; else { const p = rangeO + s * 2 + ro + (c - start) * 2; g = dv.getUint16(p); if (g) g = (g + delta) & 0xffff; }
          if (g) this.cmap.set(c, g);
        }
      }
    } else { const ng2 = dv.getUint32(sub + 12); for (let i = 0; i < ng2; i++) { const o = sub + 16 + i * 12; const s0 = dv.getUint32(o), e0 = dv.getUint32(o + 4), g0 = dv.getUint32(o + 8); for (let c = s0; c <= e0; c++) this.cmap.set(c, g0 + c - s0); } }
  }
  gid(cp: number): number { return this.cmap.get(cp) ?? this.cmap.get(0x3f) ?? 0; }
  /** Visual-order code points -> glyph ids; records usage for /W and the text layer. */
  glyphs(cps: number[]): number[] { return cps.map((c) => { const g = this.gid(c); if (!this.used.has(g)) this.used.set(g, PRESENTATION_TO_BASE[c] ?? [c]); return g; }); }
  width(gs: number[], size: number): number { return gs.reduce((a, g) => a + (this.adv[g] ?? 0), 0) * size / this.upm; }
}

export function buildPdf(doc: PdfDoc): Uint8Array {
  const fonts = [new Font('DejaVuSans', fromBase64(DEJAVU_REGULAR_B64)), new Font('DejaVuSans-Bold', fromBase64(DEJAVU_BOLD_B64))];
  const rtl = !!doc.rtl;
  const pages: string[][] = []; let cur: string[] = []; let y = PH - M;
  const hex = (gs: number[]) => gs.map((g) => g.toString(16).padStart(4, '0')).join('');
  const prep = (s: string, bold: boolean, size: number, maxW?: number) => { // returns glyphs (truncated with "..." to fit maxW) and their width
    const f = fonts[bold ? 1 : 0]; let cps = toVisualOrder(String(s ?? '').replace(/[\r\n\t]+/g, ' '), rtl ? true : undefined);
    let gs = f.glyphs(cps);
    if (maxW !== undefined && f.width(gs, size) > maxW) {
      const logical = Array.from(String(s ?? '').replace(/[\r\n\t]+/g, ' '));
      while (logical.length > 1) { logical.pop(); const t = toVisualOrder(logical.join('') + '...', rtl ? true : undefined); const g2 = f.glyphs(t); if (f.width(g2, size) <= maxW) { cps = t; gs = g2; break; } }
      if (f.width(gs, size) > maxW) { gs = f.glyphs(toVisualOrder('...')); }
    }
    return { gs, w: f.width(gs, size) };
  };
  const text = (x: number, yy: number, s: string, bold = false, size = FS, gray = 0, alignRight = false, maxW?: number) => {
    const { gs, w } = prep(s, bold, size, maxW); const x0 = alignRight ? x - w : x;
    cur.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${gray} g ${x0.toFixed(1)} ${yy.toFixed(1)} Td <${hex(gs)}> Tj ET`);
  };
  const rect = (x: number, yy: number, w: number, h: number, gray: number) => cur.push(`${gray} g ${x.toFixed(1)} ${yy.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  const newPage = () => { cur = []; pages.push(cur); y = PH - M; };
  newPage();
  const edge = rtl ? PW - M : M;
  text(edge, y - 14, doc.title, true, 15, 0, rtl); y -= 24;
  for (const l of doc.subtitle ?? []) { text(edge, y - 9, l, false, 9, 0.3, rtl); y -= 13; }
  y -= 6;
  const usable = PW - 2 * M;
  for (const t of doc.tables) {
    const order = t.headers.map((_, i) => (rtl ? t.headers.length - 1 - i : i)); // rtl: first column at the right
    const n = t.headers.length; const w0 = (t.widths && t.widths.length === n ? t.widths : t.headers.map(() => 1)); const sum = w0.reduce((a, b) => a + b, 0);
    const cw = order.map((i) => (w0[i] / sum) * usable);
    const cell = (x: number, yy: number, i: number, s: string, bold: boolean, size: number) => text(rtl ? x + cw[i] - 3 : x + 3, yy, s, bold, size, 0, rtl, cw[i] - 6);
    const header = () => {
      rect(M, y - ROW + 3, usable, ROW, 0.88); let x = M;
      order.forEach((src, i) => { cell(x, y - ROW + 6.5, i, t.headers[src], true, HS); x += cw[i]; }); y -= ROW;
    };
    if (y < M + 3 * ROW + (t.heading ? 18 : 0)) newPage();
    if (t.heading) { text(edge, y - 11, t.heading, true, 11, 0, rtl); y -= 18; }
    header();
    t.rows.forEach((r, ri) => {
      if (y < M + 2 * ROW) { newPage(); header(); }
      if (ri % 2 === 1) rect(M, y - ROW + 3, usable, ROW, 0.96);
      let x = M; order.forEach((src, i) => { cell(x, y - ROW + 6.5, i, r[src] ?? '', false, FS); x += cw[i]; });
      y -= ROW;
    });
    y -= 12;
  }
  const total = pages.length;
  pages.forEach((p, i) => {
    cur = p;
    text(rtl ? PW - M : M, 20, doc.footer ?? '', false, 7, 0.4, rtl);
    text(rtl ? M + 70 : PW - M - 70, 20, `${doc.pageLabel ?? 'Page'} ${i + 1} / ${total}`, false, 7, 0.4, rtl);
  });

  // ---- assemble (binary-safe) ----
  const parts: Uint8Array[] = []; let len = 0; const offs: number[] = [];
  const enc = (s: string) => Uint8Array.from(Array.from(s, (ch) => ch.charCodeAt(0) & 255));
  const push = (b: Uint8Array) => { parts.push(b); len += b.length; };
  const obj = (id: number, body: string | Uint8Array, dict?: string) => {
    offs[id] = len; push(enc(`${id} 0 obj\n`));
    if (typeof body === 'string') push(enc(body)); else { push(enc(`<< ${dict ?? ''} /Length ${body.length} >>\nstream\n`)); push(body); push(enc('\nendstream')); }
    push(enc('\nendobj\n'));
  };
  const nObjs = 2 + fonts.length * 5 + pages.length * 2; // 1 catalog, 2 pages, fonts*5, then page+content pairs
  const fontBase = (k: number) => 3 + k * 5; // type0, cidfont, descriptor, fontfile, tounicode
  const pageBase = 3 + fonts.length * 5;
  push(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageBase + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  fonts.forEach((f, k) => {
    const b = fontBase(k); const sc = 1000 / f.upm; const gids = [...f.used.keys()].sort((a, c) => a - c);
    obj(b, `<< /Type /Font /Subtype /Type0 /BaseFont /${f.name} /Encoding /Identity-H /DescendantFonts [${b + 1} 0 R] /ToUnicode ${b + 4} 0 R >>`);
    obj(b + 1, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${f.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${b + 2} 0 R /CIDToGIDMap /Identity /DW 600 /W [${gids.map((g) => `${g} [${Math.round((f.adv[g] ?? 0) * sc)}]`).join(' ')}] >>`);
    obj(b + 2, `<< /Type /FontDescriptor /FontName /${f.name} /Flags 4 /FontBBox [${f.bbox.map((v) => Math.round(v * sc)).join(' ')}] /ItalicAngle 0 /Ascent ${Math.round(f.ascent * sc)} /Descent ${Math.round(f.descent * sc)} /CapHeight 729 /StemV 80 /FontFile2 ${b + 3} 0 R >>`);
    obj(b + 3, f.data, `/Length1 ${f.data.length}`);
    const u16 = (cp: number) => (cp > 0xffff ? [0xd800 + ((cp - 0x10000) >> 10), 0xdc00 + ((cp - 0x10000) & 0x3ff)] : [cp]).map((v) => v.toString(16).padStart(4, '0')).join('');
    const map = gids.map((g) => `<${g.toString(16).padStart(4, '0')}> <${(f.used.get(g) ?? [0x3f]).map(u16).join('')}>`);
    const chunks: string[] = []; for (let i = 0; i < map.length; i += 100) chunks.push(`${Math.min(100, map.length - i)} beginbfchar\n${map.slice(i, i + 100).join('\n')}\nendbfchar`);
    obj(b + 4, enc(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n${chunks.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`), '');
  });
  pages.forEach((p, i) => {
    obj(pageBase + 2 * i, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${fontBase(0)} 0 R /F2 ${fontBase(1)} 0 R >> >> /Contents ${pageBase + 2 * i + 1} 0 R >>`);
    obj(pageBase + 2 * i + 1, enc(p.join('\n')), '');
  });
  const xref = len; const count = nObjs + 1;
  push(enc(`xref\n0 ${count}\n0000000000 65535 f \n` + Array.from({ length: nObjs }, (_, i) => `${String(offs[i + 1]).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(len); let o = 0; for (const b of parts) { out.set(b, o); o += b.length; }
  return out;
}
