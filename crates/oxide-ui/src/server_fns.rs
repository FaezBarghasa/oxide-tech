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
