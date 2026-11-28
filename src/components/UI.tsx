import React from 'react';
import { X } from 'lucide-react';

export const Surface: React.FC<{
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, right, children, className = '' }) => (
  <section
    className={`rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#0F172A] ${className}`}
  >
    {(title || right) && (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800/80">
        <div className="min-w-0">
          {title && <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>}
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
      </div>
    )}
    <div className="p-5">{children}</div>
  </section>
);

export const KpiCard: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'emerald' | 'amber' | 'rose' | 'indigo';
}> = ({ label, value, hint, tone = 'default' }) => {
  const valueColor =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'amber'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'rose'
      ? 'text-rose-700 dark:text-rose-400'
      : tone === 'indigo'
      ? 'text-indigo-700 dark:text-indigo-400'
      : 'text-slate-900 dark:text-white';

  return (
    <div className="rounded-xl border border-slate-200/90 bg-white px-4 py-4 dark:border-slate-800 dark:bg-[#0F172A]">
      <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-2 font-mono-num text-xl font-semibold tracking-tight ${valueColor}`}>{value}</p>
      {hint && <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
};

// Zero-pill status indicator: crisp unboxed text with static 6px dot
export const StatusIndicator: React.FC<{
  status: string;
  labels?: Record<string, string>;
}> = ({ status, labels }) => {
  const map: Record<string, { label: string; dot: string; text: string }> = {
    active: { label: 'Faol', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
    successful: { label: 'Muvaffaqiyatli', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
    success: { label: 'Muvaffaqiyatli', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
    connected: { label: 'Ulangan', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
    trial: { label: 'Sinov davri', dot: 'bg-indigo-500', text: 'text-indigo-700 dark:text-indigo-400' },
    pending_approval: { label: 'Tasdiqlash kutilmoqda', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
    pending: { label: 'Kutilmoqda', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
    expiring_soon: { label: 'Muddati yaqin', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
    warning: { label: 'Ogohlantirish', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
    suspended: { label: 'Bloklangan', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' },
    rejected: { label: 'Rad etilgan', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' },
    expired: { label: 'Muddati tugagan', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' },
    failed: { label: 'Muvaffaqiyatsiz', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' },
    locked: { label: 'Vaqtincha blok', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' },
    error: { label: 'Xatolik', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' },
    critical: { label: 'Kritik', dot: 'bg-rose-600', text: 'text-rose-700 dark:text-rose-400' },
    refunded: { label: 'Qaytarilgan', dot: 'bg-slate-400', text: 'text-slate-600 dark:text-slate-300' },
    cancelled: { label: 'Bekor qilingan', dot: 'bg-slate-400', text: 'text-slate-600 dark:text-slate-400' },
    disabled: { label: 'Faolsiz', dot: 'bg-slate-400', text: 'text-slate-500 dark:text-slate-400' },
    info: { label: 'Ma‘lumot', dot: 'bg-indigo-500', text: 'text-indigo-700 dark:text-indigo-400' },
    password_reset: { label: 'Parol tiklandi', dot: 'bg-indigo-500', text: 'text-indigo-700 dark:text-indigo-400' },
  };
  const cfg = map[status] || { label: status, dot: 'bg-slate-400', text: 'text-slate-600 dark:text-slate-300' };
  const label = labels?.[status] || cfg.label;

  return (
    <span className={`inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap ${cfg.text}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dot}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-xl', children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
      <div
        className={`max-h-[90vh] w-full ${maxWidth} overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#0F172A]`}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4 dark:border-slate-800 dark:bg-[#0F172A]">
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Yopish"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
};

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-2.5">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
    ))}
  </div>
);
