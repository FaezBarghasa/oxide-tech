pub mod password;
pub mod session;
pub mod webauthn;

pub use session::{serialize_user, AuthUser};

use actix_web::web;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(password::bootstrap_status)
        .service(password::bootstrap_admin)
        .service(password::login)
        .service(password::register)
        .service(password::visitor_demo_login)
        .service(password::preview_role)
        .service(password::sms_send)
        .service(password::sms_verify)
        .service(password::update_profile)
        .service(webauthn::list_webauthn_credentials)
        .service(webauthn::delete_webauthn_credential)
        .service(webauthn::webauthn_register_options)
        .service(webauthn::webauthn_register_verify)
        .service(webauthn::webauthn_auth_options)
        .service(webauthn::webauthn_auth_verify)
        .service(session::logout)
        .service(session::me);
}
