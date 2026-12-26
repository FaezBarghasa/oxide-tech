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
    if let Some(fctx) = dioxus::fullstack::FullstackContext::current() {
        let _ = fctx.add_response_header(
            dioxus::fullstack::axum::http::header::CACHE_CONTROL,
            dioxus::fullstack::axum::http::HeaderValue::from_static("no-store"),
        );
    }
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
        let sms_required = oxide_services::settings::get_setting_bool(
            &ctx,
            "require_sms_verification",
            false,
        );
        Ok(BootstrapInfo {
            admin_claim_required: st.admin_claim_required,
            sms_required,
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
        let authed = match read_session_cookie().await {
            Some(tok) => oxide_services::auth::verify_session(&ctx, &tok).await.is_ok(),
            None => false,
        };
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
                sale_price_irr: if authed {
                    r.get("sale_price_irr").and_then(|v| v.as_i64()).unwrap_or(0)
                } else {
                    0
                },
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

// ---------- Phase 2: WMS (7 Warehouses), Altium CSV BOM, Pack PO, Paid RMA ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WarehouseBalanceDto {
    pub warehouse: String,
    pub item_code: String,
    pub qty: i64,
    pub reserved_qty: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BomRevisionDto {
    pub bom_id: String,
    pub kit_code: String,
    pub revision: String,
    pub status: String,
    pub read_only: bool,
    pub firmware_notes: String,
    pub matched_count: i64,
    pub unmatched_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurchaseDraftDto {
    pub rfq_id: String,
    pub part_code: String,
    pub supplier: String,
    pub pack_size: i64,
    pub order_qty: i64,
    pub unit_price_irr: i64,
    pub freight_irr: i64,
    pub landed_unit_cost_irr: i64,
    pub total_landed_cost_irr: i64,
    pub substitutes: Vec<String>,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RmaRepairDto {
    pub rma_id: String,
    pub invoice_id: String,
    pub journal_entry_id: String,
    pub customer_name: String,
    pub device_model: String,
    pub fault_summary: String,
    pub parts_total_irr: i64,
    pub labor_total_irr: i64,
    pub total_irr: i64,
    pub vat_irr: i64,
    pub status: String,
    pub created_at: String,
}

#[server]
pub async fn list_warehouse_balances_action(
    warehouse_filter: Option<String>,
) -> Result<Vec<WarehouseBalanceDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let rows = oxide_services::wms::list_warehouse_balances(&ctx, warehouse_filter.as_deref())
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| WarehouseBalanceDto {
                warehouse: r.warehouse,
                item_code: r.item_code,
                qty: r.qty,
                reserved_qty: r.reserved_qty,
                updated_at: r.updated_at,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn transfer_stock_action(
    from_warehouse: String,
    to_warehouse: String,
    item_code: String,
    qty: i64,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let res = oxide_services::wms::transfer_stock(
            &ctx,
            &user,
            oxide_services::wms::TransferInput {
                from_warehouse,
                to_warehouse,
                item_code,
                qty,
                note: None,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{}: {} -> {} ({} left / {} new)",
            res.transfer_id, res.from_warehouse, res.to_warehouse, res.from_remaining, res.to_new_qty
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_bom_revisions_action(
    kit_code: Option<String>,
) -> Result<Vec<BomRevisionDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let rows = oxide_services::altium::list_bom_revisions(&ctx, kit_code.as_deref())
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| BomRevisionDto {
                bom_id: r.bom_id,
                kit_code: r.kit_code,
                revision: r.revision,
                status: r.status,
                read_only: r.read_only,
                firmware_notes: r.firmware_notes,
                matched_count: r.matched_count,
                unmatched_count: r.unmatched_count,
                created_at: r.created_at,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn import_altium_bom_action(
    kit_code: String,
    revision: String,
    firmware_notes: String,
    csv_content: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let res = oxide_services::altium::import_altium_bom(
            &ctx,
            &user,
            oxide_services::altium::AltiumImportInput {
                kit_code,
                revision,
                firmware_notes,
                csv_content,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{}: matched {}, unmatched {}, archived {}",
            res.bom_id,
            res.matched_parts,
            res.unmatched_parts,
            res.archived_bom_ids.len()
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_purchase_drafts_action() -> Result<Vec<PurchaseDraftDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let rows = oxide_services::wms::list_purchase_drafts(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| PurchaseDraftDto {
                rfq_id: r.rfq_id,
                part_code: r.part_code,
                supplier: r.supplier,
                pack_size: r.pack_size,
                order_qty: r.order_qty,
                unit_price_irr: r.unit_price_irr,
                freight_irr: r.freight_irr,
                landed_unit_cost_irr: r.landed_unit_cost_irr,
                total_landed_cost_irr: r.total_landed_cost_irr,
                substitutes: r.substitutes,
                status: r.status,
                created_at: r.created_at,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DraftPackPoRequest {
    pub part_code: String,
    pub supplier: String,
    pub daily_burn: f64,
    pub target_coverage_days: f64,
    pub net_stock: f64,
    pub pack_size: u64,
    pub unit_price_irr: i64,
    pub freight_irr: i64,
}

#[server]
pub async fn draft_pack_po_action(req: DraftPackPoRequest) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let res = oxide_services::wms::draft_pack_purchase_order(
            &ctx,
            &user,
            oxide_services::wms::PurchaseDraftInput {
                part_code: req.part_code,
                supplier: req.supplier,
                daily_burn: req.daily_burn,
                target_coverage_days: req.target_coverage_days,
                net_stock: req.net_stock,
                pack_size: req.pack_size,
                unit_price_irr: req.unit_price_irr,
                freight_irr: req.freight_irr,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{}: {} units @ {} IRR landed/unit",
            res.rfq_id, res.order_qty, res.landed_unit_cost_irr
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_rma_repairs_action() -> Result<Vec<RmaRepairDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let rows = oxide_services::rma::list_rma_repairs(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| RmaRepairDto {
                rma_id: r.rma_id,
                invoice_id: r.invoice_id,
                journal_entry_id: r.journal_entry_id,
                customer_name: r.customer_name,
                device_model: r.device_model,
                fault_summary: r.fault_summary,
                parts_total_irr: r.parts_total_irr,
                labor_total_irr: r.labor_total_irr,
                total_irr: r.total_irr,
                vat_irr: r.vat_irr,
                status: r.status,
                created_at: r.created_at,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreatePaidRmaRequest {
    pub customer_name: String,
    pub device_model: String,
    pub fault_summary: String,
    pub part_code: String,
    pub part_qty: i64,
    pub part_unit_price_irr: i64,
    pub labor_hours: i64,
    pub hourly_rate_irr: i64,
}

#[server]
pub async fn create_paid_rma_action(req: CreatePaidRmaRequest) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let parts = if !req.part_code.trim().is_empty() && req.part_qty > 0 {
            vec![oxide_services::rma::RmaPartUsage {
                part_code: req.part_code,
                qty: req.part_qty,
                unit_price_irr: req.part_unit_price_irr,
            }]
        } else {
            vec![]
        };
        let res = oxide_services::rma::create_paid_rma_repair(
            &ctx,
            &user,
            oxide_services::rma::RmaRepairInput {
                customer_name: req.customer_name,
                device_model: req.device_model,
                fault_summary: req.fault_summary,
                parts,
                labor_hours: req.labor_hours,
                hourly_rate_irr: req.hourly_rate_irr,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{} | {} | {} IRR (Non-VAT)",
            res.rma_id, res.invoice_id, res.total_irr
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

// ---------- Phase 3: Accounting v2 & Dynamic Price Management Engine ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BankWalletDto {
    pub id: String,
    pub name_fa: String,
    pub name_en: String,
    pub wallet_type: String,
    pub account_code: String,
    pub balance_irr: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SayadiCheckDto {
    pub id: String,
    pub sayadi_id: String,
    pub direction: String,
    pub party_name: String,
    pub bank_name: String,
    pub amount_irr: i64,
    pub due_date: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccountingOverviewDto {
    pub total_debit_irr: i128,
    pub total_credit_irr: i128,
    pub balanced: bool,
    pub revenue_irr: i64,
    pub procurement_margin_irr: i64,
    pub expenses_irr: i64,
    pub historical_profit_irr: i64,
    pub crc_real_margin_irr: i64,
    pub wallets: Vec<BankWalletDto>,
    pub checks: Vec<SayadiCheckDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MacroIndexDto {
    pub code: String,
    pub name_fa: String,
    pub name_en: String,
    pub base_value: f64,
    pub current_value: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PriceProposalDto {
    pub id: String,
    pub kit_id: String,
    pub trigger_reason: String,
    pub old_price_irr: i64,
    pub proposed_price_irr: i64,
    pub crc_buffer_pct: f64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PricingOverviewDto {
    pub indices: Vec<MacroIndexDto>,
    pub proposals: Vec<PriceProposalDto>,
}

#[server]
pub async fn get_accounting_overview_action() -> Result<AccountingOverviewDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Accounting).await?;
        let tb = oxide_services::accounting::get_trial_balance(&ctx)
            .await
            .map_err(service_err)?;
        let pnl = oxide_services::accounting::get_pnl_summary(&ctx, 1_500)
            .await
            .map_err(service_err)?;
        let wallets = oxide_services::accounting::list_wallets(&ctx)
            .await
            .map_err(service_err)?;
        let checks = oxide_services::accounting::list_sayadi_checks(&ctx)
            .await
            .map_err(service_err)?;
        Ok(AccountingOverviewDto {
            total_debit_irr: tb.total_debit_irr,
            total_credit_irr: tb.total_credit_irr,
            balanced: tb.balanced,
            revenue_irr: pnl.revenue_irr,
            procurement_margin_irr: pnl.procurement_margin_irr,
            expenses_irr: pnl.expenses_irr,
            historical_profit_irr: pnl.historical_profit_irr,
            crc_real_margin_irr: pnl.crc_real_margin_irr,
            wallets: wallets
                .into_iter()
                .map(|w| BankWalletDto {
                    id: w.id,
                    name_fa: w.name_fa,
                    name_en: w.name_en,
                    wallet_type: w.wallet_type,
                    account_code: w.account_code,
                    balance_irr: w.balance_irr,
                })
                .collect(),
            checks: checks
                .into_iter()
                .map(|c| SayadiCheckDto {
                    id: c.id,
                    sayadi_id: c.sayadi_id,
                    direction: c.direction,
                    party_name: c.party_name,
                    bank_name: c.bank_name,
                    amount_irr: c.amount_irr,
                    due_date: c.due_date,
                    status: c.status,
                })
                .collect(),
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn transition_sayadi_check_action(
    check_id: String,
    next_status: String,
    period_key: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Accounting).await?;
        let chk = oxide_services::accounting::transition_sayadi_check(
            &ctx,
            &user,
            &check_id,
            &next_status,
            &period_key,
        )
        .await
        .map_err(service_err)?;
        Ok(format!("{} -> {}", chk.id, chk.status))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn get_pricing_overview_action() -> Result<PricingOverviewDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Pricing).await?;
        let indices = oxide_services::pricing::list_macro_indices(&ctx)
            .await
            .map_err(service_err)?;
        let proposals = oxide_services::pricing::list_price_proposals(&ctx)
            .await
            .map_err(service_err)?;
        Ok(PricingOverviewDto {
            indices: indices
                .into_iter()
                .map(|i| MacroIndexDto {
                    code: i.code,
                    name_fa: i.name_fa,
                    name_en: i.name_en,
                    base_value: i.base_value,
                    current_value: i.current_value,
                    unit: i.unit,
                })
                .collect(),
            proposals: proposals
                .into_iter()
                .map(|p| PriceProposalDto {
                    id: p.id,
                    kit_id: p.kit_id,
                    trigger_reason: p.trigger_reason,
                    old_price_irr: p.old_price_irr,
                    proposed_price_irr: p.proposed_price_irr,
                    crc_buffer_pct: p.crc_buffer_pct,
                    status: p.status,
                })
                .collect(),
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn update_macro_index_action(
    code: String,
    name_fa: String,
    name_en: String,
    base_value: f64,
    current_value: f64,
    unit: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Pricing).await?;
        let idx = oxide_services::pricing::upsert_macro_index(
            &ctx,
            &user,
            oxide_services::pricing::UpsertMacroIndexInput {
                code,
                name_fa,
                name_en,
                base_value,
                current_value,
                unit,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!("{}: {}", idx.code, idx.current_value))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

// ---------- Phase 4: CRM v2, VIP OEM E-Shop, SLA Sweep & Headless CMS ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OemLeadDto {
    pub lead_id: String,
    pub company_name: String,
    pub contact_name: String,
    pub phone: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CmsEntryDto {
    pub slug: String,
    pub title_fa: String,
    pub title_en: String,
    pub datasheet_url: String,
}

#[server]
pub async fn list_oem_leads_action() -> Result<Vec<OemLeadDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Crm).await?;
        let rows = oxide_services::crm::list_oem_leads(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| OemLeadDto {
                lead_id: r.lead_id,
                company_name: r.company_name,
                contact_name: r.contact_name,
                phone: r.phone,
                status: r.status,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn graduate_lead_action(lead_id: String) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Crm).await?;
        let res = oxide_services::crm::graduate_lead_to_vip(&ctx, &user, &lead_id)
            .await
            .map_err(service_err)?;
        Ok(format!("{} -> {}", res.account_name, res.vip_user_id))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_cms_entries_action() -> Result<Vec<CmsEntryDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Admin).await?;
        let rows = oxide_services::cms::list_cms_entries(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| CmsEntryDto {
                slug: r.slug,
                title_fa: r.title_fa,
                title_en: r.title_en,
                datasheet_url: r.datasheet_url,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn run_sla_sweep_now_action() -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Admin).await?;
        let s = oxide_services::sla_worker::run_sla_sweep_now(&ctx)
            .await
            .map_err(service_err)?;
        Ok(format!(
            "step1_cancelled={}, paused={}, step2_to_credit={}",
            s.step1_cancelled.len(),
            s.step1_paused_for_slip.len(),
            s.step2_cancelled_to_credit.len()
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

// ---------- Phase 5: Executive BI & Backup Verification ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutiveBiDto {
    pub scrap_events: usize,
    pub total_scrap_qty: i64,
    pub rma_repairs_count: usize,
    pub rma_revenue_irr: i64,
    pub procurement_margin_irr: i64,
    pub historical_profit_irr: i64,
    pub crc_real_margin_irr: i64,
    pub trial_balance_ok: bool,
    pub strike_proposals_count: usize,
    pub crm_leads_new: usize,
    pub crm_leads_graduated: usize,
}

#[server]
pub async fn get_executive_bi_action() -> Result<ExecutiveBiDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Executive).await?;
        let bi = oxide_services::analytics::get_executive_bi_snapshot(&ctx)
            .await
            .map_err(service_err)?;
        Ok(ExecutiveBiDto {
            scrap_events: bi.scrap_events,
            total_scrap_qty: bi.total_scrap_qty,
            rma_repairs_count: bi.rma_repairs_count,
            rma_revenue_irr: bi.rma_revenue_irr,
            procurement_margin_irr: bi.procurement_margin_irr,
            historical_profit_irr: bi.historical_profit_irr,
            crc_real_margin_irr: bi.crc_real_margin_irr,
            trial_balance_ok: bi.trial_balance_ok,
            strike_proposals_count: bi.strike_proposals_count,
            crm_leads_new: bi.crm_leads_new,
            crm_leads_graduated: bi.crm_leads_graduated,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

// ---------- Sprint B: System Settings Editor & Public OEM Lead Intake ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemSettingDto {
    pub key: String,
    pub value: String,
    pub value_type: String,
    pub category: String,
    pub label_fa: String,
    pub label_en: String,
}

#[server]
pub async fn list_system_settings_action() -> Result<Vec<SystemSettingDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Admin).await?;
        let rows = oxide_services::settings::list_settings(&ctx);
        Ok(rows
            .into_iter()
            .map(|r| SystemSettingDto {
                key: r.key,
                value: r.value,
                value_type: r.value_type,
                category: r.category,
                label_fa: r.label_fa,
                label_en: r.label_en,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn update_system_setting_action(
    key: String,
    value: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Admin).await?;
        let rec = oxide_services::settings::update_setting(&ctx, &user, &key, &value)
            .await
            .map_err(service_err)?;
        Ok(format!("{} = {}", rec.key, rec.value))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn submit_public_oem_lead_action(
    company_name: String,
    contact_name: String,
    phone: String,
    email: String,
    machine_fleet_note: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let lead = oxide_services::crm::submit_public_oem_lead(
            &ctx,
            oxide_services::crm::PublicLeadInput {
                company_name,
                contact_name,
                phone,
                email,
                machine_fleet_note,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(lead.lead_id)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

// ---------- Brutal-Review Fixes: Live Stopwatch Sync, Smart To-Dos & VIP Orders/Slip Pause ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TodoItemDto {
    pub id: String,
    pub title: String,
    pub source: String,
    pub priority: String,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VipOrderDto {
    pub order_id: String,
    pub client_name: String,
    pub kit_code: String,
    pub qty: i64,
    pub total_irr: i64,
    pub status: String,
    pub slip_pending_review: bool,
}

#[server]
pub async fn sync_stopwatch_batch_action(
    events: Vec<crate::browser_bridge::QueuedStopwatchEvent>,
) -> Result<usize, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let mapped = events
            .into_iter()
            .map(|e| oxide_services::timetracker::OfflineStopEvent {
                client_event_id: e.client_event_id,
                task_label: e.task_label,
                started_at: e.started_at,
                stopped_at: e.stopped_at,
                duration_secs: e.duration_secs,
            })
            .collect();
        oxide_services::timetracker::sync_offline_batch(&ctx, &user, mapped)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_todos_action() -> Result<Vec<TodoItemDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let rows = oxide_services::todos::list_for_user(&ctx, &user.id)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|t| TodoItemDto {
                id: t.id,
                title: t.title,
                source: t.source,
                priority: t.priority,
                done: t.done,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn create_todo_action(title: String, priority: String) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let t = oxide_services::todos::create_personal(&ctx, &user, &title, &priority)
            .await
            .map_err(service_err)?;
        Ok(t.id)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn toggle_todo_action(todo_id: String, done: bool) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let _ = oxide_services::todos::toggle_done(&ctx, &user, &todo_id, done)
            .await
            .map_err(service_err)?;
        Ok(())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_vip_orders_action() -> Result<Vec<VipOrderDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Crm).await?;
        let rows = oxide_services::sales::list_vip_orders(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|o| VipOrderDto {
                order_id: o.order_id,
                client_name: o.client_name,
                kit_code: o.kit_code,
                qty: o.qty,
                total_irr: o.total_irr,
                status: o.status,
                slip_pending_review: o.slip_pending_review,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn upload_bank_slip_action(
    order_id: String,
    slip_ref: String,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Crm).await?;
        oxide_services::sales::upload_bank_slip(&ctx, &user, &order_id, &slip_ref)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn record_triage_action(
    workorder_id: String,
    outcome: String,
    qty: i64,
    spare_part_code: Option<String>,
    spare_part_qty: Option<i64>,
    fault_note: Option<String>,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let res = oxide_services::mes::record_triage(
            &ctx,
            &user,
            oxide_services::mes::TriageInput {
                workorder_id,
                worker_id: user.id.clone(),
                outcome,
                qty,
                spare_part_code,
                spare_part_qty,
                fault_note,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!("{} x {} -> {}", res.qty, res.outcome, res.destination))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn record_strike_action(
    worker_id: String,
    reason: String,
    fault_photo_url: Option<String>,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let res = oxide_services::mes::record_quality_strike(
            &ctx,
            &user,
            &worker_id,
            &reason,
            fault_photo_url.as_deref(),
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "Strike #{} (pending={})",
            res.strike_number, res.penalty_pending
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn post_simple_voucher_action(
    description: String,
    period_key: String,
    debit_account: String,
    credit_account: String,
    amount_irr: i64,
    party_name: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Accounting).await?;
        let party = if party_name.trim().is_empty() {
            None
        } else {
            Some(party_name.trim().to_string())
        };
        let je = oxide_services::accounting::post_journal_entry(
            &ctx,
            &user,
            oxide_services::accounting::JournalEntryInput {
                description,
                reference_id: "MANUAL-UI".into(),
                period_key,
                lines: vec![
                    oxide_services::accounting::JournalLineInput {
                        account_code: debit_account.clone(),
                        account_name: debit_account,
                        party_name: party.clone(),
                        debit_irr: amount_irr,
                        credit_irr: 0,
                    },
                    oxide_services::accounting::JournalLineInput {
                        account_code: credit_account.clone(),
                        account_name: credit_account,
                        party_name: party,
                        debit_irr: 0,
                        credit_irr: amount_irr,
                    },
                ],
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!("{} ({} IRR)", je.entry_id, je.total_debit_irr))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}
