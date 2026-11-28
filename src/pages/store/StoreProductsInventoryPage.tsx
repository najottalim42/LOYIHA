import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDateTime, formatNumber, formatUZS } from '../../lib/format.ts';
import { useAdmin } from '../../context/AdminContext.tsx';
import { Modal, Surface, TableSkeleton } from '../../components/UI.tsx';

interface StoreProductsInventoryPageProps {
  defaultTab: 'products' | 'inventory';
}

export const StoreProductsInventoryPage: React.FC<StoreProductsInventoryPageProps> = ({ defaultTab }) => {
  const { selectedStoreId, storeOwner } = useAdmin();
  const [tab, setTab] = useState<'products' | 'inventory'>(defaultTab);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<any | null>(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    sku: '',
    barcode: '',
    category: 'Umumiy',
    unit: 'dona',
    costPriceUzs: 0,
    salePriceUzs: 0,
    stockQty: 0,
    minStockQty: 5,
  });

  const [adjustTarget, setAdjustTarget] = useState<any | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    movementType: 'in' as 'in' | 'out' | 'adjustment',
    quantity: 1,
    note: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (categoryFilter !== 'all') params.set('category', categoryFilter);
      const [prodRes, moveRes] = await Promise.all([
        apiFetch<{ products: any[]; categories: string[] }>(`/api/store/products?${params.toString()}`),
        apiFetch<{ movements: any[] }>('/api/store/inventory/movements'),
      ]);
      setProducts(prodRes.products || []);
      setCategories(prodRes.categories || []);
      setMovements(moveRes.movements || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, selectedStoreId, storeOwner?.businessId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateProduct = () => {
    setEditingProd(null);
    setProdForm({
      name: '',
      sku: '',
      barcode: '',
      category: 'Umumiy',
      unit: 'dona',
      costPriceUzs: 0,
      salePriceUzs: 0,
      stockQty: 0,
      minStockQty: 5,
    });
    setProdModalOpen(true);
  };

  const openEditProduct = (p: any) => {
    setEditingProd(p);
    setProdForm({
      name: p.name,
      sku: p.sku || '',
      barcode: p.barcode || '',
      category: p.category || 'Umumiy',
      unit: p.unit || 'dona',
      costPriceUzs: p.cost_price_uzs,
      salePriceUzs: p.sale_price_uzs,
      stockQty: p.stock_qty,
      minStockQty: p.min_stock_qty,
    });
    setProdModalOpen(true);
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (editingProd) {
        await apiFetch(`/api/store/products/${editingProd.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: prodForm.name,
            sku: prodForm.sku,
            barcode: prodForm.barcode,
            category: prodForm.category,
            unit: prodForm.unit,
            costPriceUzs: Number(prodForm.costPriceUzs) || 0,
            salePriceUzs: Number(prodForm.salePriceUzs) || 0,
            minStockQty: Number(prodForm.minStockQty) || 0,
            isActive: true,
          }),
        });
        setNotice(`"${prodForm.name}" yangilandi.`);
      } else {
        await apiFetch('/api/store/products', {
          method: 'POST',
          body: JSON.stringify({
            ...prodForm,
            costPriceUzs: Number(prodForm.costPriceUzs) || 0,
            salePriceUzs: Number(prodForm.salePriceUzs) || 0,
            stockQty: Number(prodForm.stockQty) || 0,
            minStockQty: Number(prodForm.minStockQty) || 0,
          }),
        });
        setNotice(`"${prodForm.name}" mahsuloti qo‘shildi.`);
      }
      setProdModalOpen(false);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (p: any) => {
    setError(null);
    try {
      await apiFetch(`/api/store/products/${p.id}`, { method: 'DELETE' });
      setNotice(`"${p.name}" o‘chirildi.`);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/store/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          productId: adjustTarget.id,
          movementType: adjustForm.movementType,
          quantity: Number(adjustForm.quantity),
          note: adjustForm.note,
        }),
      });
      setNotice(`"${adjustTarget.name}" ombor qoldig‘i yangilandi.`);
      setAdjustTarget(null);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {tab === 'products' ? 'Mahsulotlar katalogi' : 'Ombor nazorati va Kirim-Chiqim'}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tovarlar, narxlar (UZS), shtrix-kodlar va ombor qoldiqlarini boshqarish
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('products')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'products'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Mahsulotlar
            </button>
            <button
              type="button"
              onClick={() => setTab('inventory')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'inventory'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Ombor harakatlari
            </button>
          </div>

          <button
            type="button"
            onClick={openCreateProduct}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Mahsulot qo‘shish
          </button>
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

      {tab === 'products' ? (
        <Surface>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nom, SKU yoki shtrix-kod..."
                className="w-64 rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="all">Barcha toifalar</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <TableSkeleton rows={6} />
          ) : products.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Mahsulotlar ro‘yxati bo‘sh. «Mahsulot qo‘shish» tugmasini bosing.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="pb-3 font-medium">Mahsulot</th>
                    <th className="pb-3 font-medium">Toifa / SKU</th>
                    <th className="pb-3 text-right font-medium">Tannarx</th>
                    <th className="pb-3 text-right font-medium">Sotuv narxi</th>
                    <th className="pb-3 text-right font-medium">Qoldiq</th>
                    <th className="pb-3 text-right font-medium">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                        <p className="font-mono-num text-[11px] text-slate-400">{p.barcode || 'Shtrix-kodsiz'}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="text-slate-700 dark:text-slate-300">{p.category}</p>
                        <p className="font-mono-num text-[11px] text-slate-400">{p.sku || '—'}</p>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-num text-slate-500">
                        {formatUZS(p.cost_price_uzs)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatUZS(p.sale_price_uzs)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-num">
                        <span
                          className={
                            p.stock_qty <= p.min_stock_qty
                              ? 'font-semibold text-amber-600 dark:text-amber-400'
                              : 'text-slate-700 dark:text-slate-200'
                          }
                        >
                          {formatNumber(p.stock_qty)} {p.unit}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustTarget(p);
                              setAdjustForm({ movementType: 'in', quantity: 10, note: 'Omborga kirim' });
                            }}
                            className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-950/30"
                          >
                            Kirim/Chiqim
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                            title="Tahrirlash"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteProduct(p)}
                            className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                            title="O‘chirish"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      ) : (
        <Surface title="Ombor harakatlari tarixi" subtitle="Kirim, chiqim va kassa sotuvlari bo‘yicha jurnal">
          {loading ? (
            <TableSkeleton rows={6} />
          ) : movements.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">Harakatlar hali qayd etilmagan</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="pb-3 font-medium">Mahsulot</th>
                    <th className="pb-3 font-medium">Amal</th>
                    <th className="pb-3 text-right font-medium">Miqdor</th>
                    <th className="pb-3 font-medium">Izoh</th>
                    <th className="pb-3 font-medium">Xodim</th>
                    <th className="pb-3 text-right font-medium">Sana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">{m.product_name}</td>
                      <td className="py-2.5 pr-4">
                        <span className="inline-flex items-center gap-1">
                          {m.movement_type === 'in' ? (
                            <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <ArrowUpFromLine className="h-3.5 w-3.5 text-amber-600" />
                          )}
                          {m.movement_type === 'in'
                            ? 'Kirim'
                            : m.movement_type === 'sale'
                              ? 'Sotuv'
                              : m.movement_type === 'out'
                                ? 'Chiqim'
                                : 'Inventarizatsiya'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono-num font-semibold">
                        {m.quantity} {m.unit}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-500">{m.note || '—'}</td>
                      <td className="py-2.5 pr-4 text-slate-500">{m.actor_name}</td>
                      <td className="py-2.5 text-right font-mono-num text-slate-400">{formatDateTime(m.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {/* Product Modal */}
      <Modal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title={editingProd ? 'Mahsulotni tahrirlash' : 'Yangi mahsulot qo‘shish'}
      >
        <form onSubmit={saveProduct} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Mahsulot nomi *</label>
              <input
                required
                value={prodForm.name}
                onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Toifa (Kategoriya)</label>
              <input
                required
                value={prodForm.category}
                onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">O‘lchov birligi</label>
              <input
                required
                value={prodForm.unit}
                onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })}
                placeholder="dona / kg / litr"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">SKU</label>
              <input
                value={prodForm.sku}
                onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Shtrix-kod</label>
              <input
                value={prodForm.barcode}
                onChange={(e) => setProdForm({ ...prodForm, barcode: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Tannarx (UZS)</label>
              <input
                type="number"
                min={0}
                required
                value={prodForm.costPriceUzs}
                onChange={(e) => setProdForm({ ...prodForm, costPriceUzs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Sotuv narxi (UZS) *</label>
              <input
                type="number"
                min={0}
                required
                value={prodForm.salePriceUzs}
                onChange={(e) => setProdForm({ ...prodForm, salePriceUzs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            {!editingProd && (
              <div>
                <label className="mb-1 block text-xs font-medium">Boshlang‘ich qoldiq</label>
                <input
                  type="number"
                  min={0}
                  value={prodForm.stockQty}
                  onChange={(e) => setProdForm({ ...prodForm, stockQty: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium">Minimal qoldiq ogohlantirishi</label>
              <input
                type="number"
                min={0}
                value={prodForm.minStockQty}
                onChange={(e) => setProdForm({ ...prodForm, minStockQty: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setProdModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {saving ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Inventory Adjust Modal */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title="Ombor qoldig‘ini o‘zgartirish"
        subtitle={adjustTarget?.name}
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Amal turi</label>
              <select
                value={adjustForm.movementType}
                onChange={(e) => setAdjustForm({ ...adjustForm, movementType: e.target.value as any })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="in">Kirim (+)</option>
                <option value="out">Chiqim (-)</option>
                <option value="adjustment">Aniq qoldiqqa o‘rnatish</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Miqdor</label>
              <input
                type="number"
                min={0.01}
                step="any"
                required
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm({ ...adjustForm, quantity: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Izoh</label>
            <input
              value={adjustForm.note}
              onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })}
              placeholder="Masalan: Yangi partiya keldi"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdjustTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Tasdiqlash
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
