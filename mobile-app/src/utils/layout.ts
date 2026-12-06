/** Responsive layout rules shared by every screen (pure, unit-tested). Widths are in dp / CSS px. */
export type Breakpoint = 'compact' | 'medium' | 'expanded';
/** compact: phones; medium: tablets / small windows; expanded: desktop browsers and large tablets in landscape. */
export const breakpointFor = (width: number): Breakpoint => (width < 600 ? 'compact' : width < 1024 ? 'medium' : 'expanded');
/** Content is centred and capped on wide screens so lines and cards never stretch across a desktop window. */
export const contentMaxWidth = (bp: Breakpoint): number | undefined => (bp === 'compact' ? undefined : bp === 'medium' ? 760 : 960);
export const pagePadding = (bp: Breakpoint): number => (bp === 'compact' ? 16 : 24);
/** Number of KPI tiles per row (flex-basis percentage) so tiles keep a readable width. */
export const tileColumns = (bp: Breakpoint): number => (bp === 'compact' ? 2 : bp === 'medium' ? 3 : 4);
export const tileBasis = (bp: Breakpoint): `${number}%` => `${Math.floor(100 / tileColumns(bp)) - 3}%` as `${number}%`;
/** Gross span of a shift in minutes for display only (end earlier than start means the shift crosses midnight). Null when either time is missing or both are equal. */
export function shiftSpanMinutes(start: string, end: string): number | null {
  const p = (v: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(v); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const a = p(start), b = p(end);
  if (a === null || b === null || a === b) return null;
  return b > a ? b - a : b + 1440 - a;
}
export const formatSpan = (min: number): string => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
