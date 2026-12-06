import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton, Card, ChipGroup, Muted, Screen, TextField } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { fmt } from '../../utils/issueText';
import {
  escalationSubmissionError,
  JUSTIFICATION_KIND_KEY,
  JUSTIFICATION_STATUS_KEY,
  reviewSubmissionError,
  type JustificationDecision,
  type JustificationKind,
  type JustificationStatus,
} from '../../utils/justificationReview';

type Row = {
  id: string;
  employee_id: string;
  employee_name: string;
  staff_id: string;
  store_id: string;
  store_name: string;
  store_name_ar: string | null;
  area_id: string;
  kind: JustificationKind;
  reason: string;
  status: JustificationStatus;
  created_at: string;
  origin_role: 'master' | 'area_manager' | 'store_manager' | 'employee' | 'unassigned';
  reviewed_by: string | null;
  reviewer_name: string | null;
  reviewed_at: string | null;
  review_comment: string | null;
  escalated_by: string | null;
  escalator_name: string | null;
  escalated_at: string | null;
  escalation_reason: string | null;
  can_review: boolean;
  can_escalate: boolean;
};

type ListResult = { rows: Row[]; total: number; limit: number; offset: number };
type PendingAction = { id: string; kind: 'reject' | 'escalate'; text: string };

const ALL = '__all';
const STATUS_FILTERS: JustificationStatus[] = ['pending', 'escalated', 'approved', 'rejected'];

/**
 * Manager review queue. Visibility and every capability flag come from rpc_list_justifications;
 * mutations go through the audited review/escalation RPCs only. Master sees the same list read-only.
 */
