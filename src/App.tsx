/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AdminProvider, useAdmin } from './context/AdminContext.tsx';
import { AdminShell, type AdminNavKey } from './components/AdminShell.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { BusinessesPage } from './pages/BusinessesPage.tsx';
import { SubscriptionsPage } from './pages/SubscriptionsPage.tsx';
import { FinancePage } from './pages/FinancePage.tsx';
import { PlatformSettingsPage } from './pages/PlatformSettingsPage.tsx';
import { AdminsPage } from './pages/AdminsPage.tsx';
import { MonitoringPage } from './pages/MonitoringPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';

const SuperAdminControlCenter: React.FC = () => {
  const { admin, hasPermission } = useAdmin();
  const [activePage, setActivePage] = useState<AdminNavKey>('dashboard');

  useEffect(() => {
    if (!admin) return;
    if (hasPermission('dashboard:view')) setActivePage('dashboard');
    else if (hasPermission('finance:view')) setActivePage('finance');
    else if (hasPermission('monitoring:view')) setActivePage('monitoring');
    else setActivePage('profile');
  }, [admin?.adminId]);

  if (!admin) {
    return <AuthPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'businesses':
        return <BusinessesPage />;
      case 'subscriptions':
        return <SubscriptionsPage />;
      case 'finance':
        return <FinancePage />;
      case 'platform':
        return <PlatformSettingsPage />;
      case 'admins':
        return <AdminsPage />;
      case 'monitoring':
        return <MonitoringPage />;
      case 'profile':
        return <ProfilePage />;
      case 'dashboard':
      default:
        return <DashboardPage onNavigate={setActivePage} />;
    }
  };

  return (
    <AdminShell activePage={activePage} onNavigate={setActivePage}>
      {renderPage()}
    </AdminShell>
  );
};

export default function App() {
  return (
    <AdminProvider>
      <SuperAdminControlCenter />
    </AdminProvider>
  );
}
