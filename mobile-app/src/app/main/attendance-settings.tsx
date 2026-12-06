import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { Icon } from '../../components/Icon';
import { AppButton, Card, CheckRow, ChipGroup, IconAction, Muted, PageHeader, Pill, Screen, StateBanner, TextField } from '../../components/ui';
import { fmt } from '../../utils/issueText';
import { formatSpan, shiftSpanMinutes } from '../../utils/layout';
import { rpcErrorMessage } from '../../lib/rpcErrors';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { SHIFT_CODES } from '../../utils/scheduleCodes';
import { isOvernight, parseIntInRange, parseTime } from '../../utils/validation';

type ShiftForm = { name: string; start: string; end: string; brk: string; active: boolean; exists: boolean };
type ShiftRow = { code: string; form: ShiftForm };
const blank = (code: string): ShiftForm => ({ name: code.replace(/_/g, ' '), start: '', end: '', brk: '0', active: true, exists: false });
/** Responsive field cell: several per row when the width allows, wraps (never overflows or clips) on narrow screens. */
const cell = { flexGrow: 1, flexBasis: 120, minWidth: 110 } as const;
const rowStyle = { flexDirection: 'row', flexWrap: 'wrap', gap: 10 } as const;

/** Edits one existing/default shift, or creates a new one (isNew). Validation mirrors the server; the server re-validates everything. */
function ShiftEditor({ code, form, onChange, onSaved, isNew, onCancel, freeCodes }: {
  code: string; form: ShiftForm; onChange: (f: ShiftForm) => void; onSaved: (msg: string) => void; isNew?: boolean; onCancel?: () => void; freeCodes?: string[];
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [codeInput, setCodeInput] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const start = parseTime(form.start); const end = parseTime(form.end);
  const effCode = isNew ? codeInput : code; // new shifts use one of the existing fixed shift codes that is not configured yet (the code rule is unchanged)

  async function save() {
    setMsg(null);
    const e: Record<string, string> = {};
    if (isNew && !effCode) e.code = t.shiftPickCode;
    if (form.name.trim().length < 2) e.name = t.errName;
    if (!start) e.start = t.errTime;
    if (!end) e.end = t.errTime;
    if (start && end && start === end) e.end = t.errStartEnd;
    const brk = parseIntInRange(form.brk, 0, 480); if (brk === null) e.brk = t.errBreak;
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { error } = await supabase.rpc('rpc_upsert_shift', { p_code: effCode, p_name: form.name.trim(), p_start: start, p_end: end, p_break_minutes: brk, p_active: form.active, p_must_be_new: !!isNew });
    setBusy(false);
    if (error) return setMsg({ text: error.code === '23505' ? t.errShiftExists : rpcErrorMessage(t, error), ok: false });
    setMsg({ text: isNew ? t.shiftCreated : t.savedOk, ok: true }); onSaved(isNew ? t.shiftCreated : t.savedOk);
  }
  async function remove() {
    const { data, error } = await supabase.rpc('rpc_delete_shift', { p_code: code });
    if (error) return setMsg({ text: rpcErrorMessage(t, error), ok: false });
    const r = data as { ok: boolean; code?: string };
    if (!r.ok) return setMsg({ text: r.code === 'SHIFT_IN_USE' ? t.shiftInUse : t.errGeneric, ok: false });
    onSaved(t.shiftDeleted);
  }
  const confirmDelete = () => Alert.alert(t.deleteShift, `${code.replace(/_/g, ' ')}\n\n${t.confirmDeleteShift}`, [{ text: t.cancel, style: 'cancel' }, { text: t.deleteShift, style: 'destructive', onPress: () => { void remove(); } }]);
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 }}>{isNew ? t.newShiftTitle : `${code.replace(/_/g, ' ')}${form.exists ? '' : ` — ${t.notConfigured}`}`}</Text>
        {form.exists && !isNew ? <IconAction icon="trash" tone="danger" label={`${t.deleteShift}: ${code}`} onPress={confirmDelete} /> : null}
      </View>
      {isNew ? (<>
        <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{t.shiftPickCode}</Text>
        <ChipGroup options={(freeCodes ?? []).map((c) => ({ id: c, label: c.replace(/_/g, ' ') }))} value={codeInput || null} onChange={(c) => { setCodeInput(c); if (!form.name.trim()) onChange({ ...form, name: c.replace(/_/g, ' ') }); }} />
        {errors.code ? <Text style={{ color: colors.danger }}>{errors.code}</Text> : null}
      </>) : null}
      <View style={rowStyle}>
        <View style={cell}><TextField refined label={t.shiftName} value={form.name} onChangeText={(v) => onChange({ ...form, name: v })} error={errors.name} /></View>
        <View style={cell}><TextField refined label={t.startTime} value={form.start} onChangeText={(v) => onChange({ ...form, start: v })} error={errors.start} keyboardType="numbers-and-punctuation" placeholder="08:00" /></View>
        <View style={cell}><TextField refined label={t.endTime} value={form.end} onChangeText={(v) => onChange({ ...form, end: v })} error={errors.end} keyboardType="numbers-and-punctuation" placeholder="16:00" /></View>
        <View style={cell}><TextField refined label={t.breakMinutes} value={form.brk} onChangeText={(v) => onChange({ ...form, brk: v })} error={errors.brk} keyboardType="number-pad" /></View>
      </View>
      {start && end && isOvernight(start, end) ? <Muted>{t.overnightNote}</Muted> : null}
      {(() => { const m = start && end ? shiftSpanMinutes(form.start, form.end) : null; return m ? <Pill text={fmt(t.shiftSpan, { span: formatSpan(m) })} tone={colors.success} /> : null; })()}
      <CheckRow checked={form.active} label={t.activeLabel} onToggle={() => onChange({ ...form, active: !form.active })} />
      {msg ? <Text accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text> : null}
      <AppButton compact title={t.saveShift} onPress={save} loading={busy} />
      {isNew && onCancel ? <AppButton compact title={t.cancel} variant="ghost" onPress={onCancel} /> : null}
    </Card>
  );
}

