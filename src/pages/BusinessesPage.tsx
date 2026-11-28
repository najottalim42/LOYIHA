import React, { useCallback, useEffect, useState } from 'react';
import { Ban, Check, Eye, KeyRound, Play, Plus, Search, Store, Trash2, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  ACTION_LABELS_UZ,
  formatDate,
  formatDateTime,
  formatNumber,
  formatUZS,
  PROVIDER_LABELS_UZ,
} from '../lib/format.ts';
import { useAdmin } from '../context/AdminContext.tsx';
import { Modal, StatusIndicator, Surface, TableSkeleton } from '../components/UI.tsx';

type StatusFilter = 'all' | 'pending_approval' | 'active' | 'suspended' | 'rejected';

interface BusinessesPageProps {
  onOpenStore?: (businessId: number) => void;
}

export const BusinessesPage: React.FC<BusinessesPageProps> = ({ onOpenStore }) => {
  const { hasPermission } = useAdmin();
  const canManage = hasPermission('businesses:manage');
  const canDelete = hasPermission('businesses:delete');

  const [businesses, setBusinesses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [detailModal, setDetailModal] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [suspendTarget, setSuspendTarget] = useState<any | null>(null);
  const [suspendReason, setSuspendReason] = useState('Oylik obuna to‘lovi amalga oshirilmagani sababli to‘xtatildi.');
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('Ro‘yxatdan o‘tish ma‘lumotlari (STIR / telefon) tasdiqlanmadi.');
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const [plans, setPlans] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({
    name: '',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '+998 ',
    businessType: 'Chakana savdo',
    city: 'Toshkent',
    address: '',
    inn: '',
    planCode: 'BUSINESS',
    billingCycle: 'monthly' as 'monthly' | 'annual',
    initialStatus: 'active' as 'active' | 'pending_approval',
    branchesCount: 1,
    usersCount: 3,
    recordInitialPayment: false,
    paymentProvider: 'manual_admin' as 'click' | 'payme' | 'uzum' | 'bank_transfer' | 'manual_admin',
    ownerPassword: '',
    notes: '',
  });
  const [ownerPwTarget, setOwnerPwTarget] = useState<any | null>(null);
  const [ownerPwValue, setOwnerPwValue] = useState('');

  const loadBusinesses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (planFilter !== 'all') params.set('planCode', planFilter);
      if (search.trim()) params.set('q', search.trim());
      const [bizRes, plansRes] = await Promise.all([
        apiFetch<{ businesses: any[] }>(`/api/admin/businesses?${params.toString()}`),
        apiFetch<{ plans: any[] }>('/api/admin/plans'),
      ]);
      setBusinesses(bizRes.businesses || []);
      const fetchedPlans = plansRes.plans || [];
      setPlans(fetchedPlans);
      if (fetchedPlans.length > 0 && !fetchedPlans.some((p) => p.code === createForm.planCode)) {
        setCreateForm((prev) => ({ ...prev, planCode: fetchedPlans[0].code }));
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, planFilter, search]);

  useEffect(() => {
    loadBusinesses();
  }, [loadBusinesses]);

  const openDetails = async (id: number) => {
    setDetailLoading(true);
    setDetailModal({ loading: true });
    try {
      const res = await apiFetch(`/api/admin/businesses/${id}`);
      setDetailModal(res);
    } catch (err: any) {
      setError(err.message);
      setDetailModal(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleApprove = async (biz: any) => {
    setBusyId(biz.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/businesses/${biz.id}/approve`, { method: 'POST' });
      setNotice(`"${biz.name}" tasdiqlandi va faollashtirildi.`);
      await loadBusinesses();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleActivate = async (biz: any) => {
    setBusyId(biz.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/businesses/${biz.id}/activate`, {
        method: 'POST',
        body: JSON.stringify({ extendDays: 30 }),
      });
      setNotice(`"${biz.name}" qayta faollashtirildi (obuna +30 kun).`);
      await loadBusinesses();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    setError(null);
    try {
      await apiFetch(`/api/admin/businesses/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason }),
      });
      setNotice(`"${rejectTarget.name}" arizasi rad etildi.`);
      setRejectTarget(null);
      await loadBusinesses();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget) return;
    setBusyId(suspendTarget.id);
    setError(null);
    try {
      await apiFetch(`/api/admin/businesses/${suspendTarget.id}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ reason: suspendReason, markSubscriptionExpired: true }),
      });
      setNotice(`"${suspendTarget.name}" bloklandi.`);
      setSuspendTarget(null);
      await loadBusinesses();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setError(null);
    try {
      await apiFetch(`/api/admin/businesses/${deleteTarget.id}`, { method: 'DELETE' });
      setNotice(`"${deleteTarget.name}" tizimdan butunlay o‘chirildi.`);
      setDeleteTarget(null);
      if (detailModal?.business?.id === deleteTarget.id) setDetailModal(null);
      await loadBusinesses();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/admin/businesses', {
        method: 'POST',
        body: JSON.stringify({
          ...createForm,
          branchesCount: Number(createForm.branchesCount) || 1,
          usersCount: Number(createForm.usersCount) || 1,
          recordInitialPayment:
            createForm.initialStatus === 'active' ? createForm.recordInitialPayment : false,
        }),
      });
      const createdName = createForm.name;
      setCreateOpen(false);
      setCreateForm({
        name: '',
        ownerName: '',
        ownerEmail: '',
        ownerPhone: '+998 ',
        businessType: 'Chakana savdo',
        city: 'Toshkent',
        address: '',
        inn: '',
        planCode: plans[0]?.code || 'BUSINESS',
        billingCycle: 'monthly',
        initialStatus: 'active',
        branchesCount: 1,
        usersCount: 3,
        recordInitialPayment: false,
        paymentProvider: 'manual_admin',
        ownerPassword: '',
        notes: '',
      });
      setNotice(`"${createdName}" biznesi muvaffaqiyatli qo‘shildi.`);
      await loadBusinesses();
    } catch (err: any) {
      setCreateError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleSetOwnerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerPwTarget) return;
    setBusyId(ownerPwTarget.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/businesses/${ownerPwTarget.id}/owner-password`, {
        method: 'POST',
        body: JSON.stringify({ password: ownerPwValue }),
      });
      setNotice(`"${ownerPwTarget.name}" do‘kon egasi (${ownerPwTarget.owner_email}) uchun kirish paroli o‘rnatildi.`);
      setOwnerPwTarget(null);
      setOwnerPwValue('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const filterTabs: Array<{ key: StatusFilter; label: string }> = [
    { key: 'all', label: 'Barchasi' },
    { key: 'pending_approval', label: 'Kutilmoqda' },
    { key: 'active', label: 'Faol' },
    { key: 'suspended', label: 'Bloklangan' },
    { key: 'rejected', label: 'Rad etilgan' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Global Bizneslar Nazorati
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ro‘yxatdan o‘tgan barcha bizneslarni ko‘rish, yangi biznes qo‘shish, tasdiqlash, faollashtirish, bloklash va o‘chirish
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Biznes qo‘shish
          </button>
        )}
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

      <Surface>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {filterTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === tab.key
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="all">Barcha tariflar</option>
              {plans.length > 0 ? (
                plans.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))
              ) : (
                <>
                  <option value="STARTER">Starter</option>
                  <option value="BUSINESS">Business</option>
                  <option value="PRO">Pro</option>
                  <option value="ENTERPRISE">Enterprise</option>
                </>
              )}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Biznes, egasi, email, STIR..."
                className="w-64 rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={6} />
        ) : businesses.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Filtrlarga mos biznes topilmadi
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setPlanFilter('all');
                setSearch('');
              }}
              className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Filtrlarni tozalash
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-3 font-medium">Biznes & Egasi</th>
                  <th className="pb-3 font-medium">Soha / Shahar</th>
                  <th className="pb-3 font-medium">Holat</th>
                  <th className="pb-3 font-medium">Obuna</th>
                  <th className="pb-3 text-right font-medium">Oylik tarif</th>
                  <th className="pb-3 text-right font-medium">Jami to‘lov</th>
                  <th className="pb-3 text-right font-medium">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {businesses.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{b.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {b.owner_name} · {b.owner_email}
                      </p>
                      {b.blocked_reason && (b.status === 'suspended' || b.status === 'rejected') && (
                        <p className="mt-0.5 max-w-xs truncate text-[11px] text-rose-600 dark:text-rose-400">
                          {b.blocked_reason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">
                      <p>{b.business_type}</p>
                      <p className="text-[11px] text-slate-400">
                        {b.city} · {b.branches_count} filial · {b.users_count} foydalanuvchi
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <StatusIndicator status={b.status} />
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{b.plan_name || '—'}</p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <StatusIndicator status={b.subscription_status || 'trial'} />
                        <span className="font-mono-num text-[11px] text-slate-400">
                          {formatDate(b.current_period_end)}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-num font-medium text-slate-900 dark:text-slate-100">
                      {formatUZS(b.effective_monthly_uzs)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {formatUZS(b.total_paid_uzs)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onOpenStore && (
                          <button
                            type="button"
                            onClick={() => onOpenStore(b.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-950/30 dark:text-indigo-300 whitespace-nowrap"
                            title="Do‘konni ochish (Kassa, Mahsulotlar, Ombor)"
                          >
                            <Store className="h-3.5 w-3.5" />
                            Do‘kon
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDetails(b.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                          title="Batafsil"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Ko‘rish
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => {
                              setOwnerPwTarget(b);
                              setOwnerPwValue('');
                            }}
                            className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            title="Do‘kon egasi parolini o‘rnatish"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {canManage && b.status === 'pending_approval' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === b.id}
                              onClick={() => handleApprove(b)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-700 whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Tasdiqlash
                            </button>
                            <button
                              type="button"
                              disabled={busyId === b.id}
                              onClick={() => setRejectTarget(b)}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-950/30 whitespace-nowrap"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Rad etish
                            </button>
                          </>
                        )}

                        {canManage && b.status === 'active' && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => setSuspendTarget(b)}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-200 px-2.5 py-1.5 text-[11px] font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-950/30 whitespace-nowrap"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Bloklash
                          </button>
                        )}

                        {canManage && (b.status === 'suspended' || b.status === 'rejected') && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => handleActivate(b)}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
                          >
                            <Play className="h-3.5 w-3.5" />
                            Faollashtirish
                          </button>
                        )}

                        {canDelete && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => setDeleteTarget(b)}
                            className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
                            title="Butunlay o‘chirish"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Detailed Business Modal */}
      <Modal
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title={detailModal?.business?.name || 'Biznes ma‘lumotlari'}
        subtitle={
          detailModal?.business
            ? `${detailModal.business.owner_name} · ${detailModal.business.owner_email} · STIR: ${detailModal.business.inn || '—'}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {detailLoading || detailModal?.loading ? (
          <TableSkeleton rows={5} />
        ) : (
          detailModal?.business && (
            <div className="space-y-6">
              <div className="grid gap-4 border-b border-slate-100 pb-5 sm:grid-cols-4 dark:border-slate-800">
                <div>
                  <p className="text-[11px] text-slate-500">Biznes holati</p>
                  <div className="mt-1">
                    <StatusIndicator status={detailModal.business.status} />
                  </div>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Obuna va tarif</p>
                  <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                    {detailModal.business.plan_name} · {detailModal.business.billing_cycle}
                  </p>
                  <StatusIndicator status={detailModal.business.subscription_status} />
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Tugash sanasi</p>
                  <p className="mt-1 font-mono-num text-xs font-semibold text-slate-900 dark:text-white">
                    {formatDate(detailModal.business.current_period_end)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Filiallar / Xodimlar</p>
                  <p className="mt-1 font-mono-num text-xs font-semibold text-slate-900 dark:text-white">
                    {formatNumber(detailModal.business.branches_count)} / {formatNumber(detailModal.business.users_count)}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="mb-2.5 text-xs font-semibold text-slate-900 dark:text-white">To‘lovlar tarixi</h4>
                {detailModal.payments.length === 0 ? (
                  <p className="text-xs text-slate-500">To‘lovlar tarixi mavjud emas</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                          <th className="pb-2 font-medium">Tranzaksiya</th>
                          <th className="pb-2 font-medium">Usul</th>
                          <th className="pb-2 font-medium">Holat</th>
                          <th className="pb-2 text-right font-medium">Summa</th>
                          <th className="pb-2 text-right font-medium">Sana</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {detailModal.payments.map((p: any) => (
                          <tr key={p.id}>
                            <td className="py-2 font-mono-num text-slate-700 dark:text-slate-300">
                              {p.provider_tx_id || `#${p.id}`}
                            </td>
                            <td className="py-2">{PROVIDER_LABELS_UZ[p.provider] || p.provider}</td>
                            <td className="py-2">
                              <StatusIndicator status={p.status} />
                            </td>
                            <td className="py-2 text-right font-mono-num font-semibold">{formatUZS(p.amount_uzs)}</td>
                            <td className="py-2 text-right font-mono-num text-slate-500">{formatDate(p.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2.5 text-xs font-semibold text-slate-900 dark:text-white">Biznes tarixi (Audit)</h4>
                {detailModal.history.length === 0 ? (
                  <p className="text-xs text-slate-500">Harakatlar tarixi hali yozilmagan</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {detailModal.history.map((h: any) => (
                      <div key={h.id} className="flex items-center justify-between py-2 text-xs">
                        <div>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {ACTION_LABELS_UZ[h.action] || h.action}
                          </span>
                          <span className="ml-2 text-slate-500">{h.admin_email || 'Tizim'}</span>
                        </div>
                        <span className="font-mono-num text-[11px] text-slate-400">{formatDateTime(h.created_at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </Modal>

      {/* Suspend Modal */}
      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title="Biznesni bloklash"
        subtitle={suspendTarget?.name}
      >
        <form onSubmit={handleSuspend} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Bloklash sababi
            </label>
            <textarea
              required
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSuspendTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={busyId !== null}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Tasdiqlash va bloklash
            </button>
          </div>
        </form>
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Ro‘yxatdan o‘tishni rad etish"
        subtitle={rejectTarget?.name}
      >
        <form onSubmit={handleReject} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Rad etish sababi
            </label>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={busyId !== null}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Arizani rad etish
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Business Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yangi biznes qo‘shish"
        subtitle="Platformaga yangi biznes va boshlang‘ich obuna rejasini biriktirish"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateBusiness} className="space-y-4">
          {createError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
              {createError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Biznes nomi *
              </label>
              <input
                required
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                placeholder="Masalan: Registon Tekstil"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Biznes sohasi
              </label>
              <input
                required
                value={createForm.businessType}
                onChange={(e) => setCreateForm({ ...createForm, businessType: e.target.value })}
                placeholder="Kiyim-kechak, Elektronika..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Egasi F.I.Sh. *
              </label>
              <input
                required
                value={createForm.ownerName}
                onChange={(e) => setCreateForm({ ...createForm, ownerName: e.target.value })}
                placeholder="Akmaljon Karimov"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Egasi emaili *
              </label>
              <input
                required
                type="email"
                value={createForm.ownerEmail}
                onChange={(e) => setCreateForm({ ...createForm, ownerEmail: e.target.value })}
                placeholder="owner@biznes.uz"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Telefon raqami
              </label>
              <input
                value={createForm.ownerPhone}
                onChange={(e) => setCreateForm({ ...createForm, ownerPhone: e.target.value })}
                placeholder="+998 90 123 45 67"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Shahar
              </label>
              <input
                required
                value={createForm.city}
                onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })}
                placeholder="Toshkent"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                STIR (INN)
              </label>
              <input
                value={createForm.inn}
                onChange={(e) => setCreateForm({ ...createForm, inn: e.target.value })}
                placeholder="301234567"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Manzil
              </label>
              <input
                value={createForm.address}
                onChange={(e) => setCreateForm({ ...createForm, address: e.target.value })}
                placeholder="Chilonzor tumani, 9-kvartal"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Obuna tarifi
              </label>
              <select
                value={createForm.planCode}
                onChange={(e) => setCreateForm({ ...createForm, planCode: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              >
                {plans.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({formatUZS(p.monthly_price_uzs)}/oy)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Davriylik
                </label>
                <select
                  value={createForm.billingCycle}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, billingCycle: e.target.value as 'monthly' | 'annual' })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="monthly">Oylik</option>
                  <option value="annual">Yillik</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Boshlang‘ich holat
                </label>
                <select
                  value={createForm.initialStatus}
                  onChange={(e) =>
                    setCreateForm({
                      ...createForm,
                      initialStatus: e.target.value as 'active' | 'pending_approval',
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="active">Faol</option>
                  <option value="pending_approval">Tasdiq kutilmoqda</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Filiallar soni
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={createForm.branchesCount}
                  onChange={(e) => setCreateForm({ ...createForm, branchesCount: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Xodimlar soni
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={createForm.usersCount}
                  onChange={(e) => setCreateForm({ ...createForm, usersCount: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            {createForm.initialStatus === 'active' && (
              <div className="flex flex-col justify-end rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={createForm.recordInitialPayment}
                    onChange={(e) => setCreateForm({ ...createForm, recordInitialPayment: e.target.checked })}
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  Dastlabki to‘lovni qayd etish
                </label>
                {createForm.recordInitialPayment && (
                  <select
                    value={createForm.paymentProvider}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        paymentProvider: e.target.value as any,
                      })
                    }
                    className="mt-2 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="manual_admin">Admin tomonidan (Naqd/Kassa)</option>
                    <option value="bank_transfer">Bank o‘tkazmasi</option>
                    <option value="click">Click</option>
                    <option value="payme">Payme</option>
                    <option value="uzum">Uzum Bank</option>
                  </select>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Do‘kon egasi kirish paroli (ixtiyoriy, kamida 6 belgi)
            </label>
            <input
              type="password"
              value={createForm.ownerPassword}
              onChange={(e) => setCreateForm({ ...createForm, ownerPassword: e.target.value })}
              placeholder="Egasi Do‘kon kabinetiga kirishi uchun parol"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Izoh (ixtiyoriy)
            </label>
            <textarea
              rows={2}
              value={createForm.notes}
              onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
              placeholder="Shartnoma raqami yoki qo‘shimcha ma‘lumot..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {creating ? 'Saqlanmoqda...' : 'Biznesni qo‘shish'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Permanent Delete Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Biznesni butunlay o‘chirish"
        subtitle={deleteTarget?.name}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Diqqat! <strong className="text-slate-900 dark:text-white">{deleteTarget?.name}</strong> biznesi va unga
            tegishli barcha obuna hamda to‘lov yozuvlari ma‘lumotlar bazasidan qaytarilmas tarzda o‘chiriladi.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              onClick={handlePermanentDelete}
              disabled={busyId !== null}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Ha, butunlay o‘chirish
            </button>
          </div>
        </div>
      </Modal>
      {/* Set Store Owner Password Modal */}
      <Modal
        open={Boolean(ownerPwTarget)}
        onClose={() => setOwnerPwTarget(null)}
        title="Do‘kon egasi parolini o‘rnatish"
        subtitle={ownerPwTarget ? `${ownerPwTarget.name} · ${ownerPwTarget.owner_email}` : undefined}
      >
        <form onSubmit={handleSetOwnerPassword} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Yangi kirish paroli (kamida 6 belgi)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={ownerPwValue}
              onChange={(e) => setOwnerPwValue(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOwnerPwTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={busyId !== null}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Parolni saqlash
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
