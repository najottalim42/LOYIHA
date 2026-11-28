import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { ROLE_LABELS_UZ } from '../lib/format.ts';
import { type AdminUserSession, useAdmin } from '../context/AdminContext.tsx';
import { Surface } from '../components/UI.tsx';

export const ProfilePage: React.FC = () => {
  const { admin, updateAdminLocal } = useAdmin();
  const [fullName, setFullName] = useState(admin?.fullName || '');
  const [email, setEmail] = useState(admin?.email || '');
  const [phone, setPhone] = useState(admin?.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!admin) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; admin: AdminUserSession }>('/api/admin/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          email,
          phone,
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      updateAdminLocal(res.admin);
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Administrator profili muvaffaqiyatli yangilandi.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Administrator Profili
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Shaxsiy hisob ma‘lumotlari, roli va xavfsizlik parolini boshqarish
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

      <div className="grid gap-6 lg:grid-cols-12">
        <Surface title="Shaxsiy ma‘lumotlar va parol" className="lg:col-span-7">
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  To‘liq ism
                </label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Telefon</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="mb-3 text-xs font-semibold text-slate-900 dark:text-white">
                Parolni o‘zgartirish (ixtiyoriy)
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Joriy parol
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Yangi parol
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Kamida 8 belgi"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B1120] px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saqlanmoqda...' : 'O‘zgarishlarni saqlash'}
              </button>
            </div>
          </form>
        </Surface>

        <Surface title="Vakolat va ruxsatlar" className="lg:col-span-5">
          <div className="space-y-3 text-xs">
            <div className="flex justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <span className="text-slate-500">Rol</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {ROLE_LABELS_UZ[admin.adminRole] || admin.adminRole}
              </span>
            </div>
            <div>
              <p className="mb-2 text-slate-500">Faol ruxsatlar ({admin.permissions.length})</p>
              <ul className="space-y-1.5 font-mono-num text-[11px] text-slate-700 dark:text-slate-300">
                {admin.permissions.map((p) => (
                  <li key={p}>· {p}</li>
                ))}
              </ul>
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
};