export default function AttendanceSettings() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const router = useRouter();
  const [shifts, setShifts] = useState<ShiftRow[]>(() => SHIFT_CODES.map((c) => ({ code: c, form: blank(c) })));
  const [creating, setCreating] = useState(false);
  const [newForm, setNewForm] = useState<ShiftForm>(() => blank('NEW'));
  const [banner, setBanner] = useState<string | null>(null);
  const [pol, setPol] = useState({ late: '', acc: '', before: '', after: '' });
  const [polErrors, setPolErrors] = useState<Record<string, string>>({});
  const [polBusy, setPolBusy] = useState(false);
  const [polMsg, setPolMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [loadErr, setLoadErr] = useState(false);

  const load = useCallback(async () => {
    const [s, p] = await Promise.all([
      supabase.from('shift_definitions').select('code, name, start_time, end_time, break_minutes, active').order('code'),
      supabase.from('attendance_policy').select('late_justification_after_min, max_accuracy_m, checkin_open_before_min, checkout_open_after_min').maybeSingle(),
    ]);
    setLoadErr(!!s.error || !!p.error);
    if (!s.error) {
      const fromDb = new Map<string, ShiftForm>();
      for (const r of s.data ?? []) fromDb.set(r.code as string, { name: r.name as string, start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5), brk: String(r.break_minutes), active: r.active as boolean, exists: true });
      setShifts((SHIFT_CODES as readonly string[]).map((c) => ({ code: c, form: fromDb.get(c) ?? blank(c) })));
    }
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
  const freeCodes = shifts.filter((s) => !s.form.exists).map((s) => s.code);
  const done = (msg: string) => { setBanner(msg); setCreating(false); void load(); };

  if (role !== 'master') return <Screen><Card><Text style={{ color: colors.danger }}>{t.errForbidden}</Text></Card><AppButton title={t.back} variant="ghost" onPress={() => router.back()} /></Screen>;
  return (
    <Screen>
      <PageHeader title={t.attSettingsTitle} />
      {loadErr ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.policyTitle}</Text>
        <Muted>{t.policyProvisional}</Muted>
        <View style={rowStyle}>
          <View style={cell}><TextField refined label={t.lateAfterMin} value={pol.late} onChangeText={(v) => setPol((p) => ({ ...p, late: v }))} error={polErrors.late} keyboardType="number-pad" /></View>
          <View style={cell}><TextField refined label={t.maxAccuracy} value={pol.acc} onChangeText={(v) => setPol((p) => ({ ...p, acc: v }))} error={polErrors.acc} keyboardType="number-pad" /></View>
          <View style={cell}><TextField refined label={t.checkinBefore} value={pol.before} onChangeText={(v) => setPol((p) => ({ ...p, before: v }))} error={polErrors.before} keyboardType="number-pad" /></View>
          <View style={cell}><TextField refined label={t.checkoutAfter} value={pol.after} onChangeText={(v) => setPol((p) => ({ ...p, after: v }))} error={polErrors.after} keyboardType="number-pad" /></View>
        </View>
        {polMsg ? <Text accessibilityLiveRegion="polite" style={{ color: polMsg.ok ? colors.success : colors.danger }}>{polMsg.text}</Text> : null}
        <AppButton compact title={t.savePolicy} onPress={savePolicy} loading={polBusy} />
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', flex: 1 }}>{t.shiftsTitle}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t.addShift} onPress={() => { if (freeCodes.length === 0) { setBanner(t.shiftAllConfigured); return; } setBanner(null); setNewForm({ ...blank('NEW'), name: '' }); setCreating(true); }}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 })}>
          <Icon name="plus" size={22} color={colors.onPrimary} />
        </Pressable>
      </View>
      {banner ? <StateBanner kind={banner === t.shiftAllConfigured ? 'info' : 'success'} text={banner} /> : null}
      {creating ? <ShiftEditor isNew code="" form={newForm} onChange={setNewForm} onSaved={done} onCancel={() => setCreating(false)} freeCodes={freeCodes} /> : null}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{t.shiftOffLabel} (OFF)</Text>
          <Pill text={t.shiftOffTitle} tone={colors.muted} />
        </View>
        <Muted>{t.shiftOffNote}</Muted>
      </Card>
      {shifts.map((s) => <ShiftEditor key={s.code} code={s.code} form={s.form} onChange={(f) => setShifts((list) => list.map((x) => (x.code === s.code ? { ...x, form: f } : x)))} onSaved={done} />)}
    </Screen>
  );
}
