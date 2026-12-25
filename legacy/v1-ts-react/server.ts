import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initSurrealPersistence, shutdownDatabase } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { startSlaWorker } from './server/jobs/slaWorker.ts';
import { httpCompressionMiddleware } from './server/compression.ts';
import { apiResponseCacheMiddleware, tryServeFastApiCache } from './server/responseCache.ts';
import { loadStaticMemoryCache, type StaticMemoryCache } from './server/staticMemoryCache.ts';
import {
  apiErrorHandler,
  prototypePollutionGuard,
  securityHeadersMiddleware,
  strictApiCorsMiddleware,
} from './server/securityMiddleware.ts';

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

function resolveLoopbackRustBackendOrigin(): string | null {
  const raw = process.env.OXIDE_RUST_BACKEND_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname.toLowerCase())) {
      console.warn('[Oxide-OS] Ignoring non-loopback OXIDE_RUST_BACKEND_URL for safety.');
      return null;
    }
    return parsed.origin;
  } catch {
    console.warn('[Oxide-OS] Ignoring malformed OXIDE_RUST_BACKEND_URL.');
    return null;
  }
}

async function startServer() {
  const rustBackendOrigin = resolveLoopbackRustBackendOrigin();

  // Boot unified SurrealDB storage, Live Query pub/sub, and KV cache when serving Node API directly
  if (!rustBackendOrigin) {
    const surrealBoot = await initSurrealPersistence();
    console.log(
      `[Oxide-OS SurrealDB] Ready (${surrealBoot.hydratedFromSurreal ? 'hydrated from SurrealKV' : 'seeded fresh into SurrealKV'} · ${surrealBoot.tableCount} domain tables)`
    );
  } else {
    console.log(`[Oxide-OS] Proxying /api/* to Rust Actix-Web backend at ${rustBackendOrigin}`);
  }

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  // Serve pre-compressed, generation-versioned /api GET cache hits right after security headers & CORS
  app.use('/api', strictApiCorsMiddleware);
  if (!rustBackendOrigin) {
    app.use('/api', apiResponseCacheMiddleware);
  }
  app.use(httpCompressionMiddleware);
  app.use(express.json({ limit: '256kb' }));
  app.use(prototypePollutionGuard);

  if (rustBackendOrigin) {
    app.use('/api', async (req, res, next) => {
      try {
        const targetUrl = `${rustBackendOrigin}${req.originalUrl}`;
        const forwardHeaders: Record<string, string> = {};
        if (typeof req.headers.authorization === 'string') {
          forwardHeaders.authorization = req.headers.authorization;
        }
        if (typeof req.headers['content-type'] === 'string') {
          forwardHeaders['content-type'] = req.headers['content-type'];
        }
        if (typeof req.headers.accept === 'string') {
          forwardHeaders.accept = req.headers.accept;
        }
        const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
        const upstream = await fetch(targetUrl, {
          method: req.method,
          headers: forwardHeaders,
          body: hasBody && req.body !== undefined ? JSON.stringify(req.body) : undefined,
          redirect: 'manual',
        });
        res.status(upstream.status);
        const contentType = upstream.headers.get('content-type');
        if (contentType) res.setHeader('Content-Type', contentType);
        const retryAfter = upstream.headers.get('retry-after');
        if (retryAfter) res.setHeader('Retry-After', retryAfter);
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.send(buf);
      } catch (err) {
        next(err);
      }
    });
  } else {
    // Mount SurrealDB-backed API routes
    app.use('/api', createApiRouter());
  }

  // Root SEO sitemap shortcut
  app.get('/sitemap.xml', (_req, res) => {
    res.redirect(302, '/api/cms/sitemap.xml');
  });

  // Never let unknown /api routes fall through to SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ errorFa: 'مسیر API یافت نشد.', errorEn: 'API route not found.' });
  });
  app.use(apiErrorHandler);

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
    const MIME_BY_EXT: Record<string, string> = {
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.html': 'text/html; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.json': 'application/json; charset=utf-8',
      '.wasm': 'application/wasm',
    };
    // Zero-CPU pre-compressed Brotli-11 / Gzip-9 static asset serving
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const ext = path.extname(req.path).toLowerCase();
      const mime = MIME_BY_EXT[ext];
      if (!mime) {
        next();
        return;
      }
      const ae = typeof req.headers['accept-encoding'] === 'string' ? req.headers['accept-encoding'] : '';
      const encoding = ae.includes('br') ? 'br' : ae.includes('gzip') ? 'gzip' : null;
      if (!encoding) {
        next();
        return;
      }
      const rel = req.path.replace(/^\/+/, '');
      const candidate = path.resolve(distPath, `${rel}.${encoding === 'br' ? 'br' : 'gz'}`);
      if (!candidate.startsWith(distPath + path.sep) || !fs.existsSync(candidate)) {
        next();
        return;
      }
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader(
        'Cache-Control',
        req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'
      );
      res.sendFile(candidate);
    });
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(distPath, { maxAge: '1h' }));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  let staticMemCache: StaticMemoryCache | null = null;
  if (isProd) {
    const distPath = path.join(import.meta.dirname, 'dist');
    staticMemCache = loadStaticMemoryCache(distPath);
    if (staticMemCache) {
      console.log(
        `[Oxide-OS Static RAM Cache] Loaded ${staticMemCache.fileCount} assets (${(staticMemCache.totalBytes / 1024).toFixed(0)} KB total incl. br/gz)`
      );
    }
  }

  if (!rustBackendOrigin) {
    startSlaWorker();
  }

  const httpServer = http.createServer((req, res) => {
    if (!rustBackendOrigin && tryServeFastApiCache(req, res)) {
      return;
    }
    if (staticMemCache && staticMemCache.serve(req, res)) {
      return;
    }
    app(req, res);
  });

  const lowMemMode =
    process.env.OXIDE_LOW_MEM === '1' ||
    (process.env.OXIDE_LOW_MEM !== '0' && os.totalmem() <= 1.5 * 1024 * 1024 * 1024);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Oxide Tech full-stack server running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'} · ${rustBackendOrigin ? 'Rust Actix-Web proxy' : 'SurrealDB engine + Zero-Express FastPath'}${lowMemMode ? ' · 1GB low-mem' : ''})`
    );
  });
  httpServer.keepAliveTimeout = lowMemMode ? 25_000 : 65_000;
  httpServer.headersTimeout = lowMemMode ? 26_000 : 66_000;
  if (lowMemMode) {
    httpServer.maxConnections = 1024;
  }
  httpServer.on('connection', (socket) => {
    socket.setNoDelay(true);
  });

  const handleShutdown = () => {
    httpServer.close(() => {
      if (rustBackendOrigin) {
        process.exit(0);
      } else {
        void shutdownDatabase().finally(() => process.exit(0));
      }
    });
  };
  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
