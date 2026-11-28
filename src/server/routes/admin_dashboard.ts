import { Router } from 'express';
import { z } from 'zod';
import { ensureMainBranchForBusiness, withTransaction } from '../db.ts';
import {
  type AuthedAdminRequest,
  getClientIp,
  hashPassword,
  requireAdminAuth,
  requireAdminPermission,
  syncSubscriptionStatuses,
  writeAdminAuditLog,
  writeSystemLog,
} from '../security.ts';

export function createAdminDashboardRouter() {
  const router = Router();
  router.use(requireAdminAuth);

  // ---------------- MAIN DASHBOARD ANALYTICS ----------------
  router.get('/dashboard', requireAdminPermission('dashboard:view'), (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    withTransaction(db, () => {
      syncSubscriptionStatuses(db);
    });

    const bizCounts = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
           SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended,
           SUM(CASE WHEN status = 'pending_approval' THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
           SUM(CASE WHEN datetime(created_at) >= datetime('now', '-30 days') THEN 1 ELSE 0 END) AS new_30d
         FROM businesses`
      )
      .get() as any;

    const subStats = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN bs.status IN ('active', 'expiring_soon', 'trial') THEN 1 ELSE 0 END) AS active_subs,
           SUM(CASE WHEN bs.status = 'expired' THEN 1 ELSE 0 END) AS expired_subs,
           SUM(CASE WHEN bs.status = 'expiring_soon' THEN 1 ELSE 0 END) AS expiring_soon,
           SUM(CASE WHEN bs.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_subs,
           SUM(CASE WHEN bs.status IN ('active', 'expiring_soon') THEN
             CASE WHEN bs.custom_price_uzs IS NOT NULL THEN bs.custom_price_uzs
                  WHEN bs.billing_cycle = 'annual' THEN ROUND(sp.annual_price_uzs / 12.0)
                  ELSE sp.monthly_price_uzs END
             ELSE 0 END) AS mrr_uzs
         FROM business_subscriptions bs
         JOIN subscription_plans sp ON sp.id = bs.plan_id`
      )
      .get() as any;

    const payStats = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'successful' THEN amount_uzs ELSE 0 END), 0) AS gross_revenue,
           COALESCE(SUM(CASE WHEN status = 'refunded' THEN refunded_amount_uzs ELSE 0 END), 0) AS refunded_total,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
           COALESCE(SUM(CASE WHEN status = 'pending' THEN amount_uzs ELSE 0 END), 0) AS pending_amount
         FROM subscription_payments`
      )
      .get() as any;

    const totalSubs = Number(subStats.total || 0);
    const cancelledSubs = Number(subStats.cancelled_subs || 0);
    const cancellationRate = totalSubs > 0 ? Number(((cancelledSubs / totalSubs) * 100).toFixed(1)) : 0;

    // 6-month revenue & growth series from real DB rows
    const now = new Date();
    const monthBuckets: Array<{ key: string; label: string; revenue: number; refunds: number; newBusinesses: number }> = [];
    const monthNamesUz = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = d.toISOString().slice(0, 7);
      monthBuckets.push({
        key,
        label: `${monthNamesUz[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`,
        revenue: 0,
        refunds: 0,
        newBusinesses: 0,
      });
    }

    const monthlyPayRows = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS ym,
                COALESCE(SUM(CASE WHEN status = 'successful' THEN amount_uzs ELSE 0 END), 0) AS rev,
                COALESCE(SUM(CASE WHEN status = 'refunded' THEN refunded_amount_uzs ELSE 0 END), 0) AS ref
         FROM subscription_payments
         GROUP BY ym`
      )
      .all() as Array<{ ym: string; rev: number; ref: number }>;

    const monthlyBizRows = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS ym, COUNT(*) AS cnt
         FROM businesses
         GROUP BY ym`
      )
      .all() as Array<{ ym: string; cnt: number }>;

    for (const bucket of monthBuckets) {
      const pRow = monthlyPayRows.find((r) => r.ym === bucket.key);
      const bRow = monthlyBizRows.find((r) => r.ym === bucket.key);
      if (pRow) {
        bucket.revenue = Number(pRow.rev || 0);
        bucket.refunds = Number(pRow.ref || 0);
      }
      if (bRow) {
        bucket.newBusinesses = Number(bRow.cnt || 0);
      }
    }

    let runningTotalBiz = Number(bizCounts.total || 0) - monthBuckets.reduce((s, m) => s + m.newBusinesses, 0);
    const growthChart = monthBuckets.map((m) => {
      runningTotalBiz += m.newBusinesses;
      return {
        month: m.label,
        newBusinesses: m.newBusinesses,
        cumulativeBusinesses: Math.max(0, runningTotalBiz),
      };
    });

    const planDistribution = db
      .prepare(
        `SELECT sp.name, sp.code,
                COUNT(bs.id) AS count,
                SUM(CASE WHEN bs.status IN ('active', 'expiring_soon') THEN 1 ELSE 0 END) AS active_count
         FROM subscription_plans sp
         LEFT JOIN business_subscriptions bs ON bs.plan_id = sp.id
         GROUP BY sp.id
         ORDER BY sp.monthly_price_uzs ASC`
      )
      .all();

    const recentActivities = db
      .prepare(
        `SELECT al.id, al.admin_email, al.action, al.entity_type, al.entity_id, al.details_json, al.created_at,
                b.name AS business_name
         FROM admin_audit_logs al
         LEFT JOIN businesses b ON b.id = al.business_id
         ORDER BY al.id DESC LIMIT 10`
      )
      .all();

    const latestTransactions = db
      .prepare(
        `SELECT sp.*, b.name AS business_name, b.owner_name
         FROM subscription_payments sp
         JOIN businesses b ON b.id = sp.business_id
         ORDER BY sp.id DESC LIMIT 8`
      )
      .all();

    const recentRegistrations = db
      .prepare(
        `SELECT b.*, pl.code AS plan_code, pl.name AS plan_name, bs.status AS subscription_status
         FROM businesses b
         LEFT JOIN business_subscriptions bs ON bs.business_id = b.id
         LEFT JOIN subscription_plans pl ON pl.id = bs.plan_id
         ORDER BY b.id DESC LIMIT 8`
      )
      .all();

    res.json({
      kpis: {
        totalBusinesses: Number(bizCounts.total || 0),
        activeBusinesses: Number(bizCounts.active || 0),
        suspendedBusinesses: Number(bizCounts.suspended || 0),
        pendingApprovals: Number(bizCounts.pending || 0),
        activeSubscriptions: Number(subStats.active_subs || 0),
        expiredSubscriptions: Number(subStats.expired_subs || 0),
        expiringSoonSubscriptions: Number(subStats.expiring_soon || 0),
        mrrUzs: Number(subStats.mrr_uzs || 0),
        totalRevenueUzs: Number(payStats.gross_revenue || 0),
        pendingPaymentsCount: Number(payStats.pending_count || 0),
        pendingPaymentsAmountUzs: Number(payStats.pending_amount || 0),
        newRegistrations30d: Number(bizCounts.new_30d || 0),
        cancellationRatePercent: cancellationRate,
      },
      revenueChart: monthBuckets.map((m) => ({ month: m.label, revenue: m.revenue, refunds: m.refunds })),
      growthChart,
      planDistribution,
      recentActivities,
      latestTransactions,
      recentRegistrations,
    });
  });

  // ---------------- GLOBAL BUSINESS CONTROL ----------------
  router.get('/businesses', requireAdminPermission('dashboard:view'), (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    withTransaction(db, () => {
      syncSubscriptionStatuses(db);
    });

    const q = String(req.query.q || '').trim().toLowerCase();
    const status = String(req.query.status || 'all');
    const planCode = String(req.query.planCode || 'all');

    const rows = db
      .prepare(
        `SELECT b.*,
                bs.id AS subscription_id, bs.status AS subscription_status, bs.billing_cycle, bs.current_period_end,
                bs.trial_ends_at, bs.custom_price_uzs,
                sp.code AS plan_code, sp.name AS plan_name,
                COALESCE(bs.custom_price_uzs, sp.monthly_price_uzs) AS effective_monthly_uzs,
                (SELECT COALESCE(SUM(p.amount_uzs), 0) FROM subscription_payments p WHERE p.business_id = b.id AND p.status = 'successful') AS total_paid_uzs,
                (SELECT COUNT(*) FROM subscription_payments p WHERE p.business_id = b.id AND p.status = 'pending') AS pending_payments_count
         FROM businesses b
         LEFT JOIN business_subscriptions bs ON bs.business_id = b.id
         LEFT JOIN subscription_plans sp ON sp.id = bs.plan_id
         ORDER BY CASE WHEN b.status = 'pending_approval' THEN 0 WHEN b.status = 'suspended' THEN 1 ELSE 2 END, b.id DESC`
      )
      .all() as any[];

    const filtered = rows.filter((r) => {
      if (status !== 'all' && r.status !== status) return false;
      if (planCode !== 'all' && r.plan_code !== planCode) return false;
      if (!q) return true;
      return (
        (r.name || '').toLowerCase().includes(q) ||
        (r.owner_name || '').toLowerCase().includes(q) ||
        (r.owner_email || '').toLowerCase().includes(q) ||
        (r.owner_phone || '').toLowerCase().includes(q) ||
        (r.inn || '').toLowerCase().includes(q) ||
        (r.city || '').toLowerCase().includes(q)
      );
    });

    res.json({ businesses: filtered });
  });

  router.post('/businesses', requireAdminPermission('businesses:manage'), (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2, 'Biznes nomi kamida 2 ta belgi bo‘lsin').max(120),
      ownerName: z.string().trim().min(2, 'Egasi F.I.Sh. kamida 2 ta belgi bo‘lsin').max(100),
      ownerEmail: z.string().trim().email('Email manzili noto‘g‘ri').max(120),
      ownerPhone: z.string().trim().max(32).optional().default(''),
      businessType: z.string().trim().min(2).max(80).default('Chakana savdo'),
      city: z.string().trim().min(2).max(60).default('Toshkent'),
      address: z.string().trim().max(200).optional().default(''),
      inn: z.string().trim().max(32).optional().default(''),
      planCode: z.string().trim().min(2).max(40).default('STARTER'),
      billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
      initialStatus: z.enum(['active', 'pending_approval']).default('active'),
      branchesCount: z.number().int().min(1).max(1000).default(1),
      usersCount: z.number().int().min(1).max(10000).default(1),
      notes: z.string().trim().max(500).optional().default(''),
      ownerPassword: z.string().min(6, 'Parol kamida 6 ta belgi bo‘lsin').max(128).optional().or(z.literal('')),
      recordInitialPayment: z.boolean().default(false),
      paymentProvider: z.enum(['click', 'payme', 'uzum', 'bank_transfer', 'manual_admin']).default('manual_admin'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Biznes ma‘lumotlari noto‘g‘ri' });
    }

    const data = parsed.data;
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    const existingEmail = db
      .prepare(`SELECT id FROM businesses WHERE lower(owner_email) = lower(?)`)
      .get(data.ownerEmail) as { id: number } | undefined;
    if (existingEmail) {
      return res.status(409).json({ error: 'Ushbu email bilan biznes allaqachon ro‘yxatdan o‘tgan' });
    }

    const plan = db
      .prepare(
        `SELECT id, code, name, monthly_price_uzs, annual_price_uzs, duration_days
         FROM subscription_plans WHERE code = ?`
      )
      .get(data.planCode) as
      | {
          id: number;
          code: string;
          name: string;
          monthly_price_uzs: number;
          annual_price_uzs: number;
          duration_days: number;
        }
      | undefined;

    if (!plan) {
      return res.status(400).json({ error: 'Tanlangan obuna tarifi topilmadi' });
    }

    const baseSlug =
      data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'biznes';
    let slug = baseSlug;
    let suffix = 1;
    while (db.prepare(`SELECT id FROM businesses WHERE slug = ?`).get(slug)) {
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }

    const settings = db.prepare(`SELECT default_trial_days FROM platform_settings WHERE id = 1`).get() as
      | { default_trial_days: number }
      | undefined;
    const trialDays = Math.max(1, settings?.default_trial_days ?? 14);
    const paidDays = data.billingCycle === 'annual' ? 365 : Math.max(1, plan.duration_days || 30);

    const isPaidActive = data.initialStatus === 'active' && data.recordInitialPayment;
    const subStatus = isPaidActive ? 'active' : 'trial';
    const endDateIso = new Date(Date.now() + (isPaidActive ? paidDays : trialDays) * 86400000).toISOString();
    const trialEndIso = isPaidActive ? null : endDateIso;

    let createdBusinessId = 0;

    const ownerCreds =
      data.ownerPassword && data.ownerPassword.trim().length >= 6
        ? hashPassword(data.ownerPassword.trim())
        : null;

    withTransaction(db, () => {
      const bizRes = db
        .prepare(
          `INSERT INTO businesses (
             name, slug, owner_name, owner_email, owner_phone, business_type, city, address, inn,
             status, approved_by, approved_at, users_count, branches_count, monthly_gmv_uzs, notes,
             owner_password_hash, owner_password_salt
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
        )
        .run(
          data.name,
          slug,
          data.ownerName,
          data.ownerEmail.toLowerCase(),
          data.ownerPhone || null,
          data.businessType,
          data.city,
          data.address || null,
          data.inn || null,
          data.initialStatus,
          data.initialStatus === 'active' ? auth.adminId : null,
          data.initialStatus === 'active' ? new Date().toISOString() : null,
          data.usersCount,
          data.branchesCount,
          data.notes || null,
          ownerCreds?.hash ?? null,
          ownerCreds?.salt ?? null
        );
      createdBusinessId = Number(bizRes.lastInsertRowid);
      ensureMainBranchForBusiness(db, createdBusinessId, data.city, data.ownerPhone || '');

      const subRes = db
        .prepare(
          `INSERT INTO business_subscriptions (
             business_id, plan_id, billing_cycle, status, auto_renew, trial_ends_at, current_period_end
           ) VALUES (?, ?, ?, ?, 1, ?, ?)`
        )
        .run(createdBusinessId, plan.id, data.billingCycle, subStatus, trialEndIso, endDateIso);
      const subId = Number(subRes.lastInsertRowid);

      if (isPaidActive) {
        const payAmount = data.billingCycle === 'annual' ? plan.annual_price_uzs : plan.monthly_price_uzs;
        db.prepare(
          `INSERT INTO subscription_payments (
             business_id, subscription_id, plan_code, amount_uzs, provider, status, provider_tx_id, paid_at, notes
           ) VALUES (?, ?, ?, ?, ?, 'successful', ?, datetime('now'), ?)`
        ).run(
          createdBusinessId,
          subId,
          plan.code,
          payAmount,
          data.paymentProvider,
          `ADM-${createdBusinessId}-${Date.now()}`,
          `Super Admin (${auth.email}) tomonidan ro‘yxatga olishda qayd etildi`
        );
      }

      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'business.created',
        entityType: 'business',
        entityId: createdBusinessId,
        businessId: createdBusinessId,
        details: {
          businessName: data.name,
          ownerEmail: data.ownerEmail.toLowerCase(),
          planCode: plan.code,
          initialStatus: data.initialStatus,
          recordInitialPayment: isPaidActive,
        },
        ipAddress: ip,
      });

      writeSystemLog(db, {
        category: 'system',
        severity: 'info',
        title: 'Yangi biznes qo‘shildi',
        message: `${data.name} (${plan.name}) Super Admin ${auth.email} tomonidan tizimga qo‘shildi.`,
        actorAdminId: auth.adminId,
        businessId: createdBusinessId,
        ipAddress: ip,
      });

      db.prepare(
        `INSERT INTO system_notifications (title, message, severity, entity_type, entity_id)
         VALUES (?, ?, 'info', 'business', ?)`
      ).run(
        'Yangi biznes qo‘shildi',
        `${data.name} (${data.ownerName}) tizimda ro‘yxatdan o‘tkazildi.`,
        String(createdBusinessId)
      );
    });

    res.status(201).json({
      ok: true,
      id: createdBusinessId,
      slug,
      status: data.initialStatus,
    });
  });

  router.post('/businesses/:id/owner-password', requireAdminPermission('businesses:manage'), (req, res) => {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId) || bizId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri biznes ID' });
    const schema = z.object({ password: z.string().min(6, 'Parol kamida 6 belgi bo‘lsin').max(128) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Parol noto‘g‘ri' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const biz = db.prepare(`SELECT id, name, owner_email FROM businesses WHERE id = ?`).get(bizId) as
      | { id: number; name: string; owner_email: string }
      | undefined;
    if (!biz) return res.status(404).json({ error: 'Biznes topilmadi' });

    const { hash, salt } = hashPassword(parsed.data.password);
    withTransaction(db, () => {
      db.prepare(
        `UPDATE businesses SET owner_password_hash = ?, owner_password_salt = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(hash, salt, bizId);
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'business.owner_password_updated',
        entityType: 'business',
        entityId: bizId,
        businessId: bizId,
        details: { businessName: biz.name, ownerEmail: biz.owner_email },
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  router.get('/businesses/:id', requireAdminPermission('dashboard:view'), (req, res) => {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId) || bizId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri biznes ID' });
    const db = (req as AuthedAdminRequest).db;

    const business = db
      .prepare(
        `SELECT b.*,
                bs.id AS subscription_id, bs.plan_id, bs.billing_cycle, bs.status AS subscription_status,
                bs.started_at, bs.trial_ends_at, bs.current_period_end, bs.auto_renew,
                bs.custom_price_uzs, bs.custom_max_branches, bs.custom_max_employees, bs.custom_max_products,
                sp.code AS plan_code, sp.name AS plan_name, sp.monthly_price_uzs, sp.annual_price_uzs,
                sp.max_branches, sp.max_employees, sp.max_products
         FROM businesses b
         LEFT JOIN business_subscriptions bs ON bs.business_id = b.id
         LEFT JOIN subscription_plans sp ON sp.id = bs.plan_id
         WHERE b.id = ?`
      )
      .get(bizId);

    if (!business) return res.status(404).json({ error: 'Biznes topilmadi' });

    const payments = db
      .prepare(`SELECT * FROM subscription_payments WHERE business_id = ? ORDER BY id DESC`)
      .all(bizId);

    const history = db
      .prepare(
        `SELECT id, admin_email, action, entity_type, details_json, ip_address, created_at
         FROM admin_audit_logs WHERE business_id = ? ORDER BY id DESC LIMIT 40`
      )
      .all(bizId);

    const logs = db
      .prepare(`SELECT * FROM system_logs WHERE business_id = ? ORDER BY id DESC LIMIT 20`)
      .all(bizId);

    res.json({ business, payments, history, logs });
  });

  router.post('/businesses/:id/approve', requireAdminPermission('businesses:manage'), (req, res) => {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId) || bizId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri biznes ID' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const biz = db.prepare(`SELECT id, name FROM businesses WHERE id = ?`).get(bizId) as { id: number; name: string } | undefined;
    if (!biz) return res.status(404).json({ error: 'Biznes topilmadi' });

    const settings = db.prepare(`SELECT default_trial_days FROM platform_settings WHERE id = 1`).get() as
      | { default_trial_days: number }
      | undefined;
    const trialDays = settings?.default_trial_days ?? 14;
    const trialEnd = new Date(Date.now() + trialDays * 86400000).toISOString();

    withTransaction(db, () => {
      db.prepare(
        `UPDATE businesses
         SET status = 'active', blocked_reason = NULL, blocked_at = NULL, approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(auth.adminId, bizId);
      db.prepare(
        `UPDATE business_subscriptions
         SET status = 'trial', trial_ends_at = ?, current_period_end = ?, updated_at = datetime('now')
         WHERE business_id = ?`
      ).run(trialEnd, trialEnd, bizId);
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'business.approved',
        entityType: 'business',
        entityId: bizId,
        businessId: bizId,
        details: { businessName: biz.name, trialDays },
        ipAddress: ip,
      });
      writeSystemLog(db, {
        category: 'system',
        severity: 'info',
        title: 'Biznes ro‘yxatdan o‘tishi tasdiqlandi',
        message: `${biz.name} Super Admin (${auth.email}) tomonidan tasdiqlandi.`,
        actorAdminId: auth.adminId,
        businessId: bizId,
        ipAddress: ip,
      });
    });

    res.json({ ok: true, status: 'active' });
  });

  router.post('/businesses/:id/reject', requireAdminPermission('businesses:manage'), (req, res) => {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId) || bizId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri biznes ID' });
    const schema = z.object({ reason: z.string().trim().min(3).max(300) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Rad etish sababini kiriting' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const biz = db.prepare(`SELECT id, name FROM businesses WHERE id = ?`).get(bizId) as { id: number; name: string } | undefined;
    if (!biz) return res.status(404).json({ error: 'Biznes topilmadi' });

    withTransaction(db, () => {
      db.prepare(
        `UPDATE businesses
         SET status = 'rejected', blocked_reason = ?, blocked_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(parsed.data.reason, bizId);
      db.prepare(
        `UPDATE business_subscriptions SET status = 'cancelled', cancelled_at = datetime('now'), cancel_reason = ?, updated_at = datetime('now') WHERE business_id = ?`
      ).run(parsed.data.reason, bizId);
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'business.rejected',
        entityType: 'business',
        entityId: bizId,
        businessId: bizId,
        details: { businessName: biz.name, reason: parsed.data.reason },
        ipAddress: ip,
      });
    });

    res.json({ ok: true, status: 'rejected' });
  });

  router.post('/businesses/:id/suspend', requireAdminPermission('businesses:manage'), (req, res) => {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId) || bizId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri biznes ID' });
    const schema = z.object({
      reason: z.string().trim().min(3).max(300).default('Super Admin tomonidan to‘xtatildi'),
      markSubscriptionExpired: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Bloklash sababi noto‘g‘ri' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const biz = db.prepare(`SELECT id, name FROM businesses WHERE id = ?`).get(bizId) as { id: number; name: string } | undefined;
    if (!biz) return res.status(404).json({ error: 'Biznes topilmadi' });

    withTransaction(db, () => {
      db.prepare(
        `UPDATE businesses
         SET status = 'suspended', blocked_reason = ?, blocked_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(parsed.data.reason, bizId);
      if (parsed.data.markSubscriptionExpired) {
        db.prepare(
          `UPDATE business_subscriptions SET status = CASE WHEN status = 'cancelled' THEN 'cancelled' ELSE 'expired' END, updated_at = datetime('now') WHERE business_id = ?`
        ).run(bizId);
      }
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'business.suspended',
        entityType: 'business',
        entityId: bizId,
        businessId: bizId,
        details: { businessName: biz.name, reason: parsed.data.reason },
        ipAddress: ip,
      });
      writeSystemLog(db, {
        category: 'security',
        severity: 'warning',
        title: 'Biznes bloklandi',
        message: `${biz.name} bloklandi: ${parsed.data.reason}`,
        actorAdminId: auth.adminId,
        businessId: bizId,
        ipAddress: ip,
      });
    });

    res.json({ ok: true, status: 'suspended' });
  });

  router.post('/businesses/:id/activate', requireAdminPermission('businesses:manage'), (req, res) => {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId) || bizId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri biznes ID' });
    const schema = z.object({ extendDays: z.number().int().min(0).max(365).default(30) });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Muddat noto‘g‘ri' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const biz = db.prepare(`SELECT id, name FROM businesses WHERE id = ?`).get(bizId) as { id: number; name: string } | undefined;
    if (!biz) return res.status(404).json({ error: 'Biznes topilmadi' });

    const newEnd = new Date(Date.now() + Math.max(1, parsed.data.extendDays) * 86400000).toISOString();

    withTransaction(db, () => {
      db.prepare(
        `UPDATE businesses SET status = 'active', blocked_reason = NULL, blocked_at = NULL, updated_at = datetime('now') WHERE id = ?`
      ).run(bizId);
      if (parsed.data.extendDays > 0) {
        db.prepare(
          `UPDATE business_subscriptions
           SET status = 'active', current_period_end = ?, updated_at = datetime('now')
           WHERE business_id = ?`
        ).run(newEnd, bizId);
      }
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'business.activated',
        entityType: 'business',
        entityId: bizId,
        businessId: bizId,
        details: { businessName: biz.name, extendDays: parsed.data.extendDays },
        ipAddress: ip,
      });
    });

    res.json({ ok: true, status: 'active' });
  });

  router.delete('/businesses/:id', requireAdminPermission('businesses:delete'), (req, res) => {
    const bizId = Number(req.params.id);
    if (!Number.isInteger(bizId) || bizId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri biznes ID' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const biz = db.prepare(`SELECT id, name, owner_email FROM businesses WHERE id = ?`).get(bizId) as
      | { id: number; name: string; owner_email: string }
      | undefined;
    if (!biz) return res.status(404).json({ error: 'Biznes topilmadi' });

    withTransaction(db, () => {
      db.prepare(`DELETE FROM businesses WHERE id = ?`).run(bizId);
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'business.deleted_permanently',
        entityType: 'business',
        entityId: bizId,
        businessId: null,
        details: { businessName: biz.name, ownerEmail: biz.owner_email },
        ipAddress: ip,
      });
      writeSystemLog(db, {
        category: 'system',
        severity: 'warning',
        title: 'Biznes butunlay o‘chirildi',
        message: `${biz.name} (${biz.owner_email}) ma‘lumotlari tizimdan o‘chirildi.`,
        actorAdminId: auth.adminId,
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  return router;
}
