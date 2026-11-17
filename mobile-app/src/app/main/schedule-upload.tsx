import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton, Card, CheckRow, ChipGroup, Muted, Screen } from '../../components/ui';
import { invokeFunction } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';
import { bytesToBase64 } from '../../utils/base64';
import { issueText, summaryLine, type SummaryItem, type UploadIssue } from '../../utils/issueText';
import { MAX_SCHEDULE_FILE_BYTES } from '../../utils/validation';

type Issue = UploadIssue;
type Stats = { employees: number; days: number; filled: number; blank: number };
type Bad = { ok: false; errors: number; warnings: number; issues: Issue[]; summary?: SummaryItem[]; stats: Stats; month: string | null };
type Good = { ok: true; upload_id: string; month: string; stats: Stats; row_count: number; conflicts: { existing: number; identical: number; changed: number; with_attendance: number }; issues: Issue[] };
type HistoryRow = { upload_id: string; store_name: string; file_name: string; month: string; status: string; row_count: number; inserted_count: number | null; replaced_count: number | null; uploaded_by_name: string; created_at: string };
type Picked = { name: string; uri: string; size?: number };

export default function ScheduleUpload() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { role } = useAuth();
  const [stores, setStores] = useState<{ id: string; label: string }[]>([]);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Good | Bad | null>(null);
  const [replace, setReplace] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);

  const load = useCallback(async () => {
    const [s, h] = await Promise.all([
      supabase.from('stores').select('id, name, store_code').eq('status', 'active').order('name').limit(500),
      supabase.rpc('rpc_list_schedule_uploads'),
    ]);
    const list = (s.data ?? []).map((x) => ({ id: x.id as string, label: `${x.name} (${x.store_code})` }));
    setStores(list); setStoreId((cur) => cur ?? (list.length === 1 ? list[0].id : null));
    setHistory(h.error ? [] : ((h.data as HistoryRow[]) ?? []));
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const errMsg = (status: number, error: string) =>
    status === 403 ? t.errForbidden : status === 413 || error === 'file_too_large' ? t.errFileBig : status === 429 ? t.errTooMany : error === 'invalid_file' ? t.errInvalidFile :
    error === 'sheet_too_large' ? t.errSheetTooLarge : error === 'upload_not_pending' ? t.errUploadPending : error === 'network_error' ? t.errNetwork : status === 400 ? t.errInvalidRequest : t.errGeneric;
  const stLabel = (s: string) => (s === 'confirmed' ? t.stConfirmed : s === 'cancelled' ? t.stCancelled : s === 'expired' ? t.stExpiredUp : t.stPreview);

  async function pick() {
    setMsg(null); setPreview(null); setReplace(false);
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'], copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    if (!/\.xlsx$/i.test(a.name)) return setMsg({ text: t.errFileType, ok: false });
    if (a.size != null && a.size > MAX_SCHEDULE_FILE_BYTES) return setMsg({ text: t.errFileBig, ok: false });
    setPicked({ name: a.name, uri: a.uri, size: a.size ?? undefined });
  }

  async function analyze() {
    setMsg(null); setPreview(null); setReplace(false);
    if (!storeId) return setMsg({ text: t.errSelectStoreUpload, ok: false });
    if (!picked) return;
    setBusy(true);
    let bytes: Uint8Array;
    try { bytes = new Uint8Array(await (await fetch(picked.uri)).arrayBuffer()); } catch { setBusy(false); return setMsg({ text: t.errFileRead, ok: false }); }
    if (bytes.length > MAX_SCHEDULE_FILE_BYTES) { setBusy(false); return setMsg({ text: t.errFileBig, ok: false }); }
    const r = await invokeFunction<Good | Bad>('schedule-import', { action: 'preview', store_id: storeId, file_name: picked.name, file_base64: bytesToBase64(bytes) });
    setBusy(false);
    if (!r.ok) return setMsg({ text: errMsg(r.status, r.error), ok: false });
    setPreview(r.data);
  }

  async function confirm() {
    if (!preview || !preview.ok) return;
    setBusy(true); setMsg(null);
    const r = await invokeFunction<{ ok: boolean; code?: string; inserted?: number; replaced?: number; unchanged?: number }>('schedule-import', { action: 'confirm', upload_id: preview.upload_id, replace });
    setBusy(false);
    if (!r.ok) return setMsg({ text: errMsg(r.status, r.error), ok: false });
    if (!r.data.ok) {
      const code = r.data.code;
      return setMsg({ text: code === 'CONFLICTS_REQUIRE_REPLACE' ? t.errConflictsReplace : code === 'CONFLICT_HAS_ATTENDANCE' ? t.errConflictAttendance : code === 'UPLOAD_EXPIRED' ? t.errUploadExpired : t.errGeneric, ok: false });
    }
    setMsg({ text: `${t.uploadDone} (+${r.data.inserted ?? 0} / ↻${r.data.replaced ?? 0} / =${r.data.unchanged ?? 0})`, ok: true });
    setPreview(null); setPicked(null); setReplace(false); await load();
  }

  async function cancel() {
    if (preview && preview.ok) await invokeFunction('schedule-import', { action: 'cancel', upload_id: preview.upload_id });
    setPreview(null); setReplace(false); await load();
  }

  if (role !== 'store_manager') return <Screen><Card><Text style={{ color: colors.danger }}>{t.errForbidden}</Text></Card></Screen>;
  const good = preview && preview.ok ? preview : null;
  const needsReplace = !!good && good.conflicts.changed > 0;
  const blocked = !!good && good.conflicts.with_attendance > 0;
  return (
    <Screen>
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{t.scheduleUploadTitle}</Text>
      <Card>
        <Muted>{t.selectStore}</Muted>
        {stores.length === 0 ? <Muted>{t.noStoresYet}</Muted> : <ChipGroup options={stores} value={storeId} onChange={(id) => { setStoreId(id); setPreview(null); }} />}
        <AppButton variant="ghost" title={picked ? picked.name : t.chooseFile} onPress={pick} />
        <AppButton title={busy && !preview ? t.analyzing : t.previewTitle} onPress={analyze} loading={busy && !preview} disabled={!picked || !storeId} />
        {msg ? <Text accessibilityLiveRegion="polite" style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text> : null}
      </Card>

      {preview && !preview.ok ? (
        <Card>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>{t.issuesTitle}: {preview.errors} ✕ / {preview.warnings} !</Text>
          {(preview.summary ?? []).map((sm, idx) => { const line = summaryLine(t, sm); return line ? <Text key={`s${idx}`} style={{ color: colors.text, fontWeight: '600' }}>{line}</Text> : null; })}
          {preview.issues.slice(0, 50).map((i, idx) => {
            const x = issueText(t, i);
            return (
              <View key={idx} style={{ gap: 2, paddingVertical: 4, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.border }}>
                <Text style={{ color: i.level === 'error' ? colors.danger : colors.muted, fontWeight: '700' }}>{x.where}</Text>
                <Text style={{ color: colors.text }}>{x.what}</Text>
                <Text style={{ color: colors.muted }}>{t.issueFix}: {x.fix}</Text>
              </View>
            );
          })}
        </Card>
      ) : null}

      {good ? (
        <Card>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.previewTitle}</Text>
          <Text style={{ color: colors.text }}>{t.monthLabel}: {good.month.slice(0, 7)}</Text>
          <Text style={{ color: colors.text }}>{t.employeesLabel}: {good.stats.employees} • {t.daysLabel}: {good.stats.days}</Text>
          <Text style={{ color: colors.text }}>{t.entriesLabel}: {good.stats.filled} • {t.blankLabel}: {good.stats.blank}</Text>
          {good.conflicts.existing > 0 ? (
            <View style={{ gap: 6 }}>
              <Text style={{ color: colors.danger, fontWeight: '700' }}>{t.conflictsTitle}</Text>
              <Text style={{ color: colors.text }}>{t.existingLabel}: {good.conflicts.existing} • {t.identicalLabel}: {good.conflicts.identical}</Text>
              <Text style={{ color: colors.text }}>{t.changedLabel}: {good.conflicts.changed} • {t.withAttendanceLabel}: {good.conflicts.with_attendance}</Text>
            </View>
          ) : null}
          {good.issues.map((i, idx) => { const x = issueText(t, i); return <Text key={idx} style={{ color: colors.muted }}>{x.where}: {x.what}</Text>; })}
          {blocked ? <Text style={{ color: colors.danger }}>{t.blockedByAttendance}</Text> : null}
          {needsReplace && !blocked ? <CheckRow checked={replace} label={t.replaceExisting} onToggle={() => setReplace((v) => !v)} /> : null}
          <AppButton title={t.confirmUpload} onPress={confirm} loading={busy} disabled={blocked || (needsReplace && !replace)} />
          <AppButton variant="ghost" title={t.cancelUpload} onPress={cancel} />
        </Card>
      ) : null}

      <Card>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t.uploadHistory}</Text>
        {history === null ? <Muted>{t.loading}</Muted> : history.length === 0 ? <Muted>{t.listEmpty}</Muted> : history.map((h) => (
          <View key={h.upload_id} style={{ gap: 2, paddingVertical: 4 }}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>{h.month.slice(0, 7)} • {h.store_name} • {stLabel(h.status)}</Text>
            <Muted>{h.file_name} — {h.uploaded_by_name}</Muted>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
