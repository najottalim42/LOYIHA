import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Boxes,
  Building2,
  CheckCheck,
  CreditCard,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  Sun,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAdmin } from '../context/AdminContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDate, formatDateTime, ROLE_LABELS_UZ } from '../lib/format.ts';

export type AdminNavKey =
  | 'dashboard'
  | 'businesses'
  | 'subscriptions'
  | 'finance'
  | 'platform'
  | 'admins'
  | 'monitoring'
  | 'profile'
  | 'store_dashboard'
  | 'store_pos'
  | 'store_products'
  | 'store_inventory'
  | 'store_customers'
  | 'store_branches';

interface AdminShellProps {
  activePage: AdminNavKey;
  onNavigate: (page: AdminNavKey) => void;
  children: React.ReactNode;
}

export const AdminShell: React.FC<AdminShellProps> = ({ activePage, onNavigate, children }) => {
  const {
    admin,
    storeOwner,
    selectedStoreId,
    setSelectedStoreId,
    platform,
    logout,
    hasPermission,
    theme,
    toggleTheme,
  } = useAdmin();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [storeOptions, setStoreOptions] = useState<Array<{ id: number; name: string; status: string }>>([]);

  const loadNotifications = useCallback(async () => {
    if (!admin) return;
    try {
      const res = await apiFetch<{ notifications: any[]; unreadCount: number }>('/api/admin/notifications');
      setNotifications(res.notifications || []);
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // ignore if permission not granted
    }
  }, [admin]);

  const loadStoresList = useCallback(async () => {
    if (!admin) return;
    if (!hasPermission('dashboard:view') && !hasPermission('businesses:manage')) return;
    try {
      const res = await apiFetch<{ businesses: Array<{ id: number; name: string; status: string }> }>(
        '/api/admin/businesses'
      );
      const list = res.businesses || [];
      setStoreOptions(list);
      if (list.length > 0 && (!selectedStoreId || !list.some((b) => b.id === selectedStoreId))) {
        const preferred = list.find((b) => b.status === 'active') || list[0];
        setSelectedStoreId(preferred.id);
      }
    } catch {
      // ignore
    }
  }, [admin, selectedStoreId, setSelectedStoreId]);

  useEffect(() => {
    loadNotifications();
    loadStoresList();
  }, [loadNotifications, loadStoresList, activePage]);

  const markRead = async (id: number) => {
    try {
      await apiFetch(`/api/admin/monitoring/notifications/${id}/read`, { method: 'POST' });
      await loadNotifications();
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await apiFetch('/api/admin/monitoring/notifications/read-all', { method: 'POST' });
      await loadNotifications();
    } catch {
      // ignore
    }
  };

  if (!admin && !storeOwner) return null;

  const platformName = platform?.platform_name || 'BiznesHub';

  const adminNavItems: Array<{
    key: AdminNavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { key: 'dashboard', label: 'Asosiy panel', icon: LayoutDashboard, visible: hasPermission('dashboard:view') },
    {
      key: 'businesses',
      label: 'Bizneslar nazorati',
      icon: Building2,
      visible: hasPermission('dashboard:view') || hasPermission('businesses:manage'),
    },
    {
      key: 'subscriptions',
      label: 'Obunalar va tariflar',
      icon: CreditCard,
      visible: hasPermission('dashboard:view') || hasPermission('subscriptions:manage'),
    },
    { key: 'finance', label: 'Moliya nazorati', icon: Wallet, visible: hasPermission('finance:view') },
    { key: 'platform', label: 'Platforma sozlamalari', icon: Settings, visible: hasPermission('platform:settings') },
    { key: 'admins', label: 'Adminlar boshqaruvi', icon: Users, visible: hasPermission('admins:manage') },
    { key: 'monitoring', label: 'Tizim monitoringi', icon: Activity, visible: hasPermission('monitoring:view') },
  ];

  const storeNavItems: Array<{
    key: AdminNavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'store_dashboard', label: 'Do‘kon paneli', icon: Store },
    { key: 'store_pos', label: 'POS Kassa', icon: ShoppingCart },
    { key: 'store_products', label: 'Mahsulotlar', icon: Package },
    { key: 'store_inventory', label: 'Ombor nazorati', icon: Boxes },
    { key: 'store_customers', label: 'Mijozlar va Nasiya', icon: Users },
    { key: 'store_branches', label: 'Filiallar va Xodimlar', icon: GitBranch },
  ];

  const visibleAdminNav = admin ? adminNavItems.filter((n) => n.visible) : [];
  const canInspectStore = Boolean(
    storeOwner || (admin && (hasPermission('dashboard:view') || hasPermission('businesses:manage')))
  );

  const currentTitle =
    activePage === 'profile'
      ? 'Admin profili'
      : visibleAdminNav.find((n) => n.key === activePage)?.label ||
        storeNavItems.find((n) => n.key === activePage)?.label ||
        'Asosiy panel';

  const renderSidebar = () => (
    <div className="flex h-full flex-col justify-between bg-[#0B1120] text-slate-200">
      <div>
        <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {platform?.platform_logo_url && admin ? (
              <img
                src={platform.platform_logo_url}
                alt={platformName}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-lg object-cover bg-slate-800"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                {storeOwner ? <Store className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
              </div>
            )}
            <span className="truncate font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
              {storeOwner ? storeOwner.businessName : platformName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:text-white lg:hidden"
            aria-label="Menyuni yopish"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-800/70 px-5 py-3">
          {storeOwner ? (
            <div>
              <p className="text-[11px] font-medium text-indigo-300">Do‘kon boshqaruv kabineti</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {storeOwner.planName} · {formatDate(storeOwner.currentPeriodEnd)} gacha
              </p>
            </div>
          ) : (
            <div>
              <p className="text-[11px] font-medium text-slate-400">Super Admin Boshqaruv Markazi</p>
              {platform?.maintenance_mode === 1 && (
                <p className="mt-1 text-[11px] font-medium text-amber-400">Texnik xizmat rejimi yoqilgan</p>
              )}
            </div>
          )}
        </div>

        {admin && (
          <nav className="space-y-1 px-3 py-3">
            {visibleAdminNav.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onNavigate(item.key);
                    setMobileOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {canInspectStore && (
          <div className={admin ? 'border-t border-slate-800/80 px-3 py-3' : 'px-3 py-4'}>
            {admin && (
              <div className="mb-2 px-1">
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Magazin bo‘limlari
                </p>
                {storeOptions.length > 0 ? (
                  <select
                    value={selectedStoreId || ''}
                    onChange={(e) => setSelectedStoreId(e.target.value ? Number(e.target.value) : null)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500"
                  >
                    {storeOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-[11px] text-slate-500">Avval biznes qo‘shing</p>
                )}
              </div>
            )}

            <nav className="space-y-1">
              {storeNavItems.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.key;
                const disabled = Boolean(admin && !selectedStoreId);
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onNavigate(item.key);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : disabled
                          ? 'cursor-not-allowed text-slate-600'
                          : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        )}
      </div>

      <div className="border-t border-slate-800/90 p-3.5">
        {admin ? (
          <button
            type="button"
            onClick={() => {
              onNavigate('profile');
              setMobileOpen(false);
            }}
            className={`mb-2 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
              activePage === 'profile' ? 'bg-slate-800 text-white' : 'hover:bg-slate-800/60'
            }`}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs font-semibold text-indigo-300">
              {admin.fullName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">{admin.fullName}</p>
              <p className="truncate text-[11px] text-slate-400">
                {ROLE_LABELS_UZ[admin.adminRole] || admin.adminRole}
              </p>
            </div>
            <UserCog className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>
        ) : (
          storeOwner && (
            <div className="mb-2 flex items-center gap-2.5 rounded-lg px-2.5 py-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs font-semibold text-indigo-300">
                {storeOwner.ownerName.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">{storeOwner.ownerName}</p>
                <p className="truncate text-[11px] text-slate-400">{storeOwner.ownerEmail}</p>
              </div>
            </div>
          )
        )}

        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:bg-rose-950/40 hover:text-rose-300 whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Tizimdan chiqish</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      {/* Dark Navy Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-800 bg-[#0B1120] lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{renderSidebar()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 overflow-y-auto bg-[#0B1120]">{renderSidebar()}</aside>
        </div>
      )}

      {/* Main White Dashboard Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200/90 bg-white/95 px-4 py-3 backdrop-blur-sm lg:px-8 dark:border-slate-800 dark:bg-[#0F172A]/95">
          {/* Zone 1: Mobile trigger + Breadcrumb */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
              aria-label="Menyuni ochish"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-display font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                {storeOwner ? storeOwner.businessName : platformName}
              </span>
              <span aria-hidden="true">/</span>
              <span className="truncate font-medium text-slate-700 dark:text-slate-200">{currentTitle}</span>
            </div>
          </div>

          {/* Zone 2 & 3: Utility controls + Admin Profile CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            {admin && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  aria-label="Tizim bildirishnomalari"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="font-mono-num text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#0F172A]">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Tizim bildirishnomalari
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                        >
                          <CheckCheck className="h-3 w-3" />
                          Barchasini o‘qilgan
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-center text-xs text-slate-500">Bildirishnomalar yo‘q</p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            onClick={() => n.is_read === 0 && markRead(n.id)}
                            className={`cursor-pointer px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                              n.is_read === 0 ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{n.title}</p>
                              {n.is_read === 0 && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" />}
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                              {n.message}
                            </p>
                            <p className="mt-1 font-mono-num text-[10px] text-slate-400">
                              {formatDateTime(n.created_at)}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              aria-label="Yorug‘ va tungi rejim"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {admin && (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="hidden items-center gap-2 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 sm:inline-flex dark:bg-indigo-600 dark:hover:bg-indigo-500 whitespace-nowrap shrink-0"
              >
                <UserCog className="h-3.5 w-3.5" />
                <span>Profil</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
};
