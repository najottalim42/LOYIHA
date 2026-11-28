import type { DB } from './db.ts';
import { ensureMainBranchForBusiness, withTransaction } from './db.ts';
import { ADMIN_PERMISSIONS, hashPassword, ROLE_DEFAULT_PERMISSIONS } from './security.ts';

export function seedSystemDefaults(db: DB): void {
  withTransaction(db, () => {
    db.prepare(`INSERT OR IGNORE INTO platform_settings (id) VALUES (1)`).run();

    const plans = [
      {
        code: 'STARTER',
        name: 'Starter',
        description: 'Kichik do‘konlar va yakka tadbirkorlar uchun asosiy tarif',
        monthly: 190000,
        annual: 1900000,
        durationDays: 30,
        branches: 1,
        employees: 5,
        products: 1000,
        features: ['1 ta filial', '5 ta xodim', '1 000 ta mahsulot', 'Asosiy hisobotlar'],
      },
      {
        code: 'BUSINESS',
        name: 'Business',
        description: 'O‘sib borayotgan savdo tarmoqlari uchun muvozanatli reja',
        monthly: 490000,
        annual: 4900000,
        durationDays: 30,
        branches: 3,
        employees: 20,
        products: 10000,
        features: ['3 ta filialgacha', '20 ta xodim', '10 000 ta mahsulot', 'CRM va ombor nazorati'],
      },
      {
        code: 'PRO',
        name: 'Pro',
        description: 'Ko‘p filialli chakana tarmoqlar va tahlil markazi',
        monthly: 990000,
        annual: 9900000,
        durationDays: 30,
        branches: 10,
        employees: 60,
        products: 50000,
        features: ['10 ta filialgacha', '60 ta xodim', '50 000 ta mahsulot', 'Telegram va kengaytirilgan moliya'],
      },
      {
        code: 'ENTERPRISE',
        name: 'Enterprise',
        description: 'Yirik tarmoqlar va distribyutorlar uchun cheksiz imkoniyat',
        monthly: 2490000,
        annual: 24900000,
        durationDays: 30,
        branches: 999,
        employees: 999,
        products: 500000,
        features: ['Cheksiz filiallar', 'Maxsus SLA', 'API & Click/Payme webhook', 'Shaxsiy menejer'],
      },
    ];

    const insertPlan = db.prepare(
      `INSERT OR IGNORE INTO subscription_plans
       (code, name, description, monthly_price_uzs, annual_price_uzs, duration_days, max_branches, max_employees, max_products, features_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of plans) {
      insertPlan.run(
        p.code,
        p.name,
        p.description,
        p.monthly,
        p.annual,
        p.durationDays,
        p.branches,
        p.employees,
        p.products,
        JSON.stringify(p.features)
      );
    }

    const envEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const envPassword = process.env.SUPER_ADMIN_PASSWORD?.trim();
    if (envEmail && envPassword) {
      const existing = db.prepare(`SELECT id FROM admin_users WHERE email = ?`).get(envEmail) as
        | { id: number }
        | undefined;
      const { hash, salt } = hashPassword(envPassword);
      if (!existing) {
        db.prepare(
          `INSERT INTO admin_users (email, password_hash, password_salt, full_name, admin_role, permissions_json, status)
           VALUES (?, ?, ?, 'Platform Owner', 'platform_owner', ?, 'active')`
        ).run(envEmail, hash, salt, JSON.stringify(ADMIN_PERMISSIONS.map((p) => p.code)));
      } else {
        db.prepare(
          `UPDATE admin_users
           SET password_hash = ?, password_salt = ?, status = 'active', failed_login_count = 0, locked_until = NULL, updated_at = datetime('now')
           WHERE id = ?`
        ).run(hash, salt, existing.id);
      }
    }
  });
}

export function seedDevelopmentData(db: DB): void {
  seedSystemDefaults(db);

  const existingAdmins = db.prepare(`SELECT COUNT(*) AS count FROM admin_users`).get() as { count: number };
  if (existingAdmins.count > 0) return;

  withTransaction(db, () => {
    const createAdmin = (
      email: string,
      fullName: string,
      phone: string,
      role: 'platform_owner' | 'billing_admin' | 'operations_admin' | 'support_admin',
      lastLoginDaysAgo = 0
    ) => {
      const { hash, salt } = hashPassword('BiznesAdmin2026!');
      const perms = ROLE_DEFAULT_PERMISSIONS[role];
      const lastLogin = new Date(Date.now() - lastLoginDaysAgo * 86400000).toISOString();
      return Number(
        db
          .prepare(
            `INSERT INTO admin_users (email, password_hash, password_salt, full_name, phone, admin_role, permissions_json, status, last_login_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`
          )
          .run(email, hash, salt, fullName, phone, role, JSON.stringify(perms), lastLogin).lastInsertRowid
      );
    };

    const ownerAdminId = createAdmin('admin@bizneshub.uz', 'Sardorbek Karimov', '+998 90 100 00 01', 'platform_owner', 0);
    const billingAdminId = createAdmin('moliya@bizneshub.uz', 'Dilfuza Rustamova', '+998 90 220 11 22', 'billing_admin', 1);
    const opsAdminId = createAdmin('ops@bizneshub.uz', 'Jasurbek Alimov', '+998 91 330 44 55', 'operations_admin', 2);

    const planRows = db.prepare(`SELECT id, code, monthly_price_uzs FROM subscription_plans`).all() as Array<{
      id: number;
      code: string;
      monthly_price_uzs: number;
    }>;
    const planByCode = Object.fromEntries(planRows.map((p) => [p.code, p]));

    const daysOffsetIso = (days: number) => new Date(Date.now() + days * 86400000).toISOString();
    const daysAgoSql = (days: number) =>
      new Date(Date.now() - days * 86400000).toISOString().replace('T', ' ').slice(0, 19);

    const sampleBusinesses = [
      {
        name: 'Tashkent Style Retail',
        slug: 'tashkent-style',
        owner: 'Azizbek Rahimov',
        email: 'owner@tashkentstyle.uz',
        phone: '+998 90 123 45 67',
        type: 'Kiyim-kechak',
        city: 'Toshkent',
        inn: '309845122',
        status: 'active',
        plan: 'PRO',
        subStatus: 'active',
        cycle: 'monthly',
        periodDays: 22,
        users: 18,
        branches: 4,
        gmv: 145000000,
        createdDaysAgo: 155,
      },
      {
        name: 'Samarqand Tech Market',
        slug: 'samarqand-tech',
        owner: 'Shavkat Mirzayev',
        email: 'shavkat@samtech.uz',
        phone: '+998 91 500 22 11',
        type: 'Elektronika',
        city: 'Samarqand',
        inn: '305112890',
        status: 'active',
        plan: 'ENTERPRISE',
        subStatus: 'active',
        cycle: 'annual',
        periodDays: 240,
        users: 42,
        branches: 7,
        gmv: 420000000,
        createdDaysAgo: 132,
      },
      {
        name: 'Buxoro Ipak Savdo',
        slug: 'buxoro-ipak',
        owner: 'Madina Sharipova',
        email: 'madina@buxoroipak.uz',
        phone: '+998 93 780 90 12',
        type: 'Kiyim-kechak',
        city: 'Buxoro',
        inn: '308223114',
        status: 'active',
        plan: 'BUSINESS',
        subStatus: 'expiring_soon',
        cycle: 'monthly',
        periodDays: 4,
        users: 9,
        branches: 2,
        gmv: 64000000,
        createdDaysAgo: 110,
      },
      {
        name: 'Farg‘ona Kosmetika',
        slug: 'fargona-kosmetika',
        owner: 'Nigora Tursunova',
        email: 'nigora@fargonabeauty.uz',
        phone: '+998 94 410 33 88',
        type: 'Kosmetika',
        city: 'Farg‘ona',
        inn: '307445109',
        status: 'active',
        plan: 'PRO',
        subStatus: 'active',
        cycle: 'monthly',
        periodDays: 18,
        users: 14,
        branches: 3,
        gmv: 98000000,
        createdDaysAgo: 88,
      },
      {
        name: 'Namangan Poyabzal Uyi',
        slug: 'namangan-poyabzal',
        owner: 'Otabek Qodirov',
        email: 'otabek@nampoyabzal.uz',
        phone: '+998 95 612 77 00',
        type: 'Poyabzal',
        city: 'Namangan',
        inn: '306998210',
        status: 'active',
        plan: 'BUSINESS',
        subStatus: 'trial',
        cycle: 'monthly',
        periodDays: 9,
        users: 6,
        branches: 1,
        gmv: 31000000,
        createdDaysAgo: 15,
      },
      {
        name: 'Navoiy Parfumeriya',
        slug: 'navoiy-parfumeriya',
        owner: 'Malika Olimova',
        email: 'owner@navoiyparfum.uz',
        phone: '+998 93 410 77 88',
        type: 'Kosmetika',
        city: 'Navoiy',
        inn: '304771998',
        status: 'suspended',
        blockedReason: 'Oylik obuna to‘lovi muddati o‘tgani sababli tizim tomonidan bloklangan.',
        plan: 'STARTER',
        subStatus: 'expired',
        cycle: 'monthly',
        periodDays: -6,
        users: 4,
        branches: 1,
        gmv: 19500000,
        createdDaysAgo: 70,
      },
      {
        name: 'Andijon Optom Markaz',
        slug: 'andijon-optom',
        owner: 'Boburjon Yusupov',
        email: 'bobur@andijonoptom.uz',
        phone: '+998 90 990 12 45',
        type: 'Ulgurji savdo',
        city: 'Andijon',
        inn: '309112456',
        status: 'active',
        plan: 'PRO',
        subStatus: 'active',
        cycle: 'monthly',
        periodDays: 26,
        users: 23,
        branches: 5,
        gmv: 215000000,
        createdDaysAgo: 44,
      },
      {
        name: 'Xorazm Eko Market',
        slug: 'xorazm-eko',
        owner: 'Jamshid Bekchanov',
        email: 'jamshid@xorazmeko.uz',
        phone: '+998 97 300 88 19',
        type: 'Supermarket',
        city: 'Urganch',
        inn: '309901442',
        status: 'pending_approval',
        plan: 'BUSINESS',
        subStatus: 'trial',
        cycle: 'monthly',
        periodDays: 14,
        users: 3,
        branches: 1,
        gmv: 0,
        createdDaysAgo: 1,
      },
      {
        name: 'Qarshi Mega Elektronika',
        slug: 'qarshi-mega',
        owner: 'Ulug‘bek Xolmatov',
        email: 'ulugbek@qarshimega.uz',
        phone: '+998 91 445 60 70',
        type: 'Elektronika',
        city: 'Qarshi',
        inn: '309981234',
        status: 'pending_approval',
        plan: 'PRO',
        subStatus: 'trial',
        cycle: 'monthly',
        periodDays: 14,
        users: 5,
        branches: 2,
        gmv: 0,
        createdDaysAgo: 0,
      },
      {
        name: 'Nukus Moda Galereyasi',
        slug: 'nukus-moda',
        owner: 'Aygul Saparbaeva',
        email: 'aygul@nukusmoda.uz',
        phone: '+998 93 200 55 11',
        type: 'Kiyim-kechak',
        city: 'Nukus',
        inn: '308774312',
        status: 'suspended',
        blockedReason: 'To‘lov tasdiqlanmadi va obuna bekor qilindi.',
        plan: 'STARTER',
        subStatus: 'cancelled',
        cycle: 'monthly',
        periodDays: -12,
        users: 3,
        branches: 1,
        gmv: 12000000,
        createdDaysAgo: 102,
      },
      {
        name: 'Chorsu Aksessuarlar',
        slug: 'chorsu-aksessuar',
        owner: 'Farrux Sobirov',
        email: 'farrux@chorsushop.uz',
        phone: '+998 99 811 23 90',
        type: 'Chakana savdo',
        city: 'Toshkent',
        inn: '307119002',
        status: 'active',
        plan: 'STARTER',
        subStatus: 'expiring_soon',
        cycle: 'monthly',
        periodDays: 2,
        users: 4,
        branches: 1,
        gmv: 27000000,
        createdDaysAgo: 28,
      },
      {
        name: 'Test Soxta Biznes',
        slug: 'test-soxta',
        owner: 'Noma‘lum Foydalanuvchi',
        email: 'spam@example.uz',
        phone: '+998 90 000 00 00',
        type: 'Chakana savdo',
        city: 'Toshkent',
        inn: '000000000',
        status: 'rejected',
        blockedReason: 'STIR (INN) ma‘lumotlari tasdiqlanmadi',
        plan: 'STARTER',
        subStatus: 'cancelled',
        cycle: 'monthly',
        periodDays: -3,
        users: 1,
        branches: 1,
        gmv: 0,
        createdDaysAgo: 12,
      },
    ];

    const bizIds: Record<string, number> = {};
    const subIds: Record<string, number> = {};

    for (const b of sampleBusinesses) {
      const createdAt = daysAgoSql(b.createdDaysAgo);
      const res = db
        .prepare(
          `INSERT INTO businesses
           (name, slug, owner_name, owner_email, owner_phone, business_type, city, inn, status, blocked_reason, blocked_at, approved_by, approved_at, users_count, branches_count, monthly_gmv_uzs, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          b.name,
          b.slug,
          b.owner,
          b.email,
          b.phone,
          b.type,
          b.city,
          b.inn,
          b.status,
          b.blockedReason ?? null,
          b.status === 'suspended' ? daysAgoSql(2) : null,
          b.status === 'active' ? ownerAdminId : null,
          b.status === 'active' ? createdAt : null,
          b.users,
          b.branches,
          b.gmv,
          createdAt,
          createdAt
        );
      const bizId = Number(res.lastInsertRowid);
      bizIds[b.slug] = bizId;

      const plan = planByCode[b.plan];
      const periodEnd = daysOffsetIso(b.periodDays);
      const trialEnds = b.subStatus === 'trial' ? periodEnd : null;
      const subRes = db
        .prepare(
          `INSERT INTO business_subscriptions
           (business_id, plan_id, billing_cycle, status, auto_renew, started_at, trial_ends_at, current_period_end, cancelled_at, cancel_reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          bizId,
          plan.id,
          b.cycle,
          b.subStatus,
          b.subStatus === 'cancelled' ? 0 : 1,
          createdAt,
          trialEnds,
          periodEnd,
          b.subStatus === 'cancelled' ? daysAgoSql(5) : null,
          b.subStatus === 'cancelled' ? 'Mijoz so‘rovi bilan bekor qilindi' : null
        );
      subIds[b.slug] = Number(subRes.lastInsertRowid);
    }

    // Seed 6 months of realistic subscription payments (UZS) so dashboard & financial charts reflect real database records
    const addPayment = (
      slug: string,
      planCode: string,
      amount: number,
      provider: 'click' | 'payme' | 'uzum' | 'bank_transfer' | 'manual_admin',
      status: 'pending' | 'successful' | 'failed' | 'refunded',
      daysAgo: number,
      txId: string,
      notes: string,
      refundReason?: string
    ) => {
      const createdAt = daysAgoSql(daysAgo);
      db.prepare(
        `INSERT INTO subscription_payments
         (business_id, subscription_id, plan_code, amount_uzs, provider, status, provider_tx_id, refunded_amount_uzs, refund_reason, refunded_at, paid_at, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        bizIds[slug],
        subIds[slug],
        planCode,
        amount,
        provider,
        status,
        txId,
        status === 'refunded' ? amount : 0,
        refundReason ?? null,
        status === 'refunded' ? createdAt : null,
        status === 'successful' || status === 'refunded' ? createdAt : null,
        notes,
        createdAt
      );
    };

    // Historical months (150 -> 35 days ago)
    addPayment('tashkent-style', 'PRO', 990000, 'payme', 'successful', 150, 'PM-2606-101', 'Iyun oyi obuna to‘lovi');
    addPayment('samarqand-tech', 'ENTERPRISE', 2490000, 'bank_transfer', 'successful', 130, 'INV-2607-204', 'Enterprise yillik/boshlang‘ich to‘lov');
    addPayment('tashkent-style', 'PRO', 990000, 'payme', 'successful', 120, 'PM-2607-318', 'Iyul oyi obuna to‘lovi');
    addPayment('buxoro-ipak', 'BUSINESS', 490000, 'click', 'successful', 105, 'CLK-2608-412', 'Avgust oyi Business tarifi');
    addPayment('tashkent-style', 'PRO', 990000, 'payme', 'successful', 90, 'PM-2608-519', 'Avgust oyi Pro tarifi');
    addPayment('fargona-kosmetika', 'PRO', 990000, 'click', 'successful', 85, 'CLK-2609-602', 'Sentabr oyi obunasi');
    addPayment('samarqand-tech', 'ENTERPRISE', 24900000, 'bank_transfer', 'successful', 72, 'INV-2609-688', 'Enterprise yillik shartnoma');
    addPayment('buxoro-ipak', 'BUSINESS', 490000, 'click', 'successful', 62, 'CLK-2609-711', 'Sentabr oyi obunasi');
    addPayment('tashkent-style', 'PRO', 990000, 'payme', 'successful', 58, 'PM-2610-790', 'Oktabr oyi obunasi');
    addPayment('fargona-kosmetika', 'PRO', 990000, 'uzum', 'successful', 54, 'UZM-2610-810', 'Oktabr oyi obunasi');
    addPayment('andijon-optom', 'PRO', 990000, 'click', 'successful', 44, 'CLK-2610-845', 'Andijon Optom birinchi to‘lov');
    addPayment('navoiy-parfumeriya', 'STARTER', 190000, 'click', 'successful', 40, 'CLK-2610-870', 'Starter oylik to‘lov');
    addPayment('nukus-moda', 'STARTER', 190000, 'payme', 'refunded', 36, 'PM-2610-899', 'Ikki marta yechilgan to‘lov qaytarildi', 'Takroriy tranzaksiya qaytarildi');

    // Current month (last 30 days)
    addPayment('buxoro-ipak', 'BUSINESS', 490000, 'click', 'successful', 26, 'CLK-2611-901', 'Noyabr oyi Business tarifi');
    addPayment('chorsu-aksessuar', 'STARTER', 190000, 'uzum', 'successful', 25, 'UZM-2611-912', 'Noyabr oyi Starter tarifi');
    addPayment('fargona-kosmetika', 'PRO', 990000, 'click', 'successful', 12, 'CLK-2611-944', 'Noyabr oyi Pro tarifi');
    addPayment('tashkent-style', 'PRO', 990000, 'payme', 'successful', 8, 'PM-2611-967', 'Noyabr oyi Pro tarifi');
    addPayment('andijon-optom', 'PRO', 990000, 'click', 'successful', 4, 'CLK-2611-988', 'Noyabr oyi Pro tarifi');
    addPayment('navoiy-parfumeriya', 'STARTER', 190000, 'click', 'failed', 5, 'CLK-2611-980', 'Karta balansida mablag‘ yetarli emas');
    addPayment('qarshi-mega', 'PRO', 990000, 'bank_transfer', 'pending', 0, 'INV-2611-994', 'Shartnoma hisob-fakturasi bo‘yicha to‘lov tasdiqlanishi kutilmoqda');
    addPayment('xorazm-eko', 'BUSINESS', 490000, 'payme', 'pending', 1, 'PM-2611-991', 'Yangi ro‘yxatdan o‘tish to‘lovi kutilmoqda');

    // Login history
    db.prepare(
      `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent, created_at)
       VALUES (?, 'admin@bizneshub.uz', 'success', '185.139.138.24', 'Chrome 131 / macOS', ?)`
    ).run(ownerAdminId, daysAgoSql(0));
    db.prepare(
      `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent, created_at)
       VALUES (?, 'moliya@bizneshub.uz', 'success', '94.158.52.10', 'Safari / macOS', ?)`
    ).run(billingAdminId, daysAgoSql(1));
    db.prepare(
      `INSERT INTO admin_login_history (admin_id, email, status, ip_address, user_agent, failure_reason, created_at)
       VALUES (NULL, 'unknown@hacker.test', 'failed', '45.141.88.19', 'curl/8.1', 'Admin hisobi topilmadi', ?)`
    ).run(daysAgoSql(1));

    // Audit & system logs
    db.prepare(
      `INSERT INTO admin_audit_logs (admin_id, admin_email, action, entity_type, entity_id, business_id, details_json, ip_address, created_at)
       VALUES (?, 'admin@bizneshub.uz', 'business.suspended', 'business', ?, ?, ?, '185.139.138.24', ?)`
    ).run(
      ownerAdminId,
      String(bizIds['navoiy-parfumeriya']),
      bizIds['navoiy-parfumeriya'],
      JSON.stringify({ reason: 'Oylik to‘lov muddati o‘tgan' }),
      daysAgoSql(2)
    );
    db.prepare(
      `INSERT INTO admin_audit_logs (admin_id, admin_email, action, entity_type, entity_id, business_id, details_json, ip_address, created_at)
       VALUES (?, 'moliya@bizneshub.uz', 'payment.verified', 'payment', '18', ?, ?, '94.158.52.10', ?)`
    ).run(
      billingAdminId,
      bizIds['andijon-optom'],
      JSON.stringify({ amount: 990000, provider: 'click' }),
      daysAgoSql(4)
    );
    db.prepare(
      `INSERT INTO admin_audit_logs (admin_id, admin_email, action, entity_type, entity_id, details_json, ip_address, created_at)
       VALUES (?, 'ops@bizneshub.uz', 'plan.updated', 'subscription_plan', '3', ?, '195.158.18.4', ?)`
    ).run(opsAdminId, JSON.stringify({ planCode: 'PRO', maxBranches: 10 }), daysAgoSql(6));

    db.prepare(
      `INSERT INTO system_logs (category, severity, title, message, business_id, ip_address, created_at)
       VALUES ('billing', 'warning', 'Click to‘lovi rad etildi', 'Navoiy Parfumeriya hisobidan 190 000 so‘m yechishda xatolik: mablag‘ yetarli emas.', ?, '185.74.4.12', ?)`
    ).run(bizIds['navoiy-parfumeriya'], daysAgoSql(5));
    db.prepare(
      `INSERT INTO system_logs (category, severity, title, message, ip_address, created_at)
       VALUES ('security', 'warning', 'Noto‘g‘ri kirish urinishi', 'Noma‘lum email (unknown@hacker.test) orqali kirish urinishi bloklandi.', '45.141.88.19', ?)`
    ).run(daysAgoSql(1));
    db.prepare(
      `INSERT INTO system_logs (category, severity, title, message, created_at)
       VALUES ('system', 'info', 'Kunlik zaxira nusxasi yakunlandi', 'Ma‘lumotlar bazasining avtomatik WAL tekshiruvi muvaffaqiyatli o‘tdi.', ?)`
    ).run(daysAgoSql(0));
    db.prepare(
      `INSERT INTO system_logs (category, severity, title, message, created_at)
       VALUES ('error', 'error', 'Payme webhook kutish vaqti tugadi', 'Tashqi to‘lov shlyuzi 5000ms ichida javob bermadi, qayta urinish navbatga qo‘yildi.', ?)`
    ).run(daysAgoSql(2));

    // Actionable System Notifications
    db.prepare(
      `INSERT INTO system_notifications (title, message, severity, entity_type, entity_id)
       VALUES ('2 ta yangi biznes tasdiqlash kutilmoqda', 'Xorazm Eko Market va Qarshi Mega Elektronika ro‘yxatdan o‘tish arizasini ko‘rib chiqing.', 'info', 'business', ?)`
    ).run(String(bizIds['xorazm-eko']));
    db.prepare(
      `INSERT INTO system_notifications (title, message, severity, entity_type, entity_id)
       VALUES ('2 ta kutilayotgan to‘lov mavjud', 'Qarshi Mega Elektronika (990 000 so‘m) va Xorazm Eko Market (490 000 so‘m) to‘lovlari tasdiqlanishi kerak.', 'warning', 'payment', 'pending')`
    ).run();
    db.prepare(
      `INSERT INTO system_notifications (title, message, severity, entity_type, entity_id)
       VALUES ('2 ta obuna muddati 7 kun ichida tugaydi', 'Buxoro Ipak Savdo va Chorsu Aksessuarlar obunalarini uzaytirish eslatmasi.', 'warning', 'subscription', 'expiring')`
    ).run();

    // Seed Store/Magazin branches, products, staff, customers & sales for dev preview
    for (const slug of Object.keys(bizIds)) {
      ensureMainBranchForBusiness(db, bizIds[slug]);
    }
    const tsId = bizIds['tashkent-style'];
    if (tsId) {
      const tsOwnerPass = hashPassword('StoreDemo2026!');
      db.prepare(`UPDATE businesses SET owner_password_hash = ?, owner_password_salt = ? WHERE id = ?`).run(
        tsOwnerPass.hash,
        tsOwnerPass.salt,
        tsId
      );
      const b1 = ensureMainBranchForBusiness(db, tsId, 'Chilonzor 9-kvartal', '+998 90 123 45 67');
      const b2 = Number(
        db
          .prepare(
            `INSERT INTO store_branches (business_id, name, code, address, phone, is_main, status)
             VALUES (?, 'Yunusobod Filiali', 'YUN-02', 'Ahmad Donish ko‘chasi, 14', '+998 90 123 45 68', 0, 'active')`
          )
          .run(tsId).lastInsertRowid
      );
      db.prepare(
        `INSERT INTO store_employees (business_id, branch_id, full_name, phone, role) VALUES (?, ?, 'Madina Yusupova', '+998 90 777 11 22', 'cashier')`
      ).run(tsId, b1);
      db.prepare(
        `INSERT INTO store_employees (business_id, branch_id, full_name, phone, role) VALUES (?, ?, 'Boburmirzo Xolmatov', '+998 90 888 33 44', 'manager')`
      ).run(tsId, b2);

      const sampleProds = [
        { name: 'Klassik erkaklar kostyumi (Navy)', sku: 'TS-001', barcode: '478000100101', cat: 'Kostyumlar', cost: 680000, price: 1150000, qty: 24, min: 5 },
        { name: 'Paxta ko‘ylak Slim Fit', sku: 'TS-002', barcode: '478000100102', cat: 'Ko‘ylaklar', cost: 135000, price: 245000, qty: 48, min: 10 },
        { name: 'Charm poyabzal Oxford', sku: 'TS-003', barcode: '478000100103', cat: 'Poyabzal', cost: 340000, price: 590000, qty: 4, min: 6 },
        { name: 'Kuzgi palto Cashmere', sku: 'TS-004', barcode: '478000100104', cat: 'Ustki kiyim', cost: 720000, price: 1290000, qty: 14, min: 4 },
        { name: 'Jinsi shim Indigo', sku: 'TS-005', barcode: '478000100105', cat: 'Shimlar', cost: 165000, price: 295000, qty: 3, min: 8 },
      ];
      const prodIds: number[] = [];
      for (const p of sampleProds) {
        const pid = Number(
          db
            .prepare(
              `INSERT INTO store_products (business_id, name, sku, barcode, category, unit, cost_price_uzs, sale_price_uzs, stock_qty, min_stock_qty)
               VALUES (?, ?, ?, ?, ?, 'dona', ?, ?, ?, ?)`
            )
            .run(tsId, p.name, p.sku, p.barcode, p.cat, p.cost, p.price, p.qty, p.min).lastInsertRowid
        );
        prodIds.push(pid);
        db.prepare(
          `INSERT INTO store_stock_movements (business_id, product_id, branch_id, movement_type, quantity, note, actor_name)
           VALUES (?, ?, ?, 'in', ?, 'Dastlabki kirim', 'Azizbek Rahimov')`
        ).run(tsId, pid, b1, p.qty);
      }

      const cust1 = Number(
        db
          .prepare(
            `INSERT INTO store_customers (business_id, full_name, phone, notes, debt_uzs, total_spent_uzs, visits_count)
             VALUES (?, 'Temur Aliyev', '+998 93 456 78 90', 'Doimiy VIP mijoz', 250000, 3450000, 4)`
          )
          .run(tsId).lastInsertRowid
      );
      db.prepare(
        `INSERT INTO store_customers (business_id, full_name, phone, notes, debt_uzs, total_spent_uzs, visits_count)
         VALUES (?, 'Nilufar Karimova', '+998 94 321 65 40', '', 0, 1480000, 2)`
      ).run(tsId);

      const sale1 = Number(
        db
          .prepare(
            `INSERT INTO store_sales (business_id, branch_id, customer_id, receipt_no, subtotal_uzs, discount_uzs, total_uzs, paid_uzs, debt_uzs, payment_method, cashier_name)
             VALUES (?, ?, ?, 'CHK-1-1001', 1395000, 0, 1395000, 1145000, 250000, 'mixed', 'Madina Yusupova')`
          )
          .run(tsId, b1, cust1).lastInsertRowid
      );
      db.prepare(
        `INSERT INTO store_sale_items (sale_id, business_id, product_id, product_name, quantity, unit_price_uzs, cost_price_uzs, line_total_uzs)
         VALUES (?, ?, ?, 'Klassik erkaklar kostyumi (Navy)', 1, 1150000, 680000, 1150000),
                (?, ?, ?, 'Paxta ko‘ylak Slim Fit', 1, 245000, 135000, 245000)`
      ).run(sale1, tsId, prodIds[0], sale1, tsId, prodIds[1]);
    }
  });
}
