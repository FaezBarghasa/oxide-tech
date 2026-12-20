use crate::db::surreal::AppState;
use crate::routes::auth::AuthUser;
use actix_web::{get, web, HttpResponse};
use futures_util::stream;
use std::sync::Arc;

/// Enforces strict per-role & per-tenant isolation for SSE broadcast topics:
/// - `pricing.*` / `margin.*` -> strictly `pricing:master` or `finance:view` (never workers or VIP OEMs)
/// - `finance.*` / `accounting.*` / `check.*` / `invoice.*` -> strictly `finance:view`
/// - `ops.*` / `inventory.*` / `rfq.*` / `rma.*` / `sla.*` -> strictly `ops:inventory` or `finance:view`
/// - `telemetry.*` / `mes.*` / `strike.*` / `workorder.*` -> strictly `workorders:execute` or `ops:inventory`
/// - `admin.*` / `audit.*` / `settings.*` -> strictly `super_admin`
/// - `customer:<id>.*` -> strictly matching customer user or internal operations/admin
pub fn can_receive_realtime_topic(auth: &AuthUser, topic: &str) -> bool {
    let t = topic.to_ascii_lowercase();
    if let Some(rest) = t.strip_prefix("customer:") {
        let target_id = rest.split('.').next().unwrap_or("");
        return auth.has_permission("ops:inventory")
            || auth.user.role == "super_admin"
            || auth.user.id.eq_ignore_ascii_case(target_id);
    }
    if t.starts_with("pricing") || t.starts_with("margin") {
        return auth.has_permission("pricing:master") || auth.has_permission("finance:view");
    }
    if t.starts_with("finance")
        || t.starts_with("accounting")
        || t.starts_with("check")
        || t.starts_with("invoice")
    {
        return auth.has_permission("finance:view");
    }
    if t.starts_with("ops")
        || t.starts_with("inventory")
        || t.starts_with("rfq")
        || t.starts_with("rma")
        || t.starts_with("sla")
    {
        return auth.has_permission("ops:inventory") || auth.has_permission("finance:view");
    }
    if t.starts_with("telemetry")
        || t.starts_with("mes")
        || t.starts_with("strike")
        || t.starts_with("workorder")
    {
        return auth.has_permission("workorders:execute") || auth.has_permission("ops:inventory");
    }
    if t.starts_with("admin") || t.starts_with("audit") || t.starts_with("settings") {
        return auth.user.role == "super_admin";
    }
    true
}

#[get("/realtime/stream")]
pub async fn realtime_stream(auth: AuthUser, state: web::Data<Arc<AppState>>) -> HttpResponse {
    let rx = state.events_tx.subscribe();
    let stream = stream::unfold((rx, auth), |(mut rx, auth)| async move {
        loop {
            match rx.recv().await {
                Ok(evt) => {
                    if !can_receive_realtime_topic(&auth, &evt.topic) {
                        continue;
                    }
                    let data = serde_json::to_string(&evt).unwrap_or_else(|_| "{}".into());
                    let chunk = format!("event: {}\ndata: {}\n\n", evt.topic, data);
                    return Some((
                        Ok::<web::Bytes, actix_web::Error>(web::Bytes::from(chunk)),
                        (rx, auth),
                    ));
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(tokio::sync::broadcast::error::RecvError::Closed) => return None,
            }
        }
    });
    HttpResponse::Ok()
        .insert_header(("Content-Type", "text/event-stream"))
        .insert_header(("Cache-Control", "no-cache, no-store, private"))
        .insert_header(("X-Accel-Buffering", "no"))
        .streaming(stream)
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(realtime_stream);
}
