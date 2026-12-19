use actix_web::{
    http::{
        header::{self, HeaderValue},
        StatusCode,
    },
    web, HttpRequest, HttpResponse,
};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::Arc;

mod embedded {
    include!(concat!(env!("OUT_DIR"), "/embedded_assets.rs"));
}

pub struct PrebakedAsset {
    pub content_type: HeaderValue,
    pub cache_control: HeaderValue,
    pub etag: HeaderValue,
    pub raw: web::Bytes,
    pub gz: Option<web::Bytes>,
    pub br: Option<web::Bytes>,
}

#[derive(Clone)]
pub struct StaticAssetCache {
    entries: Arc<HashMap<String, PrebakedAsset>>,
    pub is_embedded: bool,
}

fn mime_for_ext(ext: &str) -> Option<&'static str> {
    match ext {
        "html" => Some("text/html; charset=utf-8"),
        "js" | "mjs" => Some("application/javascript; charset=utf-8"),
        "css" => Some("text/css; charset=utf-8"),
        "wasm" => Some("application/wasm"),
        "svg" => Some("image/svg+xml"),
        "json" => Some("application/json; charset=utf-8"),
        "webmanifest" => Some("application/manifest+json; charset=utf-8"),
        "webp" => Some("image/webp"),
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "ico" => Some("image/x-icon"),
        "woff2" => Some("font/woff2"),
        "woff" => Some("font/woff"),
        "xml" => Some("application/xml; charset=utf-8"),
        "txt" => Some("text/plain; charset=utf-8"),
        _ => None,
    }
}

fn fast_etag(bytes: &[u8]) -> HeaderValue {
    let mut h1: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        h1 ^= b as u64;
        h1 = h1.wrapping_mul(0x100000001b3);
    }
    let s = format!("\"{:x}-{}\"", h1, bytes.len());
    HeaderValue::from_str(&s).unwrap_or_else(|_| HeaderValue::from_static("\"0\""))
}

fn walk_dir(root: &Path, dir: &Path, low_mem: bool, out: &mut HashMap<String, PrebakedAsset>) {
    let Ok(read_dir) = fs::read_dir(dir) else {
        return;
    };
    let max_bytes: usize = if low_mem { 1024 * 1024 } else { 8 * 1024 * 1024 };
    for entry in read_dir.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk_dir(root, &path, low_mem, out);
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if file_name.ends_with(".br") || file_name.ends_with(".gz") {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let Some(content_type) = mime_for_ext(&ext) else {
            continue;
        };
        let Ok(raw_vec) = fs::read(&path) else {
            continue;
        };
        if raw_vec.len() > max_bytes {
            continue;
        }
        let Ok(rel) = path.strip_prefix(root) else {
            continue;
        };
        let key = format!("/{}", rel.to_string_lossy().replace('\\', "/"));
        let cache_control = if key.starts_with("/assets/") {
            "public, max-age=31536000, immutable"
        } else if ext == "html" || file_name == "sw.js" || file_name == "registerSW.js" {
            "no-cache"
        } else {
            "public, max-age=3600"
        };

        let etag = fast_etag(&raw_vec);
        let br_path = Path::new(&format!("{}.br", path.display())).to_path_buf();
        let gz_path = Path::new(&format!("{}.gz", path.display())).to_path_buf();

        let br = fs::read(br_path).ok().map(web::Bytes::from);
        let gz = if low_mem && br.is_some() {
            None
        } else {
            fs::read(gz_path).ok().map(web::Bytes::from)
        };

        out.insert(
            key,
            PrebakedAsset {
                content_type: HeaderValue::from_static(content_type),
                cache_control: HeaderValue::from_static(cache_control),
                etag,
                raw: web::Bytes::from(raw_vec),
                gz,
                br,
            },
        );
    }
}

