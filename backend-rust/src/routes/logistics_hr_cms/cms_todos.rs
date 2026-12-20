use crate::db::surreal::{AppState, RealtimeEvent};
use crate::routes::auth::AuthUser;
use crate::security::generate_session_token;
use crate::services::sms::dispatch_omnichannel_alert;
use actix_web::{delete, get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use oxide_shared::money::{Rial, RialSum};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

#[get("/todos")]
pub async fn list_todos(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "todos:list") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM todos ORDER BY created_at DESC LIMIT 100;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let todos: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "todos:list".into(),
        &json!({ "todos": todos }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
pub struct CreateTodoBody {
    pub title: String,
    pub priority: Option<String>,
}

#[post("/todos")]
pub async fn create_todo(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateTodoBody>,
) -> HttpResponse {
    let id = format!("TODO-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE todos CONTENT { id: $id, title: $t, priority: $p, owner: $own, done: false, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("t", body.title.clone()))
        .bind(("p", body.priority.clone().unwrap_or_else(|| "NORMAL".into())))
        .bind(("own", auth.user.id.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct PatchTodoBody {
    pub done: Option<bool>,
    pub title: Option<String>,
}

#[patch("/todos/{id}")]
pub async fn patch_todo(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchTodoBody>,
) -> HttpResponse {
    let _ = auth;
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE todos SET done = IF $d != NONE THEN $d ELSE done END, title = IF $t != NONE THEN $t ELSE title END WHERE id = $id;")
        .bind(("d", body.done))
        .bind(("t", body.title.clone()))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[delete("/todos/{id}")]
pub async fn delete_todo(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    let _ = auth;
    let id = path.into_inner();
    let _ = state
        .db
        .query("DELETE todos WHERE id = $id;")
        .bind(("id", id))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

// --- Omnichannel Comms & Internal Threads ---

#[get("/comms/notifications")]
pub async fn list_comms_notifications(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "comms:notifications") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM comms_notifications ORDER BY created_at DESC LIMIT 60;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let cfg = state.resolve_integration_config();
    state.store_and_serve_json(
        &req,
        "comms:notifications".into(),
        &json!({
            "notifications": rows,
            "channels": {
                "smsConfigured": !cfg.sms_provider_url.is_empty() && !cfg.sms_api_key.is_empty(),
                "baleConfigured": !cfg.bale_webhook_url.is_empty(),
                "telegramConfigured": !cfg.telegram_bot_token.is_empty() && !cfg.telegram_chat_id.is_empty(),
                "whatsappConfigured": !cfg.whatsapp_webhook_url.is_empty(),
            }
        }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendCommsBody {
    pub channel: String,
    pub recipient: String,
    pub message_fa: String,
    pub message_en: String,
    pub event_type: Option<String>,
}

#[post("/comms/notify")]
pub async fn send_comms_notification(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<SendCommsBody>,
) -> HttpResponse {
    let channel = body.channel.to_ascii_uppercase();
    let event_type = body.event_type.as_deref().unwrap_or("ERP_NOTIFICATION");
    let dispatch = dispatch_omnichannel_alert(
        &state,
        &channel,
        &body.recipient,
        &body.message_fa,
        &body.message_en,
        event_type,
    )
    .await;

    let id = format!("MSG-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE comms_notifications CONTENT { id: $id, channel: $ch, recipient: $rec, event_type: $ev, message_fa: $mfa, message_en: $men, delivered: $del, sandbox_mode: $sb, provider_message: $pm, actor: $actor, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("ch", channel))
        .bind(("rec", body.recipient.clone()))
        .bind(("ev", event_type.to_string()))
        .bind(("mfa", body.message_fa.clone()))
        .bind(("men", body.message_en.clone()))
        .bind(("del", dispatch.delivered))
        .bind(("sb", dispatch.sandbox_mode))
        .bind(("pm", dispatch.provider_message.clone()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "id": id, "dispatch": dispatch }))
}

#[get("/comms/threads")]
pub async fn list_comms_threads(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "comms:threads") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM comms_threads ORDER BY created_at DESC LIMIT 80;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let threads: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "comms:threads".into(),
        &json!({ "threads": threads }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
pub struct CreateThreadBody {
    pub channel: Option<String>,
    pub subject: String,
    pub body: String,
}

#[post("/comms/threads")]
pub async fn create_comms_thread(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateThreadBody>,
) -> HttpResponse {
    let id = format!("THR-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE comms_threads CONTENT { id: $id, channel: $ch, subject: $sub, body: $b, author: $au, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("ch", body.channel.clone().unwrap_or_else(|| "GENERAL".into())))
        .bind(("sub", body.subject.clone()))
        .bind(("b", body.body.clone()))
        .bind(("au", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

// --- Bilingual CMS & Sitemap ---

#[get("/cms/public")]
pub async fn list_cms_public(req: HttpRequest, state: web::Data<Arc<AppState>>) -> HttpResponse {
    if let Some(hit) = state.try_serve_cached(&req, "cms:public") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM cms_entries WHERE status = 'PUBLISHED' ORDER BY updated_at DESC LIMIT 30;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let entries: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "cms:public".into(),
        &json!({ "entries": entries }),
        Duration::from_secs(30),
    )
}

#[get("/cms/entries")]
pub async fn list_cms_entries(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "cms:entries") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM cms_entries ORDER BY updated_at DESC LIMIT 100;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let entries: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "cms:entries".into(),
        &json!({ "entries": entries }),
        Duration::from_secs(20),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCmsBody {
    pub slug: String,
    pub title_fa: String,
    pub title_en: String,
    pub summary_fa: String,
    pub summary_en: String,
    pub category: Option<String>,
    pub status: Option<String>,
}

#[post("/cms/entries")]
pub async fn create_cms_entry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateCmsBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = format!("CMS-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE cms_entries CONTENT { id: $id, slug: $sl, title_fa: $tfa, title_en: $ten, summary_fa: $sfa, summary_en: $sen, category: $cat, status: $st, updated_at: $now };")
        .bind(("id", id.clone()))
        .bind(("sl", body.slug.trim().to_ascii_lowercase()))
        .bind(("tfa", body.title_fa.clone()))
        .bind(("ten", body.title_en.clone()))
        .bind(("sfa", body.summary_fa.clone()))
        .bind(("sen", body.summary_en.clone()))
        .bind(("cat", body.category.clone().unwrap_or_else(|| "HARDWARE".into())))
        .bind(("st", body.status.clone().unwrap_or_else(|| "PUBLISHED".into())))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchCmsBody {
    pub status: Option<String>,
    pub title_fa: Option<String>,
    pub title_en: Option<String>,
}

#[patch("/cms/entries/{id}")]
pub async fn patch_cms_entry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchCmsBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE cms_entries SET status = IF $st != NONE THEN $st ELSE status END, title_fa = IF $tfa != NONE THEN $tfa ELSE title_fa END, title_en = IF $ten != NONE THEN $ten ELSE title_en END, updated_at = $now WHERE id = $id;")
        .bind(("st", body.status.clone()))
        .bind(("tfa", body.title_fa.clone()))
        .bind(("ten", body.title_en.clone()))
        .bind(("now", now))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[delete("/cms/entries/{id}")]
pub async fn delete_cms_entry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("DELETE cms_entries WHERE id = $id;")
        .bind(("id", id))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[get("/cms/sitemap.xml")]
pub async fn cms_sitemap(req: HttpRequest, state: web::Data<Arc<AppState>>) -> HttpResponse {
    if let Some(hit) = state.try_serve_cached(&req, "cms:sitemap") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT slug, updated_at FROM cms_entries WHERE status = 'PUBLISHED' LIMIT 200;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let mut xml = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n",
    );
    xml.push_str("  <url><loc>https://oxide-tech.com/</loc><priority>1.0</priority></url>\n");
    for r in rows {
        if let Some(slug) = r.get("slug").and_then(Value::as_str) {
            xml.push_str(&format!(
                "  <url><loc>https://oxide-tech.com/articles/{}</loc><priority>0.8</priority></url>\n",
                slug
            ));
        }
    }
    xml.push_str("</urlset>\n");
    state.store_and_serve_bytes(
        &req,
        "cms:sitemap".into(),
        web::Bytes::from(xml),
        actix_web::http::header::HeaderValue::from_static("application/xml; charset=utf-8"),
        Duration::from_secs(60),
    )
}

// --- Audit Trail, Health, Scale Readiness & SSE Realtime Stream ---

#[get("/audit")]
pub async fn list_audit_logs(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("audit:view") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "audit:logs") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 120;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let logs: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "audit:logs".into(),
        &json!({ "logs": logs }),
        Duration::from_secs(10),
    )
}

#[get("/health")]
pub async fn health(state: web::Data<Arc<AppState>>) -> HttpResponse {
    let db_ok = state.check_db_healthy_cached().await;
    HttpResponse::Ok().json(json!({
        "ok": db_ok,
        "engine": "oxide-os-rust-single-binary",
        "database": state.config.surreal_url,
        "lowMemMode": state.config.low_mem,
        "workers": state.config.workers,
        "dbGeneration": state.generation(),
        "timestamp": Utc::now().to_rfc3339(),
    }))
}

#[get("/system/scale-readiness")]
pub async fn scale_readiness(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("audit:view") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "sys:scale-readiness") {
        return hit;
    }
    let cfg = state.resolve_integration_config();
    state.store_and_serve_json(
        &req,
        "sys:scale-readiness".into(),
        &json!({
            "runtime": "Rust 1.85+ Actix-Web + SurrealKV Embedded + Dioxus WASM (.rodata)",
            "allocator": "mimalloc",
            "lowMemProfile": state.config.low_mem,
            "workers": state.config.workers,
            "maxConnections": state.config.max_connections,
            "readCacheEntries": state.read_cache.len(),
            "authCacheEntries": state.auth_cache.len(),
            "dbGeneration": state.generation(),
            "tlsNative": state.config.tls_cert_path.is_some(),
            "integrations": {
                "sms": !cfg.sms_provider_url.is_empty() && !cfg.sms_api_key.is_empty(),
                "bale": !cfg.bale_webhook_url.is_empty(),
                "telegram": !cfg.telegram_bot_token.is_empty(),
                "whatsapp": !cfg.whatsapp_webhook_url.is_empty(),
                "backups": !cfg.backup_remote_target.is_empty(),
            }
        }),
        Duration::from_secs(15),
    )
}

