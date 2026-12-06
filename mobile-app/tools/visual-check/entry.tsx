import React from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '../../src/components/AppShell';
import { I18nProvider } from '../../src/localization';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import Login from '../../src/app/auth/login';
import Forgot from '../../src/app/auth/forgot-password';
import Settings from '../../src/app/main/settings';
import Security from '../../src/app/main/security';
import Notifications from '../../src/app/main/notifications';
import Shifts from '../../src/app/main/attendance-settings';
import Stores from '../../src/app/main/stores';
import Areas from '../../src/app/main/areas';
import Reports from '../../src/app/main/reports';
import { DashboardView } from '../../src/screens/DashboardView';
import { Screen, PageHeader } from '../../src/components/ui';

declare const window: any;
const Dashboard = () => <Screen><PageHeader title="Dashboard" /><DashboardView /></Screen>;
const pages: Record<string, { C: React.ComponentType; shell: boolean }> = {
  login: { C: Login, shell: false }, forgot: { C: Forgot, shell: false },
  settings: { C: Settings, shell: true }, security: { C: Security, shell: true }, notifications: { C: Notifications, shell: true },
  shifts: { C: Shifts, shell: true }, stores: { C: Stores, shell: true }, areas: { C: Areas, shell: true }, reports: { C: Reports, shell: true }, dashboard: { C: Dashboard, shell: true },
};
const q = new URLSearchParams(location.search);
window.__H = { lang: q.get('saved') === 'none' ? null : (q.get('lang') ?? 'en'), theme: q.get('theme') ?? 'light', role: q.get('role') ?? 'master', path: '/main/' + (q.get('page') ?? 'settings') };
document.documentElement.dir = window.__H.lang === 'ar' ? 'rtl' : 'ltr';
document.body.style.margin = '0'; const rootEl = document.getElementById('root')!; rootEl.style.height = '100vh'; rootEl.style.display = 'flex'; rootEl.style.flexDirection = 'column'; document.body.style.fontFamily = 'Segoe UI, Roboto, DejaVu Sans, sans-serif';
const { C, shell } = pages[q.get('page') ?? 'settings'];
const App = () => <I18nProvider><ThemeProvider>{shell ? <AppShell role={window.__H.role}><C /></AppShell> : <C />}</ThemeProvider></I18nProvider>;
createRoot(rootEl).render(<App />);
