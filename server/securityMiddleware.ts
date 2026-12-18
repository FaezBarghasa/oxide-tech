import type { Request, Response, NextFunction, ErrorRequestHandler } from 'express';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips prototype-pollution keys (__proto__, constructor, prototype)
 * from parsed JSON request bodies and query parameters.
 */
export function sanitizeObjectInPlace(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      sanitizeObjectInPlace(value[i], depth + 1);
    }
    return value;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (DANGEROUS_KEYS.has(key)) {
      delete obj[key];
      continue;
    }
    sanitizeObjectInPlace(obj[key], depth + 1);
  }
  return obj;
}

export function prototypePollutionGuard(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    sanitizeObjectInPlace(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    sanitizeObjectInPlace(req.query);
  }
  next();
}

/**
 * Defensive HTTP Security Headers middleware.
 * Preserves iframe embedding compatibility (omits X-Frame-Options) while enforcing
 * MIME sniffing protection, HSTS, Referrer-Policy, Permissions-Policy, COOP, and
 * strict no-store caching on API responses.
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(self), serial=(self)'
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  const proto = (req.get('x-forwarded-proto') || req.protocol || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https' || process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Prevent proxies or browsers from caching sensitive API payloads
  if (req.path.startsWith('/api/') && !req.path.startsWith('/api/cms/public') && !req.path.startsWith('/api/cms/sitemap.xml')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }

  next();
}

/**
 * Strict CORS & Origin guard for /api routes:
 * Never emits wildcard Access-Control-Allow-Origin on authenticated routes.
 * Only reflects an explicit Origin when it matches the server's own Host or APP_URL.
 */
const CACHED_APP_ORIGIN: string | null = (() => {
  const appUrl = process.env.APP_URL?.trim();
  if (!appUrl) return null;
  try {
    return new URL(appUrl).origin;
  } catch {
    return null;
  }
})();

export function strictApiCorsMiddleware(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || origin.length === 0) {
    next();
    return;
  }

  const host = sanitizeHostHeader(
    (typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : undefined) ||
      (typeof req.headers.host === 'string' ? req.headers.host : undefined)
  );
  const isAllowed =
    (host !== null && (origin === `https://${host}` || origin === `http://${host}`)) ||
    (CACHED_APP_ORIGIN !== null && origin === CACHED_APP_ORIGIN);

  if (isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Requested-With');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    res.status(isAllowed ? 204 : 403).end();
    return;
  }

  next();
}

/**
 * Clean JSON body parse error handler — prevents Express from returning stack traces
 * or HTML error pages when clients send malformed JSON or oversized payloads.
 */
export const apiErrorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (!err) {
    next();
    return;
  }
  const status =
    typeof (err as { status?: number }).status === 'number'
      ? (err as { status: number }).status
      : typeof (err as { statusCode?: number }).statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : 500;

  if (status === 413) {
    res.status(413).json({
      errorFa: 'حجم بدنه درخواست بیش از حد مجاز است.',
      errorEn: 'Request payload exceeds allowed size limit.',
    });
    return;
  }
  if (status === 400 && err instanceof SyntaxError) {
    res.status(400).json({
      errorFa: 'ساختار JSON ارسالی نامعتبر است.',
      errorEn: 'Malformed JSON request payload.',
    });
    return;
  }
  res.status(status >= 400 && status < 600 ? status : 500).json({
    errorFa: 'خطای داخلی سرور رخ داد.',
    errorEn: 'An internal server error occurred.',
  });
};

// ---------------------------------------------------------------------------
// Sliding-Window In-Memory Rate Limiter (Zero-latency brute-force protection)
// ---------------------------------------------------------------------------
interface RateWindow {
  timestamps: number[];
  head: number;
}

const rateBuckets = new Map<string, RateWindow>();
const MAX_TRACKED_BUCKETS = 10000;

export function clearRateLimitBuckets() {
  rateBuckets.clear();
}

export function createRateLimiter(options: {
  bucket: string;
  maxRequests: number;
  windowMs: number;
  keyGenerator?: (req: Request) => string;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const customKey = options.keyGenerator ? options.keyGenerator(req) : '';
    const key = `${options.bucket}:${clientIp}${customKey ? `:${customKey}` : ''}`;

    if (rateBuckets.size >= MAX_TRACKED_BUCKETS && !rateBuckets.has(key)) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey !== undefined) rateBuckets.delete(oldestKey);
    }

    let entry = rateBuckets.get(key);
    if (!entry) {
      entry = { timestamps: [], head: 0 };
      rateBuckets.set(key, entry);
    }

    const cutoff = now - options.windowMs;
    const ts = entry.timestamps;
    let head = entry.head;
    while (head < ts.length && ts[head] <= cutoff) {
      head++;
    }
    if (head > 32 && head * 2 >= ts.length) {
      entry.timestamps = ts.slice(head);
      entry.head = 0;
    } else {
      entry.head = head;
    }

    const activeCount = entry.timestamps.length - entry.head;
    if (activeCount >= options.maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((entry.timestamps[entry.head] + options.windowMs - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        errorFa: `تعداد درخواست‌های شما از حد مجاز گذشت. لطفاً ${retryAfterSec} ثانیه دیگر تلاش کنید.`,
        errorEn: `Too many requests. Please retry after ${retryAfterSec} seconds.`,
      });
      return;
    }

    entry.timestamps.push(now);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - (activeCount + 1))));
    next();
  };
}

/**
 * Validates and normalizes Host / X-Forwarded-Host headers against strict RFC hostname[:port] rules.
 */
export function sanitizeHostHeader(rawHost: string | undefined | null): string | null {
  if (!rawHost) return null;
  const first = rawHost.split(',')[0].trim().toLowerCase();
  if (!first || first.length > 255) return null;
  if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/.test(first)) {
    return null;
  }
  if (first.includes('..')) return null;
  return first;
}

export function sanitizeProtoHeader(rawProto: string | undefined | null): 'http' | 'https' {
  const first = (rawProto || 'https').split(',')[0].trim().toLowerCase();
  return first === 'http' ? 'http' : 'https';
}

/**
 * Escapes SQL LIKE wildcards (%, _, \) for safe literal matching with ESCAPE '\'.
 */
export function escapeSqlLike(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}
