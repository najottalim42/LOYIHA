import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, History, Minus, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDateTime, formatUZS } from '../../lib/format.ts';
import { useAdmin } from '../../context/AdminContext.tsx';
import { Surface, TableSkeleton } from '../../components/UI.tsx';

interface CartItem {
  productId: number;
  name: string;
  unit: string;
  price: number;
  maxQty: number;
  quantity: number;
}

const PAY_METHOD_LABELS: Record<string, string> = {
  cash: 'Naqd',
  card: 'Plastik karta',
  click_payme: 'Click / Payme',
  debt: 'Nasiya (Qarzga)',
  mixed: 'Aralash to‘lov',
};

export const StorePosPage: React.FC = () => {
  const { selectedStoreId, storeOwner } = useAdmin();
  const [tab, setTab] = useState<'terminal' | 'history'>('terminal');
  const [products, setProducts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [discountUzs, setDiscountUzs] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'click_payme' | 'debt' | 'mixed'>('cash');
  const [paidUzs, setPaidUzs] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receiptBanner, setReceiptBanner] = useState<string | null>(null);

  const loadPosData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, custRes, brRes, salesRes] = await Promise.all([
        apiFetch<{ products: any[] }>('/api/store/products'),
        apiFetch<{ customers: any[] }>('/api/store/customers'),
        apiFetch<{ branches: any[] }>('/api/store/branches-staff'),
        apiFetch<{ sales: any[] }>('/api/store/sales'),
      ]);
      setProducts((prodRes.products || []).filter((p) => p.is_active === 1));
      setCustomers(custRes.customers || []);
      const brList = brRes.branches || [];
      setBranches(brList);
      if (brList.length > 0 && !branchId) {
        setBranchId(brList[0].id);
      }
      setSales(salesRes.sales || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId, storeOwner?.businessId]);

  useEffect(() => {
    setCart([]);
    loadPosData();
  }, [loadPosData]);

  const categories = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  const filteredProducts = products.filter((p) => {
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (p.name || '').toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q)
    );
  });

  const addToCart = (prod: any) => {
    if (prod.stock_qty <= 0) {
      setError(`"${prod.name}" omborda qolmagan.`);
      return;
    }
    setError(null);
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === prod.id);
      if (existing) {
        if (existing.quantity + 1 > prod.stock_qty) return prev;
        return prev.map((c) => (c.productId === prod.id ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          unit: prod.unit || 'dona',
          price: prod.sale_price_uzs,
          maxQty: prod.stock_qty,
          quantity: 1,
        },
      ];
    });
  };

  const updateCartQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.productId !== productId) return c;
          const next = c.quantity + delta;
          if (next <= 0) return null;
          if (next > c.maxQty) return c;
          return { ...c, quantity: next };
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const subtotal = cart.reduce((s, item) => s + item.price * item.quantity, 0);
  const effectiveDiscount = Math.min(subtotal, Math.max(0, Number(discountUzs) || 0));
  const total = Math.max(0, subtotal - effectiveDiscount);

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    setError(null);
    setReceiptBanner(null);
    try {
      const res = await apiFetch<{ receiptNo: string; totalUzs: number }>('/api/store/sales', {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          customerId,
          discountUzs: effectiveDiscount,
          paymentMethod,
          paidUzs:
            paymentMethod === 'mixed' && paidUzs !== ''
              ? Number(paidUzs)
              : paymentMethod === 'debt'
                ? 0
                : total,
          items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
        }),
      });
      setCart([]);
      setDiscountUzs(0);
      setPaidUzs('');
      setReceiptBanner(`Chek ${res.receiptNo} muvaffaqiyatli yopildi (${formatUZS(res.totalUzs)})`);
      await loadPosData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            POS Kassa va Sotuvlar
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tezkor kassa terminali, shtrix-kod qidiruvi, chegirma, nasiya va cheklar tarixi
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('terminal')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium ${
              tab === 'terminal'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            Kassa terminali
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium ${
              tab === 'history'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Cheklar tarixi ({sales.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}
      {receiptBanner && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {receiptBanner}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={6} />
      ) : tab === 'terminal' ? (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Catalog Grid */}
          <Surface className="lg:col-span-7">
            <div className="mb-4 flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Mahsulot nomi, SKU yoki shtrix-kod..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-indigo-600 dark:border-slate-700 dark:bg-slate-900"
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

            {filteredProducts.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                Mahsulotlar topilmadi. Avval «Mahsulotlar» bo‘limidan tovar qo‘shing.
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {filteredProducts.map((p) => {
                  const out = p.stock_qty <= 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={out}
                      onClick={() => addToCart(p)}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${
                        out
                          ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60 dark:border-slate-800 dark:bg-slate-900/40'
                          : 'border-slate-200 bg-white hover:border-indigo-500 hover:bg-indigo-50/30 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-indigo-500'
                      }`}
                    >
                      <div>
                        <p className="text-[11px] font-medium text-slate-400">{p.category}</p>
                        <p className="mt-1 line-clamp-2 text-xs font-semibold text-slate-900 dark:text-white">
                          {p.name}
                        </p>
                      </div>
                      <div className="mt-3 flex items-end justify-between gap-2">
                        <span className="font-mono-num text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {formatUZS(p.sale_price_uzs)}
                        </span>
                        <span
                          className={`font-mono-num text-[11px] ${
                            out ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {p.stock_qty} {p.unit}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Surface>

          {/* Checkout Cart */}
          <Surface className="lg:col-span-5" title={`Savat (${cart.length})`} subtitle="Chekni rasmiylashtirish">
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">Filial</label>
                  <select
                    value={branchId || ''}
                    onChange={(e) => setBranchId(Number(e.target.value) || null)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">Mijoz</label>
                  <select
                    value={customerId || ''}
                    onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : null)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="">Oddiy xaridor</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {cart.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
                  Savat bo‘sh. Chapdan mahsulotni bosing.
                </div>
              ) : (
                <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                  {cart.map((item) => (
                    <div key={item.productId} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-900 dark:text-white">{item.name}</p>
                        <p className="font-mono-num text-[11px] text-slate-500">
                          {formatUZS(item.price)} × {item.quantity}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.productId, -1)}
                          className="rounded border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center font-mono-num font-semibold">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.productId, 1)}
                          className="rounded border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.productId, -item.quantity)}
                          className="ml-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2.5 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
                <div className="flex items-center justify-between text-slate-500">
                  <span>Oraliq summa</span>
                  <span className="font-mono-num font-medium text-slate-900 dark:text-white">
                    {formatUZS(subtotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Chegirma (UZS)</span>
                  <input
                    type="number"
                    min={0}
                    max={subtotal}
                    value={discountUzs}
                    onChange={(e) => setDiscountUzs(Number(e.target.value))}
                    className="w-32 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-right font-mono-num text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">To‘lov usuli</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="cash">Naqd</option>
                      <option value="card">Plastik karta</option>
                      <option value="click_payme">Click / Payme</option>
                      <option value="debt">Nasiya (Qarzga)</option>
                      <option value="mixed">Aralash (Qisman)</option>
                    </select>
                  </div>
                  {paymentMethod === 'mixed' && (
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">To‘langan summa</label>
                      <input
                        type="number"
                        min={0}
                        max={total}
                        value={paidUzs}
                        onChange={(e) => setPaidUzs(e.target.value)}
                        placeholder={String(total)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono-num text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                  <span>Jami to‘lov</span>
                  <span className="font-mono-num text-base text-indigo-600 dark:text-indigo-400">
                    {formatUZS(total)}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={cart.length === 0 || submitting}
                  onClick={handleCheckout}
                  className="w-full rounded-lg bg-indigo-600 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submitting ? 'Saqlanmoqda...' : 'To‘lovni qabul qilish va chek yopish'}
                </button>
              </div>
            </div>
          </Surface>
        </div>
      ) : (
        <Surface title="Sotuv cheklari tarixi" subtitle="Oxirgi rasmiylashtirilgan barcha savdolar">
          {sales.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">Cheklar tarixi bo‘sh</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="pb-3 font-medium">Chek №</th>
                    <th className="pb-3 font-medium">Mahsulotlar</th>
                    <th className="pb-3 font-medium">Mijoz / Filial</th>
                    <th className="pb-3 font-medium">Usul</th>
                    <th className="pb-3 text-right font-medium">Jami</th>
                    <th className="pb-3 text-right font-medium">Qarz</th>
                    <th className="pb-3 text-right font-medium">Sana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sales.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 pr-4 font-mono-num font-semibold text-slate-900 dark:text-white">
                        {s.receipt_no}
                      </td>
                      <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">
                        {(s.items || []).map((it: any) => `${it.product_name} ×${it.quantity}`).join(', ') || '—'}
                      </td>
                      <td className="py-3 pr-4 text-slate-500">
                        {s.customer_name || 'Oddiy xaridor'} · {s.branch_name || 'Asosiy'}
                      </td>
                      <td className="py-3 pr-4">{PAY_METHOD_LABELS[s.payment_method] || s.payment_method}</td>
                      <td className="py-3 pr-4 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatUZS(s.total_uzs)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-num text-amber-600 dark:text-amber-400">
                        {s.debt_uzs > 0 ? formatUZS(s.debt_uzs) : '—'}
                      </td>
                      <td className="py-3 text-right font-mono-num text-slate-400">{formatDateTime(s.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}
    </div>
  );
};
