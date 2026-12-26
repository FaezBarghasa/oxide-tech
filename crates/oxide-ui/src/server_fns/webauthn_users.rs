use dioxus::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebAuthnChallengeDto {
    pub challenge: String,
    pub rp_id: String,
    pub origin: String,
    pub expires_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSummaryDto {
    pub id: String,
    pub username: String,
    pub full_name_fa: String,
    pub full_name_en: String,
    pub role: String,
    pub department_fa: String,
    pub employee_code: String,
    pub phone: Option<String>,
    pub phone_verified: bool,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateUserDto {
    pub username: String,
    pub full_name_fa: String,
    pub full_name_en: String,
    pub email: String,
    pub role: String,
    pub phone: Option<String>,
    pub department_fa: String,
    pub department_en: String,
    pub employee_code: String,
    pub password: String,
}

#[cfg(feature = "server")]
use super::{
    auth_exec::SessionInfo, http_err, read_session_cookie, service_err, set_session_cookie,
};

#[cfg(feature = "server")]
async fn require_user() -> Result<(std::sync::Arc<oxide_services::OxideContext>, std::sync::Arc<oxide_db::UserRecord>), ServerFnError> {
    let token = read_session_cookie()
        .await
        .ok_or_else(|| http_err(401, "Unauthorized: authentication required."))?;
    let ctx = crate::server_ctx::get_context()
        .await
        .map_err(ServerFnError::new)?;
    let user = oxide_services::auth::verify_session(&ctx, &token)
        .await
        .map_err(service_err)?;
    Ok((ctx, user))
}

#[server]
pub async fn webauthn_begin_login_action(
    rp_id: String,
    origin: String,
) -> Result<WebAuthnChallengeDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let ch = oxide_services::webauthn::issue_challenge(
            &ctx,
            "anonymous",
            "authenticate",
            &rp_id,
            &origin,
        )
        .await
        .map_err(service_err)?;
        Ok(WebAuthnChallengeDto {
            challenge: ch.challenge,
            rp_id: ch.rp_id,
            origin: ch.origin,
            expires_at: ch.expires_at,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn webauthn_finish_login_action(
    challenge: String,
    rp_id: String,
    origin: String,
    credential_id: String,
    client_data_json_b64: String,
    authenticator_data_b64: String,
    signature_b64: String,
) -> Result<super::auth_exec::SessionInfo, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let assertion = oxide_services::webauthn::WebAuthnAssertion {
            credential_id,
            client_data_json_b64,
            authenticator_data_b64,
            signature_b64,
        };
        let s = oxide_services::auth::login_with_webauthn(
            &ctx,
            &challenge,
            &rp_id,
            &origin,
            true,
            &assertion,
        )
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
pub async fn webauthn_begin_register_action(
    rp_id: String,
    origin: String,
) -> Result<WebAuthnChallengeDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_user().await?;
        let ch = oxide_services::webauthn::issue_challenge(
            &ctx,
            &user.id,
            "register",
            &rp_id,
            &origin,
        )
        .await
        .map_err(service_err)?;
        Ok(WebAuthnChallengeDto {
            challenge: ch.challenge,
            rp_id: ch.rp_id,
            origin: ch.origin,
            expires_at: ch.expires_at,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn webauthn_finish_register_action(
    challenge: String,
    rp_id: String,
    origin: String,
    credential_id: String,
    public_key_cbor_b64: String,
    initial_sign_count: i64,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_user().await?;
        let cred = oxide_services::webauthn::register_credential(
            &ctx,
            &user,
            &challenge,
            &credential_id,
            &public_key_cbor_b64,
            initial_sign_count,
            &rp_id,
            &origin,
        )
        .await
        .map_err(service_err)?;
        Ok(cred.credential_id)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_users_action() -> Result<Vec<UserSummaryDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, actor) = require_user().await?;
        let rows = oxide_services::users::list_users(&ctx, &actor)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|u| UserSummaryDto {
                id: u.id,
                username: u.username,
                full_name_fa: u.full_name_fa,
                full_name_en: u.full_name_en,
                role: u.role,
                department_fa: u.department_fa,
                employee_code: u.employee_code,
                phone: u.phone,
                phone_verified: u.phone_verified,
                status: u.status,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn create_user_action(input: CreateUserDto) -> Result<UserSummaryDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, actor) = require_user().await?;
        let u = oxide_services::users::create_user(
            &ctx,
            &actor,
            oxide_services::users::CreateUserInput {
                username: input.username,
                full_name_fa: input.full_name_fa,
                full_name_en: input.full_name_en,
                email: input.email,
                role: input.role,
                phone: input.phone,
                department_fa: input.department_fa,
                department_en: input.department_en,
                employee_code: input.employee_code,
                password: input.password,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(UserSummaryDto {
            id: u.id,
            username: u.username,
            full_name_fa: u.full_name_fa,
            full_name_en: u.full_name_en,
            role: u.role,
            department_fa: u.department_fa,
            employee_code: u.employee_code,
            phone: u.phone,
            phone_verified: u.phone_verified,
            status: u.status,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn set_user_status_action(
    target_user_id: String,
    active: bool,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, actor) = require_user().await?;
        oxide_services::users::set_user_status(&ctx, &actor, &target_user_id, active)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn revoke_user_sessions_action(target_user_id: String) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, actor) = require_user().await?;
        oxide_services::users::revoke_all_sessions(&ctx, &actor, &target_user_id)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}
