import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApiRouter } from './server/routes.ts';
import { startSlaWorker } from './server/jobs/slaWorker.ts';

// No-WebSocket Vite client shim for HMR-disabled dev preview (eliminates WebSocket console errors
// while preserving CSS style injection and createHotContext exports used by Vite-transformed modules)
const NO_WS_VITE_CLIENT_SHIM = `
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

export class ErrorOverlay extends HTMLElement {}
`;

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // Mount SQLite-backed API routes
  app.use('/api', createApiRouter());

  // Root SEO sitemap shortcut
  app.get('/sitemap.xml', (_req, res) => {
    res.redirect(302, '/api/cms/sitemap.xml');
  });

  // Never let unknown /api routes fall through to SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ errorFa: 'مسیر API یافت نشد.', errorEn: 'API route not found.' });
  });

  if (!isProd) {
    // Serve no-WebSocket /@vite/client shim before Vite middleware so HMR-disabled environments
    // never attempt failing WebSocket connections via createWebSocketModuleRunnerTransport
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NO_WS_VITE_CLIENT_SHIM);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(import.meta.dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  startSlaWorker();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Oxide Tech full-stack server running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
