import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, setActiveBusinessId, setAuthToken, setUnauthorizedHandler } from '../lib/api.ts';

export interface AdminUserSession {
  adminId: number;
  email: string;
  fullName: string;
  phone: string | null;
  adminRole: 'platform_owner' | 'billing_admin' | 'operations_admin' | 'support_admin';
  permissions: string[];
}

export interface StoreOwnerSession {
  mode: 'owner' | 'super_admin';
  businessId: number;
  businessName: string;
  ownerName: string;
  ownerEmail: string;
  businessType: string;
  city: string;
  status: string;
  planName: string;
  planCode: string;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  maxBranches: number;
  maxEmployees: number;
  maxProducts: number;
}

export interface PlatformSettingsInfo {
  platform_name: string;
  platform_logo_url: string;
  maintenance_mode: number;
  maintenance_message: string;
  registration_enabled: number;
  default_trial_days: number;
  grace_period_days: number;
  auto_suspend_overdue: number;
  default_currency: string;
  default_language: 'uz' | 'ru' | 'en';
  support_email: string;
  notify_on_new_registration: number;
  notify_on_payment_failed: number;
  notify_on_expiring_sub: number;
  session_timeout_hours: number;
  max_failed_logins: number;
  require_strong_password: number;
}

interface AdminContextValue {
  admin: AdminUserSession | null;
  storeOwner: StoreOwnerSession | null;
  selectedStoreId: number | null;
  setSelectedStoreId: (id: number | null) => void;
  platform: PlatformSettingsInfo | null;
  setSessionPayload: (token: string | null, admin: AdminUserSession | null, platform: PlatformSettingsInfo | null) => void;
  setStoreSessionPayload: (token: string | null, store: StoreOwnerSession | null) => void;
  updateAdminLocal: (admin: AdminUserSession) => void;
  updatePlatformLocal: (platform: PlatformSettingsInfo) => void;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export const AdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [admin, setAdmin] = useState<AdminUserSession | null>(null);
  const [storeOwner, setStoreOwner] = useState<StoreOwnerSession | null>(null);
  const [selectedStoreId, setSelectedStoreIdState] = useState<number | null>(null);
  const [platform, setPlatform] = useState<PlatformSettingsInfo | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem('bizneshub_theme') === 'dark') {
      return 'dark';
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    window.localStorage.setItem('bizneshub_theme', theme);
  }, [theme]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      setActiveBusinessId(null);
      setAdmin(null);
      setStoreOwner(null);
      setSelectedStoreIdState(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const setSelectedStoreId = (id: number | null) => {
    setActiveBusinessId(id);
    setSelectedStoreIdState(id);
  };

  const setSessionPayload = (
    token: string | null,
    nextAdmin: AdminUserSession | null,
    nextPlatform: PlatformSettingsInfo | null
  ) => {
    setAuthToken(token);
    setStoreOwner(null);
    setAdmin(nextAdmin);
    if (nextPlatform) setPlatform(nextPlatform);
  };

  const setStoreSessionPayload = (token: string | null, nextStore: StoreOwnerSession | null) => {
    setAuthToken(token);
    setAdmin(null);
    setStoreOwner(nextStore);
    setSelectedStoreId(nextStore?.businessId ?? null);
  };

  const refreshMe = async () => {
    try {
      if (storeOwner) {
        const res = await apiFetch<{ store: StoreOwnerSession }>('/api/store/auth/me');
        setStoreOwner(res.store);
      } else {
        const res = await apiFetch<{ admin: AdminUserSession; platform: PlatformSettingsInfo }>('/api/admin/auth/me');
        setAdmin(res.admin);
        if (res.platform) setPlatform(res.platform);
      }
    } catch {
      // handled by unauthorized handler if expired
    }
  };

  const logout = async () => {
    try {
      if (storeOwner) {
        await apiFetch('/api/store/auth/logout', { method: 'POST' });
      } else {
        await apiFetch('/api/admin/auth/logout', { method: 'POST' });
      }
    } catch {
      // ignore
    }
    setAuthToken(null);
    setActiveBusinessId(null);
    setAdmin(null);
    setStoreOwner(null);
    setSelectedStoreIdState(null);
  };

  const hasPermission = (perm: string) => {
    if (!admin) return false;
    if (admin.adminRole === 'platform_owner') return true;
    return admin.permissions.includes(perm);
  };

  return (
    <AdminContext.Provider
      value={{
        admin,
        storeOwner,
        selectedStoreId,
        setSelectedStoreId,
        platform,
        setSessionPayload,
        setStoreSessionPayload,
        updateAdminLocal: setAdmin,
        updatePlatformLocal: setPlatform,
        refreshMe,
        logout,
        hasPermission,
        theme,
        toggleTheme,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside AdminProvider');
  return ctx;
}
