import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DB } from './db.ts';

export type AdminRole = 'platform_owner' | 'billing_admin' | 'operations_admin' | 'support_admin';

export const ADMIN_PERMISSIONS = [
  { code: 'dashboard:view', label: 'Asosiy analitikani ko‘rish' },
  { code: 'businesses:manage', label: 'Bizneslarni boshqarish (tasdiqlash, bloklash, faollashtirish)' },
  { code: 'businesses:delete', label: 'Bizneslarni butunlay o‘chirish' },
  { code: 'subscriptions:manage', label: 'Obunalar va tarif rejalarini boshqarish' },
  { code: 'finance:view', label: 'Moliyaviy tushumlar va hisobotlarni ko‘rish' },
  { code: 'finance:manage', label: 'To‘lovlarni tasdiqlash va qaytarish (refund)' },
  { code: 'platform:settings', label: 'Platforma sozlamalarini o‘zgartirish' },
  { code: 'admins:manage', label: 'Super Admin hisoblari va ruxsatlarini boshqarish' },
  { code: 'monitoring:view', label: 'Tizim monitoringi, xatolik va xavfsizlik jurnallari' },
] as const;

export type AdminPermissionCode = (typeof ADMIN_PERMISSIONS)[number]['code'];

export const ROLE_DEFAULT_PERMISSIONS: Record<AdminRole, AdminPermissionCode[]> = {
  platform_owner: ADMIN_PERMISSIONS.map((p) => p.code),
  billing_admin: ['dashboard:view', 'subscriptions:manage', 'finance:view', 'finance:manage'],
  operations_admin: ['dashboard:view', 'businesses:manage', 'subscriptions:manage', 'monitoring:view'],
  support_admin: ['dashboard:view', 'finance:view', 'monitoring:view'],
};

export interface AdminAuthContext {
  adminId: number;
  email: string;
  fullName: string;
  phone: string | null;
  adminRole: AdminRole;
  permissions: string[];
}

export interface StoreAuthContext {
  mode: 'owner' | 'super_admin';
  businessId: number;
  businessName: string;
  actorName: string;
  actorEmail: string;
  businessStatus: string;
  subscriptionStatus: string;
}

export interface AuthedAdminRequest extends Request {
  adminAuth?: AdminAuthContext;
  storeAuth?: StoreAuthContext;
  db: DB;
}

