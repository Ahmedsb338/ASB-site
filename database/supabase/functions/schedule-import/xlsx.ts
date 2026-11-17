// Minimal, dependency-free .xlsx reader (first worksheet only): ZIP central directory + DecompressionStream('deflate-raw') + regex XML.
// Why not a library: the npm `xlsx` build is outdated/vulnerable and the SheetJS CDN is not importable in Edge Functions.
// Safety: .xlsx only (ZIP), no encryption/ZIP64, per-entry and total inflated size caps (zip-bomb guard), grid size caps.
import type { Cell } from './grid.ts';

export const MAX_ENTRY_BYTES = 8 * 1024 * 1024;   // inflated size cap per needed entry
export const MAX_GRID_ROWS = 200;
export const MAX_GRID_COLS = 320;
export class XlsxError extends Error {
  code: 'invalid_file' | 'sheet_too_large';
  constructor(code: 'invalid_file' | 'sheet_too_large') { super(code); this.code = code; }
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const utf8 = new TextDecoder('utf-8');

type Entry = { name: string; method: number; compSize: number; size: number; offset: number };

function readEntries(b: Uint8Array): Map<string, Entry> {
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new XlsxError('invalid_file');
  const total = u16(b, eocd + 10); const cdOff = u32(b, eocd + 16);
  if (total === 0xffff || cdOff === 0xffffffff || cdOff >= b.length) throw new XlsxError('invalid_file'); // ZIP64 unsupported
  const out = new Map<string, Entry>(); let p = cdOff;
  for (let i = 0; i < total; i++) {
    if (p + 46 > b.length || u32(b, p) !== 0x02014b50) throw new XlsxError('invalid_file');
    const flag = u16(b, p + 8); const method = u16(b, p + 10); const compSize = u32(b, p + 20); const size = u32(b, p + 24);
    const nl = u16(b, p + 28), el = u16(b, p + 30), cl = u16(b, p + 32); const offset = u32(b, p + 42);
    if (flag & 1) throw new XlsxError('invalid_file'); // encrypted
    const name = utf8.decode(b.subarray(p + 46, p + 46 + nl));
    out.set(name, { name, method, compSize, size, offset });
    p += 46 + nl + el + cl;
  }
  return out;
}

async function readEntry(b: Uint8Array, e: Entry): Promise<Uint8Array> {
  if (e.size > MAX_ENTRY_BYTES) throw new XlsxError('invalid_file');
  if (e.offset + 30 > b.length || u32(b, e.offset) !== 0x04034b50) throw new XlsxError('invalid_file');
  const start = e.offset + 30 + u16(b, e.offset + 26) + u16(b, e.offset + 28);
  if (start + e.compSize > b.length) throw new XlsxError('invalid_file');
  const raw = b.subarray(start, start + e.compSize);
  if (e.method === 0) return raw;
  if (e.method !== 8) throw new XlsxError('invalid_file');
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  void w.write(raw as unknown as BufferSource).then(() => w.close()).catch(() => { /* surfaced by the reader */ });
  const r = ds.readable.getReader(); const chunks: Uint8Array[] = []; let n = 0;
  try {
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      n += value.length;
      if (n > MAX_ENTRY_BYTES) { await r.cancel(); throw new XlsxError('invalid_file'); } // zip-bomb guard (header sizes can lie)
      chunks.push(value);
    }
  } catch (err) { if (err instanceof XlsxError) throw err; throw new XlsxError('invalid_file'); }
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, g: string) => {
  if (g[0] === '#') { const cp = g[1] === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10); return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : ''; }
  return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[g];
});
const textRuns = (xml: string): string => { let s = ''; const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g; let m; while ((m = re.exec(xml))) s += m[1]; return decodeEntities(s); };
const attr = (attrs: string, name: string): string | null => { const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs); return m ? m[1] : null; };
const colIndex = (letters: string) => { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

/** Returns the first worksheet as a dense grid addressed from A1 (row 1 = index 0, column A = index 0). Numbers stay numbers (dates are Excel serials). */
export async function readFirstSheetGrid(bytes: Uint8Array): Promise<Cell[][]> {
  const entries = readEntries(bytes);
  const get = async (name: string) => { const e = entries.get(name); return e ? utf8.decode(await readEntry(bytes, e)) : null; };
  const wbXml = await get('xl/workbook.xml'); const relsXml = await get('xl/_rels/workbook.xml.rels');
  if (!wbXml || !relsXml) throw new XlsxError('invalid_file');
  const sheetTag = /<sheet\b([^>]*)\/?>/.exec(wbXml); if (!sheetTag) throw new XlsxError('invalid_file');
  const rid = attr(sheetTag[1], 'r:id'); if (!rid) throw new XlsxError('invalid_file');
  let target: string | null = null; const relRe = /<Relationship\b([^>]*)\/?>/g; let rm;
  while ((rm = relRe.exec(relsXml))) if (attr(rm[1], 'Id') === rid) { target = attr(rm[1], 'Target'); break; }
  if (!target) throw new XlsxError('invalid_file');
  const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const sheetXml = await get(path); if (!sheetXml) throw new XlsxError('invalid_file');

  const shared: string[] = []; const ssXml = await get('xl/sharedStrings.xml');
  if (ssXml) { const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g; let m; while ((m = re.exec(ssXml))) shared.push(textRuns(m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''))); }

  const cells: { r: number; c: number; v: Cell }[] = []; let maxR = -1, maxC = -1;
  const re = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let m;
  while ((m = re.exec(sheetXml))) {
    const ref = /^([A-Z]{1,3})(\d{1,7})$/.exec(attr(m[1], 'r') ?? ''); if (!ref) continue;
    const c = colIndex(ref[1]); const r = parseInt(ref[2], 10) - 1;
    if (r >= MAX_GRID_ROWS || c >= MAX_GRID_COLS) { if (m[2] && /<v>|<is>/.test(m[2])) throw new XlsxError('sheet_too_large'); continue; }
    const inner = m[2] ?? ''; const t = attr(m[1], 't'); let v: Cell = null;
    if (t === 'inlineStr') v = textRuns(inner);
    else {
      const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
      if (vm) {
        const raw = decodeEntities(vm[1]);
        if (t === 's') { const idx = parseInt(raw, 10); v = Number.isInteger(idx) && idx >= 0 && idx < shared.length ? shared[idx] : null; }
        else if (t === 'str' || t === 'd') v = raw;
        else if (t === 'b') v = raw === '1';
        else if (t === 'e') v = null;
        else { const n = Number(raw); v = raw.trim() !== '' && Number.isFinite(n) ? n : raw; }
      }
    }
    if (v === null || v === '') continue;
    cells.push({ r, c, v }); if (r > maxR) maxR = r; if (c > maxC) maxC = c;
  }
  const grid: Cell[][] = Array.from({ length: maxR + 1 }, () => Array<Cell>(maxC + 1).fill(null));
  for (const x of cells) grid[x.r][x.c] = x.v;
  return grid;
}
