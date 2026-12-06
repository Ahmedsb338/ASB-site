import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AsbLoader } from '../../components/AsbLoader';
import { AppButton, Card, ChipGroup, Muted, Screen, TextField, PageHeader } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import MyScheduleCard from '../../screens/employee/MyScheduleCard';
import { useTheme } from '../../theme/ThemeProvider';
import { cellEditMessage } from '../../utils/issueText';
import { checkScheduleCode, LEAVE_CODES, normalizeScheduleCode } from '../../utils/scheduleCodes';

type Shift = { code: string; name: string; start: string; end: string; active: boolean };
type Emp = { id: string; staff_id: string; name: string };
type Entry = { employee_id: string; date: string; code: string | null; has_attendance: boolean };
type Month = { store: { id: string; name: string }; month: string; can_manage: boolean; today: string; shifts: Shift[]; employees: Emp[]; entries: Entry[] };
type CellState = 'saved' | 'pending' | 'rejected' | 'modified';
type Edit = { emp: Emp; date: string; current: string };

const CELL_W = 92, ROW_H = 46, NAME_W = 118;
const pad = (n: number) => String(n).padStart(2, '0');

export default function Schedule() {
  const { role } = useAuth();
  if (role === 'employee') return <EmployeeSchedule />;
  return <ManagerSchedule />; // master has no route to this screen (navigation guard) and the database denies the read
}

function EmployeeSchedule() {
  const { t } = useI18n(); const { colors } = useTheme();
  return <Screen><PageHeader title={t.schedMyTitle} /><MyScheduleCard /></Screen>;
}

