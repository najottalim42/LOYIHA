import React, { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { ROLE_LABELS_UZ } from '../lib/format.ts';
import { type AdminUserSession, type PlatformSettingsInfo, useAdmin } from '../context/AdminContext.tsx';

type AuthView = 'login' | 'forgot' | 'reset' | 'setup';

export const AuthPage: React.FC = () => {
  const { setSessionPayload, theme, toggleTheme } = useAdmin();
  const [view, setView] = useState<AuthView>('login');
  const [platformName, setPlatformName] = useState('BiznesHub');
  const [platformLogoUrl, setPlatformLogoUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [email, setEmail] = useState('admin@bizneshub.uz');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+998 ');

  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [previewCode, setPreviewCode] = useState<string | null>(null);

  const [demoAccounts, setDemoAccounts] = useState<Array<{ email: string; full_name: string; admin_role: string }>>([]);

  useEffect(() => {
    apiFetch<{ needsSetup: boolean; platformName: string; platformLogoUrl: string }>('/api/admin/auth/status')
      .then((res) => {
        if (res.platformName) setPlatformName(res.platformName);
        if (res.platformLogoUrl) setPlatformLogoUrl(res.platformLogoUrl);
        if (res.needsSetup) {
          setView('setup');
          setEmail('');
        }
      })
      .catch(() => {});

    apiFetch<{ enabled: boolean; accounts: Array<{ email: string; full_name: string; admin_role: string }> }>(
      '/api/admin/auth/demo-accounts'
    )
      .then((res) => {
        if (res.enabled) setDemoAccounts(res.accounts);
      })
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminUserSession; platform: PlatformSettingsInfo }>(
        '/api/admin/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      setSessionPayload(res.token, res.admin, res.platform);
    } catch (err: any) {
      setError(err.message || 'Kirishda xatolik');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async (demoEmail: string) => {
    setError(null);
    setEmail(demoEmail);
    setPassword('BiznesAdmin2026!');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminUserSession; platform: PlatformSettingsInfo }>(
        '/api/admin/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email: demoEmail, password: 'BiznesAdmin2026!' }),
        }
      );
      setSessionPayload(res.token, res.admin, res.platform);
    } catch (err: any) {
      setError(err.message || 'Kirishda xatolik');
    } finally {
      setLoading(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminUserSession; platform: PlatformSettingsInfo }>(
        '/api/admin/auth/setup',
        {
          method: 'POST',
          body: JSON.stringify({ fullName, email, phone, password }),
        }
      );
      setSessionPayload(res.token, res.admin, res.platform);
    } catch (err: any) {
      setError(err.message || 'Dastlabki sozlashda xatolik');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setPreviewCode(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; previewResetCode?: string }>(
        '/api/admin/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email: resetEmail }),
        }
      );
      setNotice(res.message);
      if (res.previewResetCode) {
        setPreviewCode(res.previewResetCode);
        setResetCode(res.previewResetCode);
      }
      setView('reset');
    } catch (err: any) {
      setError(err.message || 'So‘rov yuborishda xatolik');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/admin/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail, code: resetCode, newPassword }),
      });
      setNotice(res.message);
      setEmail(resetEmail);
      setPassword('');
      setPreviewCode(null);
      setView('login');
    } catch (err: any) {
      setError(err.message || 'Parolni tiklashda xatolik');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          {platformLogoUrl ? (
            <img
              src={platformLogoUrl}
              alt={platformName}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-lg object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0B1120] text-white dark:bg-indigo-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
          )}
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            {platformName}
          </span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-300"
          aria-label="Mavzuni almashtirish"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      <main className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-10 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <p className="text-xs font-semibold tracking-wide text-indigo-600 dark:text-indigo-400">
            Super Admin Boshqaruv Markazi
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-4xl dark:text-white">
            {platformName} SaaS platformasining yagona nazorat konsoli.
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Ushbu panel faqat platforma egasi va vakolatli administratorlar uchun mo‘ljallangan. Barcha bizneslar,
            obuna tariflari, UZS moliyaviy oqimlar, administrator ruxsatlari va tizim xavfsizligini bir markazdan
            boshqaring.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-4 border-t border-slate-200 pt-6 dark:border-slate-800">
            <div>
              <p className="font-mono-num text-lg font-semibold text-slate-900 dark:text-white">UZS</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Obuna va billing hisobi</p>
            </div>
            <div>
              <p className="font-mono-num text-lg font-semibold text-slate-900 dark:text-white">RBAC</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Qat’iy server ruxsatlari</p>
            </div>
            <div>
              <p className="font-mono-num text-lg font-semibold text-slate-900 dark:text-white">Audit</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">To‘liq harakatlar tarixi</p>
            </div>
          </div>

          {demoAccounts.length > 0 && view === 'login' && (
            <div className="mt-8 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F172A]">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Tezkor kirish (Sinov administrator hisoblari)
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Turli admin rollari va ruxsat darajalarini tekshirish uchun hisobni tanlang:
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickDemo(acc.email)}
                    className="flex flex-col rounded-lg border border-slate-200 px-3 py-2 text-left transition-colors hover:border-indigo-500 hover:bg-indigo-50/40 dark:border-slate-800 dark:hover:bg-indigo-950/30"
                  >
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {acc.full_name}
                    </span>
                    <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {ROLE_LABELS_UZ[acc.admin_role] || acc.admin_role} · {acc.email}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-[#0F172A]">
            {error && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                {error}
              </div>
            )}
            {notice && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
                {notice}
              </div>
            )}

            {view === 'setup' && (
              <form onSubmit={handleSetup} className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Platforma egasi hisobini yaratish
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Birinchi marta ishga tushirish uchun asosiy Super Admin hisobini ro‘yxatdan o‘tkazing.
                  </p>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    To‘liq ism
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sardorbek Karimov"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@bizneshub.uz"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Telefon</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Kuchli parol (kamida 8 belgi, harf va raqam)
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-[#0B1120] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                >
                  {loading ? 'Saqlanmoqda...' : 'Platforma egasini yaratish va kirish'}
                </button>
              </form>
            )}

            {view === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Super Admin kirishi
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Xavfsiz boshqaruv markaziga kirish uchun administrator ma‘lumotlarini kiriting
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Administrator emaili
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@bizneshub.uz"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3.5 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Parol</label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setResetEmail(email);
                        setView('forgot');
                      }}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                    >
                      Parolni unutdingizmi?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3.5 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-[#0B1120] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                >
                  {loading ? 'Tekshirilmoqda...' : 'Boshqaruv markaziga kirish'}
                </button>
              </form>
            )}

            {view === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setView('login');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Kirish sahifasiga qaytish
                </button>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Parolni tiklash
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Administrator emailingizni kiriting — 15 daqiqalik bir martalik tiklash kodi yaratiladi.
                  </p>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="admin@bizneshub.uz"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-[#0B1120] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                >
                  {loading ? 'Yuborilmoqda...' : 'Tiklash kodini olish'}
                </button>
              </form>
            )}

            {view === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setView('login');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Kirish sahifasiga qaytish
                </button>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Yangi parol o‘rnatish
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Emailga yuborilgan 6 xonali kodni va yangi parolni kiriting.
                  </p>
                </div>

                {previewCode && (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-indigo-200">
                    Sinov muhiti tiklash kodi: <span className="font-mono-num font-bold">{previewCode}</span>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tasdiqlash kodi
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="123456"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3.5 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Yangi parol (kamida 8 belgi, harf va raqam)
                  </label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-[#0B1120] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                >
                  {loading ? 'Saqlanmoqda...' : 'Parolni yangilash'}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
