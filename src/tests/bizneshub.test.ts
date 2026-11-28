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
});
