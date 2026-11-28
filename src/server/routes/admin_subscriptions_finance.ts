import { Router } from 'express';
import { z } from 'zod';
import { withTransaction } from '../db.ts';
import {
  type AuthedAdminRequest,
  getClientIp,
  requireAdminAuth,
  requireAdminPermission,
  syncSubscriptionStatuses,
  writeAdminAuditLog,
  writeSystemLog,
} from '../security.ts';

export function createAdminSubscriptionsFinanceRouter() {
  const router = Router();
  router.use(requireAdminAuth);

  // ---------------- SUBSCRIPTION PLANS CRUD ----------------
  router.get('/plans', requireAdminPermission('dashboard:view'), (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const plans = db
      .prepare(
        `SELECT sp.*,
                (SELECT COUNT(*) FROM business_subscriptions bs WHERE bs.plan_id = sp.id) AS subscribers_count
         FROM subscription_plans sp
         ORDER BY sp.monthly_price_uzs ASC`
      )
      .all() as any[];

    res.json({
      plans: plans.map((p) => ({
        ...p,
        features: (() => {
          try {
            return JSON.parse(p.features_json || '[]');
          } catch {
            return [];
          }
        })(),
      })),
    });
  });

  router.post('/plans', requireAdminPermission('subscriptions:manage'), (req, res) => {
    const schema = z.object({
      code: z.string().trim().min(2).max(30).transform((s) => s.toUpperCase().replace(/[^A-Z0-9_]/g, '')),
      name: z.string().trim().min(2).max(80),
      description: z.string().trim().max(300).default(''),
      monthlyPriceUzs: z.number().int().min(0),
      annualPriceUzs: z.number().int().min(0),
      durationDays: z.number().int().min(1).max(3650).default(30),
      maxBranches: z.number().int().min(1).max(10000),
      maxEmployees: z.number().int().min(1).max(100000),
      maxProducts: z.number().int().min(1).max(10000000),
      features: z.array(z.string().trim().min(1)).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Tarif ma‘lumotlari noto‘g‘ri' });
    const d = parsed.data;
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    if (db.prepare(`SELECT id FROM subscription_plans WHERE code = ?`).get(d.code)) {
      return res.status(409).json({ error: 'Ushbu tarif kodi allaqachon mavjud' });
    }

    const id = withTransaction(db, () => {
      const info = db
        .prepare(
          `INSERT INTO subscription_plans
           (code, name, description, monthly_price_uzs, annual_price_uzs, duration_days, max_branches, max_employees, max_products, features_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          d.code,
          d.name,
          d.description,
          d.monthlyPriceUzs,
          d.annualPriceUzs,
          d.durationDays,
          d.maxBranches,
          d.maxEmployees,
          d.maxProducts,
          JSON.stringify(d.features)
        );
      const newId = Number(info.lastInsertRowid);
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'plan.created',
        entityType: 'subscription_plan',
        entityId: newId,
        details: { code: d.code, monthlyPriceUzs: d.monthlyPriceUzs },
        ipAddress: ip,
      });
      return newId;
    });

    res.status(201).json({ id });
  });

  router.put('/plans/:id', requireAdminPermission('subscriptions:manage'), (req, res) => {
    const planId = Number(req.params.id);
    if (!Number.isInteger(planId) || planId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri tarif ID' });
    const schema = z.object({
      name: z.string().trim().min(2).max(80),
      description: z.string().trim().max(300).default(''),
      monthlyPriceUzs: z.number().int().min(0),
      annualPriceUzs: z.number().int().min(0),
      durationDays: z.number().int().min(1).max(3650),
      maxBranches: z.number().int().min(1).max(10000),
      maxEmployees: z.number().int().min(1).max(100000),
      maxProducts: z.number().int().min(1).max(10000000),
      features: z.array(z.string().trim().min(1)).default([]),
      isActive: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Tarif ma‘lumotlari noto‘g‘ri' });
    const d = parsed.data;
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    const existing = db.prepare(`SELECT id, code FROM subscription_plans WHERE id = ?`).get(planId) as
      | { id: number; code: string }
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Tarif topilmadi' });

    withTransaction(db, () => {
      db.prepare(
        `UPDATE subscription_plans
         SET name = ?, description = ?, monthly_price_uzs = ?, annual_price_uzs = ?, duration_days = ?,
             max_branches = ?, max_employees = ?, max_products = ?, features_json = ?, is_active = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.name,
        d.description,
        d.monthlyPriceUzs,
        d.annualPriceUzs,
        d.durationDays,
        d.maxBranches,
        d.maxEmployees,
        d.maxProducts,
        JSON.stringify(d.features),
        d.isActive ? 1 : 0,
        planId
      );
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'plan.updated',
        entityType: 'subscription_plan',
        entityId: planId,
        details: { code: existing.code, monthlyPriceUzs: d.monthlyPriceUzs, durationDays: d.durationDays },
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  router.delete('/plans/:id', requireAdminPermission('subscriptions:manage'), (req, res) => {
    const planId = Number(req.params.id);
    if (!Number.isInteger(planId) || planId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri tarif ID' });
    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    const used = (
      db.prepare(`SELECT COUNT(*) AS count FROM business_subscriptions WHERE plan_id = ?`).get(planId) as { count: number }
    ).count;
    if (used > 0) {
      return res.status(409).json({
        error: `Ushbu tarifga ${used} ta biznes ulangan. Avval ularning tarifini o‘zgartiring yoki tarifni faolsizlantiring.`,
      });
    }

    const plan = db.prepare(`SELECT code FROM subscription_plans WHERE id = ?`).get(planId) as { code: string } | undefined;
    if (!plan) return res.status(404).json({ error: 'Tarif topilmadi' });

    withTransaction(db, () => {
      db.prepare(`DELETE FROM subscription_plans WHERE id = ?`).run(planId);
      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'plan.deleted',
        entityType: 'subscription_plan',
        entityId: planId,
        details: { code: plan.code },
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  // ---------------- SUBSCRIPTIONS CONTROL ----------------
  router.get('/subscriptions', requireAdminPermission('dashboard:view'), (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    withTransaction(db, () => {
      syncSubscriptionStatuses(db);
    });

    const filter = String(req.query.filter || 'all');
    const q = String(req.query.q || '').trim().toLowerCase();

    const rows = db
      .prepare(
        `SELECT bs.*, b.name AS business_name, b.owner_name, b.owner_email, b.status AS business_status,
                sp.code AS plan_code, sp.name AS plan_name, sp.monthly_price_uzs, sp.annual_price_uzs,
                sp.duration_days, sp.max_branches, sp.max_employees, sp.max_products
         FROM business_subscriptions bs
         JOIN businesses b ON b.id = bs.business_id
         JOIN subscription_plans sp ON sp.id = bs.plan_id
         ORDER BY bs.current_period_end ASC`
      )
      .all() as any[];

    const nowMs = Date.now();
    const enriched = rows.map((r) => {
      const dueIso = r.status === 'trial' && r.trial_ends_at ? r.trial_ends_at : r.current_period_end;
      const daysRemaining = Math.ceil((new Date(dueIso).getTime() - nowMs) / 86400000);
      return {
        ...r,
        days_remaining: Number.isFinite(daysRemaining) ? daysRemaining : 0,
        effective_price_uzs: r.custom_price_uzs ?? (r.billing_cycle === 'annual' ? r.annual_price_uzs : r.monthly_price_uzs),
        effective_max_branches: r.custom_max_branches ?? r.max_branches,
        effective_max_employees: r.custom_max_employees ?? r.max_employees,
        effective_max_products: r.custom_max_products ?? r.max_products,
      };
    });

    const filtered = enriched.filter((r) => {
      if (filter === 'expiring' && !(r.days_remaining >= 0 && r.days_remaining <= 7 && r.status !== 'cancelled')) return false;
      if (filter === 'expired' && r.status !== 'expired') return false;
      if (filter === 'active' && !['active', 'trial', 'expiring_soon'].includes(r.status)) return false;
      if (filter === 'cancelled' && r.status !== 'cancelled') return false;
      if (!q) return true;
      return (
        (r.business_name || '').toLowerCase().includes(q) ||
        (r.owner_name || '').toLowerCase().includes(q) ||
        (r.plan_name || '').toLowerCase().includes(q)
      );
    });

    res.json({ subscriptions: filtered });
  });

  router.post('/subscriptions/:id/extend', requireAdminPermission('subscriptions:manage'), (req, res) => {
    const subId = Number(req.params.id);
    if (!Number.isInteger(subId) || subId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri obuna ID' });
    const schema = z.object({
      extendDays: z.number().int().min(1).max(3650).default(30),
      planId: z.number().int().positive().optional(),
      recordPayment: z.boolean().default(true),
      paymentAmountUzs: z.number().int().min(0).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Uzaytirish ma‘lumotlari noto‘g‘ri' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);

    const sub = db
      .prepare(
        `SELECT bs.*, sp.code AS plan_code, sp.monthly_price_uzs, b.name AS business_name
         FROM business_subscriptions bs
         JOIN subscription_plans sp ON sp.id = bs.plan_id
         JOIN businesses b ON b.id = bs.business_id
         WHERE bs.id = ?`
      )
      .get(subId) as any;
    if (!sub) return res.status(404).json({ error: 'Obuna topilmadi' });

    const baseMs = Math.max(Date.now(), new Date(sub.current_period_end).getTime() || Date.now());
    const newEnd = new Date(baseMs + parsed.data.extendDays * 86400000).toISOString();

    let targetPlanId = sub.plan_id;
    let targetPlanCode = sub.plan_code;
    let targetPrice = sub.custom_price_uzs ?? sub.monthly_price_uzs;

    if (parsed.data.planId) {
      const p = db.prepare(`SELECT id, code, monthly_price_uzs FROM subscription_plans WHERE id = ?`).get(parsed.data.planId) as any;
      if (!p) return res.status(404).json({ error: 'Tanlangan tarif topilmadi' });
      targetPlanId = p.id;
      targetPlanCode = p.code;
      targetPrice = p.monthly_price_uzs;
    }

    const finalAmount = parsed.data.paymentAmountUzs ?? targetPrice;

    withTransaction(db, () => {
      db.prepare(
        `UPDATE business_subscriptions
         SET plan_id = ?, status = 'active', current_period_end = ?, cancelled_at = NULL, cancel_reason = NULL, updated_at = datetime('now')
         WHERE id = ?`
      ).run(targetPlanId, newEnd, subId);

      db.prepare(
        `UPDATE businesses SET status = 'active', blocked_reason = NULL, blocked_at = NULL, updated_at = datetime('now') WHERE id = ?`
      ).run(sub.business_id);

      if (parsed.data.recordPayment && finalAmount > 0) {
        db.prepare(
          `INSERT INTO subscription_payments (business_id, subscription_id, plan_code, amount_uzs, provider, status, provider_tx_id, paid_at, notes)
           VALUES (?, ?, ?, ?, 'manual_admin', 'successful', ?, datetime('now'), ?)`
        ).run(
          sub.business_id,
          subId,
          targetPlanCode,
          finalAmount,
          `ADM-${Date.now().toString().slice(-6)}`,
          `Super Admin tomonidan ${parsed.data.extendDays} kunga uzaytirildi`
        );
      }

      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'subscription.extended',
        entityType: 'business_subscription',
        entityId: subId,
        businessId: sub.business_id,
        details: { extendDays: parsed.data.extendDays, planCode: targetPlanCode, newEnd },
        ipAddress: ip,
      });
    });

    res.json({ ok: true, currentPeriodEnd: newEnd });
  });

  router.post('/subscriptions/:id/cancel', requireAdminPermission('subscriptions:manage'), (req, res) => {
    const subId = Number(req.params.id);
    if (!Number.isInteger(subId) || subId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri obuna ID' });
    const schema = z.object({
      reason: z.string().trim().min(3).max(300).default('Super Admin tomonidan bekor qilindi'),
      suspendBusiness: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Sabab noto‘g‘ri' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const sub = db.prepare(`SELECT id, business_id FROM business_subscriptions WHERE id = ?`).get(subId) as
      | { id: number; business_id: number }
      | undefined;
    if (!sub) return res.status(404).json({ error: 'Obuna topilmadi' });

    withTransaction(db, () => {
      db.prepare(
        `UPDATE business_subscriptions
         SET status = 'cancelled', auto_renew = 0, cancelled_at = datetime('now'), cancel_reason = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(parsed.data.reason, subId);

      if (parsed.data.suspendBusiness) {
        db.prepare(
          `UPDATE businesses SET status = 'suspended', blocked_reason = ?, blocked_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
        ).run(parsed.data.reason, sub.business_id);
      }

      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'subscription.cancelled',
        entityType: 'business_subscription',
        entityId: subId,
        businessId: sub.business_id,
        details: { reason: parsed.data.reason, suspendBusiness: parsed.data.suspendBusiness },
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  router.patch('/subscriptions/:id/limits', requireAdminPermission('subscriptions:manage'), (req, res) => {
    const subId = Number(req.params.id);
    if (!Number.isInteger(subId) || subId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri obuna ID' });
    const schema = z.object({
      planId: z.number().int().positive().optional(),
      billingCycle: z.enum(['monthly', 'annual', 'custom']).optional(),
      customPriceUzs: z.number().int().min(0).nullable().optional(),
      customMaxBranches: z.number().int().min(1).max(10000).nullable().optional(),
      customMaxEmployees: z.number().int().min(1).max(100000).nullable().optional(),
      customMaxProducts: z.number().int().min(1).max(10000000).nullable().optional(),
      currentPeriodEnd: z.string().trim().min(8).optional(),
      autoRenew: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Limit ma‘lumotlari noto‘g‘ri' });
    const d = parsed.data;

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const sub = db.prepare(`SELECT id, business_id FROM business_subscriptions WHERE id = ?`).get(subId) as
      | { id: number; business_id: number }
      | undefined;
    if (!sub) return res.status(404).json({ error: 'Obuna topilmadi' });

    withTransaction(db, () => {
      db.prepare(
        `UPDATE business_subscriptions
         SET plan_id = COALESCE(?, plan_id),
             billing_cycle = COALESCE(?, billing_cycle),
             custom_price_uzs = ?,
             custom_max_branches = ?,
             custom_max_employees = ?,
             custom_max_products = ?,
             current_period_end = COALESCE(?, current_period_end),
             auto_renew = COALESCE(?, auto_renew),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.planId ?? null,
        d.billingCycle ?? null,
        d.customPriceUzs === undefined ? null : d.customPriceUzs,
        d.customMaxBranches === undefined ? null : d.customMaxBranches,
        d.customMaxEmployees === undefined ? null : d.customMaxEmployees,
        d.customMaxProducts === undefined ? null : d.customMaxProducts,
        d.currentPeriodEnd ?? null,
        d.autoRenew === undefined ? null : d.autoRenew ? 1 : 0,
        subId
      );

      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'subscription.limits_updated',
        entityType: 'business_subscription',
        entityId: subId,
        businessId: sub.business_id,
        details: d,
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  // ---------------- FINANCIAL CONTROL ----------------
  router.get('/finance', requireAdminPermission('finance:view'), (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const statusFilter = String(req.query.status || 'all');
    const providerFilter = String(req.query.provider || 'all');
    const q = String(req.query.q || '').trim().toLowerCase();

    const summary = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'successful' THEN amount_uzs ELSE 0 END), 0) AS total_revenue,
           COALESCE(SUM(CASE WHEN status = 'successful' AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now') THEN amount_uzs ELSE 0 END), 0) AS monthly_revenue,
           COALESCE(SUM(CASE WHEN status = 'successful' AND strftime('%Y', created_at) = strftime('%Y', 'now') THEN amount_uzs ELSE 0 END), 0) AS yearly_revenue,
           COALESCE(SUM(CASE WHEN status = 'pending' THEN amount_uzs ELSE 0 END), 0) AS pending_amount,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
           COALESCE(SUM(CASE WHEN status = 'failed' THEN amount_uzs ELSE 0 END), 0) AS failed_amount,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_count,
           SUM(CASE WHEN status = 'successful' THEN 1 ELSE 0 END) AS successful_count,
           COALESCE(SUM(CASE WHEN status = 'refunded' THEN refunded_amount_uzs ELSE 0 END), 0) AS refunded_amount,
           SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END) AS refunded_count
         FROM subscription_payments`
      )
      .get() as any;

    const allPayments = db
      .prepare(
        `SELECT sp.*, b.name AS business_name, b.owner_name, b.owner_email
         FROM subscription_payments sp
         JOIN businesses b ON b.id = sp.business_id
         ORDER BY CASE WHEN sp.status = 'pending' THEN 0 ELSE 1 END, sp.id DESC`
      )
      .all() as any[];

    const filteredPayments = allPayments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (providerFilter !== 'all' && p.provider !== providerFilter) return false;
      if (!q) return true;
      return (
        (p.business_name || '').toLowerCase().includes(q) ||
        (p.owner_name || '').toLowerCase().includes(q) ||
        (p.provider_tx_id || '').toLowerCase().includes(q) ||
        (p.plan_code || '').toLowerCase().includes(q)
      );
    });

    const providerBreakdown = db
      .prepare(
        `SELECT provider,
                COUNT(*) AS tx_count,
                COALESCE(SUM(CASE WHEN status = 'successful' THEN amount_uzs ELSE 0 END), 0) AS total_uzs
         FROM subscription_payments
         GROUP BY provider
         ORDER BY total_uzs DESC`
      )
      .all();

    const monthlySeries = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS month,
                COALESCE(SUM(CASE WHEN status = 'successful' THEN amount_uzs ELSE 0 END), 0) AS revenue,
                COALESCE(SUM(CASE WHEN status = 'refunded' THEN refunded_amount_uzs ELSE 0 END), 0) AS refunds
         FROM subscription_payments
         GROUP BY month
         ORDER BY month ASC`
      )
      .all();

    res.json({
      summary: {
        totalRevenueUzs: Number(summary.total_revenue || 0),
        monthlyRevenueUzs: Number(summary.monthly_revenue || 0),
        yearlyRevenueUzs: Number(summary.yearly_revenue || 0),
        pendingAmountUzs: Number(summary.pending_amount || 0),
        pendingCount: Number(summary.pending_count || 0),
        failedAmountUzs: Number(summary.failed_amount || 0),
        failedCount: Number(summary.failed_count || 0),
        successfulCount: Number(summary.successful_count || 0),
        refundedAmountUzs: Number(summary.refunded_amount || 0),
        refundedCount: Number(summary.refunded_count || 0),
      },
      providerBreakdown,
      monthlySeries,
      payments: filteredPayments,
    });
  });

  router.post('/payments/:id/verify', requireAdminPermission('finance:manage'), (req, res) => {
    const payId = Number(req.params.id);
    if (!Number.isInteger(payId) || payId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri to‘lov ID' });
    const schema = z.object({ action: z.enum(['verify', 'fail']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Noto‘g‘ri amal' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const pay = db.prepare(`SELECT * FROM subscription_payments WHERE id = ?`).get(payId) as any;
    if (!pay) return res.status(404).json({ error: 'To‘lov topilmadi' });

    withTransaction(db, () => {
      if (parsed.data.action === 'verify') {
        db.prepare(`UPDATE subscription_payments SET status = 'successful', paid_at = datetime('now') WHERE id = ?`).run(payId);
        const plan = db.prepare(`SELECT id, annual_price_uzs, duration_days FROM subscription_plans WHERE code = ?`).get(pay.plan_code) as
          | { id: number; annual_price_uzs: number; duration_days: number }
          | undefined;
        const isAnnual = plan && pay.amount_uzs >= plan.annual_price_uzs && plan.annual_price_uzs > 0;
        const days = isAnnual ? 365 : plan?.duration_days ?? 30;
        const newEnd = new Date(Date.now() + days * 86400000).toISOString();

        db.prepare(
          `UPDATE businesses SET status = 'active', blocked_reason = NULL, blocked_at = NULL, updated_at = datetime('now') WHERE id = ?`
        ).run(pay.business_id);
        if (plan) {
          db.prepare(
            `UPDATE business_subscriptions
             SET plan_id = ?, billing_cycle = ?, status = 'active', current_period_end = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(plan.id, isAnnual ? 'annual' : 'monthly', newEnd, pay.subscription_id);
        }
      } else {
        db.prepare(`UPDATE subscription_payments SET status = 'failed' WHERE id = ?`).run(payId);
      }

      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: `payment.${parsed.data.action === 'verify' ? 'verified' : 'marked_failed'}`,
        entityType: 'subscription_payment',
        entityId: payId,
        businessId: pay.business_id,
        details: { amountUzs: pay.amount_uzs, provider: pay.provider },
        ipAddress: ip,
      });
    });

    res.json({ ok: true });
  });

  router.post('/payments/:id/refund', requireAdminPermission('finance:manage'), (req, res) => {
    const payId = Number(req.params.id);
    if (!Number.isInteger(payId) || payId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri to‘lov ID' });
    const schema = z.object({
      amountUzs: z.number().int().positive().optional(),
      reason: z.string().trim().min(3).max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Qaytarish (refund) sababini kiriting' });

    const auth = (req as AuthedAdminRequest).adminAuth!;
    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const pay = db.prepare(`SELECT * FROM subscription_payments WHERE id = ?`).get(payId) as any;
    if (!pay) return res.status(404).json({ error: 'To‘lov topilmadi' });
    if (pay.status !== 'successful') {
      return res.status(400).json({ error: 'Faqat muvaffaqiyatli to‘lovlarni qaytarish (refund) mumkin' });
    }

    const refundAmount = Math.min(pay.amount_uzs, parsed.data.amountUzs ?? pay.amount_uzs);

    withTransaction(db, () => {
      db.prepare(
        `UPDATE subscription_payments
         SET status = 'refunded', refunded_amount_uzs = ?, refund_reason = ?, refunded_at = datetime('now')
         WHERE id = ?`
      ).run(refundAmount, parsed.data.reason, payId);

      writeAdminAuditLog(db, {
        adminId: auth.adminId,
        adminEmail: auth.email,
        action: 'payment.refunded',
        entityType: 'subscription_payment',
        entityId: payId,
        businessId: pay.business_id,
        details: { refundAmount, reason: parsed.data.reason },
        ipAddress: ip,
      });
      writeSystemLog(db, {
        category: 'billing',
        severity: 'warning',
        title: 'To‘lov qaytarildi (Refund)',
        message: `#${payId} to‘lovdan ${refundAmount} UZS qaytarildi: ${parsed.data.reason}`,
        actorAdminId: auth.adminId,
        businessId: pay.business_id,
        ipAddress: ip,
      });
    });

    res.json({ ok: true, refundedAmountUzs: refundAmount });
  });

  router.get('/finance/export', requireAdminPermission('finance:view'), (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const rows = db
      .prepare(
        `SELECT sp.id, b.name AS business_name, b.owner_name, sp.plan_code, sp.amount_uzs, sp.provider, sp.status,
                sp.provider_tx_id, sp.refunded_amount_uzs, sp.refund_reason, sp.created_at
         FROM subscription_payments sp
         JOIN businesses b ON b.id = sp.business_id
         ORDER BY sp.id DESC`
      )
      .all() as any[];

    const escapeCsv = (val: any) => {
      const s = String(val ?? '');
      if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const header = ['ID', 'Biznes', 'Egasi', 'Tarif', 'Summa (UZS)', 'Usul', 'Holat', 'Tranzaksiya ID', 'Qaytarilgan (UZS)', 'Sana'];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.business_name,
          r.owner_name,
          r.plan_code,
          r.amount_uzs,
          r.provider,
          r.status,
          r.provider_tx_id || '',
          r.refunded_amount_uzs || 0,
          r.created_at,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="bizneshub-moliya-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send('\uFEFF' + lines.join('\n'));
  });

  return router;
}
