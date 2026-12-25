use dioxus::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthSnapshot {
    pub status: String,
    pub db_ok: bool,
    pub architecture: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BootstrapInfo {
    pub admin_claim_required: bool,
    pub sms_required: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionInfo {
    pub token: String,
    pub expires_at: String,
    pub user_id: String,
    pub username: String,
    pub full_name_fa: String,
    pub full_name_en: String,
    pub role: String,
    pub phone: Option<String>,
    pub phone_verified: bool,
}

/// Direct in-process health check via `oxide-db` (no inner HTTP/REST API).
#[server]
pub async fn get_health() -> Result<HealthSnapshot, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(|e| ServerFnError::new(e))?;
        let db_ok = ctx.db.is_healthy().await;
        Ok(HealthSnapshot {
            status: if db_ok { "ok".into() } else { "degraded".into() },
            db_ok,
            architecture: "monolith: dioxus-0.7-fullstack + oxide-services + surrealdb-4.1.5".into(),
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
            .map_err(|e| ServerFnError::new(e))?;
        let st = oxide_services::auth::bootstrap_status(&ctx)
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(BootstrapInfo {
            admin_claim_required: st.admin_claim_required,
            sms_required: false, // Zero-cost default: admins verify phone numbers directly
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
            .map_err(|e| ServerFnError::new(e))?;
        let client_key = format!("id:{}", identifier.trim().to_ascii_lowercase());
        let s = oxide_services::auth::login(&ctx, &identifier, &password, &client_key)
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        Ok(SessionInfo {
            token: s.token,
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
pub async fn claim_admin_action(
    username: Option<String>,
    password: String,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(|e| ServerFnError::new(e))?;
        oxide_services::auth::claim_super_admin(&ctx, username, password)
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Zero-cost phone verification: admin marks a user's phone number verified without paid SMS OTP.
#[server]
pub async fn admin_verify_phone_action(
    token: String,
    target_user_id: String,
    verified: bool,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(|e| ServerFnError::new(e))?;
        let admin = oxide_services::auth::verify_session(&ctx, &token)
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))?;
        oxide_services::users::admin_verify_phone(&ctx, &admin, &target_user_id, verified)
            .await
            .map_err(|e| ServerFnError::new(e.to_string()))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutiveSummary {
    pub users_count: usize,
    pub kits_count: usize,
    pub parts_count: usize,
    pub orders_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KitSummary {
    pub code: String,
    pub name_fa: String,
    pub category: String,
    pub sale_price_irr: i64,
    pub stock_qty: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PartSummary {
    pub part_code: String,
    pub name_fa: String,
    pub stock_qty: i64,
    pub reserved_qty: i64,
    pub bin_location: String,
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

#[server]
pub async fn get_executive_summary_action() -> Result<ExecutiveSummary, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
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
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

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
            .query("SELECT code, name_fa, category, sale_price_irr, stock_qty FROM kits ORDER BY code ASC;")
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
                category: r.get("category").and_then(|v| v.as_str()).unwrap_or("").into(),
                sale_price_irr: r.get("sale_price_irr").and_then(|v| v.as_i64()).unwrap_or(0),
                stock_qty: r.get("stock_qty").and_then(|v| v.as_i64()).unwrap_or(0),
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_parts_action() -> Result<Vec<PartSummary>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let mut res = ctx
            .db
            .inner
            .query("SELECT part_code, name_fa, stock_qty, reserved_qty, bin_location FROM stores_parts ORDER BY part_code ASC;")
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
                stock_qty: r.get("stock_qty").and_then(|v| v.as_i64()).unwrap_or(0),
                reserved_qty: r.get("reserved_qty").and_then(|v| v.as_i64()).unwrap_or(0),
                bin_location: r.get("bin_location").and_then(|v| v.as_str()).unwrap_or("").into(),
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_workorders_action() -> Result<Vec<WorkorderSummary>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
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
