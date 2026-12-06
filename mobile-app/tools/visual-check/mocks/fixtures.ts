const day = (n: number) => { const d = new Date(Date.UTC(2026, 10, 18)); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
export const tables: Record<string, any[]> = {
  areas: [{ id: 'a1', code: 'CAI', name: 'Cairo', name_ar: 'القاهرة', status: 'active' }, { id: 'a2', code: 'ALX', name: 'Alexandria', name_ar: 'الإسكندرية', status: 'active' }],
  stores: [
    { id: 's1', store_code: 'ST-001', name: 'Maadi Branch', name_ar: 'فرع المعادي', radius_m: 120, area_id: 'a1', status: 'active' },
    { id: 's2', store_code: 'ST-002', name: 'Nasr City Branch', name_ar: 'فرع مدينة نصر', radius_m: 100, area_id: 'a1', status: 'active' },
    { id: 's3', store_code: 'ST-003', name: 'Smouha Branch', name_ar: 'فرع سموحة', radius_m: 150, area_id: 'a2', status: 'suspended' }],
  role_assignments: [{ area_id: 'a1', profiles: { full_name: 'Mona Adel' } }],
  employees: [{ id: 'e1', staff_id: 'S-1001', store_id: 's1' }],
  shift_definitions: [
    { code: 'AM', name: 'Morning', start_time: '08:00:00', end_time: '16:00:00', break_minutes: 30, active: true },
    { code: 'PM', name: 'Evening', start_time: '14:00:00', end_time: '22:00:00', break_minutes: 30, active: true },
    { code: 'FULL', name: 'Overnight', start_time: '22:00:00', end_time: '06:00:00', break_minutes: 0, active: true }],
  attendance_policy: [{ late_justification_after_min: 15, max_accuracy_m: 50, checkin_open_before_min: 60, checkout_open_after_min: 120 }],
};
const rows = Array.from({ length: 14 }, (_, i) => ({ staff_id: `S-10${i % 5}`, employee_name: ['Ahmed Ali', 'Sara Ahmed', 'محمد إبراهيم', 'فاطمة حسن', 'Omar Khaled'][i % 5], store_code: 'ST-001', store_name: 'Maadi Branch', area_code: 'CAI', business_date: day(i % 7), check_in_local: `${day(i % 7)}T08:${String((i * 7) % 40).padStart(2, '0')}:00`, check_out_local: i % 6 === 0 ? null : `${day(i % 7)}T16:02:00`, late_minutes: (i * 7) % 40 > 15 ? (i * 7) % 40 : 0, early_minutes: 0, status: i % 6 === 0 ? 'missing_checkout' : 'present', shift_code: 'AM' }));
export const rpcs: Record<string, any> = {
  rpc_my_passkeys: [{ id: 'k1', device_label: 'Pixel 8 (Android)', created_at: '2026-10-02T09:10:00Z', last_used_at: '2026-11-18T07:55:00Z' }, { id: 'k2', device_label: 'Samsung Galaxy Tab', created_at: '2026-11-01T11:00:00Z', last_used_at: null }],
  rpc_get_notification_preferences: { optional: { attendance_reminders: true }, mandatory: ['security_alerts', 'account_notices'] },
  rpc_attendance_report: rows,
  rpc_report_excuses: [{ staff_id: 'S-100', employee_name: 'Sara Ahmed', store_code: 'ST-001', kind: 'late_arrival', work_date: day(2), reason: 'Traffic', status: 'approved', escalated: false, decided_at: null, decision_note: null }],
  rpc_dashboard_summary: {
    generated_at: '2026-11-18T09:33:00Z', today: '2026-11-18', stores_in_scope: 3,
    facts: { employees_total: 48, checked_in_today: 31, late_today: 4, late_minutes_today: 62, early_departures_today: 1, missing_checkout_today: 2, check_ins_7d: 210, late_7d: 19 },
    calculated: { punctuality_pct_7d: 91 }, schedule: { available: true, scheduled_today: 40, on_leave_today: 3, off_today: 5, absent_today: 6 },
    trend: Array.from({ length: 7 }, (_, i) => ({ date: day(6 - i), check_ins: 25 + ((i * 5) % 12), late: (i * 3) % 6 })),
    branches: [{ store_id: 's1', store_code: 'ST-001', name: 'Maadi Branch', name_ar: 'فرع المعادي', check_ins: 80, late: 4, punctuality_pct: 95 }, { store_id: 's2', store_code: 'ST-002', name: 'Nasr City Branch', name_ar: 'فرع مدينة نصر', check_ins: 70, late: 12, punctuality_pct: 82 }, { store_id: 's3', store_code: 'ST-003', name: 'Smouha Branch', name_ar: 'فرع سموحة', check_ins: 60, late: 20, punctuality_pct: 68 }],
  },
};
