use std::env;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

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

fn fast_etag(bytes: &[u8]) -> String {
    let mut h1: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        h1 ^= b as u64;
        h1 = h1.wrapping_mul(0x100000001b3);
    }
    format!("\"{:x}-{}\"", h1, bytes.len())
}

fn collect_files(root: &Path, dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            collect_files(root, &p, out);
        } else if p.is_file() {
            out.push(p);
        }
    }
}

fn escape_rust_str(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

fn main() {
    println!("cargo:rerun-if-env-changed=OXIDE_EMBED_DIST_DIR");
    println!("cargo:rerun-if-env-changed=OXIDE_EMBED_ASSETS");

    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR missing"));
    let generated = out_dir.join("embedded_assets.rs");

    let embed_disabled = env::var("OXIDE_EMBED_ASSETS")
        .map(|v| v == "0" || v.eq_ignore_ascii_case("false"))
        .unwrap_or(false);

    // Decoupled workspace build: NEVER implicitly read legacy `../dist` during `cargo build`.
    // `deploy/build-release.sh` sets `OXIDE_EMBED_DIST_DIR` only when assembling a single-binary release.
    let dist_dir = env::var("OXIDE_EMBED_DIST_DIR")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from);

    let mut f = fs::File::create(&generated).expect("failed to create embedded_assets.rs");
    writeln!(f, "pub struct EmbeddedAsset {{").unwrap();
    writeln!(f, "    pub path: &'static str,").unwrap();
    writeln!(f, "    pub content_type: &'static str,").unwrap();
    writeln!(f, "    pub cache_control: &'static str,").unwrap();
    writeln!(f, "    pub etag: &'static str,").unwrap();
    writeln!(f, "    pub raw: &'static [u8],").unwrap();
    writeln!(f, "    pub br: Option<&'static [u8]>,").unwrap();
    writeln!(f, "    pub gz: Option<&'static [u8]>,").unwrap();
    writeln!(f, "}}\n").unwrap();

    let Some(dist_dir) = dist_dir.filter(|p| !embed_disabled && p.exists()) else {
        writeln!(f, "pub static EMBEDDED_ASSETS: &[EmbeddedAsset] = &[];").unwrap();
        return;
    };

    let canon_root = fs::canonicalize(&dist_dir).unwrap_or(dist_dir);
    println!("cargo:rerun-if-changed={}", canon_root.display());

    let mut files = Vec::new();
    collect_files(&canon_root, &canon_root, &mut files);
    files.sort();

    writeln!(f, "pub static EMBEDDED_ASSETS: &[EmbeddedAsset] = &[").unwrap();
    for path in files {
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
        let Ok(raw_bytes) = fs::read(&path) else {
            continue;
        };
        if raw_bytes.len() > 8 * 1024 * 1024 {
            continue;
        }
        let Ok(rel) = path.strip_prefix(&canon_root) else {
            continue;
        };
        let url_path = format!("/{}", rel.to_string_lossy().replace('\\', "/"));
        let cache_control = if url_path.starts_with("/assets/") {
            "public, max-age=31536000, immutable"
        } else if ext == "html" || file_name == "sw.js" || file_name == "registerSW.js" {
            "no-cache"
        } else {
            "public, max-age=3600"
        };
        let etag = fast_etag(&raw_bytes);

        let br_path = PathBuf::from(format!("{}.br", path.display()));
        let gz_path = PathBuf::from(format!("{}.gz", path.display()));

        println!("cargo:rerun-if-changed={}", path.display());
        let raw_expr = format!("include_bytes!(\"{}\")", escape_rust_str(&path.to_string_lossy()));
        let br_expr = if br_path.is_file() {
            println!("cargo:rerun-if-changed={}", br_path.display());
            format!(
                "Some(include_bytes!(\"{}\"))",
                escape_rust_str(&br_path.to_string_lossy())
            )
        } else {
            "None".to_string()
        };
        let gz_expr = if gz_path.is_file() {
            println!("cargo:rerun-if-changed={}", gz_path.display());
            format!(
                "Some(include_bytes!(\"{}\"))",
                escape_rust_str(&gz_path.to_string_lossy())
            )
        } else {
            "None".to_string()
        };

        writeln!(f, "    EmbeddedAsset {{").unwrap();
        writeln!(f, "        path: \"{}\",", escape_rust_str(&url_path)).unwrap();
        writeln!(f, "        content_type: \"{}\",", content_type).unwrap();
        writeln!(f, "        cache_control: \"{}\",", cache_control).unwrap();
        writeln!(f, "        etag: \"{}\",", escape_rust_str(&etag)).unwrap();
        writeln!(f, "        raw: {},", raw_expr).unwrap();
        writeln!(f, "        br: {},", br_expr).unwrap();
        writeln!(f, "        gz: {},", gz_expr).unwrap();
        writeln!(f, "    }},").unwrap();
    }
    writeln!(f, "];").unwrap();
}
