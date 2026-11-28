import { Router } from 'express';
import { z } from 'zod';
import { ensureMainBranchForBusiness, withTransaction } from '../db.ts';
import {
  type AuthedAdminRequest,
  createStoreSession,
  getClientIp,
  hashPassword,
  hashToken,
  requireStoreScope,
  resolveStoreAuth,
  syncSubscriptionStatuses,
  verifyPassword,
  writeSystemLog,
} from '../security.ts';

function getStoreLimits(db: AuthedAdminRequest['db'], businessId: number) {
  const row = db
    .prepare(
      `SELECT bs.custom_max_branches, bs.custom_max_employees, bs.custom_max_products,
              sp.max_branches, sp.max_employees, sp.max_products, sp.name AS plan_name, sp.code AS plan_code,
              bs.status AS subscription_status, bs.current_period_end
       FROM business_subscriptions bs
       JOIN subscription_plans sp ON sp.id = bs.plan_id
       WHERE bs.business_id = ?`
    )
    .get(businessId) as any;

  return {
    maxBranches: Number(row?.custom_max_branches ?? row?.max_branches ?? 1),
    maxEmployees: Number(row?.custom_max_employees ?? row?.max_employees ?? 5),
    maxProducts: Number(row?.custom_max_products ?? row?.max_products ?? 1000),
    planName: row?.plan_name || 'Starter',
    planCode: row?.plan_code || 'STARTER',
    subscriptionStatus: row?.subscription_status || 'trial',
    currentPeriodEnd: row?.current_period_end || null,
  };
}

