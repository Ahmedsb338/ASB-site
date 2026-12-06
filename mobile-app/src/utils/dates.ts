const CAIRO = 'Africa/Cairo';

type CairoParts = { year: number; month: number; day: number };
export type CairoMonth = { year: number; month: number; from: string; to: string; days: number };

const pad = (n: number) => String(n).padStart(2, '0');

export function cairoParts(now = new Date()): CairoParts {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: CAIRO, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const value = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const year = value('year'), month = value('month'), day = value('day');
    if (Number.isInteger(year) && Number.isInteger(month) && Number.isInteger(day)) return { year, month, day };
  } catch {
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

export function cairoToday(now = new Date()): string {
  const p = cairoParts(now);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function cairoMonth(offset = 0, now = new Date()): CairoMonth {
  const p = cairoParts(now);
  const first = new Date(Date.UTC(p.year, p.month - 1 + offset, 1));
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth() + 1;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { year, month, from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(days)}`, days };
}
