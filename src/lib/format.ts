export function formatUZS(amount: number | null | undefined): string {
  const num = Number(amount || 0);
  const rounded = Math.round(num);
  return `${rounded.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`;
}

export function formatNumber(n: number | null | undefined): string {
  return Number(n || 0).toLocaleString('uz-UZ').replace(/,/g, ' ');
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ACTION_LABELS_UZ: Record<string, string> = {
  'admin.initial_setup': 'Platforma egasi yaratildi',
  'admin.login': 'Admin tizimga kirdi',
  'admin.password_reset': 'Admin paroli tiklandi',
  'admin.profile_updated': 'Admin profili yangilandi',
  'admin.created': 'Yangi admin qo‘shildi',
  'admin.permissions_updated': 'Admin ruxsatlari tahrirlandi',
  'admin.deleted': 'Admin o‘chirildi',
  'business.created': 'Yangi biznes qo‘shildi',
  'business.owner_password_updated': 'Do‘kon egasi paroli yangilandi',
  'business.approved': 'Biznes tasdiqlandi',
  'business.rejected': 'Biznes arizasi rad etildi',
  'business.suspended': 'Biznes bloklandi',
  'business.activated': 'Biznes faollashtirildi',
  'business.deleted_permanently': 'Biznes butunlay o‘chirildi',
  'plan.created': 'Yangi tarif rejasi yaratildi',
  'plan.updated': 'Tarif rejasi yangilandi',
  'plan.deleted': 'Tarif rejasi o‘chirildi',
  'subscription.extended': 'Obuna muddati uzaytirildi',
  'subscription.cancelled': 'Obuna bekor qilindi',
  'subscription.limits_updated': 'Obuna limitlari o‘zgartirildi',
  'payment.verified': 'To‘lov tasdiqlandi',
  'payment.marked_failed': 'To‘lov rad etildi',
  'payment.refunded': 'To‘lov qaytarildi (Refund)',
  'platform.settings_updated': 'Platforma sozlamalari yangilandi',
};

export const ROLE_LABELS_UZ: Record<string, string> = {
  platform_owner: 'Platforma Egasi (Full)',
  billing_admin: 'Moliya & Obuna Admini',
  operations_admin: 'Operatsion Admin',
  support_admin: 'Texnik Kuzatuvchi',
};

export const PROVIDER_LABELS_UZ: Record<string, string> = {
  click: 'Click',
  payme: 'Payme',
  uzum: 'Uzum Bank',
  bank_transfer: 'Bank o‘tkazmasi',
  manual_admin: 'Admin tomonidan',
};
