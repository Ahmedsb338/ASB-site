export type AreaSeg = { area_id: string; code: string; name: string; name_ar: string | null; branches: number; employees: number; check_ins_7d: number; late_7d: number; late_minutes_7d: number; punctuality_pct: number | null; today_checked_in: number };
export type BranchSeg = { store_id: string; store_code: string; name: string; name_ar: string | null; area_id: string; employees: number; check_ins_7d: number; late_7d: number; late_minutes_7d: number; punctuality_pct: number | null; today_checked_in: number; today_late: number };
export type EmployeeSeg = { employee_id: string; staff_id: string; name: string; store_code: string; check_ins_30d: number; late_30d: number; late_minutes_30d: number; punctuality_pct: number | null };
export type Segments = { generated_at: string; today: string; show_areas: boolean; areas: AreaSeg[]; branches: BranchSeg[]; employees: EmployeeSeg[] };
export type SegmentTab = 'areas' | 'branches' | 'employees';

/** Which segments a role is shown (presentation only; the RPC already returns only authorized rows and omits areas for store managers). */
export function tabsFor(seg: Pick<Segments, 'show_areas'>): SegmentTab[] { return seg.show_areas ? ['areas', 'branches', 'employees'] : ['branches', 'employees']; }
/** Bar color bucket for a punctuality percentage (null = no data). */
export function band(pct: number | null): 'none' | 'good' | 'warn' | 'bad' { return pct === null ? 'none' : pct >= 90 ? 'good' : pct >= 75 ? 'warn' : 'bad'; }
