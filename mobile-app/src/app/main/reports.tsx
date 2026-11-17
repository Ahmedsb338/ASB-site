import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { AppButton, Card, ChipGroup, Muted, Screen, TextField } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { toCsv, validRange } from '../../utils/csv';
import { fmt } from '../../utils/issueText';

type Area = { id: string; code: string; name: string; name_ar: string | null };
type Store = { id: string; store_code: string; name: string; name_ar: string | null; area_id: string };
type Emp = { id: string; staff_id: string; store_id: string };
type Row = { staff_id: string; employee_name: string; store_code: string; store_name: string; area_code: string; business_date: string; check_in_local: string; check_out_local: string | null; late_minutes: number; early_minutes: number; status: string; shift_code: string | null };

const ALL = '__all';
const HEADERS = ['staff_id', 'employee_name', 'area', 'branch_code', 'branch', 'business_date', 'check_in_cairo', 'check_out_cairo', 'late_minutes', 'early_minutes', 'status', 'shift_code'];

/** Filters and results are authorized on the server (rpc_attendance_report): employees are denied; every other role only receives its own scope. */
export default function Reports() {
  const { t, lang } = useI18n(); const { colors } = useTheme();
  const [areas, setAreas] = useState<Area[]>([]); const [stores, setStores] = useState<Store[]>([]); const [emps, setEmps] = useState<Emp[]>([]);
  const [areaId, setAreaId] = useState(ALL); const [storeId, setStoreId] = useState(ALL); const [staff, setStaff] = useState('');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const nm = (x: { name: string; name_ar: string | null }) => (lang === 'ar' ? x.name_ar || x.name : x.name);

  useEffect(() => { (async () => {
    const [a, s, e, d] = await Promise.all([
      supabase.from('areas').select('id, code, name, name_ar').eq('status', 'active').order('code'),
      supabase.from('stores').select('id, store_code, name, name_ar, area_id').eq('status', 'active').order('store_code').limit(500),
      supabase.from('employees').select('id, staff_id, store_id').eq('status', 'active').limit(2000),
      supabase.rpc('rpc_dashboard_summary'),
    ]);
    setAreas((a.data as Area[]) ?? []); setStores((s.data as Store[]) ?? []); setEmps((e.data as Emp[]) ?? []);
    const today = (d.data as { today?: string } | null)?.today;
    if (today) { setTo(today); setFrom(new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10)); }
  })(); }, []);

  const storeOptions = useMemo(() => [{ id: ALL, label: t.repAll }, ...stores.filter((s) => areaId === ALL || s.area_id === areaId).map((s) => ({ id: s.id, label: `${s.store_code} • ${nm(s)}` }))], [stores, areaId, t, lang]);
  const run = useCallback(async () => {
    setMsg(null); setRows(null);
    const v = validRange(from, to);
    if (v !== 'ok') return setMsg({ text: v === 'date' ? t.repErrDate : t.repErrRange, ok: false });
    let employee: string | null = null;
    if (staff.trim()) { const hit = emps.find((e) => e.staff_id.toLowerCase() === staff.trim().toLowerCase() && (storeId === ALL || e.store_id === storeId)); if (!hit) { setRows([]); return; } employee = hit.id; }
    setBusy(true);
    const { data, error } = await supabase.rpc('rpc_attendance_report', { p_from: from, p_to: to, p_store_id: storeId === ALL ? null : storeId, p_area_id: areaId === ALL ? null : areaId, p_employee_id: employee });
    setBusy(false);
    if (error) return setMsg({ text: error.code === '42501' ? t.errForbidden : t.errGeneric, ok: false });
    setRows((data as Row[]) ?? []);
  }, [from, to, staff, storeId, areaId, emps, t]);

  async function exportCsv() {
    if (!rows || rows.length === 0) return;
    const csv = toCsv(HEADERS, rows.map((r) => [r.staff_id, r.employee_name, r.area_code, r.store_code, r.store_name, r.business_date, r.check_in_local, r.check_out_local, r.late_minutes, r.early_minutes, r.status, r.shift_code]));
    try { await Share.share({ title: `attendance_${from}_${to}.csv`, message: csv }); setMsg({ text: t.repShared, ok: true }); } catch { setMsg({ text: t.errGeneric, ok: false }); }
  }

  return (
    <Screen>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.repTitle}</Text>
      <Card>
        <TextField label={t.repFrom} value={from} onChangeText={setFrom} keyboardType="numbers-and-punctuation" />
        <TextField label={t.repTo} value={to} onChangeText={setTo} keyboardType="numbers-and-punctuation" />
        {areas.length > 1 ? (<><Muted>{t.repArea}</Muted><ChipGroup options={[{ id: ALL, label: t.repAll }, ...areas.map((a) => ({ id: a.id, label: `${a.code} • ${nm(a)}` }))]} value={areaId} onChange={(id) => { setAreaId(id); setStoreId(ALL); }} /></>) : null}
        {stores.length > 1 ? (<><Muted>{t.repBranch}</Muted><ChipGroup options={storeOptions} value={storeId} onChange={setStoreId} /></>) : null}
        <TextField label={`${t.repEmployee} (${t.staffId})`} value={staff} onChangeText={setStaff} autoCapitalize="characters" />
        {msg ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text> : null}
        <AppButton title={t.repRun} onPress={run} loading={busy} />
      </Card>
      <Muted>{t.repDefs}</Muted>
      {rows ? (
        <Card>
          {rows.length === 0 ? <Muted>{t.repNoRows}</Muted> : (<>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{fmt(t.repRows, { count: rows.length })}</Text>
            {rows.slice(0, 30).map((r, i) => (
              <View key={i} style={{ paddingVertical: 4, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <Text style={{ color: colors.text, fontSize: 13 }}>{r.business_date} · {r.employee_name} ({r.staff_id})</Text>
                <Muted>{r.store_code} · {r.check_in_local.slice(11, 16)}{r.check_out_local ? `–${r.check_out_local.slice(11, 16)}` : ''} · {r.status}{r.late_minutes ? ` · +${r.late_minutes}` : ''}</Muted>
              </View>
            ))}
            {rows.length > 30 ? <Muted>{fmt(t.repShowing, { count: 30 })}</Muted> : null}
            <AppButton title={t.repExportCsv} onPress={exportCsv} />
          </>)}
        </Card>
      ) : null}
      <Card><Text style={{ color: colors.text, fontWeight: '700' }}>{t.repExportXlsx}</Text><Muted>{t.repXlsxBlocked}</Muted><Muted>{t.repAiBlocked}</Muted></Card>
    </Screen>
  );
}
