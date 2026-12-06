import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton, Card, ChipGroup, Muted, Screen, TextField, PageHeader } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { EXCUSE_KINDS, excuseErrorKey, KIND_LABEL, STATUS_LABEL, validateExcuse, type Excuse } from '../../utils/excuses';

type Ev = { action: string; actor: string; note: string | null; at: string };
const ALL = '__all';

/** Submit excuses (employees and store managers) and approve/reject/escalate them (store managers, area managers). Who may do what is decided by the database; buttons follow the server flags. */
export default function Excuses() {
  const { t } = useI18n(); const { colors } = useTheme(); const { role } = useAuth();
  const d = (k: string) => (t as unknown as Record<string, string>)[k] ?? k;
  const canSubmit = role === 'employee' || role === 'store_manager';
  const [list, setList] = useState<Excuse[] | null>(null); const [failed, setFailed] = useState(false); const [filter, setFilter] = useState<string>('pending');
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [kind, setKind] = useState<string>('absence'); const [date, setDate] = useState(new Date().toISOString().slice(0, 10)); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({}); const [open, setOpen] = useState<string | null>(null); const [hist, setHist] = useState<Ev[]>([]);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.rpc('rpc_list_excuses', { p_status: filter === ALL ? null : filter });
    if (error) { setFailed(true); setList([]); } else setList((data as Excuse[]) ?? []);
  }, [filter]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function submit() {
    setMsg(null);
    const bad = validateExcuse({ kind, date, reason }); if (bad) return setMsg({ text: d(bad), ok: false });
    setBusy(true);
    const { error } = await supabase.rpc('rpc_submit_excuse', { p_kind: kind, p_work_date: date.trim(), p_reason: reason.trim(), p_event_id: null });
    setBusy(false);
    if (error) return setMsg({ text: d(excuseErrorKey(error.code, error.message)), ok: false });
    setReason(''); setMsg({ text: t.excSubmitted, ok: true }); await load();
  }
  async function act(id: string, kindOfAct: 'approved' | 'rejected' | 'escalate') {
    setMsg(null);
    const note = (notes[id] ?? '').trim() || null;
    const r = kindOfAct === 'escalate' ? await supabase.rpc('rpc_escalate_excuse', { p_id: id, p_note: note }) : await supabase.rpc('rpc_decide_excuse', { p_id: id, p_decision: kindOfAct, p_note: note });
    if (r.error) return setMsg({ text: d(excuseErrorKey(r.error.code, r.error.message)), ok: false });
    setMsg({ text: kindOfAct === 'escalate' ? t.excEscalatedDone : t.excDecided, ok: true }); await load();
  }
  async function toggleHistory(id: string) {
    if (open === id) return setOpen(null);
    const { data, error } = await supabase.rpc('rpc_excuse_history', { p_id: id });
    if (error) return setMsg({ text: d(excuseErrorKey(error.code)), ok: false });
    setHist((data as Ev[]) ?? []); setOpen(id);
  }
  const actionLabel = (a: string) => (a === 'approved' ? t.excApproved : a === 'rejected' ? t.excRejected : a === 'escalated' ? t.excActEscalated : t.excActSubmitted);

  return (
    <Screen>
      <PageHeader title={t.excTitle} />
      {canSubmit ? (
        <Card>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{t.excNew}</Text>
          <ChipGroup options={EXCUSE_KINDS.map((k) => ({ id: k, label: d(KIND_LABEL[k]) }))} value={kind} onChange={setKind} />
          <TextField label={t.excDate} value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" />
          <TextField label={t.excReason} value={reason} onChangeText={setReason} multiline />
          <AppButton title={t.excSubmit} onPress={submit} loading={busy} />
        </Card>
      ) : null}
      {msg ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger, fontWeight: '700' }}>{msg.text}</Text> : null}
      <ChipGroup options={[{ id: 'pending', label: t.excPending }, { id: 'approved', label: t.excApproved }, { id: 'rejected', label: t.excRejected }, { id: ALL, label: t.repAll }]} value={filter} onChange={setFilter} />
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      {list === null ? <Muted>{t.loading}</Muted> : list.length === 0 && !failed ? <Card><Muted>{t.excNone}</Muted></Card> : list.map((x) => (
        <Card key={x.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '700', flexShrink: 1 }}>{d(KIND_LABEL[x.kind])} · {x.work_date}</Text>
            <Text style={{ color: x.status === 'approved' ? colors.success : x.status === 'rejected' ? colors.danger : colors.muted, fontWeight: '700' }}>{d(STATUS_LABEL[x.status])}</Text>
          </View>
          {!x.is_mine ? <Muted>{t.excSubmittedBy}: {x.employee_name} ({x.staff_id}) · {x.store_code}</Muted> : null}
          <Text style={{ color: colors.text }}>{x.reason}</Text>
          {x.escalated ? <Muted>{t.excEscalated}</Muted> : null}
          {x.decision_note ? <Muted>{x.decision_note}</Muted> : null}
          {x.can_decide || x.can_escalate ? <TextField label={t.excNote} value={notes[x.id] ?? ''} onChangeText={(v) => setNotes((n) => ({ ...n, [x.id]: v }))} /> : null}
          {x.can_decide ? (<View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><AppButton title={t.excApprove} onPress={() => act(x.id, 'approved')} /></View>
            <View style={{ flex: 1 }}><AppButton title={t.excReject} variant="danger" onPress={() => act(x.id, 'rejected')} /></View>
          </View>) : null}
          {x.can_escalate ? <AppButton title={t.excEscalate} variant="ghost" onPress={() => act(x.id, 'escalate')} /> : null}
          <AppButton title={open === x.id ? t.excHideHistory : t.excHistory} variant="ghost" onPress={() => toggleHistory(x.id)} />
          {open === x.id ? hist.map((h, i) => <Muted key={i}>{actionLabel(h.action)} · {h.actor} · {h.at.slice(0, 16).replace('T', ' ')}{h.note ? ` · ${h.note}` : ''}</Muted>) : null}
        </Card>
      ))}
    </Screen>
  );
}
