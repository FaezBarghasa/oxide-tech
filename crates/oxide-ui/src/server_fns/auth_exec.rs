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


use super::{http_err, read_session_cookie, require_route_access, service_err, set_session_cookie};

#[cfg(feature = "server")]
#[derive(serde::Deserialize)]
struct CountRow {
    #[serde(default)]
    c: u64,
}

#[cfg(feature = "server")]
#[derive(serde::Deserialize)]
struct AuditLogRow {
    #[serde(default)]
    id: String,
    #[serde(default)]
    timestamp: String,
    #[serde(default)]
    actor_name: String,
    #[serde(default)]
    actor_role: String,
    #[serde(default)]
    action_fa: String,
    #[serde(default)]
    action_en: String,
    #[serde(default)]
    target: String,
    #[serde(default)]
    severity: String,
}

#[cfg(feature = "server")]
#[derive(serde::Deserialize)]
struct KitRow {
    #[serde(default)]
    code: String,
    #[serde(default)]
    name_fa: String,
    #[serde(default)]
    name_en: String,
    #[serde(default)]
    category: String,
    #[serde(default)]
    sale_price_irr: i64,
    #[serde(default)]
    stock_qty: i64,
    #[serde(default)]
    spec_summary: String,
}

#[cfg(feature = "server")]
#[derive(serde::Deserialize)]
struct PartRow {
    #[serde(default)]
    part_code: String,
    #[serde(default)]
    name_fa: String,
    #[serde(default)]
    category: String,
    #[serde(default)]
    stock_qty: i64,
    #[serde(default)]
    reserved_qty: i64,
    #[serde(default)]
    bin_location: String,
    #[serde(default)]
    supplier: String,
}

#[cfg(feature = "server")]
#[derive(serde::Deserialize)]
struct WorkorderRow {
    #[serde(default)]
    id: String,
    #[serde(default)]
    kit_code: String,
    #[serde(default)]
    worker_name: String,
    #[serde(default)]
    stage: String,
    #[serde(default)]
    qty_done: i64,
    #[serde(default)]
    qty_target: i64,
    #[serde(default)]
    status: String,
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
        let rows: Vec<AuditLogRow> = res
            .take(0)
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|r| AuditLogSummary {
                id: r.id,
                timestamp: r.timestamp,
                actor_name: r.actor_name,
                actor_role: r.actor_role,
                action_fa: r.action_fa,
                action_en: r.action_en,
                target: r.target,
                severity: if r.severity.is_empty() { "info".into() } else { r.severity },
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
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
        let u: Vec<CountRow> = res.take(0).map_err(|e| ServerFnError::new(e.to_string()))?;
        let k: Vec<CountRow> = res.take(1).map_err(|e| ServerFnError::new(e.to_string()))?;
        let p: Vec<CountRow> = res.take(2).map_err(|e| ServerFnError::new(e.to_string()))?;
        let o: Vec<CountRow> = res.take(3).map_err(|e| ServerFnError::new(e.to_string()))?;
        let extract = |rows: Vec<CountRow>| -> usize {
            rows.first().map(|v| v.c).unwrap_or(0) as usize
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
        let rows: Vec<KitRow> = res
            .take(0)
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|r| KitSummary {
                code: r.code,
                name_fa: r.name_fa,
                name_en: r.name_en,
                category: r.category,
                sale_price_irr: if authed { r.sale_price_irr } else { 0 },
                stock_qty: r.stock_qty,
                spec_summary: r.spec_summary,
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
        let rows: Vec<PartRow> = res
            .take(0)
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|r| PartSummary {
                part_code: r.part_code,
                name_fa: r.name_fa,
                category: r.category,
                stock_qty: r.stock_qty,
                reserved_qty: r.reserved_qty,
                bin_location: r.bin_location,
                supplier: r.supplier,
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
        let rows: Vec<WorkorderRow> = res
            .take(0)
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(rows
            .into_iter()
            .map(|r| WorkorderSummary {
                id: r.id,
                kit_code: r.kit_code,
                worker_name: r.worker_name,
                stage: r.stage,
                qty_done: r.qty_done,
                qty_target: r.qty_target,
                status: r.status,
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

