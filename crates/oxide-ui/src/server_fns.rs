use dioxus::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthSnapshot {
    pub status: String,
    pub db_ok: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BootstrapInfo {
    pub admin_claim_required: bool,
    pub sms_required: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SessionInfo {
    pub expires_at: String,
    pub user_id: String,
    pub username: String,
    pub full_name_fa: String,
    pub full_name_en: String,
    pub role: String,
    pub phone: Option<String>,
    pub phone_verified: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutiveSummary {
    pub users_count: usize,
    pub kits_count: usize,
    pub parts_count: usize,
    pub orders_count: usize,
    pub db_ok: bool,
    pub architecture: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KitSummary {
    pub code: String,
    pub name_fa: String,
    pub name_en: String,
    pub category: String,
    pub sale_price_irr: i64,
    pub stock_qty: i64,
    pub spec_summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PartSummary {
    pub part_code: String,
    pub name_fa: String,
    pub category: String,
    pub stock_qty: i64,
    pub reserved_qty: i64,
    pub bin_location: String,
    pub supplier: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkorderSummary {
    pub id: String,
    pub kit_code: String,
    pub worker_name: String,
    pub stage: String,
    pub qty_done: i64,
    pub qty_target: i64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditLogSummary {
    pub id: String,
    pub timestamp: String,
    pub actor_name: String,
    pub actor_role: String,
    pub action_fa: String,
    pub action_en: String,
    pub target: String,
    pub severity: String,
}

#[cfg(feature = "server")]
const SESSION_COOKIE_NAME: &str = "oxide_session";

#[cfg(feature = "server")]
fn service_err(e: oxide_services::ServiceError) -> ServerFnError {
    ServerFnError::ServerError {
        code: e.status_code(),
        message: e.to_string(),
        details: None,
    }
}

#[cfg(feature = "server")]
fn http_err(code: u16, msg: impl Into<String>) -> ServerFnError {
    ServerFnError::ServerError {
        code,
        message: msg.into(),
        details: None,
    }
}

#[cfg(feature = "server")]
fn set_session_cookie(token: &str, max_age_secs: Option<u64>) {
    if let Some(ctx) = dioxus::fullstack::FullstackContext::current() {
        let secure = if std::env::var("OXIDE_COOKIE_SECURE")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false)
        {
            "; Secure"
        } else {
            ""
        };
        let cookie = match max_age_secs {
            Some(age) => format!(
                "{SESSION_COOKIE_NAME}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={age}{secure}"
            ),
            None => format!("{SESSION_COOKIE_NAME}={token}; HttpOnly; SameSite=Lax; Path=/{secure}"),
        };
        if let Ok(val) = cookie.parse::<dioxus::fullstack::http::HeaderValue>() {
            ctx.add_response_header(dioxus::fullstack::http::header::SET_COOKIE, val);
        }
    }
}

#[cfg(feature = "server")]
async fn read_session_cookie() -> Option<String> {
    let headers: dioxus::fullstack::http::HeaderMap =
        dioxus::fullstack::FullstackContext::extract().await.ok()?;
    let raw = headers
        .get(dioxus::fullstack::http::header::COOKIE)?
        .to_str()
        .ok()?;
    for pair in raw.split(';') {
        let mut it = pair.trim().splitn(2, '=');
        if let (Some(k), Some(v)) = (it.next(), it.next())
            && k.trim() == SESSION_COOKIE_NAME
            && !v.trim().is_empty()
        {
            return Some(v.trim().to_string());
        }
    }
    None
}

/// Verifies the HttpOnly `oxide_session` cookie and returns fresh user metadata.
#[server]
pub async fn get_session_action() -> Result<SessionInfo, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let token = read_session_cookie()
            .await
            .ok_or_else(|| http_err(401, "Unauthorized: missing session cookie."))?;
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let user = oxide_services::auth::verify_session(&ctx, &token)
            .await
            .map_err(service_err)?;
        Ok(SessionInfo {
            expires_at: String::new(),
            user_id: user.id.clone(),
            username: user.username.clone(),
            full_name_fa: user.full_name_fa.clone(),
            full_name_en: user.full_name_en.clone(),
            role: user.role.clone(),
            phone: user.phone.clone(),
            phone_verified: user.phone_verified,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Protected: Recent audit logs for Executive view.
#[server]
pub async fn list_audit_logs_action() -> Result<Vec<AuditLogSummary>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) =
            require_route_access(oxide_core::rbac::AppRoute::Executive).await?;
        let mut res = ctx
            .db
            .inner
            .query("SELECT type::string(id) AS id, timestamp, actor_name, actor_role, action_fa, action_en, target, severity FROM audit_logs ORDER BY timestamp DESC LIMIT 12;")
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        let rows: Vec<serde_json::Value> = res
            .take(0)
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|r| AuditLogSummary {
                id: r.get("id").and_then(|v| v.as_str()).unwrap_or("").into(),
                timestamp: r.get("timestamp").and_then(|v| v.as_str()).unwrap_or("").into(),
                actor_name: r.get("actor_name").and_then(|v| v.as_str()).unwrap_or("").into(),
                actor_role: r.get("actor_role").and_then(|v| v.as_str()).unwrap_or("").into(),
                action_fa: r.get("action_fa").and_then(|v| v.as_str()).unwrap_or("").into(),
                action_en: r.get("action_en").and_then(|v| v.as_str()).unwrap_or("").into(),
                target: r.get("target").and_then(|v| v.as_str()).unwrap_or("").into(),
                severity: r.get("severity").and_then(|v| v.as_str()).unwrap_or("info").into(),
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[cfg(feature = "server")]
async fn require_route_access(
    route: oxide_core::rbac::AppRoute,
) -> Result<(std::sync::Arc<oxide_services::OxideContext>, std::sync::Arc<oxide_db::UserRecord>), ServerFnError> {
    let token = read_session_cookie()
        .await
        .ok_or_else(|| http_err(401, "Unauthorized: authentication required."))?;
    let ctx = crate::server_ctx::get_context()
        .await
        .map_err(ServerFnError::new)?;
    let user = oxide_services::auth::verify_session(&ctx, &token)
        .await
        .map_err(service_err)?;
    if !oxide_core::rbac::can_access_route(
        &user.role,
        route,
        user.custom_permissions.as_deref(),
    ) {
        return Err(http_err(403, "Forbidden: insufficient permissions for this module."));
    }
    Ok((ctx, user))
}

#[server]
pub async fn get_health() -> Result<HealthSnapshot, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let db_ok = ctx.db.is_healthy().await;
        Ok(HealthSnapshot {
            status: if db_ok { "ok".into() } else { "degraded".into() },
            db_ok,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn get_bootstrap_status() -> Result<BootstrapInfo, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let st = oxide_services::auth::bootstrap_status(&ctx)
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(BootstrapInfo {
            admin_claim_required: st.admin_claim_required,
            sms_required: false,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn login_action(identifier: String, password: String) -> Result<SessionInfo, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let client_key = format!("id:{}", identifier.trim().to_ascii_lowercase());
        let s = oxide_services::auth::login(&ctx, &identifier, &password, &client_key)
            .await
            .map_err(service_err)?;
        set_session_cookie(&s.token, Some(7 * 24 * 3600));
        Ok(SessionInfo {
            expires_at: s.expires_at,
            user_id: s.user_id,
            username: s.username,
            full_name_fa: s.full_name_fa,
            full_name_en: s.full_name_en,
            role: s.role,
            phone: s.phone,
            phone_verified: s.phone_verified,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn logout_action() -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        if let Some(token) = read_session_cookie().await {
            let ctx = crate::server_ctx::get_context()
                .await
                .map_err(ServerFnError::new)?;
            let hash = oxide_services::security::hash_session_token(&token);
            ctx.auth_cache.remove(&hash);
            let _ = ctx
                .db
                .inner
                .query("DELETE sessions WHERE token_hash = $th;")
                .bind(("th", hash))
                .await;
        }
        set_session_cookie("", Some(0));
        Ok(())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn claim_admin_action(
    username: Option<String>,
    phone: Option<String>,
    password: String,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        oxide_services::auth::claim_super_admin(&ctx, username, phone, password)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn admin_verify_phone_action(
    target_user_id: String,
    verified: bool,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let token = read_session_cookie()
            .await
            .ok_or_else(|| http_err(401, "Unauthorized: authentication required."))?;
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let admin = oxide_services::auth::verify_session(&ctx, &token)
            .await
            .map_err(service_err)?;
        oxide_services::users::admin_verify_phone(&ctx, &admin, &target_user_id, verified)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Protected: Executive dashboard summary + system health (never exposed anonymously).
#[server]
pub async fn get_executive_summary_action() -> Result<ExecutiveSummary, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) =
            require_route_access(oxide_core::rbac::AppRoute::Executive).await?;
        let db_ok = ctx.db.is_healthy().await;
        let mut res = ctx
            .db
            .inner
            .query(
                "SELECT count() AS c FROM users GROUP ALL;
                 SELECT count() AS c FROM kits GROUP ALL;
                 SELECT count() AS c FROM stores_parts GROUP ALL;
                 SELECT count() AS c FROM production_orders GROUP ALL;",
            )
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        let u: Vec<serde_json::Value> = res.take(0).map_err(|e| ServerFnError::new(e.to_string()))?;
        let k: Vec<serde_json::Value> = res.take(1).map_err(|e| ServerFnError::new(e.to_string()))?;
        let p: Vec<serde_json::Value> = res.take(2).map_err(|e| ServerFnError::new(e.to_string()))?;
        let o: Vec<serde_json::Value> = res.take(3).map_err(|e| ServerFnError::new(e.to_string()))?;
        let extract = |rows: Vec<serde_json::Value>| -> usize {
            rows.first()
                .and_then(|v| v.get("c"))
                .and_then(|v| v.as_u64())
                .unwrap_or(0) as usize
        };
        Ok(ExecutiveSummary {
            users_count: extract(u),
            kits_count: extract(k),
            parts_count: extract(p),
            orders_count: extract(o),
            db_ok,
            architecture: "monolith: dioxus-0.7-fullstack + oxide-services + surrealdb-4.1.5".into(),
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Public catalog view for OEM showcase & VIP portal.
#[server]
pub async fn list_kits_action() -> Result<Vec<KitSummary>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let mut res = ctx
            .db
            .inner
            .query("SELECT code, name_fa, name_en, category, sale_price_irr, stock_qty, spec_summary FROM kits ORDER BY code ASC;")
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        let rows: Vec<serde_json::Value> = res
            .take(0)
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|r| KitSummary {
                code: r.get("code").and_then(|v| v.as_str()).unwrap_or("").into(),
                name_fa: r.get("name_fa").and_then(|v| v.as_str()).unwrap_or("").into(),
                name_en: r.get("name_en").and_then(|v| v.as_str()).unwrap_or("").into(),
                category: r.get("category").and_then(|v| v.as_str()).unwrap_or("").into(),
                sale_price_irr: r.get("sale_price_irr").and_then(|v| v.as_i64()).unwrap_or(0),
                stock_qty: r.get("stock_qty").and_then(|v| v.as_i64()).unwrap_or(0),
                spec_summary: r.get("spec_summary").and_then(|v| v.as_str()).unwrap_or("").into(),
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Protected: Central warehouse inventory (`stores_parts`).
#[server]
pub async fn list_parts_action() -> Result<Vec<PartSummary>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let mut res = ctx
            .db
            .inner
            .query("SELECT part_code, name_fa, category, stock_qty, reserved_qty, bin_location, supplier FROM stores_parts ORDER BY part_code ASC;")
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        let rows: Vec<serde_json::Value> = res
            .take(0)
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|r| PartSummary {
                part_code: r.get("part_code").and_then(|v| v.as_str()).unwrap_or("").into(),
                name_fa: r.get("name_fa").and_then(|v| v.as_str()).unwrap_or("").into(),
                category: r.get("category").and_then(|v| v.as_str()).unwrap_or("").into(),
                stock_qty: r.get("stock_qty").and_then(|v| v.as_i64()).unwrap_or(0),
                reserved_qty: r.get("reserved_qty").and_then(|v| v.as_i64()).unwrap_or(0),
                bin_location: r.get("bin_location").and_then(|v| v.as_str()).unwrap_or("").into(),
                supplier: r.get("supplier").and_then(|v| v.as_str()).unwrap_or("").into(),
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Protected: Active shop-floor work orders (`workorders`).
#[server]
pub async fn list_workorders_action() -> Result<Vec<WorkorderSummary>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) =
            require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let mut res = ctx
            .db
            .inner
            .query("SELECT type::string(id) AS id, kit_code, worker_name, stage, qty_done, qty_target, status FROM workorders ORDER BY updated_at DESC;")
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        let rows: Vec<serde_json::Value> = res
            .take(0)
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|r| WorkorderSummary {
                id: r.get("id").and_then(|v| v.as_str()).unwrap_or("").into(),
                kit_code: r.get("kit_code").and_then(|v| v.as_str()).unwrap_or("").into(),
                worker_name: r.get("worker_name").and_then(|v| v.as_str()).unwrap_or("").into(),
                stage: r.get("stage").and_then(|v| v.as_str()).unwrap_or("").into(),
                qty_done: r.get("qty_done").and_then(|v| v.as_i64()).unwrap_or(0),
                qty_target: r.get("qty_target").and_then(|v| v.as_i64()).unwrap_or(0),
                status: r.get("status").and_then(|v| v.as_str()).unwrap_or("").into(),
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Protected write: adjust `stores_parts.stock_qty` by `delta` and record an audit entry.
#[server]
pub async fn adjust_part_stock_action(
    part_code: String,
    delta: i64,
) -> Result<i64, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let mut res = ctx
            .db
            .inner
            .query("UPDATE stores_parts SET stock_qty = math::max([0, stock_qty + $delta]) WHERE part_code = $code RETURN VALUE stock_qty;")
            .bind(("code", part_code.clone()))
            .bind(("delta", delta))
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        let updated: Vec<i64> = res.take(0).map_err(|e| ServerFnError::new(e.to_string()))?;
        let next_qty = updated
            .into_iter()
            .next()
            .ok_or_else(|| http_err(404, "Not found: part code not found."))?;
        ctx.record_audit(
            &user.full_name_en,
            &user.role,
            "تعدیل موجودی انبار",
            &format!("Adjusted stock for {} by {:+}", part_code, delta),
            &part_code,
            "info",
        )
        .await;
        Ok(next_qty)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Protected write: update `workorders.qty_done` and `status` and record an audit entry.
#[server]
pub async fn update_workorder_progress_action(
    wo_id: String,
    qty_done: i64,
    status: String,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) =
            require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let safe_qty = qty_done.max(0);
        let safe_status = match status.as_str() {
            "IN_PROGRESS" | "DONE" | "PAUSED" => status,
            _ => return Err(http_err(400, "Bad request: invalid workorder status.")),
        };
        let mut res = ctx
            .db
            .inner
            .query("UPDATE workorders SET qty_done = $qty, status = $st, updated_at = type::string(time::now()) WHERE type::string(id) = $wid RETURN VALUE type::string(id);")
            .bind(("qty", safe_qty))
            .bind(("st", safe_status.clone()))
            .bind(("wid", wo_id.clone()))
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        let updated: Vec<String> = res.take(0).map_err(|e| ServerFnError::new(e.to_string()))?;
        if updated.is_empty() {
            return Err(http_err(404, "Not found: workorder id not found."));
        }
        ctx.record_audit(
            &user.full_name_en,
            &user.role,
            "بروزرسانی پیشرفت دستور کار",
            &format!("Updated workorder {} -> {} ({})", wo_id, safe_qty, safe_status),
            &wo_id,
            "info",
        )
        .await;
        Ok(())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}
