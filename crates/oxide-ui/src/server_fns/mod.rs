#[cfg(feature = "server")]
use dioxus::prelude::*;

pub mod auth_exec;
pub mod crm_admin_ops;
pub mod finance_pricing;
pub mod ops_comms_hr;
pub mod webauthn_users;
pub mod wms_plm;

pub use auth_exec::*;
pub use crm_admin_ops::*;
pub use finance_pricing::*;
pub use ops_comms_hr::*;
pub use webauthn_users::*;
pub use wms_plm::*;

#[cfg(feature = "server")]
pub(crate) const SESSION_COOKIE_NAME: &str = "oxide_session";

#[cfg(feature = "server")]
pub(crate) fn service_err(e: oxide_services::ServiceError) -> ServerFnError {
    ServerFnError::ServerError {
        code: e.status_code(),
        message: e.to_string(),
        details: None,
    }
}

#[cfg(feature = "server")]
pub(crate) fn http_err(code: u16, msg: impl Into<String>) -> ServerFnError {
    ServerFnError::ServerError {
        code,
        message: msg.into(),
        details: None,
    }
}

#[cfg(feature = "server")]
pub(crate) fn set_session_cookie(token: &str, max_age_secs: Option<u64>) {
    if let Some(ctx) = dioxus::fullstack::FullstackContext::current() {
        let is_prod = std::env::var("OXIDE_ENV")
            .map(|v| v.eq_ignore_ascii_case("production"))
            .unwrap_or(false);
        let secure = if std::env::var("OXIDE_COOKIE_SECURE")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(is_prod)
        {
            "; Secure"
        } else {
            ""
        };
        let cookie = match max_age_secs {
            Some(age) => format!(
                "{SESSION_COOKIE_NAME}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={age}{secure}"
            ),
            None => {
                format!("{SESSION_COOKIE_NAME}={token}; HttpOnly; SameSite=Lax; Path=/{secure}")
            }
        };
        if let Ok(val) = cookie.parse::<dioxus::fullstack::http::HeaderValue>() {
            ctx.add_response_header(dioxus::fullstack::http::header::SET_COOKIE, val);
        }
    }
}

#[cfg(feature = "server")]
pub(crate) async fn read_session_cookie() -> Option<String> {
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

#[cfg(feature = "server")]
pub(crate) async fn require_route_access(
    route: oxide_core::rbac::AppRoute,
) -> Result<
    (
        std::sync::Arc<oxide_services::OxideContext>,
        std::sync::Arc<oxide_db::UserRecord>,
    ),
    ServerFnError,
> {
    if let Some(fctx) = dioxus::fullstack::FullstackContext::current() {
        fctx.add_response_header(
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
    if !oxide_core::rbac::can_access_route(&user.role, route, user.custom_permissions.as_deref()) {
        return Err(http_err(
            403,
            "Forbidden: insufficient permissions for this module.",
        ));
    }
    Ok((ctx, user))
}
