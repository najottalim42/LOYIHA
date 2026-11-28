import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { ACTION_LABELS_UZ, formatDateTime, formatNumber, formatUZS, PROVIDER_LABELS_UZ } from '../lib/format.ts';
import { KpiCard, StatusIndicator, Surface, TableSkeleton } from '../components/UI.tsx';
import type { AdminNavKey } from '../components/AdminShell.tsx';

const PLAN_COLORS = ['#0F172A', '#4F46E5', '#10B981', '#F59E0B', '#64748B'];

export const DashboardPage: React.FC<{ onNavigate: (page: AdminNavKey) => void }> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Ma‘lumotlarni yuklashda xatolik');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800" />
          ))}
        </div>
        <TableSkeleton rows={6} />
      </div>
    );
  }

  const k = data?.kpis || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Platforma Boshqaruv Paneli
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            BiznesHub SaaS ekotizimidagi barcha bizneslar, obunalar va UZS daromadlar bo‘yicha jonli ko‘rsatkichlar
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* 10 Requested KPI Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          label="Jami bizneslar"
          value={formatNumber(k.totalBusinesses)}
          hint={`${formatNumber(k.pendingApprovals)} ta tasdiqlash kutilmoqda`}
        />
        <KpiCard
          label="Faol bizneslar"
          value={formatNumber(k.activeBusinesses)}
          tone="emerald"
          hint="Platformadan faol foydalanmoqda"
        />
        <KpiCard
          label="Bloklangan bizneslar"
          value={formatNumber(k.suspendedBusinesses)}
          tone={k.suspendedBusinesses > 0 ? 'rose' : 'default'}
          hint="To‘lov yoki qoidabuzarlik sabab"
        />
        <KpiCard
          label="Faol obunalar"
          value={formatNumber(k.activeSubscriptions)}
          tone="indigo"
          hint={`${formatNumber(k.expiringSoonSubscriptions)} ta muddati yaqin`}
        />
        <KpiCard
          label="Muddati tugagan obunalar"
          value={formatNumber(k.expiredSubscriptions)}
          tone={k.expiredSubscriptions > 0 ? 'amber' : 'default'}
          hint="Uzaytirish talab etiladi"
        />
        <KpiCard
          label="Oylik takroriy daromad (MRR)"
          value={formatUZS(k.mrrUzs)}
          tone="indigo"
          hint="Faol obunalarning oylik qiymati"
        />
        <KpiCard
          label="Jami platforma daromadi"
          value={formatUZS(k.totalRevenueUzs)}
          tone="emerald"
          hint="Tasdiqlangan barcha tushumlar"
        />
        <KpiCard
          label="Kutilayotgan to‘lovlar"
          value={formatNumber(k.pendingPaymentsCount)}
          tone={k.pendingPaymentsCount > 0 ? 'amber' : 'default'}
          hint={formatUZS(k.pendingPaymentsAmountUzs)}
        />
        <KpiCard
          label="Yangi ro‘yxatdan o‘tishlar"
          value={formatNumber(k.newRegistrations30d)}
          hint="So‘nggi 30 kun ichida"
        />
        <KpiCard
          label="Bekor qilish darajasi"
          value={`${k.cancellationRatePercent ?? 0}%`}
          tone={k.cancellationRatePercent > 15 ? 'rose' : 'default'}
          hint="Obunani bekor qilganlar ulushi"
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Surface
          title="Daromad tahlili (UZS)"
          subtitle="So‘nggi 6 oydagi tasdiqlangan tushumlar va qaytarilgan (refund) summalar"
          className="lg:col-span-5"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.revenueChart || []} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#4F46E5" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.5} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : `${Math.round(v / 1000)}k`)}
                />
                <Tooltip
                  formatter={(value: any) => formatUZS(Number(value))}
                  contentStyle={{ borderRadius: 10, fontSize: 12, borderColor: '#E2E8F0' }}
                />
                <Area type="monotone" dataKey="revenue" name="Tushum" stroke="#4F46E5" strokeWidth={2} fill="url(#revGrad)" />
                <Area type="monotone" dataKey="refunds" name="Qaytarilgan" stroke="#F43F5E" strokeWidth={1.5} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface
          title="Oylik o‘sish dinamikasi"
          subtitle="Har oyda qo‘shilgan yangi bizneslar va jami o‘sish"
          className="lg:col-span-4"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.growthChart || []} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.5} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12, borderColor: '#E2E8F0' }} />
                <Bar dataKey="newBusinesses" name="Yangi bizneslar" fill="#0F172A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface
          title="Obuna tariflari statistikasi"
          subtitle="Tarif rejalar bo‘yicha bizneslar taqsimoti"
          className="lg:col-span-3"
        >
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data?.planDistribution || []}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={42}
                  outerRadius={66}
                  paddingAngle={2}
                >
                  {(data?.planDistribution || []).map((_: any, idx: number) => (
                    <Cell key={idx} fill={PLAN_COLORS[idx % PLAN_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5">
            {(data?.planDistribution || []).map((p: any, idx: number) => (
              <div key={p.code} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: PLAN_COLORS[idx % PLAN_COLORS.length] }}
                  />
                  {p.name}
                </span>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                  {p.count} ta
                </span>
              </div>
            ))}
          </div>
        </Surface>
      </div>

      {/* Bottom Operational Tables */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Surface
          title="So‘nggi ro‘yxatdan o‘tgan bizneslar"
          right={
            <button
              type="button"
              onClick={() => onNavigate('businesses')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 whitespace-nowrap"
            >
              Barchasini ko‘rish
            </button>
          }
          className="lg:col-span-6"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-2.5 font-medium">Biznes / Egasi</th>
                  <th className="pb-2.5 font-medium">Tarif</th>
                  <th className="pb-2.5 font-medium">Holat</th>
                  <th className="pb-2.5 text-right font-medium">Sana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.recentRegistrations || []).map((b: any) => (
                  <tr key={b.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{b.name}</p>
                      <p className="text-[11px] text-slate-500">{b.owner_name} · {b.city}</p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono-num text-slate-700 dark:text-slate-300">
                      {b.plan_name || '—'}
                    </td>
                    <td className="py-2.5 pr-3">
                      <StatusIndicator status={b.status} />
                    </td>
                    <td className="py-2.5 text-right font-mono-num text-[11px] text-slate-500">
                      {formatDateTime(b.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>

        <Surface
          title="So‘nggi to‘lov tranzaksiyalari"
          right={
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 whitespace-nowrap"
            >
              Moliya markazi
            </button>
          }
          className="lg:col-span-6"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-2.5 font-medium">Biznes</th>
                  <th className="pb-2.5 font-medium">Usul</th>
                  <th className="pb-2.5 font-medium">Holat</th>
                  <th className="pb-2.5 text-right font-medium">Summa (UZS)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.latestTransactions || []).map((p: any) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{p.business_name}</p>
                      <p className="font-mono-num text-[11px] text-slate-500">
                        {p.plan_code} · {p.provider_tx_id || `#${p.id}`}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                      {PROVIDER_LABELS_UZ[p.provider] || p.provider}
                    </td>
                    <td className="py-2.5 pr-3">
                      <StatusIndicator status={p.status} />
                    </td>
                    <td className="py-2.5 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                      {formatUZS(p.amount_uzs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      </div>

      <Surface
        title="So‘nggi tizim faoliyati"
        subtitle="Administratorlar tomonidan amalga oshirilgan oxirgi harakatlar"
        right={
          <button
            type="button"
            onClick={() => onNavigate('monitoring')}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 whitespace-nowrap"
          >
            Barcha jurnallar
          </button>
        }
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {(data?.recentActivities || []).map((act: any) => (
            <div key={act.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {ACTION_LABELS_UZ[act.action] || act.action}
                </span>
                <span className="mx-2 text-slate-400">·</span>
                <span className="text-slate-600 dark:text-slate-400">
                  {act.business_name ? `${act.business_name} · ` : ''}
                  {act.admin_email || 'Tizim'}
                </span>
              </div>
              <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                {formatDateTime(act.created_at)}
              </span>
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
};
