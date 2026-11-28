import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Boxes,
  Package,
  RefreshCw,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../../lib/api.ts';
import { formatDateTime, formatNumber, formatUZS } from '../../lib/format.ts';
import { useAdmin } from '../../context/AdminContext.tsx';
import { KpiCard, StatusIndicator, Surface, TableSkeleton } from '../../components/UI.tsx';
import type { AdminNavKey } from '../../components/AdminShell.tsx';

interface StoreDashboardPageProps {
  onNavigate: (page: AdminNavKey) => void;
}

export const StoreDashboardPage: React.FC<StoreDashboardPageProps> = ({ onNavigate }) => {
  const { selectedStoreId, storeOwner } = useAdmin();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/store/overview');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Do‘kon ma‘lumotlarini yuklashda xatolik');
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId, storeOwner?.businessId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <TableSkeleton rows={6} />
      </div>
    );
  }

  if (error) {
    return (
      <Surface>
        <div className="py-8 text-center">
          <p className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>
          <button
            type="button"
            onClick={loadOverview}
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Qayta urinish
          </button>
        </div>
      </Surface>
    );
  }

  if (!data) return null;

  const { business, limits, kpis, lowStockProducts, recentSales, dailyChart } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {business.name} — Do‘kon Paneli
            </h1>
            <StatusIndicator status={business.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {business.businessType} · {business.city} · Tarif: {limits.planName} ({limits.subscriptionStatus})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Yangilash
          </button>
          <button
            type="button"
            onClick={() => onNavigate('store_pos')}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            POS Kassani ochish
          </button>
        </div>
      </div>

      {/* Store KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Bugungi savdo"
          value={formatUZS(kpis.todayRevenueUzs)}
          hint={`${formatNumber(kpis.todaySalesCount)} ta chek urildi`}
          tone="indigo"
        />
        <KpiCard
          label="30 kunlik tushum"
          value={formatUZS(kpis.monthRevenueUzs)}
          hint={`Yalpi foyda: ${formatUZS(kpis.grossProfit30dUzs)}`}
          tone="emerald"
        />
        <KpiCard
          label="Ombor zaxirasi"
          value={`${formatNumber(kpis.totalProducts)} ta`}
          hint={`Qiymati: ${formatUZS(kpis.inventoryCostUzs)}`}
        />
        <KpiCard
          label="Mijozlar qarzi (Nasiya)"
          value={formatUZS(kpis.totalDebtUzs)}
          hint={`${formatNumber(kpis.totalCustomers)} ta mijoz · ${formatNumber(kpis.lowStockCount)} kam qoldiq`}
          tone={kpis.lowStockCount > 0 ? 'amber' : 'default'}
        />
      </div>

      {/* Plan Limits Bar */}
      <Surface title="Tarif limitlari va foydalanish" subtitle={`${limits.planName} rejasi bo‘yicha ruxsat etilgan sig‘im`}>
        <div className="grid gap-5 sm:grid-cols-3">
          {[
            { label: 'Filiallar', used: limits.usedBranches, max: limits.maxBranches },
            { label: 'Xodimlar', used: limits.usedEmployees, max: limits.maxEmployees },
            { label: 'Mahsulotlar', used: limits.usedProducts, max: limits.maxProducts },
          ].map((item) => {
            const pct = Math.min(100, Math.round((item.used / Math.max(1, item.max)) * 100));
            return (
              <div key={item.label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{item.label}</span>
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                    {formatNumber(item.used)} / {formatNumber(item.max)}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${pct >= 90 ? 'bg-amber-500' : 'bg-indigo-600'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Surface>

      {/* Chart + Low Stock */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Surface
          className="lg:col-span-7"
          title="So‘nggi 14 kunlik savdo dinamikasi"
          subtitle="Kunlik cheklar summasi (UZS)"
        >
          {dailyChart.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center text-center">
              <Banknote className="h-8 w-8 text-slate-300 dark:text-slate-600" />
              <p className="mt-2 text-xs text-slate-500">Hali sotuvlar qayd etilmagan</p>
              <button
                type="button"
                onClick={() => onNavigate('store_pos')}
                className="mt-3 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                Birinchi savdoni amalga oshirish →
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyChart}>
                  <defs>
                    <linearGradient id="storeRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4F46E5" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#4F46E5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" className="dark:stroke-slate-800" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(val: any) => [formatUZS(Number(val)), 'Savdo']}
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="#4F46E5" strokeWidth={2} fill="url(#storeRevGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Surface>

        <Surface
          className="lg:col-span-5"
          title="Kam qolgan mahsulotlar"
          subtitle="Minimal chegaradan tushib ketgan tovarlar"
          right={
            <button
              type="button"
              onClick={() => onNavigate('store_inventory')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
            >
              Omborga o‘tish <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          {lowStockProducts.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center text-center">
              <Boxes className="h-7 w-7 text-emerald-500" />
              <p className="mt-2 text-xs text-slate-500">Barcha mahsulotlar zaxirasi yetarli</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lowStockProducts.map((p: any) => (
                <div key={p.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="min-w-0 pr-3">
                    <p className="truncate font-medium text-slate-900 dark:text-white">{p.name}</p>
                    <p className="text-[11px] text-slate-500">{p.category}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="inline-flex items-center gap-1 font-mono-num font-semibold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="h-3 w-3" />
                      {p.stock_qty} {p.unit}
                    </span>
                    <p className="text-[10px] text-slate-400">Min: {p.min_stock_qty}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Quick Nav + Recent Sales */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Surface
          className="lg:col-span-8"
          title="So‘nggi sotuvlar"
          subtitle="Kassadan o‘tgan oxirgi 10 ta chek"
          right={
            <button
              type="button"
              onClick={() => onNavigate('store_pos')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
            >
              Barcha cheklar →
            </button>
          }
        >
          {recentSales.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Hali sotuvlar mavjud emas</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="pb-2.5 font-medium">Chek</th>
                    <th className="pb-2.5 font-medium">Mijoz / Filial</th>
                    <th className="pb-2.5 font-medium">Usul</th>
                    <th className="pb-2.5 text-right font-medium">Summa</th>
                    <th className="pb-2.5 text-right font-medium">Sana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentSales.map((s: any) => (
                    <tr key={s.id}>
                      <td className="py-2.5 font-mono-num font-semibold text-slate-900 dark:text-white">
                        {s.receipt_no}
                      </td>
                      <td className="py-2.5 text-slate-600 dark:text-slate-300">
                        {s.customer_name || 'Oddiy xaridor'} · {s.branch_name || 'Asosiy'}
                      </td>
                      <td className="py-2.5 capitalize text-slate-600 dark:text-slate-300">{s.payment_method}</td>
                      <td className="py-2.5 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatUZS(s.total_uzs)}
                      </td>
                      <td className="py-2.5 text-right font-mono-num text-slate-400">
                        {formatDateTime(s.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>

        <Surface className="lg:col-span-4" title="Tezkor bo‘limlar" subtitle="Do‘kon boshqaruvi amallari">
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('store_products')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800/50"
            >
              <span className="flex items-center gap-2">
                <Package className="h-4 w-4 text-indigo-600" />
                Mahsulotlar katalogi
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('store_customers')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800/50"
            >
              <span className="flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-600" />
                Mijozlar va nasiya daftar
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('store_branches')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800/50"
            >
              <span className="flex items-center gap-2">
                <Boxes className="h-4 w-4 text-indigo-600" />
                Filiallar va xodimlar
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        </Surface>
      </div>
    </div>
  );
};