function ManagerSchedule() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const [stores, setStores] = useState<{ id: string; label: string }[] | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<Month | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [states, setStates] = useState<Record<string, CellState>>({});
  const [edit, setEdit] = useState<Edit | null>(null);
  const [banner, setBanner] = useState<{ text: string; ok: boolean } | null>(null);

  const now = new Date(); const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const y = first.getFullYear(), m = first.getMonth() + 1; const monthStr = `${y}-${pad(m)}-01`; const days = new Date(y, m, 0).getDate();

  const loadStores = useCallback(async () => {
    const { data: s, error } = await supabase.from('stores').select('id, name, store_code').eq('status', 'active').order('name').limit(500);
    if (error) { setFailed(true); setStores([]); return; }
    const list = (s ?? []).map((x) => ({ id: x.id as string, label: `${x.name} (${x.store_code})` }));
    setStores(list); setStoreId((cur) => cur ?? (list.length === 1 ? list[0].id : null));
  }, []);
  const loadMonth = useCallback(async () => {
    if (!storeId) return;
    setLoading(true); setFailed(false);
    const { data: d, error } = await supabase.rpc('rpc_schedule_month', { p_store_id: storeId, p_month: monthStr });
    setLoading(false);
    if (error) { setFailed(true); setData(null); return; }
    setData(d as Month); setStates({});
  }, [storeId, monthStr]);
  useFocusEffect(useCallback(() => { void loadStores(); }, [loadStores]));
  useFocusEffect(useCallback(() => { void loadMonth(); }, [loadMonth]));

  const byCell = useMemo(() => { const mp = new Map<string, Entry>(); for (const e of data?.entries ?? []) mp.set(`${e.employee_id}|${e.date}`, e); return mp; }, [data]);
  const key = (e: Emp, d: string) => `${e.id}|${d}`;

  async function save(code: string): Promise<string | null> { // returns an error message or null on success
    if (!edit || !data) return null;
    const typed = normalizeScheduleCode(code);
    if (typed === '' && edit.current === '') return t.schedErrEmptyCode;
    if (typed !== '') {
      const c = checkScheduleCode(typed, data.shifts); // same canonical form the server computes; the server re-validates everything
      if (!c.ok) return cellEditMessage(t, c.reason === 'unknown' ? 'UNKNOWN_CODE' : 'SHIFT_INACTIVE', c.code);
    }
    const k = key(edit.emp, edit.date);
    setStates((s) => ({ ...s, [k]: 'pending' }));
    const { data: r, error } = await supabase.rpc('rpc_set_schedule_cell', { p_employee_id: edit.emp.id, p_work_date: edit.date, p_code: typed, p_expected_code: edit.current });
    if (error) { setStates((s) => ({ ...s, [k]: 'rejected' })); return error.code === '42501' ? t.errForbidden : t.errGeneric; }
    const res = r as { ok: boolean; changed?: boolean; code?: string; current?: string; value?: string };
    if (!res.ok) {
      setStates((s) => ({ ...s, [k]: 'rejected' }));
      if (res.code === 'STALE_ENTRY') await loadMonth();
      return cellEditMessage(t, res.code, res.value ?? typed);
    }
    setData((d0) => {
      if (!d0) return d0;
      const rest = d0.entries.filter((e) => !(e.employee_id === edit.emp.id && e.date === edit.date));
      return { ...d0, entries: typed === '' ? rest : [...rest, { employee_id: edit.emp.id, date: edit.date, code: typed, has_attendance: false }] };
    });
    setStates((s) => ({ ...s, [k]: res.changed ? 'modified' : 'saved' }));
    setBanner({ text: res.changed ? t.schedSaved : t.schedUnchanged, ok: true });
    return null;
  }

  const dayList = Array.from({ length: days }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
  const canManage = !!data?.can_manage;
  const stateColor = (s: CellState | undefined) => (s === 'rejected' ? colors.danger : s === 'modified' ? colors.primary : s === 'pending' ? colors.muted : colors.border);

  return (
    <Screen>
      <PageHeader title={t.schedMonthly} />
      {stores === null ? <AsbLoader size="inline" /> : stores.length === 0 ? <Muted>{t.schedNoBranches}</Muted> : stores.length > 1 ? (
        <Card><Muted>{t.schedPickBranch}</Muted><ChipGroup options={stores} value={storeId} onChange={(id) => { setStoreId(id); setData(null); }} /></Card>
      ) : null}
      {data && !canManage ? <Text style={{ color: colors.muted, fontWeight: '600' }}>{t.schedReadOnly}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><AppButton variant="ghost" title={t.prevMonth} onPress={() => setOffset((o) => o - 1)} /></View>
        <View style={{ flex: 1 }}><AppButton variant="ghost" title={t.nextMonth} onPress={() => setOffset((o) => o + 1)} /></View>
      </View>
      <Text style={{ color: colors.text, fontWeight: '700', textAlign: 'center' }}>{y}-{pad(m)}{data ? ` — ${data.store.name}` : ''}</Text>
      {canManage ? <AppButton title={t.schedUploadExcel} variant="ghost" onPress={() => router.push('/main/schedule-upload' as never)} /> : null}
      {banner ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: banner.ok ? colors.success : colors.danger, fontWeight: '700' }}>{banner.text}</Text> : null}
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      {loading && !data ? <AsbLoader size="inline" /> : null}

      {data ? (data.employees.length === 0 ? <Muted>{t.schedNoEmployees}</Muted> : (
        <Card>
          {canManage ? <Muted>{t.schedTapToEdit}</Muted> : null}
          <View style={{ flexDirection: 'row' }}>
            {/* fixed employee column (start side) */}
            <View style={{ width: NAME_W }}>
              <View style={{ height: ROW_H, justifyContent: 'center' }}><Text style={{ color: colors.muted, fontWeight: '700', fontSize: 12 }}>{t.schedEmployee}</Text></View>
              {data.employees.map((e) => (
                <View key={e.id} style={{ height: ROW_H, justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{e.name}</Text>
                  <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 11 }}>{e.staff_id}</Text>
                </View>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View>
                <View style={{ flexDirection: 'row', height: ROW_H }}>
                  {dayList.map((d) => (
                    <View key={d} style={{ width: CELL_W, alignItems: 'center', justifyContent: 'center', backgroundColor: d === data.today ? colors.primary + '22' : 'transparent', borderRadius: 8 }}>
                      <Text style={{ color: d === data.today ? colors.primary : colors.muted, fontWeight: '700' }}>{Number(d.slice(8))}</Text>
                    </View>
                  ))}
                </View>
                {data.employees.map((e) => (
                  <View key={e.id} style={{ flexDirection: 'row', height: ROW_H, borderTopWidth: 1, borderTopColor: colors.border }}>
                    {dayList.map((d) => {
                      const cell = byCell.get(`${e.id}|${d}`); const code = cell?.code ?? '';
                      const st = states[key(e, d)]; const locked = !canManage || d < data.today || !!cell?.has_attendance;
                      return (
                        <Pressable key={d} disabled={locked} accessibilityRole="button" accessibilityLabel={`${e.name} ${d} ${code || '-'}`}
                          onPress={() => { setBanner(null); setEdit({ emp: e, date: d, current: code }); }}
                          style={({ pressed }) => ({ width: CELL_W, alignItems: 'center', justifyContent: 'center', borderWidth: st ? 2 : 0, borderColor: stateColor(st), borderRadius: 8, opacity: st === 'pending' ? 0.5 : d < data.today ? 0.55 : pressed ? 0.6 : 1 })}>
                          <Text numberOfLines={1} style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>{code}</Text>
                          {cell?.has_attendance ? <Text style={{ color: colors.muted, fontSize: 9 }}>●</Text> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        </Card>
      )) : null}

      {data ? (
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{t.schedLegend}</Text>
          {data.shifts.map((s) => <Text key={s.code} style={{ color: s.active ? colors.text : colors.muted }}>{s.code}  {s.start.slice(0, 5)}–{s.end.slice(0, 5)}</Text>)}
          {LEAVE_CODES.map((c) => <Text key={c} style={{ color: colors.text }}>{c}  <Text style={{ color: colors.muted }}>({c === 'ANNUAL_LEAVE' ? t.leaveAnnual : c === 'SICK_LEAVE' ? t.leaveSick : t.leaveOff})</Text></Text>)}
          <Text style={{ color: colors.muted, fontSize: 12 }}>{t.schedStateSaved} · {t.schedStatePending} · {t.schedStateRejected} · {t.schedStateModified}</Text>
        </Card>
      ) : null}

      {edit && data ? <EditModal edit={edit} shifts={data.shifts} onClose={() => setEdit(null)} onSave={save} /> : null}
    </Screen>
  );
}

function EditModal({ edit, shifts, onClose, onSave }: { edit: Edit; shifts: Shift[]; onClose: () => void; onSave: (code: string) => Promise<string | null> }) {
  const { t } = useI18n(); const { colors } = useTheme();
  const [code, setCode] = useState(edit.current);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const quick = [...shifts.filter((s) => s.active).map((s) => s.code), ...LEAVE_CODES].map((c) => ({ id: c, label: c })); // canonical codes, never translated
  async function go() { setBusy(true); setErr(null); const e = await onSave(code); setBusy(false); if (e) setErr(e); else onClose(); }
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#0008' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16, gap: 10 }} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{t.schedEditCell}</Text>
          <Text style={{ color: colors.text }}>{t.schedEmployee}: {edit.emp.name} ({edit.emp.staff_id})</Text>
          <Text style={{ color: colors.text }}>{t.schedDate}: {edit.date}</Text>
          <Text style={{ color: colors.text }}>{t.schedCurrent}: {edit.current || '—'}</Text>
          <ChipGroup options={quick} value={normalizeScheduleCode(code)} onChange={setCode} />
          <TextField label={t.schedCodeLabel} value={code} onChangeText={setCode} autoCapitalize="characters" />
          <Muted>{t.schedCodeHint}</Muted>
          {err ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{err}</Text> : null}
          <AppButton title={t.schedSave} onPress={go} loading={busy} />
          <AppButton title={t.cancel} variant="ghost" onPress={onClose} />
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
