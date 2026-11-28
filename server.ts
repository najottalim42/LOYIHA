import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { getDb } from './src/server/db.ts';
import { seedDevelopmentData, seedSystemDefaults } from './src/server/seed.ts';
import { createApiApp } from './src/server/app.ts';

async function startServer() {
  const db = getDb();
  if (process.env.NODE_ENV === 'production') {
    seedSystemDefaults(db);
  } else {
    seedDevelopmentData(db);
  }

  const app = createApiApp(db);
  const PORT = Number(process.env.PORT || 3000);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BiznesHub Super Admin Control Center listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SavdoOS server:', err);
  process.exit(1);
});