export function createStoreRouter() {
  const router = Router();

  // ---------------- STORE OWNER AUTH & PUBLIC REGISTRATION ----------------
  router.get('/auth/public-options', (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const settings = db
      .prepare(`SELECT platform_name, registration_enabled FROM platform_settings WHERE id = 1`)
      .get() as { platform_name: string; registration_enabled: number } | undefined;
    const plans = db
      .prepare(`SELECT code, name, monthly_price_uzs FROM subscription_plans WHERE is_active = 1 ORDER BY monthly_price_uzs ASC`)
      .all();

    res.json({
      platformName: settings?.platform_name || 'BiznesHub',
      registrationEnabled: settings?.registration_enabled === 1,
      plans,
    });
  });

  router.post('/auth/login', (req, res) => {
    const schema = z.object({
      email: z.string().trim().email('Email noto‘g‘ri').toLowerCase(),
      password: z.string().min(1, 'Parolni kiriting'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Kirish ma‘lumotlari noto‘g‘ri' });
    }

    const db = (req as AuthedAdminRequest).db;
    const ip = getClientIp(req);
    const ua = req.headers['user-agent'] || '';

    withTransaction(db, () => {
      syncSubscriptionStatuses(db);
    });

    const biz = db
      .prepare(
        `SELECT b.*, bs.status AS subscription_status, bs.current_period_end,
                sp.name AS plan_name, sp.code AS plan_code
         FROM businesses b
         LEFT JOIN business_subscriptions bs ON bs.business_id = b.id
         LEFT JOIN subscription_plans sp ON sp.id = bs.plan_id
         WHERE lower(b.owner_email) = lower(?)`
      )
      .get(parsed.data.email) as any;

    if (!biz || !biz.owner_password_hash || !biz.owner_password_salt) {
      return res.status(401).json({ error: 'Biznes hisobi topilmadi yoki do‘kon paroli o‘rnatilmagan' });
    }

    if (!verifyPassword(parsed.data.password, biz.owner_password_hash, biz.owner_password_salt)) {
      return res.status(401).json({ error: 'Email yoki parol noto‘g‘ri' });
    }

    if (biz.status === 'pending_approval') {
      return res.status(403).json({
        error: 'Biznesingiz hali Super Admin tomonidan tasdiqlanmagan. Tasdiqlangandan keyin kira olasiz.',
      });
    }
    if (biz.status === 'suspended' || biz.status === 'rejected') {
      return res.status(403).json({
        error: biz.blocked_reason || 'Biznes hisobi bloklangan. Super Admin bilan bog‘laning.',
      });
    }
    if (biz.subscription_status === 'expired' || biz.subscription_status === 'cancelled') {
      return res.status(403).json({
        error: 'Obuna muddati tugagan. Faoliyatni davom ettirish uchun to‘lovni amalga oshiring.',
      });
    }

    ensureMainBranchForBusiness(db, biz.id, biz.city, biz.owner_phone || '');
    const token = createStoreSession(db, biz.id, biz.owner_name, biz.owner_email, ip, ua, 24);
    const limits = getStoreLimits(db, biz.id);

    res.json({
      token,
      store: {
        mode: 'owner',
        businessId: biz.id,
        businessName: biz.name,
        ownerName: biz.owner_name,
        ownerEmail: biz.owner_email,
        businessType: biz.business_type,
        city: biz.city,
        status: biz.status,
        ...limits,
      },
    });
  });

  router.post('/auth/register', (req, res) => {
    const db = (req as AuthedAdminRequest).db;
    const settings = db
      .prepare(`SELECT registration_enabled, default_trial_days FROM platform_settings WHERE id = 1`)
      .get() as { registration_enabled: number; default_trial_days: number } | undefined;

    if (settings && settings.registration_enabled === 0) {
      return res.status(403).json({ error: 'Yangi biznes ro‘yxatdan o‘tishi vaqtincha yopilgan' });
    }

    const schema = z.object({
      name: z.string().trim().min(2, 'Do‘kon nomi kamida 2 ta belgi bo‘lsin').max(120),
      ownerName: z.string().trim().min(2, 'Ismingizni kiriting').max(100),
      ownerEmail: z.string().trim().email('Email manzili noto‘g‘ri').toLowerCase(),
      ownerPhone: z.string().trim().min(7, 'Telefon raqamini kiriting').max(32),
      businessType: z.string().trim().min(2).max(80).default('Chakana savdo'),
      city: z.string().trim().min(2).max(60).default('Toshkent'),
      planCode: z.string().trim().min(2).max(40).default('STARTER'),
      password: z.string().min(6, 'Parol kamida 6 ta belgi bo‘lsin').max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Ro‘yxatdan o‘tish ma‘lumotlari noto‘g‘ri' });
    }

    const data = parsed.data;
    const exists = db.prepare(`SELECT id FROM businesses WHERE lower(owner_email) = lower(?)`).get(data.ownerEmail);
    if (exists) {
      return res.status(409).json({ error: 'Bu email bilan biznes allaqachon ro‘yxatdan o‘tgan' });
    }

    const plan = db
      .prepare(`SELECT id, code, name FROM subscription_plans WHERE code = ? AND is_active = 1`)
      .get(data.planCode) as { id: number; code: string; name: string } | undefined;
    const fallbackPlan =
      plan ||
      (db.prepare(`SELECT id, code, name FROM subscription_plans ORDER BY monthly_price_uzs ASC LIMIT 1`).get() as
        | { id: number; code: string; name: string }
        | undefined);
    if (!fallbackPlan) return res.status(500).json({ error: 'Tarif rejalari topilmadi' });

    const baseSlug =
      data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'magazin';
    let slug = baseSlug;
    let suffix = 1;
    while (db.prepare(`SELECT id FROM businesses WHERE slug = ?`).get(slug)) {
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }

    const trialDays = Math.max(1, settings?.default_trial_days ?? 14);
    const trialEnd = new Date(Date.now() + trialDays * 86400000).toISOString();
    const { hash, salt } = hashPassword(data.password);
    const ip = getClientIp(req);
    const ua = req.headers['user-agent'] || '';

    let newBizId = 0;
    withTransaction(db, () => {
      const resBiz = db
        .prepare(
          `INSERT INTO businesses (
             name, slug, owner_name, owner_email, owner_phone, business_type, city, status,
             users_count, branches_count, owner_password_hash, owner_password_salt
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 1, 1, ?, ?)`
        )
        .run(data.name, slug, data.ownerName, data.ownerEmail, data.ownerPhone, data.businessType, data.city, hash, salt);
      newBizId = Number(resBiz.lastInsertRowid);
      ensureMainBranchForBusiness(db, newBizId, data.city, data.ownerPhone);

      db.prepare(
        `INSERT INTO business_subscriptions (business_id, plan_id, billing_cycle, status, trial_ends_at, current_period_end)
         VALUES (?, ?, 'monthly', 'trial', ?, ?)`
      ).run(newBizId, fallbackPlan.id, trialEnd, trialEnd);

      db.prepare(
        `INSERT INTO system_notifications (title, message, severity, entity_type, entity_id)
         VALUES ('Yangi biznes qo‘shildi', ?, 'info', 'business', ?)`
      ).run(`${data.name} (${data.ownerName}) platformada ro‘yxatdan o‘tdi.`, String(newBizId));

      writeSystemLog(db, {
        category: 'system',
        severity: 'info',
        title: 'Yangi biznes yaratildi',
        message: `${data.name} (${data.ownerEmail}) o‘z do‘konini ochdi.`,
        businessId: newBizId,
        ipAddress: ip,
      });
    });

    const token = createStoreSession(db, newBizId, data.ownerName, data.ownerEmail, ip, ua, 24);
    const limits = getStoreLimits(db, newBizId);

    res.status(201).json({
      ok: true,
      token,
      message: 'Biznesingiz muvaffaqiyatli yaratildi!',
      store: {
        mode: 'owner',
        businessId: newBizId,
        businessName: data.name,
        ownerName: data.ownerName,
        ownerEmail: data.ownerEmail,
        businessType: data.businessType,
        city: data.city,
        status: 'active',
        ...limits,
      },
    });
  });

  router.get('/auth/me', requireStoreScope, (req, res) => {
    const authed = req as AuthedAdminRequest;
    const store = authed.storeAuth!;
    const db = authed.db;
    const biz = db.prepare(`SELECT * FROM businesses WHERE id = ?`).get(store.businessId) as any;
    const limits = getStoreLimits(db, store.businessId);
    res.json({
      store: {
        mode: store.mode,
        businessId: biz.id,
        businessName: biz.name,
        ownerName: biz.owner_name,
        ownerEmail: biz.owner_email,
        businessType: biz.business_type,
        city: biz.city,
        status: biz.status,
        ...limits,
      },
    });
  });

  router.post('/auth/logout', (req, res) => {
    const header = req.headers.authorization;
    const db = (req as AuthedAdminRequest).db;
    if (header && header.startsWith('Bearer ')) {
      const rawToken = header.slice('Bearer '.length).trim();
      if (rawToken && resolveStoreAuth(db, rawToken)) {
        db.prepare(`DELETE FROM store_sessions WHERE token_hash = ?`).run(hashToken(rawToken));
      }
    }
    res.json({ ok: true });
  });

  // ---------------- STORE OPERATIONS (TENANT-ISOLATED) ----------------
  router.use(requireStoreScope);

  router.get('/overview', (req, res) => {
    const authed = req as AuthedAdminRequest;
    const db = authed.db;
    const businessId = authed.storeAuth!.businessId;
    const biz = db.prepare(`SELECT * FROM businesses WHERE id = ?`).get(businessId) as any;
    ensureMainBranchForBusiness(db, businessId, biz?.city || 'Toshkent', biz?.owner_phone || '');
    const limits = getStoreLimits(db, businessId);

    const salesStats = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN date(created_at) = date('now') THEN total_uzs ELSE 0 END), 0) AS today_revenue,
           SUM(CASE WHEN date(created_at) = date('now') THEN 1 ELSE 0 END) AS today_sales_count,
           COALESCE(SUM(CASE WHEN datetime(created_at) >= datetime('now', '-30 days') THEN total_uzs ELSE 0 END), 0) AS month_revenue,
           COUNT(*) AS total_sales_count,
           COALESCE(SUM(total_uzs), 0) AS all_time_revenue
         FROM store_sales WHERE business_id = ?`
      )
      .get(businessId) as any;

    const profitStats = db
      .prepare(
        `SELECT COALESCE(SUM((si.unit_price_uzs - si.cost_price_uzs) * si.quantity), 0) AS gross_profit_30d
         FROM store_sale_items si
         JOIN store_sales s ON s.id = si.sale_id
         WHERE si.business_id = ? AND datetime(s.created_at) >= datetime('now', '-30 days')`
      )
      .get(businessId) as any;

    const prodStats = db
      .prepare(
        `SELECT COUNT(*) AS total_products,
                SUM(CASE WHEN is_active = 1 AND stock_qty <= min_stock_qty THEN 1 ELSE 0 END) AS low_stock_count,
                COALESCE(SUM(stock_qty * cost_price_uzs), 0) AS inventory_cost_uzs
         FROM store_products WHERE business_id = ?`
      )
      .get(businessId) as any;

    const custStats = db
      .prepare(
        `SELECT COUNT(*) AS total_customers, COALESCE(SUM(debt_uzs), 0) AS total_debt_uzs
         FROM store_customers WHERE business_id = ?`
      )
      .get(businessId) as any;

    const branchCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM store_branches WHERE business_id = ?`).get(businessId) as { c: number }
    ).c;
    const empCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM store_employees WHERE business_id = ?`).get(businessId) as { c: number }
    ).c;

    const lowStockProducts = db
      .prepare(
        `SELECT id, name, sku, category, stock_qty, min_stock_qty, unit, sale_price_uzs
         FROM store_products
         WHERE business_id = ? AND is_active = 1 AND stock_qty <= min_stock_qty
         ORDER BY stock_qty ASC LIMIT 8`
      )
      .all(businessId);

    const recentSales = db
      .prepare(
        `SELECT s.*, c.full_name AS customer_name, b.name AS branch_name
         FROM store_sales s
         LEFT JOIN store_customers c ON c.id = s.customer_id
         LEFT JOIN store_branches b ON b.id = s.branch_id
         WHERE s.business_id = ?
         ORDER BY s.id DESC LIMIT 10`
      )
      .all(businessId);

    const dailyChart = db
      .prepare(
        `SELECT date(created_at) AS day, COALESCE(SUM(total_uzs), 0) AS revenue, COUNT(*) AS orders
         FROM store_sales
         WHERE business_id = ? AND datetime(created_at) >= datetime('now', '-14 days')
         GROUP BY day ORDER BY day ASC`
      )
      .all(businessId);

    res.json({
      business: {
        id: biz.id,
        name: biz.name,
        ownerName: biz.owner_name,
        ownerEmail: biz.owner_email,
        businessType: biz.business_type,
        city: biz.city,
        status: biz.status,
      },
      limits: {
        ...limits,
        usedBranches: branchCount,
        usedEmployees: empCount,
        usedProducts: Number(prodStats.total_products || 0),
      },
      kpis: {
        todayRevenueUzs: Number(salesStats.today_revenue || 0),
        todaySalesCount: Number(salesStats.today_sales_count || 0),
        monthRevenueUzs: Number(salesStats.month_revenue || 0),
        grossProfit30dUzs: Number(profitStats.gross_profit_30d || 0),
        totalProducts: Number(prodStats.total_products || 0),
        lowStockCount: Number(prodStats.low_stock_count || 0),
        inventoryCostUzs: Number(prodStats.inventory_cost_uzs || 0),
        totalCustomers: Number(custStats.total_customers || 0),
        totalDebtUzs: Number(custStats.total_debt_uzs || 0),
      },
      lowStockProducts,
      recentSales,
      dailyChart,
    });
  });

  // ---------------- PRODUCTS ----------------
  router.get('/products', (req, res) => {
    const authed = req as AuthedAdminRequest;
    const businessId = authed.storeAuth!.businessId;
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || 'all');

    const rows = authed.db
      .prepare(`SELECT * FROM store_products WHERE business_id = ? ORDER BY id DESC`)
      .all(businessId) as any[];

    const categories = Array.from(new Set(rows.map((r) => r.category).filter(Boolean)));
    const filtered = rows.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });

    res.json({ products: filtered, categories });
  });

  router.post('/products', (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2, 'Mahsulot nomini kiriting').max(140),
      sku: z.string().trim().max(60).optional().default(''),
      barcode: z.string().trim().max(60).optional().default(''),
      category: z.string().trim().min(1).max(60).default('Umumiy'),
      unit: z.string().trim().min(1).max(20).default('dona'),
      costPriceUzs: z.number().int().min(0).default(0),
      salePriceUzs: z.number().int().min(0),
      stockQty: z.number().min(0).default(0),
      minStockQty: z.number().min(0).default(5),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Mahsulot ma‘lumotlari noto‘g‘ri' });
    }

    const authed = req as AuthedAdminRequest;
    const db = authed.db;
    const store = authed.storeAuth!;
    const limits = getStoreLimits(db, store.businessId);
    const currentCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM store_products WHERE business_id = ?`).get(store.businessId) as { c: number }
    ).c;

    if (currentCount >= limits.maxProducts) {
      return res.status(403).json({
        error: `Tarif bo‘yicha mahsulotlar limiti (${limits.maxProducts} ta) to‘lgan. Tarifni oshiring.`,
      });
    }

    const d = parsed.data;
    let newId = 0;
    withTransaction(db, () => {
      const r = db
        .prepare(
          `INSERT INTO store_products (
             business_id, name, sku, barcode, category, unit, cost_price_uzs, sale_price_uzs, stock_qty, min_stock_qty
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          store.businessId,
          d.name,
          d.sku,
          d.barcode,
          d.category,
          d.unit,
          d.costPriceUzs,
          d.salePriceUzs,
          d.stockQty,
          d.minStockQty
        );
      newId = Number(r.lastInsertRowid);
      if (d.stockQty > 0) {
        db.prepare(
          `INSERT INTO store_stock_movements (business_id, product_id, movement_type, quantity, note, actor_name)
           VALUES (?, ?, 'in', ?, 'Boshlang‘ich qoldiq', ?)`
        ).run(store.businessId, newId, d.stockQty, store.actorName);
      }
    });

    res.status(201).json({ ok: true, id: newId });
  });

  router.put('/products/:id', (req, res) => {
    const prodId = Number(req.params.id);
    if (!Number.isInteger(prodId) || prodId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID' });

    const schema = z.object({
      name: z.string().trim().min(2).max(140),
      sku: z.string().trim().max(60).optional().default(''),
      barcode: z.string().trim().max(60).optional().default(''),
      category: z.string().trim().min(1).max(60),
      unit: z.string().trim().min(1).max(20),
      costPriceUzs: z.number().int().min(0),
      salePriceUzs: z.number().int().min(0),
      minStockQty: z.number().min(0),
      isActive: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Ma‘lumotlar noto‘g‘ri' });

    const authed = req as unknown as AuthedAdminRequest;
    const db = authed.db;
    const businessId = authed.storeAuth!.businessId;
    const existing = db
      .prepare(`SELECT id FROM store_products WHERE id = ? AND business_id = ?`)
      .get(prodId, businessId);
    if (!existing) return res.status(404).json({ error: 'Mahsulot topilmadi' });

    const d = parsed.data;
    db.prepare(
      `UPDATE store_products
       SET name = ?, sku = ?, barcode = ?, category = ?, unit = ?,
           cost_price_uzs = ?, sale_price_uzs = ?, min_stock_qty = ?, is_active = ?, updated_at = datetime('now')
       WHERE id = ? AND business_id = ?`
    ).run(
      d.name,
      d.sku,
      d.barcode,
      d.category,
      d.unit,
      d.costPriceUzs,
      d.salePriceUzs,
      d.minStockQty,
      d.isActive ? 1 : 0,
      prodId,
      businessId
    );

    res.json({ ok: true });
  });

  router.delete('/products/:id', (req, res) => {
    const prodId = Number(req.params.id);
    if (!Number.isInteger(prodId) || prodId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID' });

    const authed = req as unknown as AuthedAdminRequest;
    const r = authed.db
      .prepare(`DELETE FROM store_products WHERE id = ? AND business_id = ?`)
      .run(prodId, authed.storeAuth!.businessId);
    if (r.changes === 0) return res.status(404).json({ error: 'Mahsulot topilmadi' });
    res.json({ ok: true });
  });

  // ---------------- INVENTORY ----------------
  router.get('/inventory/movements', (req, res) => {
    const authed = req as AuthedAdminRequest;
    const businessId = authed.storeAuth!.businessId;
    const movements = authed.db
      .prepare(
        `SELECT m.*, p.name AS product_name, p.unit, b.name AS branch_name
         FROM store_stock_movements m
         JOIN store_products p ON p.id = m.product_id
         LEFT JOIN store_branches b ON b.id = m.branch_id
         WHERE m.business_id = ?
         ORDER BY m.id DESC LIMIT 60`
      )
      .all(businessId);
    res.json({ movements });
  });

  router.post('/inventory/adjust', (req, res) => {
    const schema = z.object({
      productId: z.number().int().positive(),
      movementType: z.enum(['in', 'out', 'adjustment']),
      quantity: z.number().positive(),
      note: z.string().trim().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Miqdor va mahsulotni to‘g‘ri kiriting' });

    const authed = req as AuthedAdminRequest;
    const db = authed.db;
    const store = authed.storeAuth!;
    const prod = db
      .prepare(`SELECT id, stock_qty FROM store_products WHERE id = ? AND business_id = ?`)
      .get(parsed.data.productId, store.businessId) as { id: number; stock_qty: number } | undefined;
    if (!prod) return res.status(404).json({ error: 'Mahsulot topilmadi' });

    const nextQty =
      parsed.data.movementType === 'in'
        ? prod.stock_qty + parsed.data.quantity
        : parsed.data.movementType === 'out'
          ? Math.max(0, prod.stock_qty - parsed.data.quantity)
          : parsed.data.quantity;

    withTransaction(db, () => {
      db.prepare(`UPDATE store_products SET stock_qty = ?, updated_at = datetime('now') WHERE id = ? AND business_id = ?`).run(
        nextQty,
        prod.id,
        store.businessId
      );
      db.prepare(
        `INSERT INTO store_stock_movements (business_id, product_id, movement_type, quantity, note, actor_name)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(store.businessId, prod.id, parsed.data.movementType, parsed.data.quantity, parsed.data.note, store.actorName);
    });

    res.json({ ok: true, stockQty: nextQty });
  });

  // ---------------- CUSTOMERS & DEBT ----------------
  router.get('/customers', (req, res) => {
    const authed = req as AuthedAdminRequest;
    const q = String(req.query.q || '').trim().toLowerCase();
    const rows = authed.db
      .prepare(`SELECT * FROM store_customers WHERE business_id = ? ORDER BY id DESC`)
      .all(authed.storeAuth!.businessId) as any[];
    const filtered = q
      ? rows.filter((c) => (c.full_name || '').toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q))
      : rows;
    res.json({ customers: filtered });
  });

  router.post('/customers', (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Mijoz ismini kiriting').max(120),
      phone: z.string().trim().max(32).optional().default(''),
      notes: z.string().trim().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Ma‘lumot noto‘g‘ri' });

    const authed = req as AuthedAdminRequest;
    const r = authed.db
      .prepare(`INSERT INTO store_customers (business_id, full_name, phone, notes) VALUES (?, ?, ?, ?)`)
      .run(authed.storeAuth!.businessId, parsed.data.fullName, parsed.data.phone, parsed.data.notes);
    res.status(201).json({ ok: true, id: Number(r.lastInsertRowid) });
  });

  router.post('/customers/:id/pay-debt', (req, res) => {
    const custId = Number(req.params.id);
    if (!Number.isInteger(custId) || custId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri mijoz ID' });
    const schema = z.object({ amountUzs: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'To‘lov summasini kiriting' });

    const authed = req as unknown as AuthedAdminRequest;
    const db = authed.db;
    const cust = db
      .prepare(`SELECT id, debt_uzs FROM store_customers WHERE id = ? AND business_id = ?`)
      .get(custId, authed.storeAuth!.businessId) as { id: number; debt_uzs: number } | undefined;
    if (!cust) return res.status(404).json({ error: 'Mijoz topilmadi' });

    const nextDebt = Math.max(0, cust.debt_uzs - parsed.data.amountUzs);
    db.prepare(`UPDATE store_customers SET debt_uzs = ? WHERE id = ? AND business_id = ?`).run(
      nextDebt,
      custId,
      authed.storeAuth!.businessId
    );
    res.json({ ok: true, debtUzs: nextDebt });
  });

  // ---------------- BRANCHES & EMPLOYEES ----------------
  router.get('/branches-staff', (req, res) => {
    const authed = req as AuthedAdminRequest;
    const db = authed.db;
    const businessId = authed.storeAuth!.businessId;
    ensureMainBranchForBusiness(db, businessId);
    const branches = db.prepare(`SELECT * FROM store_branches WHERE business_id = ? ORDER BY is_main DESC, id ASC`).all(businessId);
    const employees = db
      .prepare(
        `SELECT e.*, b.name AS branch_name
         FROM store_employees e
         LEFT JOIN store_branches b ON b.id = e.branch_id
         WHERE e.business_id = ? ORDER BY e.id DESC`
      )
      .all(businessId);
    const limits = getStoreLimits(db, businessId);
    res.json({ branches, employees, limits });
  });

  router.post('/branches', (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      code: z.string().trim().min(2).max(30),
      address: z.string().trim().max(200).optional().default(''),
      phone: z.string().trim().max(32).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Filial ma‘lumotlari noto‘g‘ri' });

    const authed = req as AuthedAdminRequest;
    const db = authed.db;
    const businessId = authed.storeAuth!.businessId;
    const limits = getStoreLimits(db, businessId);
    const count = (
      db.prepare(`SELECT COUNT(*) AS c FROM store_branches WHERE business_id = ?`).get(businessId) as { c: number }
    ).c;

    if (count >= limits.maxBranches) {
      return res.status(403).json({
        error: `Tarif bo‘yicha filiallar limiti (${limits.maxBranches} ta) to‘lgan.`,
      });
    }

    let id = 0;
    withTransaction(db, () => {
      const r = db
        .prepare(`INSERT INTO store_branches (business_id, name, code, address, phone) VALUES (?, ?, ?, ?, ?)`)
        .run(businessId, parsed.data.name, parsed.data.code.toUpperCase(), parsed.data.address, parsed.data.phone);
      id = Number(r.lastInsertRowid);
      db.prepare(`UPDATE businesses SET branches_count = ?, updated_at = datetime('now') WHERE id = ?`).run(
        count + 1,
        businessId
      );
    });
    res.status(201).json({ ok: true, id });
  });

  router.post('/employees', (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      phone: z.string().trim().max(32).optional().default(''),
      role: z.enum(['manager', 'cashier', 'warehouse']).default('cashier'),
      branchId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Xodim ma‘lumotlari noto‘g‘ri' });

    const authed = req as AuthedAdminRequest;
    const db = authed.db;
    const businessId = authed.storeAuth!.businessId;
    const limits = getStoreLimits(db, businessId);
    const count = (
      db.prepare(`SELECT COUNT(*) AS c FROM store_employees WHERE business_id = ?`).get(businessId) as { c: number }
    ).c;

    if (count >= limits.maxEmployees) {
      return res.status(403).json({
        error: `Tarif bo‘yicha xodimlar limiti (${limits.maxEmployees} ta) to‘lgan.`,
      });
    }

    let branchId = parsed.data.branchId ?? null;
    if (branchId) {
      const b = db.prepare(`SELECT id FROM store_branches WHERE id = ? AND business_id = ?`).get(branchId, businessId);
      if (!b) return res.status(400).json({ error: 'Tanlangan filial topilmadi' });
    }

    let id = 0;
    withTransaction(db, () => {
      const r = db
        .prepare(`INSERT INTO store_employees (business_id, branch_id, full_name, phone, role) VALUES (?, ?, ?, ?, ?)`)
        .run(businessId, branchId, parsed.data.fullName, parsed.data.phone, parsed.data.role);
      id = Number(r.lastInsertRowid);
      db.prepare(`UPDATE businesses SET users_count = MAX(1, ?), updated_at = datetime('now') WHERE id = ?`).run(
        count + 1,
        businessId
      );
    });
    res.status(201).json({ ok: true, id });
  });

  router.delete('/employees/:id', (req, res) => {
    const empId = Number(req.params.id);
    if (!Number.isInteger(empId) || empId <= 0) return res.status(400).json({ error: 'Noto‘g‘ri xodim ID' });
    const authed = req as unknown as AuthedAdminRequest;
    const businessId = authed.storeAuth!.businessId;
    const r = authed.db.prepare(`DELETE FROM store_employees WHERE id = ? AND business_id = ?`).run(empId, businessId);
    if (r.changes === 0) return res.status(404).json({ error: 'Xodim topilmadi' });
    const count = (
      authed.db.prepare(`SELECT COUNT(*) AS c FROM store_employees WHERE business_id = ?`).get(businessId) as { c: number }
    ).c;
    authed.db.prepare(`UPDATE businesses SET users_count = MAX(1, ?) WHERE id = ?`).run(count, businessId);
    res.json({ ok: true });
  });

  // ---------------- POS SALES ----------------
  router.get('/sales', (req, res) => {
    const authed = req as AuthedAdminRequest;
    const businessId = authed.storeAuth!.businessId;
    const sales = authed.db
      .prepare(
        `SELECT s.*, c.full_name AS customer_name, b.name AS branch_name
         FROM store_sales s
         LEFT JOIN store_customers c ON c.id = s.customer_id
         LEFT JOIN store_branches b ON b.id = s.branch_id
         WHERE s.business_id = ?
         ORDER BY s.id DESC LIMIT 60`
      )
      .all(businessId) as any[];

    const items = authed.db
      .prepare(`SELECT * FROM store_sale_items WHERE business_id = ? ORDER BY id DESC LIMIT 300`)
      .all(businessId) as any[];

    const itemsBySale = new Map<number, any[]>();
    for (const it of items) {
      const list = itemsBySale.get(it.sale_id) || [];
      list.push(it);
      itemsBySale.set(it.sale_id, list);
    }

    res.json({
      sales: sales.map((s) => ({ ...s, items: itemsBySale.get(s.id) || [] })),
    });
  });

  router.post('/sales', (req, res) => {
    const schema = z.object({
      branchId: z.number().int().positive().nullable().optional(),
      customerId: z.number().int().positive().nullable().optional(),
      discountUzs: z.number().int().min(0).default(0),
      paidUzs: z.number().int().min(0).optional(),
      paymentMethod: z.enum(['cash', 'card', 'click_payme', 'debt', 'mixed']).default('cash'),
      notes: z.string().trim().max(240).optional().default(''),
      items: z
        .array(
          z.object({
            productId: z.number().int().positive(),
            quantity: z.number().positive(),
          })
        )
        .min(1, 'Savat bo‘sh'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Sotuv ma‘lumotlari noto‘g‘ri' });
    }

    const authed = req as AuthedAdminRequest;
    const db = authed.db;
    const store = authed.storeAuth!;
    const businessId = store.businessId;
    const d = parsed.data;

    let branchId = d.branchId || ensureMainBranchForBusiness(db, businessId);
    const branchCheck = db.prepare(`SELECT id FROM store_branches WHERE id = ? AND business_id = ?`).get(branchId, businessId);
    if (!branchCheck) return res.status(400).json({ error: 'Filial topilmadi' });

    if (d.customerId) {
      const custCheck = db.prepare(`SELECT id FROM store_customers WHERE id = ? AND business_id = ?`).get(d.customerId, businessId);
      if (!custCheck) return res.status(400).json({ error: 'Mijoz topilmadi' });
    }

    const resolvedItems: Array<{
      productId: number;
      name: string;
      qty: number;
      unitPrice: number;
      costPrice: number;
      stockQty: number;
      lineTotal: number;
    }> = [];

    let subtotalUzs = 0;
    for (const item of d.items) {
      const prod = db
        .prepare(`SELECT id, name, sale_price_uzs, cost_price_uzs, stock_qty FROM store_products WHERE id = ? AND business_id = ?`)
        .get(item.productId, businessId) as any;
      if (!prod) return res.status(404).json({ error: `Mahsulot #${item.productId} topilmadi` });
      if (prod.stock_qty < item.quantity) {
        return res.status(400).json({ error: `"${prod.name}" omborda yetarli emas (qoldiq: ${prod.stock_qty})` });
      }
      const lineTotal = Math.round(prod.sale_price_uzs * item.quantity);
      subtotalUzs += lineTotal;
      resolvedItems.push({
        productId: prod.id,
        name: prod.name,
        qty: item.quantity,
        unitPrice: prod.sale_price_uzs,
        costPrice: prod.cost_price_uzs,
        stockQty: prod.stock_qty,
        lineTotal,
      });
    }

    const discountUzs = Math.min(subtotalUzs, d.discountUzs);
    const totalUzs = Math.max(0, subtotalUzs - discountUzs);
    const paidUzs =
      d.paymentMethod === 'debt'
        ? 0
        : d.paidUzs !== undefined
          ? Math.min(totalUzs, d.paidUzs)
          : totalUzs;
    const debtUzs = Math.max(0, totalUzs - paidUzs);

    if (debtUzs > 0 && !d.customerId) {
      return res.status(400).json({ error: 'Nasiya (qarz) sotuv uchun mijozni tanlash shart' });
    }

    const receiptNo = `CHK-${businessId}-${Date.now().toString().slice(-6)}`;
    let saleId = 0;

    withTransaction(db, () => {
      const saleRes = db
        .prepare(
          `INSERT INTO store_sales (
             business_id, branch_id, customer_id, receipt_no, subtotal_uzs, discount_uzs, total_uzs,
             paid_uzs, debt_uzs, payment_method, cashier_name, notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          businessId,
          branchId,
          d.customerId ?? null,
          receiptNo,
          subtotalUzs,
          discountUzs,
          totalUzs,
          paidUzs,
          debtUzs,
          d.paymentMethod,
          store.actorName,
          d.notes
        );
      saleId = Number(saleRes.lastInsertRowid);

      const insertItem = db.prepare(
        `INSERT INTO store_sale_items (
           sale_id, business_id, product_id, product_name, quantity, unit_price_uzs, cost_price_uzs, line_total_uzs
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const updateStock = db.prepare(
        `UPDATE store_products SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ? AND business_id = ?`
      );
      const insertMove = db.prepare(
        `INSERT INTO store_stock_movements (business_id, product_id, branch_id, movement_type, quantity, note, actor_name)
         VALUES (?, ?, ?, 'sale', ?, ?, ?)`
      );

      for (const it of resolvedItems) {
        insertItem.run(saleId, businessId, it.productId, it.name, it.qty, it.unitPrice, it.costPrice, it.lineTotal);
        updateStock.run(it.qty, it.productId, businessId);
        insertMove.run(businessId, it.productId, branchId, it.qty, `Chek ${receiptNo}`, store.actorName);
      }

      if (d.customerId) {
        db.prepare(
          `UPDATE store_customers
           SET total_spent_uzs = total_spent_uzs + ?, debt_uzs = debt_uzs + ?, visits_count = visits_count + 1
           WHERE id = ? AND business_id = ?`
        ).run(totalUzs, debtUzs, d.customerId, businessId);
      }

      db.prepare(`UPDATE businesses SET monthly_gmv_uzs = monthly_gmv_uzs + ?, updated_at = datetime('now') WHERE id = ?`).run(
        totalUzs,
        businessId
      );
    });

    res.status(201).json({ ok: true, id: saleId, receiptNo, totalUzs, paidUzs, debtUzs });
  });

  return router;
}
