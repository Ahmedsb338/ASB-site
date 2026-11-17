import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton, Card, CheckRow, Muted, Screen, TextField } from '../../components/ui';
import { rpcErrorMessage } from '../../lib/rpcErrors';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { isOvernight, parseIntInRange, parseTime } from '../../utils/validation';

const CODES = ['AM', 'PM', 'BETWEEN', 'SUPPORT_AM', 'SUPPORT_PM', 'SUPPORT_BETWEEN', 'FULL'] as const;
type Code = (typeof CODES)[number];
type ShiftForm = { name: string; start: string; end: string; brk: string; active: boolean; exists: boolean };
const blank = (code: Code): ShiftForm => ({ name: code.replace(/_/g, ' '), start: '', end: '', brk: '0', active: true, exists: false });

function ShiftEditor({ code, form, onChange, onSaved }: { code: Code; form: ShiftForm; onChange: (f: ShiftForm) => void; onSaved: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const start = parseTime(form.start); const end = parseTime(form.end);

  async function save() {
    setMsg(null);
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = t.errName;
    if (!start) e.start = t.errTime;
    if (!end) e.end = t.errTime;
    if (start && end && start === end) e.end = t.errStartEnd;
    const brk = parseIntInRange(form.brk, 0, 480); if (brk === null) e.brk = t.errBreak;
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { error } = await supabase.rpc('rpc_upsert_shift', { p_code: code, p_name: form.name.trim(), p_start: start, p_end: end, p_break_minutes: brk, p_active: form.active });
    setBusy(false);
    if (error) return setMsg({ text: rpcErrorMessage(t, error), ok: false });
    setMsg({ text: t.savedOk, ok: true }); onSaved();
  }
  return (
    <Card>
      <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{code.replace(/_/g, ' ')}{form.exists ? '' : ` — ${t.notConfigured}`}</Text>
      <TextField label={t.shiftName} value={form.name} onChangeText={(v) => onChange({ ...form, name: v })} error={errors.name} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><TextField label={t.startTime} value={form.start} onChangeText={(v) => onChange({ ...form, start: v })} error={errors.start} keyboardType="numbers-and-punctuation" placeholder="08:00" /></View>
        <View style={{ flex: 1 }}><TextField label={t.endTime} value={form.end} onChangeText={(v) => onChange({ ...form, end: v })} error={errors.end} keyboardType="numbers-and-punctuation" placeholder="16:00" /></View>
      </View>
      {start && end && isOvernight(start, end) ? <Muted>{t.overnightNote}</Muted> : null}
      <TextField label={t.breakMinutes} value={form.brk} onChangeText={(v) => onChange({ ...form, brk: v })} error={errors.brk} keyboardType="number-pad" />
      <CheckRow checked={form.active} label={t.activeLabel} onToggle={() => onChange({ ...form, active: !form.active })} />
      {msg ? <Text accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text> : null}
      <AppButton title={t.saveShift} onPress={save} loading={busy} />
    </Card>
  );
}

export default function AttendanceSettings() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const router = useRouter();
  const [shifts, setShifts] = useState<Record<Code, ShiftForm>>(() => Object.fromEntries(CODES.map((c) => [c, blank(c)])) as Record<Code, ShiftForm>);
  const [pol, setPol] = useState({ late: '', acc: '', before: '', after: '' });
  const [polErrors, setPolErrors] = useState<Record<string, string>>({});
  const [polBusy, setPolBusy] = useState(false);
  const [polMsg, setPolMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [loadErr, setLoadErr] = useState(false);

  const load = useCallback(async () => {
    const [s, p] = await Promise.all([
      supabase.from('shift_definitions').select('code, name, start_time, end_time, break_minutes, active'),
      supabase.from('attendance_policy').select('late_justification_after_min, max_accuracy_m, checkin_open_before_min, checkout_open_after_min').maybeSingle(),
    ]);
    setLoadErr(!!s.error || !!p.error);
    setShifts((cur) => {
      const next = { ...cur };
      for (const r of s.data ?? []) {
        const code = r.code as Code;
        if (CODES.includes(code)) next[code] = { name: r.name as string, start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5), brk: String(r.break_minutes), active: r.active as boolean, exists: true };
      }
      return next;
    });
    if (p.data) setPol({ late: String(p.data.late_justification_after_min), acc: String(p.data.max_accuracy_m), before: String(p.data.checkin_open_before_min), after: String(p.data.checkout_open_after_min) });
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function savePolicy() {
    setPolMsg(null);
    const late = parseIntInRange(pol.late, 0, 240), acc = parseIntInRange(pol.acc, 5, 500), before = parseIntInRange(pol.before, 0, 480), after = parseIntInRange(pol.after, 0, 720);
    const e: Record<string, string> = {};
    if (late === null) e.late = t.errPolicyRange; if (acc === null) e.acc = t.errPolicyRange; if (before === null) e.before = t.errPolicyRange; if (after === null) e.after = t.errPolicyRange;
    setPolErrors(e);
    if (Object.keys(e).length) return;
    setPolBusy(true);
    const { error } = await supabase.rpc('rpc_set_attendance_policy', { p_late_after_min: late, p_max_accuracy_m: acc, p_checkin_before_min: before, p_checkout_after_min: after });
    setPolBusy(false);
    setPolMsg(error ? { text: rpcErrorMessage(t, error), ok: false } : { text: t.savedOk, ok: true });
  }

  if (role !== 'master') return <Screen><Card><Text style={{ color: colors.danger }}>{t.errForbidden}</Text></Card><AppButton title={t.back} variant="ghost" onPress={() => router.back()} /></Screen>;
  return (
    <Screen>
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.attSettingsTitle}</Text>
      {loadErr ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.policyTitle}</Text>
        <Muted>{t.policyProvisional}</Muted>
        <TextField label={t.lateAfterMin} value={pol.late} onChangeText={(v) => setPol((p) => ({ ...p, late: v }))} error={polErrors.late} keyboardType="number-pad" />
        <TextField label={t.maxAccuracy} value={pol.acc} onChangeText={(v) => setPol((p) => ({ ...p, acc: v }))} error={polErrors.acc} keyboardType="number-pad" />
        <TextField label={t.checkinBefore} value={pol.before} onChangeText={(v) => setPol((p) => ({ ...p, before: v }))} error={polErrors.before} keyboardType="number-pad" />
        <TextField label={t.checkoutAfter} value={pol.after} onChangeText={(v) => setPol((p) => ({ ...p, after: v }))} error={polErrors.after} keyboardType="number-pad" />
        {polMsg ? <Text accessibilityLiveRegion="polite" style={{ color: polMsg.ok ? colors.success : colors.danger }}>{polMsg.text}</Text> : null}
        <AppButton title={t.savePolicy} onPress={savePolicy} loading={polBusy} />
      </Card>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.shiftsTitle}</Text>
      {CODES.map((c) => <ShiftEditor key={c} code={c} form={shifts[c]} onChange={(f) => setShifts((s) => ({ ...s, [c]: f }))} onSaved={load} />)}
    </Screen>
  );
}
