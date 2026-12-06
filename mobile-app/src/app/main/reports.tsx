import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { AppButton, Card, ChipGroup, Muted, Screen, TextField, PageHeader, StatTile, EmptyState } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { saveAndShare } from '../../lib/exportFile';
import { toCsv, validRange } from '../../utils/csv';
import type { ExcuseRow } from '../../utils/reportAnalysis';
import { buildAnalysisExport, buildExcusesExport, buildRawExport, L as REPORT_LABELS, type Meta } from '../../utils/reportWorkbooks';
import { analysisPdf, excusesPdf, rawPdf } from '../../utils/reportTables';
import { buildPdf } from '../../utils/pdfWriter';
import { toBase64 } from '../../utils/xlsxWriter';
import { fmt } from '../../utils/issueText';

type Area = { id: string; code: string; name: string; name_ar: string | null };
type Store = { id: string; store_code: string; name: string; name_ar: string | null; area_id: string };
type Emp = { id: string; staff_id: string; store_id: string };
type Row = { staff_id: string; employee_name: string; store_code: string; store_name: string; area_code: string; business_date: string; check_in_local: string; check_out_local: string | null; late_minutes: number; early_minutes: number; status: string; shift_code: string | null };

const ALL = '__all';
type ReportType = 'excuses' | 'raw' | 'payroll' | 'ai';
const HEADERS = ['staff_id', 'employee_name', 'area', 'branch_code', 'branch', 'business_date', 'check_in_cairo', 'check_out_cairo', 'late_minutes', 'early_minutes', 'status', 'shift_code'];

