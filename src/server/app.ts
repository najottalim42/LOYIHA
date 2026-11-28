import express from 'express';
import type { DB } from './db.ts';
import { attachDb, writeSystemLog } from './security.ts';
import { createAdminAuthRouter } from './routes/admin_auth.ts';
import { createAdminDashboardRouter } from './routes/admin_dashboard.ts';
import { createAdminSubscriptionsFinanceRouter } from './routes/admin_subscriptions_finance.ts';
import { createAdminPlatformMonitoringRouter } from './routes/admin_platform_monitoring.ts';
import { createStoreRouter } from './routes/store_routes.ts';

export function createApiApp(db: DB) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(attachDb(db));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'bizneshub-super-admin', timestamp: new Date().toISOString() });
  });

  app.use('/api/admin/auth', createAdminAuthRouter());
  app.use('/api/admin', createAdminDashboardRouter());
  app.use('/api/admin', createAdminSubscriptionsFinanceRouter());
  app.use('/api/admin', createAdminPlatformMonitoringRouter());
  app.use('/api/store', createStoreRouter());

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint topilmadi' });
  });

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', err);
    try {
      writeSystemLog(db, {
        category: 'error',
        severity: 'error',
        title: 'API ichki xatolik',
        message: err?.message || 'Kutilmagan server xatoligi',
      });
    } catch {
      // ignore logging failure
    }
    res.status(err?.status || 500).json({ error: err?.message || 'Ichki server xatoligi' });
  });

  return app;
}
