import { performance } from 'node:perf_hooks';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';

process.env.SURREALDB_URL = 'mem://';

const {
  db,
  getSystemSettingNum,
  initSurrealPersistence,
  shutdownDatabase,
  syncAllTablesToSurreal,
} = await import('../server/db.ts');
const { runMasterFixtureSeed } = await import('../server/seed.ts');
const { createApiRouter } = await import('../server/routes.ts');
const { httpCompressionMiddleware } = await import('../server/compression.ts');
const { apiResponseCacheMiddleware, tryServeFastApiCache, clearApiResponseCache } = await import(
  '../server/responseCache.ts'
);
const {
  apiErrorHandler,
  prototypePollutionGuard,
  securityHeadersMiddleware,
  strictApiCorsMiddleware,
} = await import('../server/securityMiddleware.ts');
const { generateSessionToken, hashSessionToken } = await import('../server/security.ts');

async function benchEndpoint(
  label: string,
  url: string,
  headers: Record<string, string>,
  total = 400,
  concurrency = 25
) {
  // Measure 1 cold uncached request first
  clearApiResponseCache();
  const coldStart = performance.now();
  const coldRes = await fetch(url, { headers });
  await coldRes.arrayBuffer();
  const coldMs = performance.now() - coldStart;

  // Warmup
  for (let i = 0; i < 12; i++) {
    const r = await fetch(url, { headers });
    await r.arrayBuffer();
  }

  const latencies: number[] = [];
  let completed = 0;
  let totalBytes = 0;
  const t0 = performance.now();

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (true) {
        const idx = completed++;
        if (idx >= total) break;
        const s = performance.now();
        const r = await fetch(url, { headers });
        const buf = await r.arrayBuffer();
        if (r.status !== 200) {
          throw new Error(`Unexpected HTTP ${r.status} on ${label}`);
        }
        totalBytes += buf.byteLength;
        latencies.push(performance.now() - s);
      }
    })
  );

  const elapsedMs = performance.now() - t0;
  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)] || 0;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
  const p99 = latencies[Math.floor(latencies.length * 0.99)] || 0;
  const rps = Math.round((total / elapsedMs) * 1000);

  return {
    label,
    rps,
    coldMs: Number(coldMs.toFixed(3)),
    p50ms: Number(p50.toFixed(3)),
    p95ms: Number(p95.toFixed(3)),
    p99ms: Number(p99.toFixed(3)),
    avgBytes: Math.round(totalBytes / total),
  };
}

async function main() {
  const runtime = typeof (globalThis as Record<string, unknown>).Bun !== 'undefined' ? 'bun' : 'node';

  const tBoot = performance.now();
  await initSurrealPersistence();
  runMasterFixtureSeed();
  await syncAllTablesToSurreal();
  const bootMs = performance.now() - tBoot;

  const admin = db
    .prepare("SELECT id, role FROM users WHERE role = 'super_admin' LIMIT 1")
    .get() as { id: string; role: string };
  const rawToken = generateSessionToken();
  const now = new Date();
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, effective_role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(
    hashSessionToken(rawToken),
    admin.id,
    admin.role,
    now.toISOString(),
    new Date(now.getTime() + 3600_000).toISOString()
  );

  // Microbenchmark: 10,000 settings lookups
  const tSet0 = performance.now();
  let sum = 0;
  for (let i = 0; i < 10_000; i++) {
    sum += getSystemSettingNum('session_ttl_hours', 12);
  }
  const settingsMs = performance.now() - tSet0;
  const settingsOpsPerSec = Math.round((10_000 / settingsMs) * 1000);

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use('/api', strictApiCorsMiddleware, apiResponseCacheMiddleware);
  app.use(httpCompressionMiddleware);
  app.use(express.json({ limit: '256kb' }));
  app.use(prototypePollutionGuard);
  app.use('/api', createApiRouter());
  app.use(apiErrorHandler);

  const { loadStaticMemoryCache } = await import('../server/staticMemoryCache.ts');
  const path = await import('node:path');
  const staticMemCache = loadStaticMemoryCache(path.join(process.cwd(), 'dist'));

  const server = http.createServer((req, res) => {
    if (tryServeFastApiCache(req, res)) return;
    if (staticMemCache && staticMemCache.serve(req, res)) return;
    app(req, res);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${addr.port}`;
  const authBr = { Authorization: `Bearer ${rawToken}`, 'Accept-Encoding': 'br' };
  const pubBr = { 'Accept-Encoding': 'br' };

  const results = [];
  if (staticMemCache) {
    results.push(await benchEndpoint('GET / (RAM Static br)', `${base}/`, pubBr, 500, 25));
  }
  results.push(await benchEndpoint('GET /api/health', `${base}/api/health`, pubBr, 500, 25));
  results.push(await benchEndpoint('GET /api/cms/public', `${base}/api/cms/public`, pubBr, 400, 25));
  results.push(
    await benchEndpoint('GET /api/executive/analytics', `${base}/api/executive/analytics`, authBr, 300, 25)
  );
  results.push(
    await benchEndpoint('GET /api/ops/overview', `${base}/api/ops/overview`, authBr, 300, 25)
  );
  results.push(
    await benchEndpoint('GET /api/accounting/overview', `${base}/api/accounting/overview`, authBr, 300, 25)
  );
  results.push(
    await benchEndpoint('GET /api/crm/v2/overview', `${base}/api/crm/v2/overview`, authBr, 300, 25)
  );

  console.log(
    JSON.stringify(
      {
        runtime,
        bootAndSeedMs: Number(bootMs.toFixed(1)),
        settingsLookup10kMs: Number(settingsMs.toFixed(2)),
        settingsOpsPerSec,
        _checksum: sum,
        endpoints: results,
      },
      null,
      2
    )
  );

  await new Promise<void>((r) => server.close(() => r()));
  await shutdownDatabase();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
