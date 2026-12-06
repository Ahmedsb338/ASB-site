/** Plans local reminders before scheduled check-in and check-out. Pure (no native imports): unit-tested. Shift times are Cairo wall-clock times. */
export type ShiftEntry = { date: string; code: string; start: string; end: string }; // date YYYY-MM-DD, times HH:MM[:SS]
export type Reminder = { id: string; at: Date; kind: 'check_in' | 'check_out'; date: string; code: string };

const TZ = 'Africa/Cairo';
function offsetMinutes(at: Date): number { // Cairo offset from UTC at that instant (handles Egypt's daylight saving)
  const p = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at);
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return Math.round((Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - at.getTime()) / 60000);
}
/** The instant at which the Cairo wall clock reads `date` `time`. */
export function cairoInstant(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number); const [hh, mm] = time.split(':').map(Number);
  const wallAsUtc = Date.UTC(y, m - 1, d, hh, mm);
  let guess = new Date(wallAsUtc - 2 * 60000 * 60);
  for (let i = 0; i < 2; i++) guess = new Date(wallAsUtc - offsetMinutes(guess) * 60000);
  return guess;
}
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * Reminder `leadMinutes` before each shift start (check-in) and at shift end (check-out; overnight shifts end on the next day).
 * Only real shifts (never leave or OFF), only future instants within `days`, at most `max` reminders (platforms limit pending notifications).
 */
export function planReminders(entries: ShiftEntry[], opts: { now: Date; leadMinutes?: number; days?: number; max?: number }): Reminder[] {
  const lead = opts.leadMinutes ?? 15; const horizon = opts.now.getTime() + (opts.days ?? 7) * 86400000; const out: Reminder[] = [];
  for (const e of entries) {
    if (!e.start || !e.end) continue;
    const start = cairoInstant(e.date, e.start);
    const overnight = e.end.slice(0, 5) <= e.start.slice(0, 5);
    const end = cairoInstant(overnight ? addDays(e.date, 1) : e.date, e.end);
    const inAt = new Date(start.getTime() - lead * 60000);
    if (inAt > opts.now && inAt.getTime() <= horizon) out.push({ id: `${e.date}-check_in`, at: inAt, kind: 'check_in', date: e.date, code: e.code });
    if (end > opts.now && end.getTime() <= horizon) out.push({ id: `${e.date}-check_out`, at: end, kind: 'check_out', date: e.date, code: e.code });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, opts.max ?? 40);
}
