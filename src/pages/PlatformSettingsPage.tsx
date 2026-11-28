import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { type PlatformSettingsInfo, useAdmin } from '../context/AdminContext.tsx';
import { Surface, TableSkeleton } from '../components/UI.tsx';

export const PlatformSettingsPage: React.FC = () => {
  const { updatePlatformLocal } = useAdmin();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    platformName: 'BiznesHub',
    platformLogoUrl: '',
    maintenanceMode: false,
    maintenanceMessage: '',
    registrationEnabled: true,
    defaultTrialDays: 14,
    gracePeriodDays: 5,
    autoSuspendOverdue: true,
    defaultCurrency: 'UZS' as 'UZS' | 'USD',
    defaultLanguage: 'uz' as 'uz' | 'ru' | 'en',
    supportEmail: 'support@bizneshub.uz',
    notifyOnNewRegistration: true,
    notifyOnPaymentFailed: true,
    notifyOnExpiringSub: true,
    sessionTimeoutHours: 24,
    maxFailedLogins: 5,
    requireStrongPassword: true,
  });

  useEffect(() => {
    apiFetch<{ settings: PlatformSettingsInfo }>('/api/admin/platform/settings')
      .then((res) => {
        const s = res.settings;
        if (s) {
          setForm({
            platformName: s.platform_name,
            platformLogoUrl: s.platform_logo_url || '',
            maintenanceMode: s.maintenance_mode === 1,
            maintenanceMessage: s.maintenance_message || '',
            registrationEnabled: s.registration_enabled === 1,
            defaultTrialDays: s.default_trial_days,
            gracePeriodDays: s.grace_period_days,
            autoSuspendOverdue: s.auto_suspend_overdue === 1,
            defaultCurrency: (s.default_currency as 'UZS' | 'USD') || 'UZS',
            defaultLanguage: s.default_language || 'uz',
            supportEmail: s.support_email || 'support@bizneshub.uz',
            notifyOnNewRegistration: s.notify_on_new_registration === 1,
            notifyOnPaymentFailed: s.notify_on_payment_failed === 1,
            notifyOnExpiringSub: s.notify_on_expiring_sub === 1,
            sessionTimeoutHours: s.session_timeout_hours,
            maxFailedLogins: s.max_failed_logins,
            requireStrongPassword: s.require_strong_password === 1,
          });
        }
      })
      .catch((err: any) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ settings: PlatformSettingsInfo }>('/api/admin/platform/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      if (res.settings) updatePlatformLocal(res.settings);
      setNotice('Platforma sozlamalari muvaffaqiyatli saqlandi.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <TableSkeleton rows={8} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Platforma Tizim Sozlamalari
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Brending, texnik xizmat rejimi, ro‘yxatdan o‘tish, obuna qoidalari, bildirishnomalar va xavfsizlik siyosati
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </div>
      )}

      <form onSubmit={handleSave} className="grid gap-6 lg:grid-cols-2">
        <Surface title="Brending va umumiy holat">
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Platforma nomi
              </label>
              <input
                required
                value={form.platformName}
                onChange={(e) => setForm({ ...form, platformName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Platforma logotipi URL (ixtiyoriy)
              </label>
              <input
                value={form.platformLogoUrl}
                onChange={(e) => setForm({ ...form, platformLogoUrl: e.target.value })}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Asosiy valyuta
                </label>
                <select
                  value={form.defaultCurrency}
                  onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value as 'UZS' | 'USD' })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="UZS">UZS (O‘zbek so‘mi)</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Standart til
                </label>
                <select
                  value={form.defaultLanguage}
                  onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value as 'uz' | 'ru' | 'en' })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="uz">O‘zbekcha</option>
                  <option value="ru">Русский</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <label className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                <span>Yangi bizneslar ro‘yxatdan o‘tishiga ruxsat</span>
                <input
                  type="checkbox"
                  checked={form.registrationEnabled}
                  onChange={(e) => setForm({ ...form, registrationEnabled: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs font-medium text-amber-700 dark:text-amber-400">
                <span>Texnik xizmat rejimi (Maintenance Mode)</span>
                <input
                  type="checkbox"
                  checked={form.maintenanceMode}
                  onChange={(e) => setForm({ ...form, maintenanceMode: e.target.checked })}
                />
              </label>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Texnik xizmat xabari
              </label>
              <input
                value={form.maintenanceMessage}
                onChange={(e) => setForm({ ...form, maintenanceMessage: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
        </Surface>

        <Surface title="Obuna va to‘lov qoidalari">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Sinov muddati (kun)
                </label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={form.defaultTrialDays}
                  onChange={(e) => setForm({ ...form, defaultTrialDays: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Imtiyozli muddat (kun)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={form.gracePeriodDays}
                  onChange={(e) => setForm({ ...form, gracePeriodDays: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <label className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300">
              <span>Muddati o‘tgan to‘lanmagan bizneslarni avtomatik bloklash</span>
              <input
                type="checkbox"
                checked={form.autoSuspendOverdue}
                onChange={(e) => setForm({ ...form, autoSuspendOverdue: e.target.checked })}
              />
            </label>
          </div>
        </Surface>

        <Surface title="Email bildirishnoma sozlamalari">
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Qo‘llab-quvvatlash / bildirishnoma emaili
              </label>
              <input
                type="email"
                required
                value={form.supportEmail}
                onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                <span>Yangi biznes ro‘yxatdan o‘tganda xabar berish</span>
                <input
                  type="checkbox"
                  checked={form.notifyOnNewRegistration}
                  onChange={(e) => setForm({ ...form, notifyOnNewRegistration: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                <span>To‘lov muvaffaqiyatsiz bo‘lganda ogohlantirish</span>
                <input
                  type="checkbox"
                  checked={form.notifyOnPaymentFailed}
                  onChange={(e) => setForm({ ...form, notifyOnPaymentFailed: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                <span>Obuna muddati tugashiga 7 kun qolganda xabar berish</span>
                <input
                  type="checkbox"
                  checked={form.notifyOnExpiringSub}
                  onChange={(e) => setForm({ ...form, notifyOnExpiringSub: e.target.checked })}
                />
              </label>
            </div>
          </div>
        </Surface>

        <Surface title="Xavfsizlik siyosati">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Admin sessiya muddati (soat)
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={form.sessionTimeoutHours}
                  onChange={(e) => setForm({ ...form, sessionTimeoutHours: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Maksimal xato parol urinishlari
                </label>
                <input
                  type="number"
                  min={3}
                  max={20}
                  value={form.maxFailedLogins}
                  onChange={(e) => setForm({ ...form, maxFailedLogins: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <label className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300">
              <span>Kuchli parol talabi (kamida 8 belgi, harf va raqam)</span>
              <input
                type="checkbox"
                checked={form.requireStrongPassword}
                onChange={(e) => setForm({ ...form, requireStrongPassword: e.target.checked })}
              />
            </label>
          </div>
        </Surface>

        <div className="flex justify-end lg:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B1120] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saqlanmoqda...' : 'Barcha sozlamalarni saqlash'}
          </button>
        </div>
      </form>
    </div>
  );
};
