import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { withTransaction } from '../db.ts';
import {
  ADMIN_PERMISSIONS,
  type AdminRole,
  type AuthedAdminRequest,
  createAdminSession,
  getClientIp,
  hashPassword,
  hashToken,
  parseAdminPermissions,
  requireAdminAuth,
  verifyPassword,
  writeAdminAuditLog,
  writeSystemLog,
} from '../security.ts';

function isStrongPassword(pw: string): boolean {
  return pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
}

export function createAdminAuthRouter() {
  const router = Router();

  router.get('/status', (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const countRow = db.prepare(`SELECT COUNT(*) AS count FROM admin_users`).get() as { count: number };
    const settings = db
      .prepare(
        `SELECT platform_name, platform_logo_url, maintenance_mode, maintenance_message, default_language, registration_enabled
         FROM platform_settings WHERE id = 1`
      )
      .get() as
      | {
          platform_name: string;
          platform_logo_url: string;
          maintenance_mode: number;
          maintenance_message: string;
          default_language: string;
          registration_enabled: number;
        }
      | undefined;

    const plans = db
      .prepare(`SELECT code, name, monthly_price_uzs FROM subscription_plans WHERE is_active = 1 ORDER BY monthly_price_uzs ASC`)
      .all();

    res.json({
      needsSetup: countRow.count === 0,
      platformName: settings?.platform_name || 'BiznesHub',
      platformLogoUrl: settings?.platform_logo_url || '',
      maintenanceMode: settings?.maintenance_mode === 1,
      maintenanceMessage: settings?.maintenance_message || '',
      defaultLanguage: settings?.default_language || 'uz',
      registrationEnabled: settings ? settings.registration_enabled === 1 : true,
      plans,
    });
  });

  router.post('/setup', (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const existingCount = (db.prepare(`SELECT COUNT(*) AS count FROM admin_users`).get() as { count: number }).count;
    if (existingCount > 0) {
      return res.status(409).json({ error: 'Platforma egasi allaqachon yaratilgan' });
    }

    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().toLowerCase(),
      phone: z.string().trim().max(30).optional(),
      password: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Ro‘yxatdan o‘tish ma‘lumotlari noto‘g‘ri (parol kamida 8 belgi)' });
    }
    const { fullName, email, phone, password } = parsed.data;
    if (!isStrongPassword(password)) {
      return res.status(400).json({ error: 'Parol kamida 8 belgi, harf va raqamdan iborat bo‘lishi kerak' });
    }

    const ip = getClientIp(req);
    const ua = req.headers['user-agent'] || '';
    const { hash, salt } = hashPassword(password);
    const allPerms = ADMIN_PERMISSIONS.map((p) => p.code);

    const created = withTransaction(db, () => {
      const adminId = Number(
        db
          .prepare(
            `INSERT INTO admin_users (email, password_hash, password_salt, full_name, phone, admin_role, permissions_json, status, last_login_at)
             VALUES (?, ?, ?, ?, ?, 'platform_owner', ?, 'active', datetime('now'))`
          )
          .run(email, hash, salt, fullName, phone ?? null, JSON.stringify(allPerms)).lastInsertRowid
      );
      const token = createAdminSession(db, adminId, ip, ua, 24);
      db.prepare(
        `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent) VALUES (?, ?, 'success', ?, ?)`
      ).run(adminId, email, ip, ua);
      writeAdminAuditLog(db, {
        adminId,
        adminEmail: email,
        action: 'admin.initial_setup',
        entityType: 'admin_user',
        entityId: adminId,
        ipAddress: ip,
      });
      return { adminId, token };
    });

    const platform = db.prepare(`SELECT * FROM platform_settings WHERE id = 1`).get();
    res.status(201).json({
      token: created.token,
      admin: {
        adminId: created.adminId,
        email,
        fullName,
        phone: phone ?? null,
        adminRole: 'platform_owner',
        permissions: allPerms,
      },
      platform,
    });
  });

  router.post('/login', (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().toLowerCase(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Email va parolni kiriting' });
    }

    const { email, password } = parsed.data;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '').slice(0, 200);

    const settings = db
      .prepare(`SELECT session_timeout_hours, max_failed_logins FROM platform_settings WHERE id = 1`)
      .get() as { session_timeout_hours: number; max_failed_logins: number } | undefined;
    const maxFailed = settings?.max_failed_logins ?? 5;
    const timeoutHours = settings?.session_timeout_hours ?? 24;

    const admin = db
      .prepare(
        `SELECT id, email, password_hash, password_salt, full_name, phone, admin_role, permissions_json, status, failed_login_count, locked_until
         FROM admin_users WHERE email = ?`
      )
      .get(email) as
      | {
          id: number;
          email: string;
          password_hash: string;
          password_salt: string;
          full_name: string;
          phone: string | null;
          admin_role: AdminRole;
          permissions_json: string;
          status: string;
          failed_login_count: number;
          locked_until: string | null;
        }
      | undefined;

    if (!admin) {
      db.prepare(
        `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent, failure_reason)
         VALUES (NULL, ?, 'failed', ?, ?, 'Admin hisobi topilmadi')`
      ).run(email, ip, ua);
      writeSystemLog(db, {
        category: 'security',
        severity: 'warning',
        title: 'Noma‘lum email bilan kirish urinishi',
        message: `${email} orqali Super Admin paneliga kirishga urinish rad etildi.`,
        ipAddress: ip,
      });
      return res.status(401).json({ error: 'Email yoki parol noto‘g‘ri' });
    }

    if (admin.status !== 'active') {
      db.prepare(
        `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent, failure_reason)
         VALUES (?, ?, 'failed', ?, ?, 'Hisob faolsizlantirilgan')`
      ).run(admin.id, email, ip, ua);
      return res.status(403).json({ error: 'Ushbu admin hisobi faolsizlantirilgan' });
    }

    if (admin.locked_until && new Date(admin.locked_until).getTime() > Date.now()) {
      db.prepare(
        `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent, failure_reason)
         VALUES (?, ?, 'locked', ?, ?, 'Ko‘p noto‘g‘ri urinish sababli vaqtincha bloklangan')`
      ).run(admin.id, email, ip, ua);
      return res.status(423).json({ error: 'Hisob ko‘p noto‘g‘ri urinish sababli vaqtincha bloklangan. Keyinroq urinib ko‘ring.' });
    }

    if (!verifyPassword(password, admin.password_hash, admin.password_salt)) {
      const nextFailed = admin.failed_login_count + 1;
      const shouldLock = nextFailed >= maxFailed;
      const lockedUntil = shouldLock ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      db.prepare(`UPDATE admin_users SET failed_login_count = ?, locked_until = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextFailed,
        lockedUntil,
        admin.id
      );
      db.prepare(
        `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent, failure_reason)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        admin.id,
        email,
        shouldLock ? 'locked' : 'failed',
        ip,
        ua,
        shouldLock ? 'Maksimal xato urinishlar sonidan oshdi (15 daqiqa blok)' : 'Noto‘g‘ri parol'
      );
      writeSystemLog(db, {
        category: 'security',
        severity: shouldLock ? 'error' : 'warning',
        title: shouldLock ? 'Admin hisobi vaqtincha bloklandi' : 'Noto‘g‘ri parol urinishi',
        message: `${email} uchun noto‘g‘ri parol kiritildi (${nextFailed}/${maxFailed}).`,
        actorAdminId: admin.id,
        ipAddress: ip,
      });
      return res.status(401).json({ error: 'Email yoki parol noto‘g‘ri' });
    }

    const token = withTransaction(db, () => {
      db.prepare(
        `UPDATE admin_users SET failed_login_count = 0, locked_until = NULL, last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
      ).run(admin.id);
      const t = createAdminSession(db, admin.id, ip, ua, timeoutHours);
      db.prepare(
        `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent) VALUES (?, ?, 'success', ?, ?)`
      ).run(admin.id, email, ip, ua);
      writeAdminAuditLog(db, {
        adminId: admin.id,
        adminEmail: admin.email,
        action: 'admin.login',
        entityType: 'admin_user',
        entityId: admin.id,
        ipAddress: ip,
      });
      return t;
    });

    const platform = db.prepare(`SELECT * FROM platform_settings WHERE id = 1`).get();
    res.json({
      token,
      admin: {
        adminId: admin.id,
        email: admin.email,
        fullName: admin.full_name,
        phone: admin.phone,
        adminRole: admin.admin_role,
        permissions: parseAdminPermissions(admin.admin_role, admin.permissions_json),
      },
      platform,
    });
  });

  router.post('/forgot-password', (req, res) => {
    const schema = z.object({ email: z.string().trim().email().toLowerCase() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'To‘g‘ri email kiriting' });

    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const admin = db.prepare(`SELECT id, email, status FROM admin_users WHERE email = ?`).get(parsed.data.email) as
      | { id: number; email: string; status: string }
      | undefined;

    if (!admin || admin.status !== 'active') {
      return res.json({
        ok: true,
        message: 'Agar ushbu email tizimda mavjud bo‘lsa, parolni tiklash kodi yuborildi.',
      });
    }

    const resetCode = String(crypto.randomInt(100000, 999999));
    const codeHash = hashToken(`${admin.email}:${resetCode}`);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    withTransaction(db, () => {
      db.prepare(`UPDATE admin_password_resets SET used_at = datetime('now') WHERE admin_id = ? AND used_at IS NULL`).run(
        admin.id
      );
      db.prepare(`INSERT INTO admin_password_resets (admin_id, code_hash, expires_at) VALUES (?, ?, ?)`).run(
        admin.id,
        codeHash,
        expiresAt
      );
      writeSystemLog(db, {
        category: 'security',
        severity: 'info',
        title: 'Parolni tiklash so‘rovi',
        message: `${admin.email} uchun parolni tiklash kodi yaratildi.`,
        actorAdminId: admin.id,
        ipAddress: ip,
      });
    });

    res.json({
      ok: true,
      message: 'Parolni tiklash kodi yaratildi (15 daqiqa amal qiladi).',
      ...(process.env.NODE_ENV !== 'production' ? { previewResetCode: resetCode } : {}),
    });
  });

  router.post('/reset-password', (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().toLowerCase(),
      code: z.string().trim().min(6).max(12),
      newPassword: z.string().min(6).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Ma‘lumotlar noto‘g‘ri' });

    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const { email, code, newPassword } = parsed.data;

    const settings = db
      .prepare(`SELECT require_strong_password FROM platform_settings WHERE id = 1`)
      .get() as { require_strong_password: number } | undefined;
    if ((settings?.require_strong_password ?? 1) === 1 && !isStrongPassword(newPassword)) {
      return res.status(400).json({ error: 'Yangi parol kamida 8 belgi, harf va raqamdan iborat bo‘lishi kerak' });
    }

    const admin = db.prepare(`SELECT id, email FROM admin_users WHERE email = ? AND status = 'active'`).get(email) as
      | { id: number; email: string }
      | undefined;
    if (!admin) return res.status(400).json({ error: 'Tiklash kodi yaroqsiz yoki muddati tugagan' });

    const codeHash = hashToken(`${admin.email}:${code}`);
    const resetRow = db
      .prepare(
        `SELECT id, expires_at FROM admin_password_resets
         WHERE admin_id = ? AND code_hash = ? AND used_at IS NULL
         ORDER BY id DESC LIMIT 1`
      )
      .get(admin.id, codeHash) as { id: number; expires_at: string } | undefined;

    if (!resetRow || new Date(resetRow.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Tiklash kodi yaroqsiz yoki muddati tugagan' });
    }

    const { hash, salt } = hashPassword(newPassword);
    withTransaction(db, () => {
      db.prepare(
        `UPDATE admin_users
         SET password_hash = ?, password_salt = ?, failed_login_count = 0, locked_until = NULL, updated_at = datetime('now')
         WHERE id = ?`
      ).run(hash, salt, admin.id);
      db.prepare(`UPDATE admin_password_resets SET used_at = datetime('now') WHERE id = ?`).run(resetRow.id);
      db.prepare(`DELETE FROM admin_sessions WHERE admin_id = ?`).run(admin.id);
      db.prepare(
        `INSERT INTO admin_login_history (admin_id, email, status, ip_address, failure_reason)
         VALUES (?, ?, 'password_reset', ?, 'Parol tiklandi')`
      ).run(admin.id, admin.email, ip);
      writeAdminAuditLog(db, {
        adminId: admin.id,
        adminEmail: admin.email,
        action: 'admin.password_reset',
        entityType: 'admin_user',
        entityId: admin.id,
        ipAddress: ip,
      });
    });

    res.json({ ok: true, message: 'Parol muvaffaqiyatli yangilandi. Endi tizimga kirishingiz mumkin.' });
  });

  router.get('/demo-accounts', (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      return res.json({ enabled: false, accounts: [] });
    }
    const db = (req as AuthedAdminRequest).db;
    const admins = db
      .prepare(`SELECT email, full_name, admin_role FROM admin_users WHERE status = 'active' ORDER BY id ASC LIMIT 4`)
      .all() as Array<{ email: string; full_name: string; admin_role: string }>;
    res.json({ enabled: true, accounts: admins });
  });

  router.get('/me', requireAdminAuth, (req, res) => {
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const platform = db.prepare(`SELECT * FROM platform_settings WHERE id = 1`).get();
    res.json({ admin: auth, platform });
  });

  router.put('/profile', requireAdminAuth, (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().toLowerCase(),
      phone: z.string().trim().max(30).optional().nullable(),
      currentPassword: z.string().optional(),
      newPassword: z.string().min(6).max(128).optional().or(z.literal('')),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Profil ma‘lumotlari noto‘g‘ri' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const d = parsed.data;

    const emailConflict = db
      .prepare(`SELECT id FROM admin_users WHERE email = ? AND id != ?`)
      .get(d.email, auth.adminId);
    if (emailConflict) return res.status(409).json({ error: 'Bu email boshqa admin tomonidan band qilingan' });

    const currentRow = db
      .prepare(`SELECT password_hash, password_salt FROM admin_users WHERE id = ?`)
      .get(auth.adminId) as { password_hash: string; password_salt: string };

    let nextHash: string | null = null;
    let nextSalt: string | null = null;
    if (d.newPassword && d.newPassword.length > 0) {
      if (!d.currentPassword || !verifyPassword(d.currentPassword, currentRow.password_hash, currentRow.password_salt)) {
        return res.status(400).json({ error: 'Joriy parol noto‘g‘ri' });
      }
      const settings = db
        .prepare(`SELECT require_strong_password FROM platform_settings WHERE id = 1`)
        .get() as { require_strong_password: number } | undefined;
      if ((settings?.require_strong_password ?? 1) === 1 && !isStrongPassword(d.newPassword)) {
        return res.status(400).json({ error: 'Yangi parol kamida 8 belgi, harf va raqamdan iborat bo‘lishi kerak' });
      }
      const hashed = hashPassword(d.newPassword);
      nextHash = hashed.hash;
      nextSalt = hashed.salt;
    }

    withTransaction(db, () => {
      if (nextHash && nextSalt) {
        db.prepare(
          `UPDATE admin_users SET full_name = ?, email = ?, phone = ?, password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(d.fullName, d.email, d.phone ?? null, nextHash, nextSalt, auth.adminId);
      } else {
        db.prepare(
          `UPDATE admin_users SET full_name = ?, email = ?, phone = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(d.fullName, d.email, d.phone ?? null, auth.adminId);
      }
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: d.email,
        action: 'admin.profile_updated',
        entityType: 'admin_user',
        entityId: auth.adminId,
        details: { passwordChanged: Boolean(nextHash) },
        ipAddress: ip,
      });
    });

    res.json({
      ok: true,
      admin: {
        ...auth,
        fullName: d.fullName,
        email: d.email,
        phone: d.phone ?? null,
      },
    });
  });

  router.post('/logout', requireAdminAuth, (req, res) => {
    const header = req.headers.authorization || '';
    const rawToken = header.slice('Bearer '.length).trim();
    if (rawToken) {
      (req as AuthedAdminRequest).db.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).run(hashToken(rawToken));
    }
    res.json({ ok: true });
  });

  return router;
}
