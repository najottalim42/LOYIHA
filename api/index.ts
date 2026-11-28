import type { IncomingMessage, ServerResponse } from 'node:http';
import { getDb } from '../src/server/db.ts';
import { seedDevelopmentData, seedSystemDefaults } from '../src/server/seed.ts';
import { createApiApp } from '../src/server/app.ts';

let cachedApp: ReturnType<typeof createApiApp> | null = null;

function getApp() {
  if (!cachedApp) {
    const db = getDb();
    if (process.env.NODE_ENV === 'production') {
      seedSystemDefaults(db);
    } else {
      seedDevelopmentData(db);
    }
    cachedApp = createApiApp(db);
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const app = getApp();
  return app(req as any, res as any);
}
