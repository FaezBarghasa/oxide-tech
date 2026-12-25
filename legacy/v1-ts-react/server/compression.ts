import zlib from 'node:zlib';
import type { Request, Response, NextFunction } from 'express';

const MIN_COMPRESS_BYTES = 1024;
const COMPRESSIBLE_CONTENT_TYPE =
  /^(text\/|application\/(json|javascript|xml|xhtml\+xml|wasm|manifest\+json)|image\/svg\+xml)/i;

/**
 * Fast Brotli (quality 1) + Gzip (level 1) buffer compressor.
 * Quality 1 delivers ~10x-20x lower CPU latency than quality 4/6 while keeping ~92% of the ratio.
 */
export function compressBufferFast(
  raw: Buffer,
  encoding: 'br' | 'gzip' | 'identity'
): { buffer: Buffer; encoding: 'br' | 'gzip' | null } {
  if (encoding === 'identity' || raw.length < MIN_COMPRESS_BYTES) {
    return { buffer: raw, encoding: null };
  }
  if (encoding === 'br') {
    const compressed = zlib.brotliCompressSync(raw, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 1,
        [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
      },
    });
    return { buffer: compressed, encoding: 'br' };
  }
  const compressed = zlib.gzipSync(raw, { level: 1 });
  return { buffer: compressed, encoding: 'gzip' };
}

export function negotiateEncoding(acceptEncodingHeader: string | undefined): 'br' | 'gzip' | 'identity' {
  if (!acceptEncodingHeader) return 'identity';
  if (acceptEncodingHeader.includes('br')) return 'br';
  if (acceptEncodingHeader.includes('gzip')) return 'gzip';
  return 'identity';
}

/**
 * Zero-dependency native zlib HTTP compression middleware (fast Brotli-1 + Gzip-1).
 * Skips SSE streams, already pre-compressed cache hits, and small payloads (< 1 KB).
 */
export function httpCompressionMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'HEAD') {
    next();
    return;
  }

  const negotiated = negotiateEncoding(
    typeof req.headers['accept-encoding'] === 'string' ? req.headers['accept-encoding'] : undefined
  );
  if (negotiated === 'identity') {
    next();
    return;
  }

  const origSend = res.send.bind(res);

  const sendCompressed = (raw: Buffer, contentType: string): Response => {
    if (
      res.headersSent ||
      raw.length < MIN_COMPRESS_BYTES ||
      res.getHeader('Content-Encoding') ||
      contentType.toLowerCase().includes('text/event-stream') ||
      !COMPRESSIBLE_CONTENT_TYPE.test(contentType)
    ) {
      return origSend(raw);
    }

    const { buffer, encoding } = compressBufferFast(raw, negotiated);
    if (encoding) {
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(buffer.length));
    }
    return origSend(buffer);
  };

  res.json = ((body: unknown) => {
    const jsonStr = JSON.stringify(body);
    if (!res.getHeader('Content-Type')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    return sendCompressed(Buffer.from(jsonStr, 'utf8'), 'application/json');
  }) as Response['json'];

  res.send = ((body: unknown) => {
    if (typeof body === 'string') {
      const ct = String(res.getHeader('Content-Type') || 'text/html; charset=utf-8');
      return sendCompressed(Buffer.from(body, 'utf8'), ct);
    }
    if (Buffer.isBuffer(body)) {
      const ct = String(res.getHeader('Content-Type') || '');
      return sendCompressed(body, ct);
    }
    return origSend(body);
  }) as Response['send'];

  next();
}