/** Filters and results are authorized on the server (rpc_attendance_report): employees are denied; every other role only receives its own scope. */
export default function Reports() {
  const { t, lang } = useI18n(); const { colors } = useTheme();
  const [areas, setAreas] = useState<Area[]>([]); const [stores, setStores] = useState<Store[]>([]); const [emps, setEmps] = useState<Emp[]>([]);
  const [areaId, setAreaId] = useState(ALL); const [storeId, setStoreId] = useState(ALL); const [staff, setStaff] = useState('');
  const [areaQ, setAreaQ] = useState(''); const [storeQ, setStoreQ] = useState('');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [excuses, setExcuses] = useState<ExcuseRow[]>([]);
  const [type, setType] = useState<ReportType>('raw');
  const [rows, setRows] = useState<Row[] | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const nm = (x: { name: string; name_ar: string | null }) => (lang === 'ar' ? x.name_ar || x.name : x.name);

  useEffect(() => { (async () => {
    const [a, s, e, d] = await Promise.all([
      supabase.from('areas').select('id, code, name, name_ar').eq('status', 'active').order('code'),
      supabase.from('stores').select('id, store_code, name, name_ar, area_id').order('store_code').limit(500), // all statuses: a suspended branch keeps its attendance history reportable
      supabase.from('employees').select('id, staff_id, store_id').eq('status', 'active').limit(2000),
      supabase.rpc('rpc_dashboard_summary'),
    ]);
    setAreas((a.data as Area[]) ?? []); setStores((s.data as Store[]) ?? []); setEmps((e.data as Emp[]) ?? []);
    const today = (d.data as { today?: string } | null)?.today;
    if (today) { setTo(today); setFrom(new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10)); }
  })(); }, []);

  const storeOptions = useMemo(() => [{ id: ALL, label: t.repAll }, ...stores.filter((s) => (areaId === ALL || s.area_id === areaId) && `${s.store_code} ${s.name} ${s.name_ar ?? ''}`.toLowerCase().includes(storeQ.trim().toLowerCase())).map((s) => ({ id: s.id, label: `${s.store_code} • ${nm(s)}` }))], [stores, areaId, storeQ, t, lang]);
  const areaOptions = useMemo(() => [{ id: ALL, label: t.repAll }, ...areas.filter((a) => `${a.code} ${a.name} ${a.name_ar ?? ''}`.toLowerCase().includes(areaQ.trim().toLowerCase())).map((a) => ({ id: a.id, label: `${a.code} • ${nm(a)}` }))], [areas, areaQ, t, lang]);
  const run = useCallback(async () => {
    setMsg(null); setRows(null);
    const v = validRange(from, to);
    if (v !== 'ok') return setMsg({ text: v === 'date' ? t.repErrDate : t.repErrRange, ok: false });
    let employee: string | null = null;
    if (staff.trim()) { const hit = emps.find((e) => e.staff_id.toLowerCase() === staff.trim().toLowerCase() && (storeId === ALL || e.store_id === storeId)); if (!hit) { setRows([]); setExcuses([]); return; } employee = hit.id; }
    setBusy(true);
    const { data, error } = await supabase.rpc('rpc_attendance_report', { p_from: from, p_to: to, p_store_id: storeId === ALL ? null : storeId, p_area_id: areaId === ALL ? null : areaId, p_employee_id: employee });
    setBusy(false);
    if (error) return setMsg({ text: error.code === '42501' ? t.errForbidden : t.errGeneric, ok: false });
    setRows((data as Row[]) ?? []);
    const ex = await supabase.rpc('rpc_report_excuses', { p_from: from, p_to: to, p_store_id: storeId === ALL ? null : storeId, p_area_id: areaId === ALL ? null : areaId, p_employee_id: employee });
    setExcuses(ex.error ? [] : ((ex.data as ExcuseRow[]) ?? []));
  }, [from, to, staff, storeId, areaId, emps, t]);

  async function exportCsv() {
    if (!rows || rows.length === 0) return;
    const csv = toCsv(HEADERS, rows.map((r) => [r.staff_id, r.employee_name, r.area_code, r.store_code, r.store_name, r.business_date, r.check_in_local, r.check_out_local, r.late_minutes, r.early_minutes, r.status, r.shift_code]));
    try { await Share.share({ title: `attendance_${from}_${to}.csv`, message: csv }); setMsg({ text: t.repShared, ok: true }); } catch { setMsg({ text: t.errGeneric, ok: false }); }
  }

  const meta = (): Meta => ({ from, to, lang, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    scope: [areaId === ALL ? t.repAll : areas.find((a) => a.id === areaId)?.code, storeId === ALL ? t.repAll : stores.find((s) => s.id === storeId)?.store_code].filter(Boolean).join(' / ') });
  const hasData = !!rows && (type === 'excuses' ? excuses.length > 0 : rows.length > 0);
  /** Both exports are built from the SAME filtered rows shown above (never from screen summaries). */
  async function exportFile(format: 'xlsx' | 'pdf') {
    if (!rows || !hasData || type === 'payroll') return;
    const m = meta();
    const bytes = format === 'xlsx'
      ? (type === 'excuses' ? buildExcusesExport(excuses, m) : type === 'raw' ? buildRawExport(rows, excuses, m) : buildAnalysisExport(rows, excuses, m))
      : buildPdf(type === 'excuses' ? excusesPdf(excuses, m) : type === 'raw' ? rawPdf(rows, excuses, m) : analysisPdf(rows, excuses, m));
    const name = `${type === 'excuses' ? 'excuses' : type === 'raw' ? 'raw-attendance' : 'ai-report'}_${from}_${to}.${format}`;
    try { const r = await saveAndShare(toBase64(bytes), name); setMsg(r === 'shared' ? { text: t.repExported, ok: true } : r === 'unavailable' ? { text: t.repShareFailed, ok: false } : null); } catch { setMsg({ text: t.errGeneric, ok: false }); }
  }
  const types: { id: ReportType; label: string }[] = [{ id: 'excuses', label: t.repTypeExcuses }, { id: 'raw', label: t.repTypeRaw }, { id: 'payroll', label: t.repTypePayroll }, { id: 'ai', label: t.repTypeAi }];

  return (
    <Screen>
      <PageHeader title={t.repTitle} />
      <Card>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{t.repPickType}</Text>
        <ChipGroup options={types} value={type} onChange={(id) => setType(id as ReportType)} />
      </Card>
      {type === 'payroll' ? <Card><Text style={{ color: colors.danger }}>{t.repPayrollBlocked}</Text></Card> : (<>
      <Card>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{t.repFilters}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><TextField refined label={t.repFrom} value={from} onChangeText={setFrom} keyboardType="numbers-and-punctuation" /></View>
          <View style={{ flex: 1 }}><TextField refined label={t.repTo} value={to} onChangeText={setTo} keyboardType="numbers-and-punctuation" /></View>
        </View>
        {areas.length > 1 ? (<><Muted>{t.repArea}</Muted><TextField refined label={t.searchAreas} value={areaQ} onChangeText={setAreaQ} /><ChipGroup options={areaOptions} value={areaId} onChange={(id) => { setAreaId(id); setStoreId(ALL); }} /></>) : null}
        {stores.length > 1 ? (<><Muted>{t.repBranch}</Muted><TextField refined label={t.searchBranches} value={storeQ} onChangeText={setStoreQ} /><ChipGroup options={storeOptions} value={storeId} onChange={setStoreId} /></>) : null}
        <TextField refined label={`${t.repEmployee} (${t.staffId})`} value={staff} onChangeText={setStaff} autoCapitalize="characters" />
        {msg ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text> : null}
        <AppButton compact title={t.repRun} onPress={run} loading={busy} />
      </Card>
      <Muted>{t.repDefs}</Muted>
      {type === 'ai' ? <Muted>{t.repAiNote}</Muted> : null}
      {rows ? (
        <Card>
          {!hasData ? <EmptyState title={type === 'excuses' ? t.repNoExcuses : t.repNoRows} /> : (<>
            {type === 'excuses' ? (<>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}><StatTile label={t.repTypeExcuses} value={excuses.length} /></View>
              {excuses.slice(0, 30).map((x, i) => (
                <View key={i} style={{ paddingVertical: 4, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{x.work_date} · {x.employee_name} ({x.staff_id})</Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }}>{x.store_code} · {REPORT_LABELS[lang].kinds[x.kind] ?? x.kind} · {REPORT_LABELS[lang].statuses[x.status] ?? x.status}</Text>
                </View>
              ))}
              {excuses.length > 30 ? <Muted>{fmt(t.repShowing, { count: 30 })}</Muted> : null}
            </>) : (<>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}><StatTile label={t.repTypeRaw} value={rows.length} /><StatTile label={t.repTypeExcuses} value={excuses.length} /></View>
              {rows.slice(0, 30).map((r, i) => (
                <View key={i} style={{ paddingVertical: 4, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{r.business_date} · {r.employee_name} ({r.staff_id})</Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }}>{r.store_code} · {r.check_in_local.slice(11, 16)}{r.check_out_local ? `–${r.check_out_local.slice(11, 16)}` : ''} · {REPORT_LABELS[lang].statuses[r.status] ?? r.status}{r.late_minutes ? ` · +${r.late_minutes}` : ''}</Text>
                </View>
              ))}
              {rows.length > 30 ? <Muted>{fmt(t.repShowing, { count: 30 })}</Muted> : null}
            </>)}
            <Text style={{ color: colors.text, fontWeight: '700', marginTop: 6 }}>{t.repExportHeading}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><AppButton compact title={t.repExportExcel} onPress={() => exportFile('xlsx')} /></View>
              <View style={{ flex: 1 }}><AppButton compact title={t.repExportPdf} onPress={() => exportFile('pdf')} /></View>
            </View>
            {type === 'raw' ? <AppButton compact title={t.repExportCsv} variant="ghost" onPress={exportCsv} /> : null}
          </>)}
        </Card>
      ) : null}
      </>)}
    </Screen>
  );
}
