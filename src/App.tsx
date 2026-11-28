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
import { StoreDashboardPage } from './pages/store/StoreDashboardPage.tsx';
import { StorePosPage } from './pages/store/StorePosPage.tsx';
import { StoreProductsInventoryPage } from './pages/store/StoreProductsInventoryPage.tsx';
import { StoreCrmBranchesPage } from './pages/store/StoreCrmBranchesPage.tsx';

const isStorePage = (page: AdminNavKey) => page.startsWith('store_');

const SuperAdminControlCenter: React.FC = () => {
  const { admin, storeOwner, restoring, setSelectedStoreId, hasPermission } = useAdmin();
  const [activePage, setActivePage] = useState<AdminNavKey>('dashboard');

  const defaultAdminPage: AdminNavKey = hasPermission('dashboard:view')
    ? 'dashboard'
    : hasPermission('finance:view')
      ? 'finance'
      : hasPermission('monitoring:view')
        ? 'monitoring'
        : 'profile';

  const canAccessAdminPage = (page: AdminNavKey): boolean => {
    if (isStorePage(page)) return hasPermission('dashboard:view') || hasPermission('businesses:manage');
    switch (page) {
      case 'dashboard':
        return hasPermission('dashboard:view');
      case 'businesses':
        return hasPermission('dashboard:view') || hasPermission('businesses:manage');
      case 'subscriptions':
        return hasPermission('dashboard:view') || hasPermission('subscriptions:manage');
      case 'finance':
        return hasPermission('finance:view');
      case 'platform':
        return hasPermission('platform:settings');
      case 'admins':
        return hasPermission('admins:manage');
      case 'monitoring':
        return hasPermission('monitoring:view');
      case 'profile':
      default:
        return true;
    }
  };

  useEffect(() => {
    if (storeOwner) {
      setActivePage((prev) => (isStorePage(prev) ? prev : 'store_dashboard'));
      return;
    }
    if (admin) {
      setActivePage(defaultAdminPage);
    }
  }, [admin?.adminId, storeOwner?.businessId]);

  if (restoring) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-slate-500 dark:bg-[#090D16] dark:text-slate-400">
        Yuklanmoqda...
      </div>
    );
  }

  if (!admin && !storeOwner) {
    return <AuthPage />;
  }

  const effectivePage: AdminNavKey = storeOwner
    ? isStorePage(activePage)
      ? activePage
      : 'store_dashboard'
    : canAccessAdminPage(activePage)
      ? activePage
      : defaultAdminPage;

  const handleOpenStore = (businessId: number) => {
    setSelectedStoreId(businessId);
    setActivePage('store_dashboard');
  };

  const renderPage = () => {
    switch (effectivePage) {
      case 'businesses':
        return <BusinessesPage onOpenStore={handleOpenStore} />;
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
      case 'store_dashboard':
        return <StoreDashboardPage onNavigate={setActivePage} />;
      case 'store_pos':
        return <StorePosPage />;
      case 'store_products':
        return <StoreProductsInventoryPage defaultTab="products" />;
      case 'store_inventory':
        return <StoreProductsInventoryPage defaultTab="inventory" />;
      case 'store_customers':
        return <StoreCrmBranchesPage mode="customers" />;
      case 'store_branches':
        return <StoreCrmBranchesPage mode="branches" />;
      case 'dashboard':
      default:
        return <DashboardPage onNavigate={setActivePage} />;
    }
  };

  return (
    <AdminShell activePage={effectivePage} onNavigate={setActivePage}>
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
