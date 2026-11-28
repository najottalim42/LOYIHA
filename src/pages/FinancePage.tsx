import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Download, RotateCcw, Search, X } from 'lucide-react';
import { apiFetch, downloadAuthorizedFile } from '../lib/api.ts';
import { formatDateTime, formatNumber, formatUZS, PROVIDER_LABELS_UZ } from '../lib/format.ts';
import { useAdmin } from '../context/AdminContext.tsx';
import { KpiCard, Modal, StatusIndicator, Surface, TableSkeleton } from '../components/UI.tsx';

type PayStatusFilter = 'all' | 'pending' | 'successful' | 'failed' | 'refunded';

export const FinancePage: React.FC = () => {
  const { hasPermission } = useAdmin();
  const canManage = hasPermission('finance:manage');

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<PayStatusFilter>('all');
  const [providerFilter, setProviderFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [refundTarget, setRefundTarget] = useState<any | null>(null);
  const [refundAmount, setRefundAmount] = useState<number>(0);
  const [refundReason, setRefundReason] = useState('Mijoz talabi bo‘yicha to‘lov qaytarildi');

  const loadFinance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (providerFilter !== 'all') params.set('provider', providerFilter);
      if (search.trim()) params.set('q', search.trim());
      const res = await apiFetch(`/api/admin/finance?${params.toString()}`);
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, providerFilter, search]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  const handleVerify = async (paymentId: number, action: 'verify' | 'fail') => {
    setBusyId(paymentId);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/payments/${paymentId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setNotice(action === 'verify' ? 'To‘lov tasdiqlandi va obuna faollashtirildi.' : 'To‘lov rad etilgan deb belgilandi.');
      await loadFinance();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const openRefund = (p: any) => {
    setRefundTarget(p);
    setRefundAmount(p.amount_uzs);
    setRefundReason('Takroriy to‘lov yoki xizmat bekor qilinishi');
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setBusyId(refundTarget.id);
    setError(null);
    try {
      await apiFetch(`/api/admin/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amountUzs: Number(refundAmount), reason: refundReason }),
      });
      setNotice(`#${refundTarget.id} to‘lov bo‘yicha ${formatUZS(refundAmount)} qaytarildi.`);
      setRefundTarget(null);
      await loadFinance();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = async () => {
    setError(null);
    try {
      await downloadAuthorizedFile(
        '/api/admin/finance/export',
        `bizneshub-moliya-${new Date().toISOString().slice(0, 10)}.csv`
      );
    } catch (err: any) {
      setError(err.message);
    }
  };

  const s = data?.summary || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Moliyaviy Nazorat (UZS)
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Barcha obuna to‘lovlari, oylik va yillik tushumlar, qaytarishlar (refund) va moliyaviy eksport
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Hisobotni eksport (CSV)
        </button>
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <KpiCard
          label="Jami tushum"
          value={formatUZS(s.totalRevenueUzs)}
          tone="emerald"
          hint={`${formatNumber(s.successfulCount)} ta muvaffaqiyatli`}
        />
        <KpiCard label="Oylik tushum" value={formatUZS(s.monthlyRevenueUzs)} tone="indigo" hint="Joriy oy" />
        <KpiCard label="Yillik tushum" value={formatUZS(s.yearlyRevenueUzs)} hint="Joriy yil" />
        <KpiCard
          label="Kutilayotgan to‘lovlar"
          value={formatUZS(s.pendingAmountUzs)}
          tone={s.pendingCount > 0 ? 'amber' : 'default'}
          hint={`${formatNumber(s.pendingCount)} ta so‘rov`}
        />
        <KpiCard
          label="Muvaffaqiyatsiz"
          value={formatUZS(s.failedAmountUzs)}
          tone={s.failedCount > 0 ? 'rose' : 'default'}
          hint={`${formatNumber(s.failedCount)} ta rad etilgan`}
        />
        <KpiCard
          label="Qaytarilgan (Refund)"
          value={formatUZS(s.refundedAmountUzs)}
          hint={`${formatNumber(s.refundedCount)} ta qaytarish`}
        />
      </div>

      {/* Revenue Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Surface title="Oylar kesimida tushum va qaytarishlar" className="lg:col-span-7">
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthlySeries || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.5} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : `${Math.round(v / 1000)}k`)}
                />
                <Tooltip formatter={(val: any) => formatUZS(Number(val))} contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                <Bar dataKey="revenue" name="Tushum" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="refunds" name="Qaytarilgan" fill="#F43F5E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface title="To‘lov usullari bo‘yicha ulush" className="lg:col-span-5">
          <div className="space-y-3 pt-2">
            {(data?.providerBreakdown || []).map((pb: any) => (
              <div
                key={pb.provider}
                className="flex items-center justify-between border-b border-slate-100 pb-2.5 text-xs last:border-0 dark:border-slate-800"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {PROVIDER_LABELS_UZ[pb.provider] || pb.provider}
                  </p>
                  <p className="text-[11px] text-slate-500">{pb.tx_count} ta tranzaksiya</p>
                </div>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                  {formatUZS(pb.total_uzs)}
                </span>
              </div>
            ))}
          </div>
        </Surface>
      </div>

      {/* Payments Ledger Table */}
      <Surface title="Barcha to‘lovlar reyestri">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { key: 'all', label: 'Barchasi' },
                { key: 'pending', label: 'Kutilmoqda' },
                { key: 'successful', label: 'Muvaffaqiyatli' },
                { key: 'failed', label: 'Muvaffaqiyatsiz' },
                { key: 'refunded', label: 'Qaytarilgan' },
              ] as Array<{ key: PayStatusFilter; label: string }>
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setStatusFilter(t.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === t.key
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="all">Barcha usullar</option>
              <option value="click">Click</option>
              <option value="payme">Payme</option>
              <option value="uzum">Uzum Bank</option>
              <option value="bank_transfer">Bank o‘tkazmasi</option>
              <option value="manual_admin">Admin tomonidan</option>
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Biznes yoki tranzaksiya ID..."
                className="w-60 rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-3 font-medium">Tranzaksiya / Sana</th>
                  <th className="pb-3 font-medium">Biznes / Egasi</th>
                  <th className="pb-3 font-medium">Tarif</th>
                  <th className="pb-3 font-medium">To‘lov usuli</th>
                  <th className="pb-3 font-medium">Holat</th>
                  <th className="pb-3 text-right font-medium">Summa (UZS)</th>
                  {canManage && <th className="pb-3 text-right font-medium">Amal</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.payments || []).map((p: any) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 pr-4">
                      <p className="font-mono-num font-semibold text-slate-900 dark:text-white">
                        {p.provider_tx_id || `#PAY-${p.id}`}
                      </p>
                      <p className="font-mono-num text-[11px] text-slate-400">{formatDateTime(p.created_at)}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{p.business_name}</p>
                      <p className="text-[11px] text-slate-500">{p.owner_name}</p>
                    </td>
                    <td className="py-3 pr-4 font-mono-num text-slate-700 dark:text-slate-300">{p.plan_code}</td>
                    <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">
                      {PROVIDER_LABELS_UZ[p.provider] || p.provider}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusIndicator status={p.status} />
                      {p.refund_reason && (
                        <p className="mt-0.5 max-w-[180px] truncate text-[11px] text-slate-400">{p.refund_reason}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                      {formatUZS(p.amount_uzs)}
                      {p.refunded_amount_uzs > 0 && (
                        <p className="text-[11px] font-normal text-rose-600">
                          -{formatUZS(p.refunded_amount_uzs)}
                        </p>
                      )}
                    </td>
                    {canManage && (
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {p.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => handleVerify(p.id, 'verify')}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-700 whitespace-nowrap"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Tasdiqlash
                              </button>
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => handleVerify(p.id, 'fail')}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300"
                                title="Rad etish"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          {p.status === 'successful' && (
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => openRefund(p)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Qaytarish
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Refund Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title="To‘lovni qaytarish (Refund)"
        subtitle={refundTarget?.business_name}
      >
        <form onSubmit={handleRefundSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Qaytariladigan summa (UZS, maks: {formatUZS(refundTarget?.amount_uzs)})
            </label>
            <input
              type="number"
              min={1}
              max={refundTarget?.amount_uzs || 100000000}
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Qaytarish sababi
            </label>
            <textarea
              required
              rows={3}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRefundTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={busyId !== null}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Qaytarishni tasdiqlash
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
