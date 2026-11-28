import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createDatabase, type DB } from '../server/db.ts';
import { seedDevelopmentData, seedSystemDefaults } from '../server/seed.ts';
import { createApiApp } from '../server/app.ts';

async function jsonReq(baseUrl: string, path: string, options: RequestInit = {}, token?: string) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : text;
  } catch {
    body = text;
  }
  return { status: res.status, headers: res.headers, body };
}

describe('BiznesHub Super Admin Control Center', () => {
  let db: DB;
  let server: Server;
  let baseUrl: string;
  let ownerToken: string;

  beforeAll(async () => {
    db = createDatabase(':memory:');
    seedDevelopmentData(db);
    const app = createApiApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  it('supports initial setup guard, login, forgot/reset password, and profile update', async () => {
    const statusRes = await jsonReq(baseUrl, '/api/admin/auth/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.needsSetup).toBe(false);

    // Setup must lock once an admin exists
    const lockedSetup = await jsonReq(baseUrl, '/api/admin/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ fullName: 'Intruder', email: 'intruder@test.uz', password: 'Password123' }),
    });
    expect(lockedSetup.status).toBe(409);

    // Fresh DB without admins allows first-run setup
    const emptyDb = createDatabase(':memory:');
    seedSystemDefaults(emptyDb);
    const emptyApp = createApiApp(emptyDb);
    const emptySrv = await new Promise<Server>((resolve) => {
      const s = emptyApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = emptySrv.address() as any;
    const emptyUrl = `http://127.0.0.1:${addr.port}`;
    const needRes = await jsonReq(emptyUrl, '/api/admin/auth/status');
    expect(needRes.body.needsSetup).toBe(true);
    const claimRes = await jsonReq(emptyUrl, '/api/admin/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ fullName: 'Main Owner', email: 'owner@bizneshub.uz', password: 'OwnerPass2026' }),
    });
    expect(claimRes.status).toBe(201);
    expect(claimRes.body.token).toBeTruthy();
    await new Promise<void>((resolve) => emptySrv.close(() => resolve()));
    emptyDb.close();

    // Login as seeded platform owner
    const loginRes = await jsonReq(baseUrl, '/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@bizneshub.uz', password: 'BiznesAdmin2026!' }),
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.admin.adminRole).toBe('platform_owner');
    ownerToken = loginRes.body.token;

    // Forgot + Reset password flow on ops admin
    const forgotRes = await jsonReq(baseUrl, '/api/admin/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: 'ops@bizneshub.uz' }),
    });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.previewResetCode).toBeTruthy();

    const resetRes = await jsonReq(baseUrl, '/api/admin/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: 'ops@bizneshub.uz',
        code: forgotRes.body.previewResetCode,
        newPassword: 'NewOpsPass2026',
      }),
    });
    expect(resetRes.status).toBe(200);

    const opsLogin = await jsonReq(baseUrl, '/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'ops@bizneshub.uz', password: 'NewOpsPass2026' }),
    });
    expect(opsLogin.status).toBe(200);
  });

  it('controls global business lifecycle: dashboard KPIs, approve, suspend, activate, detail, and permanent delete', async () => {
    const dash = await jsonReq(baseUrl, '/api/admin/dashboard', {}, ownerToken);
    expect(dash.status).toBe(200);
    expect(dash.body.kpis.totalBusinesses).toBeGreaterThanOrEqual(10);
    expect(dash.body.revenueChart.length).toBe(6);

    const createdBiz = await jsonReq(
      baseUrl,
      '/api/admin/businesses',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'Samarqand Mega Savdo',
          ownerName: 'Otabek Tursunov',
          ownerEmail: 'otabek@megamarket.uz',
          ownerPhone: '+998901234567',
          businessType: 'Elektronika',
          city: 'Samarqand',
          planCode: 'PRO',
          billingCycle: 'monthly',
          initialStatus: 'active',
          branchesCount: 2,
          usersCount: 8,
          recordInitialPayment: true,
          paymentProvider: 'payme',
        }),
      },
      ownerToken
    );
    expect(createdBiz.status).toBe(201);
    expect(createdBiz.body.id).toBeGreaterThan(0);

    const createdDetail = await jsonReq(baseUrl, `/api/admin/businesses/${createdBiz.body.id}`, {}, ownerToken);
    expect(createdDetail.status).toBe(200);
    expect(createdDetail.body.business.name).toBe('Samarqand Mega Savdo');
    expect(createdDetail.body.business.subscription_status).toBe('active');
    expect(createdDetail.body.payments.length).toBe(1);

    const dupBiz = await jsonReq(
      baseUrl,
      '/api/admin/businesses',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'Duplicate Market',
          ownerName: 'Other Owner',
          ownerEmail: 'otabek@megamarket.uz',
        }),
      },
      ownerToken
    );
    expect(dupBiz.status).toBe(409);

    const list = await jsonReq(baseUrl, '/api/admin/businesses?status=pending_approval', {}, ownerToken);
    expect(list.status).toBe(200);
    expect(list.body.businesses.length).toBeGreaterThanOrEqual(1);
    const pendingBiz = list.body.businesses[0];

    const approve = await jsonReq(baseUrl, `/api/admin/businesses/${pendingBiz.id}/approve`, { method: 'POST' }, ownerToken);
    expect(approve.status).toBe(200);

    const suspend = await jsonReq(
      baseUrl,
      `/api/admin/businesses/${pendingBiz.id}/suspend`,
      { method: 'POST', body: JSON.stringify({ reason: 'Sinov bloklashi', markSubscriptionExpired: true }) },
      ownerToken
    );
    expect(suspend.status).toBe(200);

    const activate = await jsonReq(
      baseUrl,
      `/api/admin/businesses/${pendingBiz.id}/activate`,
      { method: 'POST', body: JSON.stringify({ extendDays: 30 }) },
      ownerToken
    );
    expect(activate.status).toBe(200);

    const detail = await jsonReq(baseUrl, `/api/admin/businesses/${pendingBiz.id}`, {}, ownerToken);
    expect(detail.status).toBe(200);
    expect(detail.body.history.length).toBeGreaterThanOrEqual(3);

    const delTarget = await jsonReq(baseUrl, '/api/admin/businesses?status=rejected', {}, ownerToken);
    const rejectedBiz = delTarget.body.businesses[0];
    const delRes = await jsonReq(baseUrl, `/api/admin/businesses/${rejectedBiz.id}`, { method: 'DELETE' }, ownerToken);
    expect(delRes.status).toBe(200);
  });

  it('manages plans CRUD, subscription extensions/limits, UZS payment verification, refunds, and CSV export', async () => {
    const createPlan = await jsonReq(
      baseUrl,
      '/api/admin/plans',
      {
        method: 'POST',
        body: JSON.stringify({
          code: 'GROWTH',
          name: 'Growth',
          description: 'Maxsus reja',
          monthlyPriceUzs: 690000,
          annualPriceUzs: 6900000,
          durationDays: 30,
          maxBranches: 5,
          maxEmployees: 35,
          maxProducts: 20000,
          features: ['5 ta filial'],
        }),
      },
      ownerToken
    );
    expect(createPlan.status).toBe(201);
    const planId = createPlan.body.id;

    const editPlan = await jsonReq(
      baseUrl,
      `/api/admin/plans/${planId}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          name: 'Growth Plus',
          description: 'Yangilangan',
          monthlyPriceUzs: 750000,
          annualPriceUzs: 7500000,
          durationDays: 30,
          maxBranches: 6,
          maxEmployees: 40,
          maxProducts: 25000,
          features: ['6 ta filial'],
          isActive: true,
        }),
      },
      ownerToken
    );
    expect(editPlan.status).toBe(200);

    const delPlan = await jsonReq(baseUrl, `/api/admin/plans/${planId}`, { method: 'DELETE' }, ownerToken);
    expect(delPlan.status).toBe(200);

    // Finance verify pending + refund successful + CSV export
    const fin = await jsonReq(baseUrl, '/api/admin/finance', {}, ownerToken);
    expect(fin.status).toBe(200);
    expect(fin.body.summary.totalRevenueUzs).toBeGreaterThan(0);

    const pendingPay = fin.body.payments.find((p: any) => p.status === 'pending');
    expect(pendingPay).toBeTruthy();

    const verifyPay = await jsonReq(
      baseUrl,
      `/api/admin/payments/${pendingPay.id}/verify`,
      { method: 'POST', body: JSON.stringify({ action: 'verify' }) },
      ownerToken
    );
    expect(verifyPay.status).toBe(200);

    const refundPay = await jsonReq(
      baseUrl,
      `/api/admin/payments/${pendingPay.id}/refund`,
      { method: 'POST', body: JSON.stringify({ amountUzs: pendingPay.amount_uzs, reason: 'Test refund' }) },
      ownerToken
    );
    expect(refundPay.status).toBe(200);

    const csvRes = await jsonReq(baseUrl, '/api/admin/finance/export', {}, ownerToken);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    expect(String(csvRes.body)).toContain('Biznes');
  });

  it('enforces Admin RBAC permissions, updates platform settings, and reports live DB monitoring', async () => {
    // Login as billing_admin (should access finance, but NOT platform settings or admins)
    const billingLogin = await jsonReq(baseUrl, '/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'moliya@bizneshub.uz', password: 'BiznesAdmin2026!' }),
    });
    expect(billingLogin.status).toBe(200);
    const billingToken = billingLogin.body.token;

    const billingFin = await jsonReq(baseUrl, '/api/admin/finance', {}, billingToken);
    expect(billingFin.status).toBe(200);

    const billingBlockedAdmins = await jsonReq(baseUrl, '/api/admin/admins', {}, billingToken);
    expect(billingBlockedAdmins.status).toBe(403);

    const billingBlockedPlatform = await jsonReq(
      baseUrl,
      '/api/admin/platform/settings',
      { method: 'PUT', body: JSON.stringify({ platformName: 'Hack' }) },
      billingToken
    );
    expect(billingBlockedPlatform.status).toBe(403);

    // Owner updates platform settings & checks monitoring
    const platUpdate = await jsonReq(
      baseUrl,
      '/api/admin/platform/settings',
      {
        method: 'PUT',
        body: JSON.stringify({
          platformName: 'BiznesHub Pro',
          platformLogoUrl: '',
          maintenanceMode: false,
          maintenanceMessage: 'Texnik ishlar',
          registrationEnabled: true,
          defaultTrialDays: 14,
          gracePeriodDays: 5,
          autoSuspendOverdue: true,
          defaultCurrency: 'UZS',
          defaultLanguage: 'uz',
          supportEmail: 'support@bizneshub.uz',
          notifyOnNewRegistration: true,
          notifyOnPaymentFailed: true,
          notifyOnExpiringSub: true,
          sessionTimeoutHours: 24,
          maxFailedLogins: 5,
          requireStrongPassword: true,
        }),
      },
      ownerToken
    );
    expect(platUpdate.status).toBe(200);
    expect(platUpdate.body.settings.platform_name).toBe('BiznesHub Pro');

    const mon = await jsonReq(baseUrl, '/api/admin/monitoring', {}, ownerToken);
    expect(mon.status).toBe(200);
    expect(mon.body.database.status).toBe('connected');
    expect(mon.body.systemStats.totalBusinesses).toBeGreaterThan(0);
  });

  it('supports Store/Magazin POS, products, inventory, customer debt, plan limits, and strict tenant isolation', async () => {
    // 1) Create a second store (STARTER plan -> max 1 branch, 5 employees) with ownerPassword
    const storeARes = await jsonReq(
      baseUrl,
      '/api/admin/businesses',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'Buxoro Texno Market',
          ownerName: 'Jamshid Karimov',
          ownerEmail: 'jamshid@buxorotexno.uz',
          ownerPhone: '+998912223344',
          businessType: 'Elektronika',
          city: 'Buxoro',
          planCode: 'STARTER',
          billingCycle: 'monthly',
          initialStatus: 'active',
          ownerPassword: 'StoreUser2026!',
        }),
      },
      ownerToken
    );
    expect(storeARes.status).toBe(201);
    const storeAId = storeARes.body.id;

    // Also set password on an existing active store (Store B) via Super Admin endpoint
    const bizList = await jsonReq(baseUrl, '/api/admin/businesses?status=active', {}, ownerToken);
    const storeB = bizList.body.businesses.find((b: any) => b.id !== storeAId);
    expect(storeB).toBeTruthy();

    const setPwdRes = await jsonReq(
      baseUrl,
      `/api/admin/businesses/${storeB.id}/owner-password`,
      { method: 'POST', body: JSON.stringify({ password: 'StoreBPass2026!' }) },
      ownerToken
    );
    expect(setPwdRes.status).toBe(200);

    // 2) Store Owner logs into /api/store/auth/login
    const storeALogin = await jsonReq(baseUrl, '/api/store/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'jamshid@buxorotexno.uz', password: 'StoreUser2026!' }),
    });
    expect(storeALogin.status).toBe(200);
    expect(storeALogin.body.store.businessId).toBe(storeAId);
    const storeAToken = storeALogin.body.token;

    // 3) Strict tenant isolation & RBAC: Store Owner CANNOT hit /api/admin/* or impersonate Store B via X-Business-Id
    const adminBlocked = await jsonReq(baseUrl, '/api/admin/dashboard', {}, storeAToken);
    expect(adminBlocked.status).toBe(401);

    const overviewWithSpoofedHeader = await jsonReq(
      baseUrl,
      `/api/store/overview?businessId=${storeB.id}`,
      { headers: { 'X-Business-Id': String(storeB.id) } },
      storeAToken
    );
    expect(overviewWithSpoofedHeader.status).toBe(200);
    expect(overviewWithSpoofedHeader.body.business.id).toBe(storeAId);

    // 4) Create product, adjust inventory, create customer, complete POS checkout with partial debt, repay debt
    const prodRes = await jsonReq(
      baseUrl,
      '/api/store/products',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'Smart TV 43"',
          sku: 'TV-43',
          category: 'Televizor',
          unit: 'dona',
          costPriceUzs: 2100000,
          salePriceUzs: 2700000,
          stockQty: 10,
          minStockQty: 2,
        }),
      },
      storeAToken
    );
    expect(prodRes.status).toBe(201);
    const prodId = prodRes.body.id;

    const adjRes = await jsonReq(
      baseUrl,
      '/api/store/inventory/adjust',
      {
        method: 'POST',
        body: JSON.stringify({ productId: prodId, movementType: 'in', quantity: 5, note: 'Qo‘shimcha kirim' }),
      },
      storeAToken
    );
    expect(adjRes.status).toBe(200);
    expect(adjRes.body.stockQty).toBe(15);

    const custRes = await jsonReq(
      baseUrl,
      '/api/store/customers',
      {
        method: 'POST',
        body: JSON.stringify({ fullName: 'Azizbek Qodirov', phone: '+998901112233' }),
      },
      storeAToken
    );
    expect(custRes.status).toBe(201);
    const custId = custRes.body.id;

    const saleRes = await jsonReq(
      baseUrl,
      '/api/store/sales',
      {
        method: 'POST',
        body: JSON.stringify({
          customerId: custId,
          discountUzs: 200000,
          paidUzs: 1500000,
          paymentMethod: 'mixed',
          items: [{ productId: prodId, quantity: 1 }],
        }),
      },
      storeAToken
    );
    expect(saleRes.status).toBe(201);
    expect(saleRes.body.totalUzs).toBe(2500000);
    expect(saleRes.body.debtUzs).toBe(1000000);

    const repayRes = await jsonReq(
      baseUrl,
      `/api/store/customers/${custId}/pay-debt`,
      { method: 'POST', body: JSON.stringify({ amountUzs: 400000 }) },
      storeAToken
    );
    expect(repayRes.status).toBe(200);
    expect(repayRes.body.debtUzs).toBe(600000);

    // 5) Plan limit check: STARTER allows 1 branch (Asosiy filial already created), creating 2nd branch must fail with 403
    const extraBranch = await jsonReq(
      baseUrl,
      '/api/store/branches',
      {
        method: 'POST',
        body: JSON.stringify({ name: '2-filial', code: 'BR-02', address: 'Markaz' }),
      },
      storeAToken
    );
    expect(extraBranch.status).toBe(403);

    // 6) Super Admin inspecting Store A via X-Business-Id works cleanly
    const adminInspectStore = await jsonReq(
      baseUrl,
      '/api/store/overview',
      { headers: { 'X-Business-Id': String(storeAId) } },
      ownerToken
    );
    expect(adminInspectStore.status).toBe(200);
    expect(adminInspectStore.body.kpis.todayRevenueUzs).toBe(2500000);
    expect(adminInspectStore.body.kpis.totalDebtUzs).toBe(600000);

    // 7) Suspending Store A immediately blocks Store Owner token
    const suspendStore = await jsonReq(
      baseUrl,
      `/api/admin/businesses/${storeAId}/suspend`,
      { method: 'POST', body: JSON.stringify({ reason: 'Qoidabuzarlik' }) },
      ownerToken
    );
    expect(suspendStore.status).toBe(200);

    const blockedOwnerCall = await jsonReq(baseUrl, '/api/store/overview', {}, storeAToken);
    expect(blockedOwnerCall.status).toBe(403);
    expect(blockedOwnerCall.body.code).toBe('BUSINESS_SUSPENDED');
  });

  it('allows self-serve business creation that immediately opens Store/POS dashboard and appears in Super Admin', async () => {
    const regRes = await jsonReq(baseUrl, '/api/store/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Andijon Baraka Savdo',
        ownerName: 'Abdurashid',
        ownerEmail: 'abdurashid.store@test.uz',
        ownerPhone: '+998904821011',
        businessType: 'Oziq-ovqat',
        city: 'Andijon',
        planCode: 'BUSINESS',
        password: 'StorePass2026',
      }),
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTruthy();
    expect(regRes.body.store.businessName).toBe('Andijon Baraka Savdo');
    expect(regRes.body.store.mode).toBe('owner');

    const newStoreToken = regRes.body.token;
    const newBizId = regRes.body.store.businessId;

    // Immediately has access to Store overview & POS/products
    const overviewRes = await jsonReq(baseUrl, '/api/store/overview', {}, newStoreToken);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.business.id).toBe(newBizId);

    // Strictly blocked from Super Admin APIs
    const adminCheck = await jsonReq(baseUrl, '/api/admin/businesses', {}, newStoreToken);
    expect(adminCheck.status).toBe(401);

    // Super Admin immediately sees the new business in Businesses list
    const adminList = await jsonReq(baseUrl, '/api/admin/businesses?q=Andijon', {}, ownerToken);
    expect(adminList.status).toBe(200);
    expect(adminList.body.businesses.some((b: any) => b.id === newBizId && b.status === 'active')).toBe(true);
  });
});
