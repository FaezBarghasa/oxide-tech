import os from 'node:os';
import type { IncomingMessage, ServerResponse, OutgoingHttpHeaders } from 'node:http';
import type { Request, Response, NextFunction } from 'express';
import { getDbGeneration } from './db/connection.ts';
import { hashSessionToken } from './security.ts';
import { compressBufferFast, negotiateEncoding } from './compression.ts';
import { sanitizeHostHeader, sanitizeProtoHeader } from './securityMiddleware.ts';

interface CachedHttpResponse {
  gen: number;
  expiresAtMs: number;
  contentType: string;
  encoding: 'br' | 'gzip' | null;
  etag: string;
  isPublic: boolean;
  body: Buffer;
  baseHeaders: OutgoingHttpHeaders;
  baseHeaders304: OutgoingHttpHeaders;
}

interface UrlCacheBucket {
  anonIdentity?: CachedHttpResponse;
  anonGzip?: CachedHttpResponse;
  anonBr?: CachedHttpResponse;
  variants?: Map<string, CachedHttpResponse>;
}

const LOW_MEM_MODE =
  process.env.OXIDE_LOW_MEM === '1' ||
  (process.env.OXIDE_LOW_MEM !== '0' && os.totalmem() <= 1.5 * 1024 * 1024 * 1024);
const MAX_CACHE_ENTRIES = LOW_MEM_MODE ? 96 : 512;
const MAX_TOKEN_HASH_CACHE = LOW_MEM_MODE ? 256 : 2048;
const MAX_CACHED_BODY_BYTES = LOW_MEM_MODE ? 128 * 1024 : 1024 * 1024;
const urlBuckets = new Map<string, UrlCacheBucket>();
let totalCacheEntries = 0;
const tokenHashCache = new Map<string, string>();
let lastObservedGen = -1;

// Coarse 250ms clock avoids Date.now() overhead on tens of thousands of RPS cache hits
let coarseNowMs = Date.now();
const coarseClockTimer = setInterval(() => {
  coarseNowMs = Date.now();
}, 250);
coarseClockTimer.unref();

function fastNegotiateEncoding(acceptEnc: string | undefined): 'br' | 'gzip' | 'identity' {
  if (!acceptEnc || acceptEnc.length === 0) return 'identity';
  if (acceptEnc.includes('br')) return 'br';
  if (acceptEnc.includes('gzip')) return 'gzip';
  return 'identity';
}

const CACHED_APP_ORIGIN: string | null = (() => {
  const raw = process.env.APP_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
})();

const IS_PROD_ENV = process.env.NODE_ENV === 'production';

function buildPrebakedHeaders(
  contentType: string,
  encoding: 'br' | 'gzip' | null,
  etag: string,
  contentLength: number,
  isPublic: boolean
): OutgoingHttpHeaders {
  const h: OutgoingHttpHeaders = {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-dns-prefetch-control': 'off',
    'x-permitted-cross-domain-policies': 'none',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(self), serial=(self)',
    'cross-origin-opener-policy': 'same-origin-allow-popups',
    'content-type': contentType,
    etag,
    'content-length': String(contentLength),
  };
  if (IS_PROD_ENV) {
    h['strict-transport-security'] = 'max-age=31536000; includeSubDomains';
  }
  if (!isPublic) {
    h['cache-control'] = 'no-store, no-cache, must-revalidate, private';
    h.pragma = 'no-cache';
  }
  if (encoding) {
    h['content-encoding'] = encoding;
    h.vary = 'Accept-Encoding';
  }
  return h;
}

function getCachedTokenHash(rawToken: string): string {
  let hashed = tokenHashCache.get(rawToken);
  if (hashed === undefined) {
    hashed = hashSessionToken(rawToken);
    if (tokenHashCache.size >= MAX_TOKEN_HASH_CACHE) {
      const oldest = tokenHashCache.keys().next().value;
      if (oldest !== undefined) tokenHashCache.delete(oldest);
    }
    tokenHashCache.set(rawToken, hashed);
  }
  return hashed;
}

// Never cache SSE streams, auth session/bootstrap routes, or mutable probes
const UNCACHEABLE_PREFIXES = [
  '/realtime/',
  '/telemetry/stream',
  '/auth/',
  '/webauthn/',
  '/vendor/magic/',
  '/surreal/status',
];

