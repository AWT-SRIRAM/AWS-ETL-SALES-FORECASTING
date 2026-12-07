import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_SAMPLES: Record<string, string> = {
  'perfect_format_sample.csv': path.join(__dirname, 'data', 'perfect_format_sample.csv'),
  'test_transactions_11500.csv': path.join(__dirname, 'data', 'test_transactions_11500.csv'),
  'ecommerce_transactions_raw.csv': path.join(__dirname, 'data', 'ecommerce_transactions_raw.csv'),
};

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';
  const isProd = process.env.NODE_ENV === 'production';

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get(['/api/dashboard-data', '/data/dashboard_data.json'], async (_req, res) => {
    try {
      const dataPath = path.join(__dirname, 'data', 'dashboard_data.json');
      const raw = await fs.readFile(dataPath, 'utf-8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(raw);
    } catch {
      res.status(404).json({
        error: 'Dashboard dataset not found. Run python sql/run_queries.py or evaluate a CSV in the Test Lab.',
      });
    }
  });

  app.get('/api/samples/:filename', async (req, res) => {
    const filename = req.params.filename;
    const resolved = ALLOWED_SAMPLES[filename];
    if (!resolved) {
      res.status(404).json({ error: 'Sample file not found.' });
      return;
    }
    try {
      await fs.access(resolved);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.sendFile(resolved);
    } catch {
      res.status(404).json({ error: 'Requested sample CSV has not been generated yet.' });
    }
  });

  app.get('/legacy-dashboard', (_req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
  });

  if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, host, () => {
    console.log(`Cloud Pipeline Studio listening on http://${host}:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
