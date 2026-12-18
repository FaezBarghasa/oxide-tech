import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST_DIR = path.resolve(import.meta.dirname, '..', 'dist');
const COMPRESSIBLE_EXTS = new Set(['.js', '.css', '.html', '.svg', '.json', '.xml', '.wasm', '.txt']);
const MIN_BYTES = 1024;

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function run() {
  const files = walk(DIST_DIR);
  let rawTotal = 0;
  let brTotal = 0;
  let gzTotal = 0;
  let count = 0;

  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (!COMPRESSIBLE_EXTS.has(ext)) continue;

    const raw = fs.readFileSync(file);
    if (raw.length < MIN_BYTES) continue;

    const br = zlib.brotliCompressSync(raw, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_MODE]:
          ext === '.wasm' ? zlib.constants.BROTLI_MODE_GENERIC : zlib.constants.BROTLI_MODE_TEXT,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
      },
    });
    const gz = zlib.gzipSync(raw, { level: 9 });

    if (br.length < raw.length) {
      fs.writeFileSync(`${file}.br`, br);
      brTotal += br.length;
    } else {
      brTotal += raw.length;
    }

    if (gz.length < raw.length) {
      fs.writeFileSync(`${file}.gz`, gz);
      gzTotal += gz.length;
    } else {
      gzTotal += raw.length;
    }

    rawTotal += raw.length;
    count++;
  }

  const ratio = rawTotal > 0 ? ((1 - brTotal / rawTotal) * 100).toFixed(1) : '0.0';
  console.log(
    `[Oxide Precompress] ${count} assets · raw ${(rawTotal / 1024).toFixed(1)} KB -> br ${(brTotal / 1024).toFixed(1)} KB (-${ratio}%) · gz ${(gzTotal / 1024).toFixed(1)} KB`
  );
}

run();
