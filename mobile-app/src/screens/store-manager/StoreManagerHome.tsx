import React from 'react';
import { useI18n } from '../../localization';
import { MyStoreCard } from '../employee/EmployeeHome';
import AttendanceCard from '../employee/AttendanceCard';
import { InviteActions, RoleShell, StatCard, useCount } from '../shared';

export default function StoreManagerHome() {
  const { t } = useI18n();
  const employees = useCount('employees');
  return (
    <RoleShell roleLabel={t.roleStoreManager}>
      <InviteActions />
      <MyStoreCard />
      <AttendanceCard />
      <StatCard label={t.statEmployees} value={employees.n} error={employees.err} />
    </RoleShell>
  );
}
