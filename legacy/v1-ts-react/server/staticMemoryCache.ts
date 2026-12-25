import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';

interface StaticVariant {
  body: Buffer;
  headers: OutgoingHttpHeaders;
  headers304: OutgoingHttpHeaders;
}

interface PrebakedStaticEntry {
  etag: string;
  raw?: StaticVariant;
  gz?: StaticVariant;
  br?: StaticVariant;
}

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const LOW_MEM_MODE =
  process.env.OXIDE_LOW_MEM === '1' ||
  (process.env.OXIDE_LOW_MEM !== '0' && os.totalmem() <= 1.5 * 1024 * 1024 * 1024);
const MAX_SINGLE_FILE_BYTES = LOW_MEM_MODE ? 1024 * 1024 : 4 * 1024 * 1024;
const IS_PROD = process.env.NODE_ENV === 'production';

function computeStaticEtag(buf: Buffer): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ buf.length;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    h1 = Math.imul(h1 ^ b, 0x01000193);
    h2 = Math.imul(h2 ^ b, 0x85ebca6b);
  }
  return `"${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}-${buf.length}"`;
}

function makeVariant(
  body: Buffer,
  contentType: string,
  cacheControl: string,
  etag: string,
  encoding: 'br' | 'gzip' | null
): StaticVariant {
  const headers: OutgoingHttpHeaders = {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-dns-prefetch-control': 'off',
    'x-permitted-cross-domain-policies': 'none',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(self), serial=(self)',
    'cross-origin-opener-policy': 'same-origin-allow-popups',
    'content-type': contentType,
    'cache-control': cacheControl,
    etag,
    'content-length': String(body.length),
  };
  if (IS_PROD) {
    headers['strict-transport-security'] = 'max-age=31536000; includeSubDomains';
  }
  if (encoding) {
    headers['content-encoding'] = encoding;
    headers.vary = 'Accept-Encoding';
  }
  const headers304: OutgoingHttpHeaders = { ...headers };
  delete headers304['content-length'];
  return { body, headers, headers304 };
}

export interface StaticMemoryCache {
  serve: (req: IncomingMessage, res: ServerResponse) => boolean;
  fileCount: number;
  totalBytes: number;
}

/**
 * Loads `dist/` (raw + pre-compressed `.br` / `.gz` siblings) into an immutable
 * in-RAM hash table at boot so production asset serving executes in ~30µs with
 * zero disk syscalls, zero Express traversal, and instant ETag 304 responses.
 */
export function loadStaticMemoryCache(distDir: string): StaticMemoryCache | null {
  if (!fs.existsSync(distDir)) return null;

  const assets = new Map<string, PrebakedStaticEntry>();
  let totalBytes = 0;

  const walk = (dir: string) => {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, dirent.name);
      if (dirent.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!dirent.isFile()) continue;
      if (dirent.name.endsWith('.br') || dirent.name.endsWith('.gz')) continue;

      const ext = path.extname(dirent.name).toLowerCase();
      const mime = MIME_MAP[ext];
      if (!mime) continue;

      const stat = fs.statSync(fullPath);
      if (stat.size > MAX_SINGLE_FILE_BYTES) continue;

      const relPath = '/' + path.relative(distDir, fullPath).split(path.sep).join('/');
      const isImmutable = relPath.startsWith('/assets/');
      const cacheControl = isImmutable
        ? 'public, max-age=31536000, immutable'
        : ext === '.html' || dirent.name === 'sw.js' || dirent.name === 'registerSW.js'
        ? 'no-cache'
        : 'public, max-age=3600';

      const rawBuf = fs.readFileSync(fullPath);
      const etag = computeStaticEtag(rawBuf);

      const brPath = `${fullPath}.br`;
      const hasBr = fs.existsSync(brPath);
      const entry: PrebakedStaticEntry = { etag };

      if (hasBr) {
        const brBuf = fs.readFileSync(brPath);
        totalBytes += brBuf.length;
        entry.br = makeVariant(brBuf, mime, cacheControl, etag, 'br');
      }

      // In 1 GB LOW_MEM_MODE, keep only Brotli in RAM for pre-compressed text/JS/CSS assets
      // (non-Brotli clients fall back cleanly to Express static disk handler), cutting RAM by >65%.
      if (!LOW_MEM_MODE || !hasBr) {
        totalBytes += rawBuf.length;
        entry.raw = makeVariant(rawBuf, mime, cacheControl, etag, null);
      }

      const gzPath = `${fullPath}.gz`;
      if (!LOW_MEM_MODE && fs.existsSync(gzPath)) {
        const gzBuf = fs.readFileSync(gzPath);
        totalBytes += gzBuf.length;
        entry.gz = makeVariant(gzBuf, mime, cacheControl, etag, 'gzip');
      }

      assets.set(relPath, entry);
    }
  };

  walk(distDir);
  const indexEntry = assets.get('/index.html');

  const serve = (req: IncomingMessage, res: ServerResponse): boolean => {
    const method = req.method;
    if (method !== 'GET' && method !== 'HEAD') return false;
    const rawUrl = req.url;
    if (!rawUrl || rawUrl.startsWith('/api/') || rawUrl === '/api' || rawUrl === '/sitemap.xml') {
      return false;
    }

    const qIdx = rawUrl.indexOf('?');
    let pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
    if (pathname === '/') pathname = '/index.html';

    let entry = assets.get(pathname);
    if (!entry) {
      // SPA client-side route fallback (paths without a file extension)
      const lastSlash = pathname.lastIndexOf('/');
      const lastDot = pathname.lastIndexOf('.');
      if (lastDot <= lastSlash && indexEntry) {
        entry = indexEntry;
      } else {
        return false;
      }
    }

    const ae = req.headers['accept-encoding'];
    let variant: StaticVariant | undefined = entry.raw;
    if (typeof ae === 'string' && ae.length > 0) {
      if (entry.br && ae.includes('br')) {
        variant = entry.br;
      } else if (entry.gz && ae.includes('gzip')) {
        variant = entry.gz;
      }
    }
    if (!variant) {
      return false;
    }

    const inm = req.headers['if-none-match'];
    if (typeof inm === 'string' && inm === entry.etag) {
      res.writeHead(304, variant.headers304);
      res.end();
      return true;
    }

    res.writeHead(200, variant.headers);
    if (method === 'HEAD') {
      res.end();
    } else {
      res.end(variant.body);
    }
    return true;
  };

  return {
    serve,
    fileCount: assets.size,
    totalBytes,
  };
}