impl StaticAssetCache {
    /// Prefers zero-copy `.rodata` assets compiled straight into the single binary
    /// (zero heap allocations, zero external `dist/` folder on the VPS).
    /// Falls back to reading `dist_dir` from disk only if compiled without embedded assets.
    pub fn load(dist_dir: &Path, low_mem: bool) -> Self {
        let mut map = HashMap::new();
        if !embedded::EMBEDDED_ASSETS.is_empty() {
            for item in embedded::EMBEDDED_ASSETS {
                map.insert(
                    item.path.to_string(),
                    PrebakedAsset {
                        content_type: HeaderValue::from_static(item.content_type),
                        cache_control: HeaderValue::from_static(item.cache_control),
                        etag: HeaderValue::from_static(item.etag),
                        raw: web::Bytes::from_static(item.raw),
                        br: item.br.map(web::Bytes::from_static),
                        gz: item.gz.map(web::Bytes::from_static),
                    },
                );
            }
            return Self {
                entries: Arc::new(map),
                is_embedded: true,
            };
        }

        if dist_dir.exists() {
            walk_dir(dist_dir, dist_dir, low_mem, &mut map);
        }
        Self {
            entries: Arc::new(map),
            is_embedded: false,
        }
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn serve(&self, req: &HttpRequest) -> HttpResponse {
        let mut path = req.path();
        // Security invariant: StaticAssetCache must strictly serve immutable frontend assets, never /api/*.
        if path == "/api" || path.starts_with("/api/") {
            return HttpResponse::NotFound()
                .insert_header((header::CACHE_CONTROL, HeaderValue::from_static("no-store, private")))
                .finish();
        }
        if path == "/" {
            path = "/index.html";
        }

        let asset = match self.entries.get(path) {
            Some(a) => a,
            None => {
                // Client-side SPA fallback for extensionless paths
                let last_slash = path.rfind('/').unwrap_or(0);
                let has_ext = path[last_slash..].contains('.');
                if !has_ext {
                    match self.entries.get("/index.html") {
                        Some(index_asset) => index_asset,
                        None => return HttpResponse::NotFound().finish(),
                    }
                } else {
                    return HttpResponse::NotFound().finish();
                }
            }
        };

        if let Some(inm) = req.headers().get(header::IF_NONE_MATCH) {
            if inm == asset.etag {
                return HttpResponse::build(StatusCode::NOT_MODIFIED)
                    .insert_header((header::ETAG, asset.etag.clone()))
                    .insert_header((header::CACHE_CONTROL, asset.cache_control.clone()))
                    .finish();
            }
        }

        let accept_enc = req
            .headers()
            .get(header::ACCEPT_ENCODING)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");

        let (body, encoding): (web::Bytes, Option<HeaderValue>) =
            if accept_enc.contains("br") {
                if let Some(ref b) = asset.br {
                    (b.clone(), Some(HeaderValue::from_static("br")))
                } else if accept_enc.contains("gzip") {
                    if let Some(ref g) = asset.gz {
                        (g.clone(), Some(HeaderValue::from_static("gzip")))
                    } else {
                        (asset.raw.clone(), None)
                    }
                } else {
                    (asset.raw.clone(), None)
                }
            } else if accept_enc.contains("gzip") {
                if let Some(ref g) = asset.gz {
                    (g.clone(), Some(HeaderValue::from_static("gzip")))
                } else {
                    (asset.raw.clone(), None)
                }
            } else {
                (asset.raw.clone(), None)
            };

        let mut builder = HttpResponse::Ok();
        builder
            .insert_header((header::CONTENT_TYPE, asset.content_type.clone()))
            .insert_header((header::CACHE_CONTROL, asset.cache_control.clone()))
            .insert_header((header::ETAG, asset.etag.clone()));
        if let Some(enc) = encoding {
            builder
                .insert_header((header::CONTENT_ENCODING, enc))
                .insert_header((header::VARY, HeaderValue::from_static("Accept-Encoding")));
        }
        builder.body(body)
    }
}