function isUncacheableApiSubpath(subPath: string): boolean {
  for (let i = 0; i < UNCACHEABLE_PREFIXES.length; i++) {
    if (subPath.startsWith(UNCACHEABLE_PREFIXES[i])) return true;
  }
  return false;
}

function computeFastEtag(buf: Buffer, gen: number): string {
  // Fast FNV-1a 64-bit-like dual 32-bit hash over buffer for ETag generation (~microseconds)
  let h1 = 0x811c9dc5 ^ gen;
  let h2 = 0x01000193 ^ buf.length;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    h1 = Math.imul(h1 ^ b, 0x01000193);
    h2 = Math.imul(h2 ^ b, 0x85ebca6b);
  }
  return `W/"${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}-${buf.length}"`;
}

function clearBucketsOnly(): void {
  urlBuckets.clear();
  totalCacheEntries = 0;
}

function putBucketEntry(
  rawUrl: string,
  authKey: string,
  encoding: 'br' | 'gzip' | 'identity',
  hostPart: string,
  entry: CachedHttpResponse
): void {
  if (totalCacheEntries >= MAX_CACHE_ENTRIES) {
    clearBucketsOnly();
  }
  let bucket = urlBuckets.get(rawUrl);
  if (!bucket) {
    bucket = {};
    urlBuckets.set(rawUrl, bucket);
  }
  if (authKey === 'anon' && hostPart.length === 0) {
    if (encoding === 'identity') {
      if (!bucket.anonIdentity) totalCacheEntries += 1;
      bucket.anonIdentity = entry;
      return;
    }
    if (encoding === 'gzip') {
      if (!bucket.anonGzip) totalCacheEntries += 1;
      bucket.anonGzip = entry;
      return;
    }
    if (!bucket.anonBr) totalCacheEntries += 1;
    bucket.anonBr = entry;
    return;
  }
  if (!bucket.variants) {
    bucket.variants = new Map();
  }
  const vKey = `${authKey}|${encoding}${hostPart}`;
  if (!bucket.variants.has(vKey)) totalCacheEntries += 1;
  bucket.variants.set(vKey, entry);
}

function getBucketEntry(
  bucket: UrlCacheBucket,
  authKey: string,
  encoding: 'br' | 'gzip' | 'identity',
  hostPart: string
): CachedHttpResponse | undefined {
  if (authKey === 'anon' && hostPart.length === 0) {
    if (encoding === 'identity') return bucket.anonIdentity;
    if (encoding === 'gzip') return bucket.anonGzip;
    return bucket.anonBr;
  }
  return bucket.variants?.get(`${authKey}|${encoding}${hostPart}`);
}

export function clearApiResponseCache(): void {
  clearBucketsOnly();
  tokenHashCache.clear();
  lastObservedGen = -1;
}

/**
 * Zero-Express Raw HTTP Fast-Path Interceptor.
 * Uses a two-level URL bucket keyed directly by `req.url` so cached GET /api/* hits
 * perform ZERO URL slicing, ZERO prototype-pollution string scans, and ZERO template-string
 * allocations on anonymous/public routes — while preserving identical security headers,
 * strict CORS, ETag 304, and O(1) dbGeneration consistency.
 */
