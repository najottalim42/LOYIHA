import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Search, Trash2, UserPlus, Wallet } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatNumber, formatUZS } from '../../lib/format.ts';
import { useAdmin } from '../../context/AdminContext.tsx';
import { Modal, StatusIndicator, Surface, TableSkeleton } from '../../components/UI.tsx';

interface StoreCrmBranchesPageProps {
  mode: 'customers' | 'branches';
}

export const StoreCrmBranchesPage: React.FC<StoreCrmBranchesPageProps> = ({ mode }) => {
  const { selectedStoreId, storeOwner } = useAdmin();
  const [customers, setCustomers] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [limits, setLimits] = useState<any | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [custModal, setCustModal] = useState(false);
  const [custForm, setCustForm] = useState({ fullName: '', phone: '+998 ', notes: '' });
  const [debtTarget, setDebtTarget] = useState<any | null>(null);
  const [debtAmount, setDebtAmount] = useState(0);

  const [branchModal, setBranchModal] = useState(false);
  const [branchForm, setBranchForm] = useState({ name: '', code: '', address: '', phone: '+998 ' });
  const [empModal, setEmpModal] = useState(false);
  const [empForm, setEmpForm] = useState({
    fullName: '',
    phone: '+998 ',
    role: 'cashier' as 'manager' | 'cashier' | 'warehouse',
    branchId: '',
  });
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'customers') {
        const params = new URLSearchParams();
        if (search.trim()) params.set('q', search.trim());
        const res = await apiFetch<{ customers: any[] }>(`/api/store/customers?${params.toString()}`);
        setCustomers(res.customers || []);
      } else {
        const res = await apiFetch<{ branches: any[]; employees: any[]; limits: any }>('/api/store/branches-staff');
        setBranches(res.branches || []);
        setEmployees(res.employees || []);
        setLimits(res.limits || null);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [mode, search, selectedStoreId, storeOwner?.businessId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/store/customers', { method: 'POST', body: JSON.stringify(custForm) });
      setCustModal(false);
      setCustForm({ fullName: '', phone: '+998 ', notes: '' });
      setNotice('Yangi mijoz qo‘shildi.');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePayDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!debtTarget) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/store/customers/${debtTarget.id}/pay-debt`, {
        method: 'POST',
        body: JSON.stringify({ amountUzs: Number(debtAmount) }),
      });
      setDebtTarget(null);
      setNotice('Nasiya to‘lovi qabul qilindi.');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/store/branches', { method: 'POST', body: JSON.stringify(branchForm) });
      setBranchModal(false);
      setBranchForm({ name: '', code: '', address: '', phone: '+998 ' });
      setNotice('Yangi filial qo‘shildi.');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/store/employees', {
        method: 'POST',
        body: JSON.stringify({
          fullName: empForm.fullName,
          phone: empForm.phone,
          role: empForm.role,
          branchId: empForm.branchId ? Number(empForm.branchId) : null,
        }),
      });
      setEmpModal(false);
      setEmpForm({ fullName: '', phone: '+998 ', role: 'cashier', branchId: '' });
      setNotice('Yangi xodim qo‘shildi.');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteEmployee = async (emp: any) => {
    setError(null);
    try {
      await apiFetch(`/api/store/employees/${emp.id}`, { method: 'DELETE' });
      setNotice(`"${emp.full_name}" o‘chirildi.`);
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
            {mode === 'customers' ? 'Mijozlar va Nasiya nazorati' : 'Do‘kon Filiallari va Xodimlar'}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {mode === 'customers'
              ? 'Xaridorlar bazasi, xaridlar tarixi va nasiya qarzdorliklarni so‘ndirish'
              : 'Tarif limitlari doirasida savdo nuqtalari va kassirlarni boshqarish'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mode === 'customers' ? (
            <button
              type="button"
              onClick={() => setCustModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Mijoz qo‘shish
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setBranchModal(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-white"
              >
                <Building2 className="h-4 w-4" />
                Filial qo‘shish
              </button>
              <button
                type="button"
                onClick={() => setEmpModal(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <UserPlus className="h-4 w-4" />
                Xodim qo‘shish
              </button>
            </>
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

      {loading ? (
        <TableSkeleton rows={5} />
      ) : mode === 'customers' ? (
        <Surface>
          <div className="mb-4 relative max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mijoz ismi yoki telefoni..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          {customers.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">Mijozlar ro‘yxati bo‘sh</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="pb-3 font-medium">Mijoz</th>
                    <th className="pb-3 font-medium">Telefon</th>
                    <th className="pb-3 text-right font-medium">Tashriflar</th>
                    <th className="pb-3 text-right font-medium">Jami xarid</th>
                    <th className="pb-3 text-right font-medium">Nasiya qarz</th>
                    <th className="pb-3 text-right font-medium">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{c.full_name}</p>
                        {c.notes && <p className="text-[11px] text-slate-400">{c.notes}</p>}
                      </td>
                      <td className="py-3 pr-4 font-mono-num text-slate-600 dark:text-slate-300">{c.phone || '—'}</td>
                      <td className="py-3 pr-4 text-right font-mono-num">{formatNumber(c.visits_count)}</td>
                      <td className="py-3 pr-4 text-right font-mono-num font-medium">{formatUZS(c.total_spent_uzs)}</td>
                      <td className="py-3 pr-4 text-right font-mono-num font-semibold text-amber-600 dark:text-amber-400">
                        {formatUZS(c.debt_uzs)}
                      </td>
                      <td className="py-3 text-right">
                        {c.debt_uzs > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setDebtTarget(c);
                              setDebtAmount(c.debt_uzs);
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-700"
                          >
                            <Wallet className="h-3 w-3" />
                            Qarz to‘lash
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Qarzsiz</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <Surface
            className="lg:col-span-5"
            title={`Filiallar (${branches.length} / ${limits?.maxBranches ?? '∞'})`}
            subtitle="Savdo nuqtalari"
          >
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {branches.map((b) => (
                <div key={b.id} className="flex items-center justify-between py-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {b.name} <span className="font-mono-num text-[11px] text-slate-400">({b.code})</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {b.address || 'Manzil ko‘rsatilmagan'} · {b.phone || '—'}
                    </p>
                  </div>
                  <StatusIndicator status={b.status} />
                </div>
              ))}
            </div>
          </Surface>

          <Surface
            className="lg:col-span-7"
            title={`Xodimlar (${employees.length} / ${limits?.maxEmployees ?? '∞'})`}
            subtitle="Kassirlar, menejerlar va ombor xodimlari"
          >
            {employees.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">Hali xodimlar qo‘shilmagan</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {employees.map((e) => (
                  <div key={e.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{e.full_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {e.role === 'manager' ? 'Menejer' : e.role === 'warehouse' ? 'Omborchi' : 'Kassir'} ·{' '}
                        {e.branch_name || 'Barcha filiallar'} · {e.phone || '—'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteEmployee(e)}
                      className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Surface>
        </div>
      )}

      {/* Customer Modal */}
      <Modal open={custModal} onClose={() => setCustModal(false)} title="Yangi mijoz qo‘shish">
        <form onSubmit={handleAddCustomer} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">To‘liq ism *</label>
            <input
              required
              value={custForm.fullName}
              onChange={(e) => setCustForm({ ...custForm, fullName: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Telefon</label>
            <input
              value={custForm.phone}
              onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Izoh</label>
            <input
              value={custForm.notes}
              onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCustModal(false)} className="rounded-lg border px-4 py-2 text-xs">
              Bekor qilish
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">
              Qo‘shish
            </button>
          </div>
        </form>
      </Modal>

      {/* Pay Debt Modal */}
      <Modal
        open={Boolean(debtTarget)}
        onClose={() => setDebtTarget(null)}
        title="Nasiya qarzini to‘lash"
        subtitle={debtTarget?.full_name}
      >
        <form onSubmit={handlePayDebt} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">To‘lov summasi (UZS)</label>
            <input
              type="number"
              min={1}
              max={debtTarget?.debt_uzs || 1000000000}
              required
              value={debtAmount}
              onChange={(e) => setDebtAmount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDebtTarget(null)} className="rounded-lg border px-4 py-2 text-xs">
              Bekor qilish
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">
              Tasdiqlash
            </button>
          </div>
        </form>
      </Modal>

      {/* Branch Modal */}
      <Modal open={branchModal} onClose={() => setBranchModal(false)} title="Yangi filial qo‘shish">
        <form onSubmit={handleAddBranch} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Filial nomi *</label>
              <input
                required
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                placeholder="Chilonzor filiali"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Kodi *</label>
              <input
                required
                value={branchForm.code}
                onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
                placeholder="CHL-02"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Manzil</label>
            <input
              value={branchForm.address}
              onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Telefon</label>
            <input
              value={branchForm.phone}
              onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBranchModal(false)} className="rounded-lg border px-4 py-2 text-xs">
              Bekor qilish
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">
              Qo‘shish
            </button>
          </div>
        </form>
      </Modal>

      {/* Employee Modal */}
      <Modal open={empModal} onClose={() => setEmpModal(false)} title="Yangi xodim qo‘shish">
        <form onSubmit={handleAddEmployee} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">F.I.Sh. *</label>
            <input
              required
              value={empForm.fullName}
              onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Lavozim</label>
              <select
                value={empForm.role}
                onChange={(e) => setEmpForm({ ...empForm, role: e.target.value as any })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="cashier">Kassir</option>
                <option value="manager">Menejer</option>
                <option value="warehouse">Omborchi</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Filial</label>
              <select
                value={empForm.branchId}
                onChange={(e) => setEmpForm({ ...empForm, branchId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="">Asosiy / Barchasi</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Telefon</label>
            <input
              value={empForm.phone}
              onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEmpModal(false)} className="rounded-lg border px-4 py-2 text-xs">
              Bekor qilish
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">
              Qo‘shish
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
