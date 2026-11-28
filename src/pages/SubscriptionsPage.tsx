import React, { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, Pencil, Plus, Search, SlidersHorizontal, Trash2, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDate, formatNumber, formatUZS } from '../lib/format.ts';
import { useAdmin } from '../context/AdminContext.tsx';
import { Modal, StatusIndicator, Surface, TableSkeleton } from '../components/UI.tsx';

type SubFilter = 'all' | 'active' | 'expiring' | 'expired' | 'cancelled';

export const SubscriptionsPage: React.FC = () => {
  const { hasPermission } = useAdmin();
  const canManage = hasPermission('subscriptions:manage');

  const [tab, setTab] = useState<'subscriptions' | 'plans'>('subscriptions');
  const [subFilter, setSubFilter] = useState<SubFilter>('all');
  const [search, setSearch] = useState('');
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modals
  const [extendTarget, setExtendTarget] = useState<any | null>(null);
  const [extendDays, setExtendDays] = useState(30);
  const [extendPlanId, setExtendPlanId] = useState<number>(0);
  const [extendRecordPay, setExtendRecordPay] = useState(true);

  const [limitsTarget, setLimitsTarget] = useState<any | null>(null);
  const [customPrice, setCustomPrice] = useState<string>('');
  const [customBranches, setCustomBranches] = useState<string>('');
  const [customEmployees, setCustomEmployees] = useState<string>('');
  const [customProducts, setCustomProducts] = useState<string>('');
  const [customPeriodEnd, setCustomPeriodEnd] = useState<string>('');

  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState('Biznes so‘rovi bilan obuna bekor qilindi.');
  const [cancelSuspendBiz, setCancelSuspendBiz] = useState(false);

  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<any | null>(null);
  const [planForm, setPlanForm] = useState({
    code: '',
    name: '',
    description: '',
    monthlyPriceUzs: 290000,
    annualPriceUzs: 2900000,
    durationDays: 30,
    maxBranches: 3,
    maxEmployees: 15,
    maxProducts: 5000,
    featuresText: 'Ko‘p filialli nazorat\nHisobotlar\nTezkor yordam',
    isActive: true,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (subFilter !== 'all') params.set('filter', subFilter);
      if (search.trim()) params.set('q', search.trim());
      const [subsRes, plansRes] = await Promise.all([
        apiFetch<{ subscriptions: any[] }>(`/api/admin/subscriptions?${params.toString()}`),
        apiFetch<{ plans: any[] }>('/api/admin/plans'),
      ]);
      setSubscriptions(subsRes.subscriptions || []);
      setPlans(plansRes.plans || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [subFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openExtend = (sub: any) => {
    setExtendTarget(sub);
    setExtendDays(sub.duration_days || 30);
    setExtendPlanId(sub.plan_id);
    setExtendRecordPay(true);
  };

  const handleExtendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTarget) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/subscriptions/${extendTarget.id}/extend`, {
        method: 'POST',
        body: JSON.stringify({
          extendDays: Number(extendDays),
          planId: extendPlanId || undefined,
          recordPayment: extendRecordPay,
        }),
      });
      setNotice(`"${extendTarget.business_name}" obunasi ${extendDays} kunga uzaytirildi.`);
      setExtendTarget(null);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openLimits = (sub: any) => {
    setLimitsTarget(sub);
    setCustomPrice(sub.custom_price_uzs != null ? String(sub.custom_price_uzs) : '');
    setCustomBranches(sub.custom_max_branches != null ? String(sub.custom_max_branches) : '');
    setCustomEmployees(sub.custom_max_employees != null ? String(sub.custom_max_employees) : '');
    setCustomProducts(sub.custom_max_products != null ? String(sub.custom_max_products) : '');
    setCustomPeriodEnd(formatDate(sub.current_period_end));
  };

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!limitsTarget) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/subscriptions/${limitsTarget.id}/limits`, {
        method: 'PATCH',
        body: JSON.stringify({
          customPriceUzs: customPrice.trim() ? Number(customPrice) : null,
          customMaxBranches: customBranches.trim() ? Number(customBranches) : null,
          customMaxEmployees: customEmployees.trim() ? Number(customEmployees) : null,
          customMaxProducts: customProducts.trim() ? Number(customProducts) : null,
          currentPeriodEnd: customPeriodEnd ? new Date(customPeriodEnd).toISOString() : undefined,
        }),
      });
      setNotice(`"${limitsTarget.business_name}" obuna limitlari va muddati yangilandi.`);
      setLimitsTarget(null);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCancelSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/subscriptions/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason, suspendBusiness: cancelSuspendBiz }),
      });
      setNotice(`"${cancelTarget.business_name}" obunasi bekor qilindi.`);
      setCancelTarget(null);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openCreatePlan = () => {
    setEditingPlan(null);
    setPlanForm({
      code: '',
      name: '',
      description: '',
      monthlyPriceUzs: 390000,
      annualPriceUzs: 3900000,
      durationDays: 30,
      maxBranches: 3,
      maxEmployees: 15,
      maxProducts: 5000,
      featuresText: '3 ta filial\n15 ta xodim\n5 000 ta mahsulot',
      isActive: true,
    });
    setPlanModalOpen(true);
  };

  const openEditPlan = (p: any) => {
    setEditingPlan(p);
    setPlanForm({
      code: p.code,
      name: p.name,
      description: p.description || '',
      monthlyPriceUzs: p.monthly_price_uzs,
      annualPriceUzs: p.annual_price_uzs,
      durationDays: p.duration_days,
      maxBranches: p.max_branches,
      maxEmployees: p.max_employees,
      maxProducts: p.max_products,
      featuresText: (p.features || []).join('\n'),
      isActive: p.is_active === 1,
    });
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const features = planForm.featuresText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editingPlan) {
        await apiFetch(`/api/admin/plans/${editingPlan.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: planForm.name,
            description: planForm.description,
            monthlyPriceUzs: Number(planForm.monthlyPriceUzs),
            annualPriceUzs: Number(planForm.annualPriceUzs),
            durationDays: Number(planForm.durationDays),
            maxBranches: Number(planForm.maxBranches),
            maxEmployees: Number(planForm.maxEmployees),
            maxProducts: Number(planForm.maxProducts),
            features,
            isActive: planForm.isActive,
          }),
        });
        setNotice(`"${planForm.name}" tarifi yangilandi.`);
      } else {
        await apiFetch('/api/admin/plans', {
          method: 'POST',
          body: JSON.stringify({
            code: planForm.code,
            name: planForm.name,
            description: planForm.description,
            monthlyPriceUzs: Number(planForm.monthlyPriceUzs),
            annualPriceUzs: Number(planForm.annualPriceUzs),
            durationDays: Number(planForm.durationDays),
            maxBranches: Number(planForm.maxBranches),
            maxEmployees: Number(planForm.maxEmployees),
            maxProducts: Number(planForm.maxProducts),
            features,
          }),
        });
        setNotice(`Yangi "${planForm.name}" tarifi yaratildi.`);
      }
      setPlanModalOpen(false);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeletePlan = async (p: any) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/plans/${p.id}`, { method: 'DELETE' });
      setNotice(`"${p.name}" tarifi o‘chirildi.`);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Obunalar va Tarif Rejalari
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Barcha obunalarni uzaytirish, bekor qilish, limitlarni sozlash va tarif rejalarini boshqarish
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('subscriptions')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'subscriptions'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Biznes obunalari
            </button>
            <button
              type="button"
              onClick={() => setTab('plans')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'plans'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Tarif rejalari ({plans.length})
            </button>
          </div>

          {canManage && tab === 'plans' && (
            <button
              type="button"
              onClick={openCreatePlan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Yangi tarif
            </button>
          )}
        </div>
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

      {tab === 'subscriptions' ? (
        <Surface>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { key: 'all', label: 'Barchasi' },
                  { key: 'active', label: 'Faol' },
                  { key: 'expiring', label: 'Muddati yaqin (<=7 kun)' },
                  { key: 'expired', label: 'Muddati tugagan' },
                  { key: 'cancelled', label: 'Bekor qilingan' },
                ] as Array<{ key: SubFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setSubFilter(f.key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    subFilter === f.key
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Biznes yoki tarif qidirish..."
                className="w-64 rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={6} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="pb-3 font-medium">Biznes</th>
                    <th className="pb-3 font-medium">Tarif</th>
                    <th className="pb-3 font-medium">Holat</th>
                    <th className="pb-3 font-medium">Limitlar (Filial/Xodim/Tovar)</th>
                    <th className="pb-3 font-medium">Tugash sanasi</th>
                    <th className="pb-3 text-right font-medium">Narxi (UZS)</th>
                    {canManage && <th className="pb-3 text-right font-medium">Boshqaruv</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {subscriptions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{s.business_name}</p>
                        <p className="text-[11px] text-slate-500">{s.owner_name}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{s.plan_name}</p>
                        <p className="text-[11px] text-slate-400">{s.billing_cycle}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <StatusIndicator status={s.status} />
                      </td>
                      <td className="py-3 pr-4 font-mono-num text-slate-600 dark:text-slate-300">
                        {formatNumber(s.effective_max_branches)} / {formatNumber(s.effective_max_employees)} /{' '}
                        {formatNumber(s.effective_max_products)}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-mono-num text-slate-900 dark:text-slate-100">
                          {formatDate(s.current_period_end)}
                        </p>
                        <p
                          className={`font-mono-num text-[11px] ${
                            s.days_remaining < 0
                              ? 'text-rose-600'
                              : s.days_remaining <= 7
                              ? 'text-amber-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {s.days_remaining < 0 ? `${Math.abs(s.days_remaining)} kun o‘tgan` : `${s.days_remaining} kun qoldi`}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatUZS(s.effective_price_uzs)}
                      </td>
                      {canManage && (
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openExtend(s)}
                              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
                            >
                              <CalendarPlus className="h-3.5 w-3.5" />
                              Uzaytirish
                            </button>
                            <button
                              type="button"
                              onClick={() => openLimits(s)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              Limitlar
                            </button>
                            {s.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(s)}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-950/30"
                                title="Bekor qilish"
                              >
                                <XCircle className="h-3.5 w-3.5" />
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
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {plans.map((p) => (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F172A]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono-num text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      {p.code}
                    </p>
                    <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900 dark:text-white">{p.name}</h3>
                  </div>
                  <StatusIndicator status={p.is_active === 1 ? 'active' : 'disabled'} />
                </div>
                {p.description && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{p.description}</p>}

                <div className="mt-4 border-y border-slate-100 py-3 dark:border-slate-800">
                  <p className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                    {formatUZS(p.monthly_price_uzs)}
                    <span className="text-xs font-normal text-slate-400"> / {p.duration_days} kun</span>
                  </p>
                  <p className="mt-1 font-mono-num text-xs text-slate-500">
                    Yillik: {formatUZS(p.annual_price_uzs)}
                  </p>
                </div>

                <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex justify-between">
                    <span>Filiallar limiti</span>
                    <span className="font-mono-num font-semibold">{formatNumber(p.max_branches)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Xodimlar limiti</span>
                    <span className="font-mono-num font-semibold">{formatNumber(p.max_employees)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Mahsulotlar limiti</span>
                    <span className="font-mono-num font-semibold">{formatNumber(p.max_products)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Ulangan bizneslar</span>
                    <span className="font-mono-num font-semibold">{p.subscribers_count} ta</span>
                  </div>
                </div>
              </div>

              {canManage && (
                <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => openEditPlan(p)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Tahrirlash
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePlan(p)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                    title="Tarifni o‘chirish"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Extend Subscription Modal */}
      <Modal
        open={Boolean(extendTarget)}
        onClose={() => setExtendTarget(null)}
        title="Obunani qo‘lda uzaytirish"
        subtitle={extendTarget?.business_name}
      >
        <form onSubmit={handleExtendSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tarif rejasi
              </label>
              <select
                value={extendPlanId}
                onChange={(e) => setExtendPlanId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatUZS(p.monthly_price_uzs)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Necha kunga uzaytirish
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                value={extendDays}
                onChange={(e) => setExtendDays(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={extendRecordPay}
              onChange={(e) => setExtendRecordPay(e.target.checked)}
              className="rounded border-slate-300"
            />
            Moliya jurnaliga tasdiqlangan admin to‘lovi sifatida qayd etish
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setExtendTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Uzaytirishni saqlash
            </button>
          </div>
        </form>
      </Modal>

      {/* Configure Limits Modal */}
      <Modal
        open={Boolean(limitsTarget)}
        onClose={() => setLimitsTarget(null)}
        title="Obuna limitlari va maxsus narx"
        subtitle={limitsTarget?.business_name}
      >
        <form onSubmit={handleSaveLimits} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Maxsus oylik narx (UZS, ixtiyoriy)
              </label>
              <input
                type="number"
                value={customPrice}
                onChange={(e) => setCustomPrice(e.target.value)}
                placeholder="Tarif standarti"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tugash sanasi
              </label>
              <input
                type="date"
                value={customPeriodEnd}
                onChange={(e) => setCustomPeriodEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Filiallar limiti
              </label>
              <input
                type="number"
                min={1}
                value={customBranches}
                onChange={(e) => setCustomBranches(e.target.value)}
                placeholder={String(limitsTarget?.max_branches || '')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Xodimlar limiti
              </label>
              <input
                type="number"
                min={1}
                value={customEmployees}
                onChange={(e) => setCustomEmployees(e.target.value)}
                placeholder={String(limitsTarget?.max_employees || '')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Mahsulotlar limiti
              </label>
              <input
                type="number"
                min={1}
                value={customProducts}
                onChange={(e) => setCustomProducts(e.target.value)}
                placeholder={String(limitsTarget?.max_products || '')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLimitsTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600"
            >
              Limitlarni saqlash
            </button>
          </div>
        </form>
      </Modal>

      {/* Cancel Subscription Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Obunani bekor qilish"
        subtitle={cancelTarget?.business_name}
      >
        <form onSubmit={handleCancelSub} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Sabab</label>
            <textarea
              required
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={cancelSuspendBiz}
              onChange={(e) => setCancelSuspendBiz(e.target.checked)}
            />
            Biznes kirishini ham darhol bloklash
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Yopish
            </button>
            <button
              type="submit"
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Obunani bekor qilish
            </button>
          </div>
        </form>
      </Modal>

      {/* Plan Create / Edit Modal */}
      <Modal
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={editingPlan ? `Tarifni tahrirlash: ${editingPlan.name}` : 'Yangi tarif rejasi yaratish'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tarif kodi
              </label>
              <input
                required
                disabled={Boolean(editingPlan)}
                value={planForm.code}
                onChange={(e) => setPlanForm({ ...planForm, code: e.target.value })}
                placeholder="GROWTH"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm uppercase disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tarif nomi
              </label>
              <input
                required
                value={planForm.name}
                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                placeholder="Growth"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Oylik narxi (UZS)
              </label>
              <input
                type="number"
                min={0}
                required
                value={planForm.monthlyPriceUzs}
                onChange={(e) => setPlanForm({ ...planForm, monthlyPriceUzs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Yillik narxi (UZS)
              </label>
              <input
                type="number"
                min={0}
                required
                value={planForm.annualPriceUzs}
                onChange={(e) => setPlanForm({ ...planForm, annualPriceUzs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Davomiyligi (kun)
              </label>
              <input
                type="number"
                min={1}
                required
                value={planForm.durationDays}
                onChange={(e) => setPlanForm({ ...planForm, durationDays: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Filiallar limiti
              </label>
              <input
                type="number"
                min={1}
                required
                value={planForm.maxBranches}
                onChange={(e) => setPlanForm({ ...planForm, maxBranches: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Xodimlar limiti
              </label>
              <input
                type="number"
                min={1}
                required
                value={planForm.maxEmployees}
                onChange={(e) => setPlanForm({ ...planForm, maxEmployees: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Mahsulotlar limiti
              </label>
              <input
                type="number"
                min={1}
                required
                value={planForm.maxProducts}
                onChange={(e) => setPlanForm({ ...planForm, maxProducts: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Tavsif</label>
            <input
              value={planForm.description}
              onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Imkoniyatlar (har bir qator alohida)
            </label>
            <textarea
              rows={3}
              value={planForm.featuresText}
              onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          {editingPlan && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={planForm.isActive}
                onChange={(e) => setPlanForm({ ...planForm, isActive: e.target.checked })}
              />
              Tarif faol (yangi ulanishlar uchun ochiq)
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPlanModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600"
            >
              Saqlash
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
