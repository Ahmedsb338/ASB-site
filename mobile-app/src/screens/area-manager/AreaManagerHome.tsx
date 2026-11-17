import React from 'react';
import { useI18n } from '../../localization';
import { InviteActions, RoleShell, StatCard, useCount } from '../shared';

export default function AreaManagerHome() {
  const { t } = useI18n();
  const stores = useCount('stores'); const employees = useCount('employees');
  return (
    <RoleShell roleLabel={t.roleAreaManager}>
      <InviteActions />
      <StatCard label={t.statStores} value={stores.n} error={stores.err} />
      <StatCard label={t.statEmployees} value={employees.n} error={employees.err} />
    </RoleShell>
  );
}