export function tryServeFastApiCache(req: IncomingMessage, res: ServerResponse): boolean {
  if (req.method !== 'GET') return false;
  const rawUrl = req.url;
  if (!rawUrl) return false;

  const currentGen = getDbGeneration();
  if (lastObservedGen !== currentGen) {
    clearBucketsOnly();
    lastObservedGen = currentGen;
    return false;
  }

  // O(1) direct bucket lookup: uncacheable or prototype-polluted URLs are never stored here!
  const bucket = urlBuckets.get(rawUrl);
  if (!bucket) return false;

  const authHeader = req.headers.authorization;
  let authKey = 'anon';
  if (typeof authHeader === 'string' && authHeader.length > 0) {
    const spaceIdx = authHeader.indexOf(' ');
    if (spaceIdx > 0 && authHeader.slice(0, spaceIdx).toLowerCase() === 'bearer') {
      const rawToken = authHeader.slice(spaceIdx + 1).trim();
      if (rawToken) {
        authKey = getCachedTokenHash(rawToken);
      }
    } else {
      return false;
    }
  }

  const acceptEnc = req.headers['accept-encoding'];
  const encoding = fastNegotiateEncoding(typeof acceptEnc === 'string' ? acceptEnc : undefined);

  let hostPart = '';
  if (rawUrl === '/api/cms/sitemap.xml') {
    const xfh = typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : undefined;
    const h = typeof req.headers.host === 'string' ? req.headers.host : undefined;
    const xfp = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : undefined;
    const safeHost = sanitizeHostHeader(xfh) || sanitizeHostHeader(h) || 'oxide-tech.com';
    const safeProto = sanitizeProtoHeader(xfp || 'http');
    hostPart = `|${safeProto}://${safeHost}`;
  }

  const hit = getBucketEntry(bucket, authKey, encoding, hostPart);
  if (!hit || hit.gen !== currentGen || hit.expiresAtMs <= coarseNowMs) {
    return false;
  }

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const xfp = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : '';
  const needsHsts = !IS_PROD_ENV && xfp.length > 0 && xfp.split(',')[0].trim().toLowerCase() === 'https';

  const ifNoneMatch = req.headers['if-none-match'];
  const is304 = typeof ifNoneMatch === 'string' && ifNoneMatch === hit.etag;

  if (!origin && !needsHsts) {
    if (is304) {
      res.writeHead(304, hit.baseHeaders304);
      res.end();
      return true;
    }
    res.writeHead(200, hit.baseHeaders);
    res.end(hit.body);
    return true;
  }

  const headers: OutgoingHttpHeaders = { ...(is304 ? hit.baseHeaders304 : hit.baseHeaders) };
  if (needsHsts) {
    headers['strict-transport-security'] = 'max-age=31536000; includeSubDomains';
  }
  if (origin) {
    const xfh = typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : undefined;
    const h = typeof req.headers.host === 'string' ? req.headers.host : undefined;
    const safeHost = sanitizeHostHeader(xfh || h);
    const allowed =
      (safeHost !== null && (origin === `https://${safeHost}` || origin === `http://${safeHost}`)) ||
      (CACHED_APP_ORIGIN !== null && origin === CACHED_APP_ORIGIN);
    if (allowed) {
      headers['access-control-allow-origin'] = origin;
      headers.vary = hit.encoding ? 'Accept-Encoding, Origin' : 'Origin';
      headers['access-control-allow-methods'] = 'GET, POST, PATCH, PUT, DELETE, OPTIONS';
      headers['access-control-allow-headers'] = 'Authorization, Content-Type, X-Requested-With';
      headers['access-control-max-age'] = '600';
    }
  }

  if (is304) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }

  res.writeHead(200, headers);
  res.end(hit.body);
  return true;
}

/**
 * Strongly-Consistent Generation-Versioned Zero-Copy Pre-Compressed API Read Cache.
 *
 * Security & Consistency Guarantees:
 * - Mounted AFTER securityHeadersMiddleware & strictApiCorsMiddleware so every response
 *   carries full defensive headers and CORS protection.
 * - Authenticated cache keys include SHA-256(BearerToken) — strict per-user/per-role isolation.
 * - Stamped with monotonic `dbGeneration`: ANY database write anywhere in the process
 *   (including session revocation, role change, order update, ledger post) immediately
 *   invalidates the cache in O(1) with ZERO stale reads.
 * - Pre-serializes & pre-compresses responses once; cache hits bypass SQLite, JSON.stringify,
 *   zlib, and Express route traversal completely (~20µs end-to-end).
 */