export default function JustificationReview() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const [filter, setFilter] = useState<string>(ALL);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.rpc('rpc_list_justifications', {
      p_status: filter === ALL ? null : filter,
      p_limit: 100,
    });
    if (error) {
      setFailed(true);
      setRows([]);
      setTotal(0);
      return;
    }
    const result = data as unknown as ListResult;
    setRows(result.rows ?? []);
    setTotal(result.total ?? 0);
  }, [filter]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const storeName = (row: Row) => (lang === 'ar' ? row.store_name_ar || row.store_name : row.store_name);
  const statusColor = (status: JustificationStatus) =>
    status === 'approved' ? colors.success : status === 'rejected' ? colors.danger : status === 'escalated' ? colors.primary : colors.muted;

  async function decide(row: Row, decision: JustificationDecision, comment: string | null) {
    const validation = reviewSubmissionError(decision, comment ?? '');
    if (validation === 'comment') {
      setMsg({ text: t.justCommentRequired, ok: false });
      return;
    }
    setBusyId(row.id);
    setMsg(null);
    const { error } = await supabase.rpc('rpc_review_justification', {
      p_id: row.id,
      p_decision: decision,
      p_comment: comment,
    });
    setBusyId(null);
    if (error) {
      setMsg({ text: error.code === '42501' ? t.errForbidden : error.code === '22023' ? t.justInvalidDecision : t.errGeneric, ok: false });
      return;
    }
    setPending(null);
    setMsg({ text: t.justDone, ok: true });
    await load();
  }

  async function submitPending(row: Row) {
    if (!pending || pending.id !== row.id) return;
    if (pending.kind === 'reject') {
      if (reviewSubmissionError('rejected', pending.text) === 'comment') {
        setMsg({ text: t.justCommentRequired, ok: false });
        return;
      }
      await decide(row, 'rejected', pending.text.trim());
      return;
    }
    if (escalationSubmissionError(pending.text) === 'explanation') {
      setMsg({ text: t.justExplanationRequired, ok: false });
      return;
    }
    setBusyId(row.id);
    setMsg(null);
    const { error } = await supabase.rpc('rpc_escalate_justification', {
      p_id: row.id,
      p_explanation: pending.text.trim(),
    });
    setBusyId(null);
    if (error) {
      setMsg({ text: error.code === '42501' ? t.errForbidden : error.code === '22023' ? t.justInvalidDecision : t.errGeneric, ok: false });
      return;
    }
    setPending(null);
    setMsg({ text: t.justDone, ok: true });
    await load();
  }

  return (
    <Screen>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.justTitle}</Text>
      <Muted>{role === 'master' ? t.justReadOnly : t.justSubtitle}</Muted>
      <ChipGroup
        options={[{ id: ALL, label: t.justFilterAll }, ...STATUS_FILTERS.map((s) => ({ id: s, label: t[JUSTIFICATION_STATUS_KEY[s]] }))]}
        value={filter}
        onChange={(id) => { setFilter(id); setPending(null); setMsg(null); }}
      />
      {msg ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text> : null}
      {failed ? <Text style={{ color: colors.danger }}>{t.errGeneric}</Text> : null}
      {rows === null ? <Muted>{t.loading}</Muted> : rows.length === 0 && !failed ? <Card><Muted>{t.justNone}</Muted></Card> : (
        <>
          <Muted>{fmt(t.justShowing, { count: rows.length, total })}</Muted>
          {rows.map((row) => {
            const editing = pending?.id === row.id ? pending : null;
            return (
              <Card key={row.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', flexShrink: 1 }}>{row.employee_name}</Text>
                  <Text style={{ color: statusColor(row.status), fontWeight: '700' }}>{t[JUSTIFICATION_STATUS_KEY[row.status]]}</Text>
                </View>
                <Muted>{row.staff_id} · {storeName(row)}</Muted>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{t[JUSTIFICATION_KIND_KEY[row.kind]]}</Text>
                <Text style={{ color: colors.text }}>{row.reason}</Text>
                <Muted>{row.created_at.slice(0, 10)}</Muted>
                {row.review_comment ? <Muted>{t.justReviewComment}: {row.review_comment}</Muted> : null}
                {row.reviewer_name ? <Muted>{fmt(t.justReviewedBy, { name: row.reviewer_name })}</Muted> : null}
                {row.escalation_reason ? <Muted>{t.justEscalationReason}: {row.escalation_reason}</Muted> : null}
                {row.escalator_name ? <Muted>{fmt(t.justEscalatedBy, { name: row.escalator_name })}</Muted> : null}

                {row.can_review || row.can_escalate ? (
                  <View style={{ gap: 8, paddingTop: 4 }}>
                    {row.can_review ? (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <AppButton title={t.justApprove} loading={busyId === row.id && !editing} onPress={() => { void decide(row, 'approved', null); }} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <AppButton variant="danger" title={t.justReject} disabled={!!busyId}
                            onPress={() => { setMsg(null); setPending({ id: row.id, kind: 'reject', text: '' }); }} />
                        </View>
                      </View>
                    ) : null}
                    {row.can_escalate ? (
                      <AppButton variant="ghost" title={t.justEscalate} disabled={!!busyId}
                        onPress={() => { setMsg(null); setPending({ id: row.id, kind: 'escalate', text: '' }); }} />
                    ) : null}
                  </View>
                ) : null}

                {editing ? (
                  <View style={{ gap: 8, paddingTop: 6 }}>
                    <TextField
                      label={editing.kind === 'reject' ? t.justRejectComment : t.justEscalationExplanation}
                      value={editing.text}
                      onChangeText={(text) => setPending({ ...editing, text })}
                      multiline
                      style={{ minHeight: 72 }}
                    />
                    <AppButton
                      title={editing.kind === 'reject' ? t.justConfirmReject : t.justConfirmEscalate}
                      variant={editing.kind === 'reject' ? 'danger' : 'primary'}
                      loading={busyId === row.id}
                      disabled={editing.text.trim().length === 0}
                      onPress={() => { void submitPending(row); }}
                    />
                    <AppButton variant="ghost" title={t.cancel} onPress={() => setPending(null)} />
                  </View>
                ) : null}
              </Card>
            );
          })}
        </>
      )}
    </Screen>
  );
}
