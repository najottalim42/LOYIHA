import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import { getActiveDbPath, withTransaction } from '../db.ts';
import {
  ADMIN_PERMISSIONS,
  type AdminRole,
  type AuthedAdminRequest,
  getClientIp,
  hashPassword,
  parseAdminPermissions,
  requireAdminAuth,
  requireAdminPermission,
  ROLE_DEFAULT_PERMISSIONS,
  writeAdminAuditLog,
  writeSystemLog,
} from '../security.ts';

export function createAdminPlatformMonitoringRouter() {
  const router = Router();
  router.use(requireAdminAuth);

  // ---------------- PLATFORM CONTROL ----------------
  router.get('/platform/settings', (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const settings = db.prepare(`SELECT * FROM platform_settings WHERE id = 1`).get();
    res.json({ settings });
  });

  router.put('/platform/settings', requireAdminPermission('platform:settings'), (req, res) => {
    const schema = z.object({
      platformName: z.string().trim().min(2).max(80),
      platformLogoUrl: z.string().trim().max(400).default(''),
      maintenanceMode: z.boolean(),
      maintenanceMessage: z.string().trim().max(300).default('Platformada texnik ishlar olib borilmoqda.'),
      registrationEnabled: z.boolean(),
      defaultTrialDays: z.number().int().min(0).max(90),
      gracePeriodDays: z.number().int().min(0).max(30),
      autoSuspendOverdue: z.boolean(),
      defaultCurrency: z.enum(['UZS', 'USD']).default('UZS'),
      defaultLanguage: z.enum(['uz', 'ru', 'en']).default('uz'),
      supportEmail: z.string().trim().email(),
      notifyOnNewRegistration: z.boolean(),
      notifyOnPaymentFailed: z.boolean(),
      notifyOnExpiringSub: z.boolean(),
      sessionTimeoutHours: z.number().int().min(1).max(720),
      maxFailedLogins: z.number().int().min(3).max(20),
      requireStrongPassword: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Platforma sozlamalari noto‘g‘ri' });
    const d = parsed.data;
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    withTransaction(db, () => {
      db.prepare(
        `UPDATE platform_settings
         SET platform_name = ?, platform_logo_url = ?, maintenance_mode = ?, maintenance_message = ?,
             registration_enabled = ?, default_trial_days = ?, grace_period_days = ?, auto_suspend_overdue = ?,
             default_currency = ?, default_language = ?, support_email = ?,
             notify_on_new_registration = ?, notify_on_payment_failed = ?, notify_on_expiring_sub = ?,
             session_timeout_hours = ?, max_failed_logins = ?, require_strong_password = ?,
             updated_at = datetime('now')
         WHERE id = 1`
      ).run(
        d.platformName,
        d.platformLogoUrl,
        d.maintenanceMode ? 1 : 0,
        d.maintenanceMessage,
        d.registrationEnabled ? 1 : 0,
        d.defaultTrialDays,
        d.gracePeriodDays,
        d.autoSuspendOverdue ? 1 : 0,
        d.defaultCurrency,
        d.defaultLanguage,
        d.supportEmail,
        d.notifyOnNewRegistration ? 1 : 0,
        d.notifyOnPaymentFailed ? 1 : 0,
        d.notifyOnExpiringSub ? 1 : 0,
        d.sessionTimeoutHours,
        d.maxFailedLogins,
        d.requireStrongPassword ? 1 : 0
      );

      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'platform.settings_updated',
        entityType: 'platform_settings',
        entityId: 1,
        details: { platformName: d.platformName, maintenanceMode: d.maintenanceMode, registrationEnabled: d.registrationEnabled },
        ipAddress: ip,
      });
      writeSystemLog(db, {
        category: 'system',
        severity: d.maintenanceMode ? 'warning' : 'info',
        title: d.maintenanceMode ? 'Texnik xizmat rejimi yoqildi' : 'Platforma sozlamalari yangilandi',
        message: `${auth.email} platforma tizim sozlamalarini saqladi.`,
        actorAdminId: auth.adminId,
        ipAddress: ip,
      });
    });

    const settings = db.prepare(`SELECT * FROM platform_settings WHERE id = 1`).get();
    res.json({ ok: true, settings });
  });

  // ---------------- ADMIN CONTROL (RBAC) ----------------
  router.get('/admins', requireAdminPermission('admins:manage'), (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const rawAdmins = db
      .prepare(
        `SELECT id, email, full_name, phone, admin_role, permissions_json, status, failed_login_count, locked_until, last_login_at, created_at
         FROM admin_users ORDER BY id ASC`
      )
      .all() as any[];

    const admins = rawAdmins.map((a) => ({
      ...a,
      permissions: parseAdminPermissions(a.admin_role as AdminRole, a.permissions_json),
    }));

    const loginHistory = db
      .prepare(`SELECT * FROM admin_login_history ORDER BY id DESC LIMIT 40`)
      .all();

    const adminActions = db
      .prepare(
        `SELECT al.*, b.name AS business_name
         FROM admin_audit_logs al
         LEFT JOIN businesses b ON b.id = al.business_id
         ORDER BY al.id DESC LIMIT 50`
      )
      .all();

    res.json({
      admins,
      permissionCatalog: ADMIN_PERMISSIONS,
      roleDefaults: ROLE_DEFAULT_PERMISSIONS,
      loginHistory,
      adminActions,
    });
  });

  router.post('/admins', requireAdminPermission('admins:manage'), (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().toLowerCase(),
      phone: z.string().trim().max(30).optional().nullable(),
      password: z.string().min(8).max(128),
      adminRole: z.enum(['platform_owner', 'billing_admin', 'operations_admin', 'support_admin']),
      permissions: z.array(z.string()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Admin ma‘lumotlari noto‘g‘ri (parol kamida 8 belgi)' });
    const d = parsed.data;
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    if (db.prepare(`SELECT id FROM admin_users WHERE email = ?`).get(d.email)) {
      return res.status(409).json({ error: 'Bu email bilan admin allaqachon mavjud' });
    }

    const validCodes = new Set<string>(ADMIN_PERMISSIONS.map((p) => p.code));
    const perms =
      d.adminRole === 'platform_owner'
        ? ADMIN_PERMISSIONS.map((p) => p.code)
        : (d.permissions && d.permissions.length > 0 ? d.permissions : ROLE_DEFAULT_PERMISSIONS[d.adminRole]).filter((p) =>
            validCodes.has(p)
          );

    const { hash, salt } = hashPassword(d.password);

    const newId = withTransaction(db, () => {
      const info = db
        .prepare(
          `INSERT INTO admin_users (email, password_hash, password_salt, full_name, phone, admin_role, permissions_json, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`
        )
        .run(d.email, hash, salt, d.fullName, d.phone ?? null, d.adminRole, JSON.stringify(perms));
      const id = Number(info.lastInsertRowid);
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'admin.created',
        entityType: 'admin_user',
        entityId: id,
        details: { email: d.email, adminRole: d.adminRole, permissionsCount: perms.length },
        ipAddress: ip,
      });
      writeSystemLog(db, {
        category: 'security',
        severity: 'info',
        title: 'Yangi administrator qo‘shildi',
        message: `${auth.email} tomonidan ${d.email} (${d.adminRole}) qo‘shildi.`,
        actorAdminId: auth.adminId,
        ipAddress: ip,
      });
      return id;
    });

    res.status(201).json({ id: newId });
  });

  router.patch('/admins/:id', requireAdminPermission('admins:manage'), (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri admin ID' });
    const schema = z.object({
      adminRole: z.enum(['platform_owner', 'billing_admin', 'operations_admin', 'support_admin']).optional(),
      permissions: z.array(z.string()).optional(),
      status: z.enum(['active', 'disabled']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Ma‘lumotlar noto‘g‘ri' });
    const d = parsed.data;
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    const target = db.prepare(`SELECT id, email, admin_role, status FROM admin_users WHERE id = ?`).get(targetId) as
      | { id: number; email: string; admin_role: AdminRole; status: string }
      | undefined;
    if (!target) return res.status(404).json({ error: 'Admin topilmadi' });

    const ownerCount = (
      db.prepare(`SELECT COUNT(*) AS count FROM admin_users WHERE admin_role = 'platform_owner' AND status = 'active'`).get() as {
        count: number;
      }
    ).count;

    if (
      target.admin_role === 'platform_owner' &&
      ownerCount <= 1 &&
      (d.status === 'disabled' || (d.adminRole && d.adminRole !== 'platform_owner'))
    ) {
      return res.status(400).json({ error: 'Kamida bitta faol Platforma Egasi (Platform Owner) qolishi shart' });
    }

    const nextRole = d.adminRole ?? target.admin_role;
    const validCodes = new Set<string>(ADMIN_PERMISSIONS.map((p) => p.code));
    const perms =
      nextRole === 'platform_owner'
        ? ADMIN_PERMISSIONS.map((p) => p.code)
        : d.permissions
        ? d.permissions.filter((p) => validCodes.has(p))
        : undefined;

    withTransaction(db, () => {
      if (perms) {
        db.prepare(
          `UPDATE admin_users SET admin_role = ?, permissions_json = ?, status = COALESCE(?, status), updated_at = datetime('now') WHERE id = ?`
        ).run(nextRole, JSON.stringify(perms), d.status ?? null, targetId);
      } else {
        db.prepare(
          `UPDATE admin_users SET admin_role = ?, status = COALESCE(?, status), updated_at = datetime('now') WHERE id = ?`
        ).run(nextRole, d.status ?? null, targetId);
      }
      if (d.status === 'disabled') {
        db.prepare(`DELETE FROM admin_sessions WHERE admin_id = ?`).run(targetId);
      }
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'admin.permissions_updated',
        entityType: 'admin_user',
        entityId: targetId,
        details: { email: target.email, nextRole, status: d.status, permissionsCount: perms?.length },
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  router.delete('/admins/:id', requireAdminPermission('admins:manage'), (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri admin ID' });
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    if (targetId === auth.adminId) {
      return res.status(400).json({ error: 'O‘z hisobingizni o‘chira olmaysiz' });
    }

    const target = db.prepare(`SELECT id, email, admin_role FROM admin_users WHERE id = ?`).get(targetId) as
      | { id: number; email: string; admin_role: AdminRole }
      | undefined;
    if (!target) return res.status(404).json({ error: 'Admin topilmadi' });

    if (target.admin_role === 'platform_owner') {
      const ownerCount = (
        db.prepare(`SELECT COUNT(*) AS count FROM admin_users WHERE admin_role = 'platform_owner' AND status = 'active'`).get() as {
          count: number;
        }
      ).count;
      if (ownerCount <= 1) {
        return res.status(400).json({ error: 'Oxirgi Platforma Egasini o‘chirib bo‘lmaydi' });
      }
    }

    withTransaction(db, () => {
      db.prepare(`DELETE FROM admin_users WHERE id = ?`).run(targetId);
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'admin.deleted',
        entityType: 'admin_user',
        entityId: targetId,
        details: { email: target.email },
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  // ---------------- SYSTEM MONITORING ----------------
  router.get('/monitoring', requireAdminPermission('monitoring:view'), (req, res) => {
    const db = (req as AuthedAdminRequest).db;

    const t0 = performance.now();
    db.prepare(`SELECT 1 AS ok`).get();
    const dbLatencyMs = Number((performance.now() - t0).toFixed(2));

    const totalBusinesses = (db.prepare(`SELECT COUNT(*) AS c FROM businesses`).get() as { c: number }).c;
    const tenantUsers = (db.prepare(`SELECT COALESCE(SUM(users_count), 0) AS c FROM businesses`).get() as { c: number }).c;
    const adminUsersCount = (db.prepare(`SELECT COUNT(*) AS c FROM admin_users`).get() as { c: number }).c;
    const activeSessionsCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM admin_sessions WHERE datetime(expires_at) > datetime('now')`).get() as { c: number }
    ).c;

    const journalModeRow = db.prepare(`PRAGMA journal_mode`).get() as { journal_mode?: string } | undefined;
    const pageCountRow = db.prepare(`PRAGMA page_count`).get() as { page_count?: number } | undefined;
    const pageSizeRow = db.prepare(`PRAGMA page_size`).get() as { page_size?: number } | undefined;
    const dbPath = getActiveDbPath();
    let fileSizeBytes = (pageCountRow?.page_count || 0) * (pageSizeRow?.page_size || 4096);
    if (dbPath && dbPath !== ':memory:' && fs.existsSync(dbPath)) {
      fileSizeBytes = fs.statSync(dbPath).size;
    }

    const tableCounts = {
      businesses: totalBusinesses,
      business_subscriptions: (db.prepare(`SELECT COUNT(*) AS c FROM business_subscriptions`).get() as { c: number }).c,
      subscription_payments: (db.prepare(`SELECT COUNT(*) AS c FROM subscription_payments`).get() as { c: number }).c,
      admin_users: adminUsersCount,
      system_logs: (db.prepare(`SELECT COUNT(*) AS c FROM system_logs`).get() as { c: number }).c,
      admin_audit_logs: (db.prepare(`SELECT COUNT(*) AS c FROM admin_audit_logs`).get() as { c: number }).c,
    };

    const allLogs = db
      .prepare(
        `SELECT sl.*, b.name AS business_name, a.email AS actor_email
         FROM system_logs sl
         LEFT JOIN businesses b ON b.id = sl.business_id
         LEFT JOIN admin_users a ON a.id = sl.actor_admin_id
         ORDER BY sl.id DESC LIMIT 100`
      )
      .all() as any[];

    const activityHistory = db
      .prepare(
        `SELECT al.*, b.name AS business_name
         FROM admin_audit_logs al
         LEFT JOIN businesses b ON b.id = al.business_id
         ORDER BY al.id DESC LIMIT 60`
      )
      .all();

    const notifications = db.prepare(`SELECT * FROM system_notifications ORDER BY is_read ASC, id DESC LIMIT 30`).all();

    res.json({
      systemStats: {
        totalSystemUsers: Number(tenantUsers) + Number(adminUsersCount),
        tenantUsersCount: Number(tenantUsers),
        adminUsersCount: Number(adminUsersCount),
        totalBusinesses,
        activeAdminSessions: activeSessionsCount,
        unreadNotifications: notifications.filter((n: any) => n.is_read === 0).length,
      },
      database: {
        status: 'connected',
        engine: 'SQLite (WAL)',
        journalMode: journalModeRow?.journal_mode || 'wal',
        latencyMs: dbLatencyMs,
        fileSizeBytes,
        tableCounts,
      },
      recentEvents: allLogs.slice(0, 30),
      errorLogs: allLogs.filter((l) => l.category === 'error' || l.severity === 'error' || l.severity === 'critical'),
      securityLogs: allLogs.filter((l) => l.category === 'security'),
      activityHistory,
      notifications,
    });
  });

  router.get('/notifications', (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const notifications = db.prepare(`SELECT * FROM system_notifications ORDER BY is_read ASC, id DESC LIMIT 20`).all();
    const unreadCount = notifications.filter((n: any) => n.is_read === 0).length;
    res.json({ notifications, unreadCount });
  });

  router.post('/monitoring/notifications/:id/read', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Noto‘g‘ri ID' });
    (req as unknown as AuthedAdminRequest).db.prepare(`UPDATE system_notifications SET is_read = 1 WHERE id = ?`).run(id);
    res.json({ ok: true });
  });

  router.post('/monitoring/notifications/read-all', (req, res) => {
    (req as unknown as AuthedAdminRequest).db.prepare(`UPDATE system_notifications SET is_read = 1 WHERE is_read = 0`).run();
    res.json({ ok: true });
  });

  return router;
}