export function apiResponseCacheMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'GET') {
    next();
    return;
  }

  const reqPath = req.path;
  if (isUncacheableApiSubpath(reqPath)) {
    next();
    return;
  }

  // Bypass cache if URL contains prototype-pollution keywords so prototypePollutionGuard sanitizes it
  const rawUrl = req.originalUrl;
  if (rawUrl.includes('__proto__') || rawUrl.includes('constructor') || rawUrl.includes('prototype')) {
    next();
    return;
  }

  const currentGen = getDbGeneration();
  if (lastObservedGen !== currentGen) {
    clearBucketsOnly();
    lastObservedGen = currentGen;
  }

  const authHeader = req.headers.authorization;
  let authKey = 'anon';
  if (typeof authHeader === 'string' && authHeader.length > 0) {
    const spaceIdx = authHeader.indexOf(' ');
    if (spaceIdx > 0 && authHeader.slice(0, spaceIdx).toLowerCase() === 'bearer') {
      const rawToken = authHeader.slice(spaceIdx + 1).trim();
      if (rawToken) {
        authKey = getCachedTokenHash(rawToken);
      }
    } else {
      // Malformed auth header — let requireAuth reject without caching
      next();
      return;
    }
  }

  const encoding = negotiateEncoding(
    typeof req.headers['accept-encoding'] === 'string' ? req.headers['accept-encoding'] : undefined
  );

  // Include sanitized host/proto in cache key for host-dependent endpoints like sitemap.xml
  let hostPart = '';
  if (reqPath === '/cms/sitemap.xml') {
    const safeHost =
      sanitizeHostHeader(req.get('x-forwarded-host')) ||
      sanitizeHostHeader(req.get('host')) ||
      'oxide-tech.com';
    const safeProto = sanitizeProtoHeader(req.get('x-forwarded-proto') || req.protocol);
    hostPart = `|${safeProto}://${safeHost}`;
  }

  const now = Date.now();
  const existingBucket = urlBuckets.get(rawUrl);
  const hit = existingBucket ? getBucketEntry(existingBucket, authKey, encoding, hostPart) : undefined;

  if (hit && hit.gen === currentGen && hit.expiresAtMs > now) {
    res.setHeader('Content-Type', hit.contentType);
    res.setHeader('ETag', hit.etag);
    if (hit.encoding) {
      res.setHeader('Content-Encoding', hit.encoding);
      res.setHeader('Vary', 'Accept-Encoding');
    }

    const ifNoneMatch = req.headers['if-none-match'];
    if (typeof ifNoneMatch === 'string' && ifNoneMatch === hit.etag) {
      res.status(304).end();
      return;
    }

    res.setHeader('Content-Length', String(hit.body.length));
    res.status(200).end(hit.body);
    return;
  }

  // Cache miss: capture 200 JSON/XML/Text body once, compress once, cache and serve
  const ttlMs = reqPath === '/health' ? 500 : 15_000;
  const isPublic = reqPath.startsWith('/cms/public') || reqPath.startsWith('/cms/sitemap.xml');
  const origJson = res.json.bind(res);
  const origSend = res.send.bind(res);

  const storeAndSend = (raw: Buffer, contentType: string): Response => {
    if (
      res.headersSent ||
      res.statusCode !== 200 ||
      contentType.toLowerCase().includes('text/event-stream')
    ) {
      return origSend(raw);
    }

    // Only store if DB generation did not mutate mid-request
    const postGen = getDbGeneration();
    const { buffer, encoding: appliedEnc } = compressBufferFast(raw, encoding);
    const etag = computeFastEtag(buffer, postGen);

    if (postGen === currentGen && buffer.length <= MAX_CACHED_BODY_BYTES) {
      const baseHeaders = buildPrebakedHeaders(contentType, appliedEnc, etag, buffer.length, isPublic);
      const baseHeaders304 = { ...baseHeaders };
      delete baseHeaders304['content-length'];
      coarseNowMs = Date.now();
      putBucketEntry(rawUrl, authKey, encoding, hostPart, {
        gen: postGen,
        expiresAtMs: coarseNowMs + ttlMs,
        contentType,
        encoding: appliedEnc,
        etag,
        isPublic,
        body: buffer,
        baseHeaders,
        baseHeaders304,
      });
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('ETag', etag);
    if (appliedEnc) {
      res.setHeader('Content-Encoding', appliedEnc);
      res.setHeader('Vary', 'Accept-Encoding');
    }
    res.setHeader('Content-Length', String(buffer.length));
    res.status(200).end(buffer);
    return res;
  };

  res.json = ((body: unknown) => {
    if (res.statusCode !== 200) {
      return origJson(body);
    }
    const raw = Buffer.from(JSON.stringify(body), 'utf8');
    return storeAndSend(raw, 'application/json; charset=utf-8');
  }) as Response['json'];

  res.send = ((body: unknown) => {
    if (res.statusCode !== 200) {
      return origSend(body);
    }
    if (typeof body === 'string') {
      const ct = String(res.getHeader('Content-Type') || 'text/html; charset=utf-8');
      return storeAndSend(Buffer.from(body, 'utf8'), ct);
    }
    if (Buffer.isBuffer(body)) {
      const ct = String(res.getHeader('Content-Type') || 'application/octet-stream');
      return storeAndSend(body, ct);
    }
    return origSend(body);
  }) as Response['send'];

  next();
}
