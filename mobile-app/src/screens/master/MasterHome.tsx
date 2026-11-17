import React from 'react';
import { useI18n } from '../../localization';
import { InviteActions, RoleShell, StatCard, useCount } from '../shared';

export default function MasterHome() {
  const { t } = useI18n();
  const areas = useCount('areas'); const stores = useCount('stores'); const employees = useCount('employees');
  return (
    <RoleShell roleLabel={t.roleMaster}>
      <InviteActions />
      <StatCard label={t.statAreas} value={areas.n} error={areas.err} />
      <StatCard label={t.statStores} value={stores.n} error={stores.err} />
      <StatCard label={t.statEmployees} value={employees.n} error={employees.err} />
    </RoleShell>
  );
}
