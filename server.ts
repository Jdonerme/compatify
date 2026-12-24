import path from 'node:path';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import cookieParser from 'cookie-parser';
import { authRouter } from './server/routes/auth.ts';
import { comparisonRouter } from './server/routes/comparison.ts';

const app = express();
// Trust Nginx (AI Studio) and Heroku's reverse proxy for X-Forwarded-Proto
app.set('trust proxy', 1);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Serve original custom artwork & static assets cleanly at /static/*
app.use('/static', express.static(path.resolve('public/static')));

// Health check endpoint for Heroku / uptime monitors
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Mount modular API and OAuth routers
app.use(authRouter);
app.use(comparisonRouter);

// JSON error fallback for API routes
app.use(
  '/api',
  (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
    console.error('API Error:', err);
    res.status(500).json({
      error:
        err instanceof Error ? err.message : 'Unexpected server error occurred.',
    });
  },
);

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Compatify server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