let runtimeSessionSecret: string | null = null;
function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0) {
    return process.env.SESSION_SECRET;
  }
  if (!runtimeSessionSecret) {
    runtimeSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeSessionSecret;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const bufA = Buffer.from(hash, 'hex');
  const bufB = Buffer.from(expectedHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashToken(rawToken: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
}

export function createAdminSession(
  db: DB,
  adminId: number,
  ipAddress?: string,
  userAgent?: string,
  timeoutHours = 24
): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + timeoutHours * 3600 * 1000).toISOString();
  db.prepare(
    `INSERT INTO admin_sessions (token_hash, admin_id, ip_address, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(tokenHash, adminId, ipAddress ?? null, userAgent ?? null, expiresAt);
  return rawToken;
}

export function parseAdminPermissions(role: AdminRole, rawJson: string | null | undefined): string[] {
  if (role === 'platform_owner') {
    return ADMIN_PERMISSIONS.map((p) => p.code);
  }
  try {
    const parsed = JSON.parse(rawJson || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      return Array.from(new Set(parsed.filter((x) => typeof x === 'string')));
    }
  } catch {
    // ignore malformed json
  }
  return ROLE_DEFAULT_PERMISSIONS[role] || ['dashboard:view'];
}

export function resolveAdminAuth(db: DB, rawToken: string): AdminAuthContext | null {
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.expires_at, a.id, a.email, a.full_name, a.phone, a.admin_role, a.permissions_json, a.status
       FROM admin_sessions s
       JOIN admin_users a ON a.id = s.admin_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        expires_at: string;
        id: number;
        email: string;
        full_name: string;
        phone: string | null;
        admin_role: AdminRole;
        permissions_json: string;
        status: string;
      }
    | undefined;

  if (!row || row.status !== 'active') return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }

  return {
    adminId: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    adminRole: row.admin_role,
    permissions: parseAdminPermissions(row.admin_role, row.permissions_json),
  };
}

export function attachDb(db: DB) {
  return (req: Request, _res: Response, next: NextFunction) => {
    (req as AuthedAdminRequest).db = db;
    next();
  };
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const authedReq = req as AuthedAdminRequest;
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi' });
  }
  const rawToken = header.slice('Bearer '.length).trim();
  if (!rawToken) {
    return res.status(401).json({ error: 'Token bo‘sh' });
  }
  const admin = resolveAdminAuth(authedReq.db, rawToken);
  if (!admin) {
    return res.status(401).json({ error: 'Sessiya muddati tugagan yoki yaroqsiz' });
  }
  authedReq.adminAuth = admin;
  next();
}

export function requireAdminPermission(permission: AdminPermissionCode) {
  return (req: Request, res: Response, next: NextFunction) => {
    const auth = (req as AuthedAdminRequest).adminAuth;
    if (!auth) return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi' });
    if (auth.adminRole === 'platform_owner' || auth.permissions.includes(permission)) {
      return next();
    }
    writeSystemLog((req as AuthedAdminRequest).db, {
      category: 'security',
      severity: 'warning',
      title: 'Ruxsatsiz urinish bloklandi',
      message: `${auth.email} hisobi "${permission}" ruxsatisiz amal bajarishga urindi.`,
      actorAdminId: auth.adminId,
      ipAddress: getClientIp(req),
    });
    return res.status(403).json({ error: `Sizda ushbu amal uchun ruxsat yo‘q (${permission})` });
  };
}

export function createStoreSession(
  db: DB,
  businessId: number,
  actorName: string,
  actorEmail: string,
  ipAddress?: string,
  userAgent?: string,
  timeoutHours = 24
): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + timeoutHours * 3600 * 1000).toISOString();
  db.prepare(
    `INSERT INTO store_sessions (token_hash, business_id, actor_name, actor_email, ip_address, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(tokenHash, businessId, actorName, actorEmail, ipAddress ?? null, userAgent ?? null, expiresAt);
  return rawToken;
}

export function resolveStoreAuth(db: DB, rawToken: string): (StoreAuthContext & { blockedReason?: string | null }) | null {
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.expires_at, s.business_id, s.actor_name, s.actor_email,
              b.name AS business_name, b.status AS biz_status, b.blocked_reason,
              COALESCE(bs.status, 'trial') AS sub_status
       FROM store_sessions s
       JOIN businesses b ON b.id = s.business_id
       LEFT JOIN business_subscriptions bs ON bs.business_id = b.id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        expires_at: string;
        business_id: number;
        actor_name: string;
        actor_email: string;
        business_name: string;
        biz_status: string;
        blocked_reason: string | null;
        sub_status: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM store_sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }

  return {
    mode: 'owner',
    businessId: row.business_id,
    businessName: row.business_name,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    businessStatus: row.biz_status,
    subscriptionStatus: row.sub_status,
    blockedReason: row.blocked_reason,
  };
}

export function requireStoreScope(req: Request, res: Response, next: NextFunction) {
  const authedReq = req as AuthedAdminRequest;
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi' });
  }
  const rawToken = header.slice('Bearer '.length).trim();
  if (!rawToken) {
    return res.status(401).json({ error: 'Token bo‘sh' });
  }

  // 1) Check Store Owner session first (strict tenant isolation: ignores any client businessId)
  const storeSession = resolveStoreAuth(authedReq.db, rawToken);
  if (storeSession) {
    if (storeSession.businessStatus === 'suspended' || storeSession.businessStatus === 'rejected') {
      return res.status(403).json({
        error: storeSession.blockedReason || 'Biznes hisobi bloklangan. Administrator bilan bog‘laning.',
        code: 'BUSINESS_SUSPENDED',
      });
    }
    if (storeSession.businessStatus === 'pending_approval') {
      return res.status(403).json({
        error: 'Biznes arizangiz hali Super Admin tomonidan tasdiqlanmagan.',
        code: 'BUSINESS_PENDING',
      });
    }
    if (storeSession.subscriptionStatus === 'expired' || storeSession.subscriptionStatus === 'cancelled') {
      return res.status(403).json({
        error: 'Obuna muddati tugagan. Faoliyatni davom ettirish uchun to‘lovni amalga oshiring.',
        code: 'SUBSCRIPTION_EXPIRED',
      });
    }
    authedReq.storeAuth = {
      mode: 'owner',
      businessId: storeSession.businessId,
      businessName: storeSession.businessName,
      actorName: storeSession.actorName,
      actorEmail: storeSession.actorEmail,
      businessStatus: storeSession.businessStatus,
      subscriptionStatus: storeSession.subscriptionStatus,
    };
    return next();
  }

  // 2) Fallback: Super Admin inspecting/managing a selected businessId
  const admin = resolveAdminAuth(authedReq.db, rawToken);
  if (!admin) {
    return res.status(401).json({ error: 'Sessiya muddati tugagan yoki yaroqsiz' });
  }
  if (
    admin.adminRole !== 'platform_owner' &&
    !admin.permissions.includes('dashboard:view') &&
    !admin.permissions.includes('businesses:manage')
  ) {
    return res.status(403).json({ error: 'Do‘kon bo‘limiga kirish uchun ruxsat yo‘q' });
  }

  const rawBizId = req.query.businessId || req.headers['x-business-id'];
  const bizId = Number(rawBizId);
  if (!Number.isInteger(bizId) || bizId <= 0) {
    return res.status(400).json({ error: 'Do‘konni tanlang (businessId)' });
  }

  const biz = authedReq.db
    .prepare(
      `SELECT b.id, b.name, b.status, COALESCE(bs.status, 'trial') AS sub_status
       FROM businesses b
       LEFT JOIN business_subscriptions bs ON bs.business_id = b.id
       WHERE b.id = ?`
    )
    .get(bizId) as { id: number; name: string; status: string; sub_status: string } | undefined;
  if (!biz) {
    return res.status(404).json({ error: 'Tanlangan biznes topilmadi' });
  }

  authedReq.adminAuth = admin;
  authedReq.storeAuth = {
    mode: 'super_admin',
    businessId: biz.id,
    businessName: biz.name,
    actorName: `${admin.fullName} (Super Admin)`,
    actorEmail: admin.email,
    businessStatus: biz.status,
    subscriptionStatus: biz.sub_status,
  };
  return next();
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

export function writeAdminAuditLog(
  db: DB,
  params: {
    adminId: number | null;
    adminEmail?: string | null;
    action: string;
    entityType: string;
    entityId?: string | number | null;
    businessId?: number | null;
    details?: Record<string, unknown>;
    ipAddress?: string | null;
  }
): void {
  db.prepare(
    `INSERT INTO admin_audit_logs (admin_id, admin_email, action, entity_type, entity_id, business_id, details_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.adminId,
    params.adminEmail ?? null,
    params.action,
    params.entityType,
    params.entityId != null ? String(params.entityId) : null,
    params.businessId ?? null,
    JSON.stringify(params.details ?? {}),
    params.ipAddress ?? null
  );
}

export function writeSystemLog(
  db: DB,
  params: {
    category: 'system' | 'security' | 'error' | 'billing';
    severity: 'info' | 'warning' | 'error' | 'critical';
    title: string;
    message: string;
    actorAdminId?: number | null;
    businessId?: number | null;
    ipAddress?: string | null;
    metadata?: Record<string, unknown>;
  }
): void {
  db.prepare(
    `INSERT INTO system_logs (category, severity, title, message, actor_admin_id, business_id, ip_address, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.category,
    params.severity,
    params.title,
    params.message,
    params.actorAdminId ?? null,
    params.businessId ?? null,
    params.ipAddress ?? null,
    JSON.stringify(params.metadata ?? {})
  );
}

export function syncSubscriptionStatuses(db: DB): { expiredCount: number; suspendedCount: number } {
  const settings = db.prepare(`SELECT auto_suspend_overdue, grace_period_days FROM platform_settings WHERE id = 1`).get() as
    | { auto_suspend_overdue: number; grace_period_days: number }
    | undefined;

  const autoSuspend = settings?.auto_suspend_overdue === 1;
  const nowMs = Date.now();
  const soonThresholdMs = nowMs + 7 * 86400000;

  const subs = db
    .prepare(
      `SELECT bs.id, bs.business_id, bs.status, bs.trial_ends_at, bs.current_period_end, b.name AS business_name, b.status AS biz_status
       FROM business_subscriptions bs
       JOIN businesses b ON b.id = bs.business_id
       WHERE bs.status != 'cancelled'`
    )
    .all() as Array<{
    id: number;
    business_id: number;
    status: string;
    trial_ends_at: string | null;
    current_period_end: string;
    business_name: string;
    biz_status: string;
  }>;

  let expiredCount = 0;
  let suspendedCount = 0;

  for (const s of subs) {
    const dueIso = s.status === 'trial' && s.trial_ends_at ? s.trial_ends_at : s.current_period_end;
    const dueMs = new Date(dueIso).getTime();
    if (Number.isNaN(dueMs)) continue;

    if (dueMs < nowMs) {
      if (s.status !== 'expired') {
        db.prepare(`UPDATE business_subscriptions SET status = 'expired', updated_at = datetime('now') WHERE id = ?`).run(s.id);
        expiredCount++;
      }
      if (autoSuspend && s.biz_status === 'active') {
        const reason = 'Oylik obuna muddati tugagan va to‘lov amalga oshirilmagani sababli avtomatik bloklandi.';
        db.prepare(
          `UPDATE businesses SET status = 'suspended', blocked_reason = ?, blocked_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
        ).run(reason, s.business_id);
        writeSystemLog(db, {
          category: 'billing',
          severity: 'warning',
          title: 'Obuna muddati tugadi — biznes bloklandi',
          message: `${s.business_name} obuna muddati o‘tgani sababli avtomatik to‘xtatildi.`,
          businessId: s.business_id,
        });
        suspendedCount++;
      }
    } else if (dueMs <= soonThresholdMs && s.status === 'active') {
      db.prepare(`UPDATE business_subscriptions SET status = 'expiring_soon', updated_at = datetime('now') WHERE id = ?`).run(
        s.id
      );
    }
  }

  return { expiredCount, suspendedCount };
}
