import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { AppButton, Card, Muted, Screen } from '../../components/ui';
import { invokeFunction } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../localization';
import { useTheme } from '../../theme/ThemeProvider';

type Row = { invitation_id: string; kind: string; full_name: string; email: string; staff_id: string | null; store_name: string | null; area_name: string | null; status: 'pending' | 'accepted' | 'expired' | 'revoked'; expires_at: string };

export default function Invitations() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('rpc_list_invitations');
    if (error) setErr(t.errGeneric); else { setErr(null); setRows((data as Row[]) ?? []); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  const kindLabel = (k: string) => (k === 'area_manager' ? t.kindAreaManager : k === 'store_manager' ? t.kindStoreManager : t.kindEmployee);
  const stLabel = (s: Row['status']) => ({ pending: t.stPending, accepted: t.stAccepted, expired: t.stExpired, revoked: t.stRevoked }[s]);

  async function act(row: Row, action: 'reissue' | 'revoke') {
    setBusyId(row.invitation_id); setNote(null);
    const r = await invokeFunction<{ email_delivery?: string }>('invite-user', { action, invitation_id: row.invitation_id });
    setBusyId(null);
    if (!r.ok) setNote(r.status === 403 ? t.errForbidden : r.error === 'network_error' ? t.errNetwork : t.errGeneric);
    else setNote(action === 'reissue' ? (r.data.email_delivery === 'sent' ? t.invSent : r.data.email_delivery === 'not_configured' ? t.invNotConfigured : t.invFailed) : t.actionDone);
    await load();
  }
  function confirmRevoke(row: Row) {
    Alert.alert(t.confirmRevoke, row.full_name, [{ text: t.no, style: 'cancel' }, { text: t.yes, style: 'destructive', onPress: () => void act(row, 'revoke') }]);
  }

  return (
    <Screen>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{t.invitationsTitle}</Text>
      {err ? <Card><Text style={{ color: colors.danger }}>{err}</Text><AppButton title={t.retry} variant="ghost" onPress={load} /></Card> : null}
      {note ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>{note}</Text> : null}
      {rows === null && !err ? <Muted>{t.loading}</Muted> : null}
      {rows && rows.length === 0 ? <Muted>{t.noInvitations}</Muted> : null}
      {rows?.map((r) => (
        <Card key={r.invitation_id}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{r.full_name}</Text>
          <Muted>{kindLabel(r.kind)}{r.staff_id ? ` • ${t.staffId}: ${r.staff_id}` : ''}</Muted>
          <Muted>{r.email}</Muted>
          {r.store_name || r.area_name ? <Muted>{[r.store_name, r.area_name].filter(Boolean).join(' • ')}</Muted> : null}
          <Text style={{ color: r.status === 'accepted' ? colors.success : r.status === 'pending' ? colors.primary : colors.muted, fontWeight: '600' }}>{stLabel(r.status)}</Text>
          {r.status !== 'accepted' ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><AppButton title={t.reissue} variant="ghost" loading={busyId === r.invitation_id} onPress={() => act(r, 'reissue')} /></View>
              {r.status === 'pending' ? <View style={{ flex: 1 }}><AppButton title={t.revoke} variant="danger" loading={busyId === r.invitation_id} onPress={() => confirmRevoke(r)} /></View> : null}
            </View>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
