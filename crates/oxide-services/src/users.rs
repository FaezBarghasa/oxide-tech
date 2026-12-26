use crate::auth::require_permission;
use crate::error::{ServiceError, ServiceResult};
use crate::security::hash_password;
use crate::OxideContext;
use chrono::Utc;
use oxide_core::validation::normalize_username;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateUserInput {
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

/// Admin user creation (staff & VIP OEMs) — works with SMS verification disabled by default.
pub async fn create_user(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: CreateUserInput,
) -> ServiceResult<UserRecord> {
    require_permission(actor, "users:manage")?;
    let username = normalize_username(&input.username);
    if username.len() < 3 {
        return Err(ServiceError::BadRequest(
            "Username must be at least 3 characters.".into(),
        ));
    }
    if input.password.len() < 8 {
        return Err(ServiceError::BadRequest(
            "Password must be at least 8 characters.".into(),
        ));
    }
    let allowed_roles = ["operations", "worker", "vip_client", "accountant"];
    let role = input.role.trim().to_ascii_lowercase();
    if !allowed_roles.contains(&role.as_str()) {
        return Err(ServiceError::BadRequest(format!(
            "Unsupported role '{}'.",
            input.role
        )));
    }
    let pw = input.password;
    let password_hash = tokio::task::spawn_blocking(move || hash_password(&pw))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?
        .map_err(ServiceError::Internal)?;
    let now = Utc::now().to_rfc3339();
    let uid = format!("usr-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let phone = input
        .phone
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .map(str::to_string);

    ctx.db
        .inner
        .query(
            "CREATE users CONTENT {
                id: $id, username: $username, full_name_fa: $fa, full_name_en: $en,
                email: $email, role: $role, department_fa: $dfa, department_en: $den,
                employee_code: $code, phone: $phone, phone_verified: false,
                phone_verified_by: NONE, custom_permissions: NONE,
                password_hash: $ph, status: 'active', created_at: $now, last_login_at: NONE
            };",
        )
        .bind(("id", uid.clone()))
        .bind(("username", username.clone()))
        .bind(("fa", input.full_name_fa.trim().to_string()))
        .bind(("en", input.full_name_en.trim().to_string()))
        .bind(("email", input.email.trim().to_string()))
        .bind(("role", role.clone()))
        .bind(("dfa", input.department_fa.trim().to_string()))
        .bind(("den", input.department_en.trim().to_string()))
        .bind(("code", input.employee_code.trim().to_string()))
        .bind(("phone", phone.clone()))
        .bind(("ph", password_hash.clone()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?
        .check()
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ایجاد حساب کاربری جدید توسط مدیر",
        &format!("Created user '{}' ({})", username, role),
        &uid,
        "info",
    )
    .await;

    Ok(UserRecord {
        id: uid,
        username,
        full_name_fa: input.full_name_fa.trim().to_string(),
        full_name_en: input.full_name_en.trim().to_string(),
        email: input.email.trim().to_string(),
        role,
        department_fa: input.department_fa.trim().to_string(),
        department_en: input.department_en.trim().to_string(),
        employee_code: input.employee_code.trim().to_string(),
        phone,
        phone_verified: false,
        phone_verified_by: None,
        custom_permissions: None,
        password_hash: Some(password_hash),
        status: "active".into(),
        created_at: now,
        last_login_at: None,
    })
}

/// Zero-cost phone verification: admins verify user phone numbers directly instead of paid SMS OTP.
pub async fn admin_verify_phone(
    ctx: &OxideContext,
    admin: &UserRecord,
    target_user_id: &str,
    verified: bool,
) -> ServiceResult<()> {
    require_permission(admin, "users:manage")?;
    let verified_by = if verified {
        Some(admin.id.clone())
    } else {
        None
    };
    ctx.db
        .inner
        .query("UPDATE users SET phone_verified = $v, phone_verified_by = $by WHERE type::string(id) = $uid;")
        .bind(("v", verified))
        .bind(("by", verified_by))
        .bind(("uid", target_user_id.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    ctx.invalidate_user_sessions(target_user_id);
    ctx.record_audit(
        &admin.full_name_en,
        &admin.role,
        if verified {
            "تایید دستی شماره موبایل کاربر توسط مدیر"
        } else {
            "لغو تایید شماره موبایل کاربر توسط مدیر"
        },
        if verified {
            "Admin verified user phone number (zero-cost, no SMS)"
        } else {
            "Admin revoked user phone verification"
        },
        target_user_id,
        "info",
    )
    .await;
    Ok(())
}

pub async fn list_users(ctx: &OxideContext, actor: &UserRecord) -> ServiceResult<Vec<UserRecord>> {
    require_permission(actor, "users:view")?;
    let mut res = ctx
        .db
        .inner
        .query("SELECT type::string(id) AS id, username, full_name_fa, full_name_en, email, role, department_fa, department_en, employee_code, (IF phone IS NULL THEN NONE ELSE phone END) AS phone, phone_verified, (IF phone_verified_by IS NULL THEN NONE ELSE phone_verified_by END) AS phone_verified_by, (IF custom_permissions IS NULL THEN NONE ELSE custom_permissions END) AS custom_permissions, (IF password_hash IS NULL THEN NONE ELSE password_hash END) AS password_hash, status, created_at, (IF last_login_at IS NULL THEN NONE ELSE last_login_at END) AS last_login_at FROM users ORDER BY created_at DESC;")
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0).map_err(|e| ServiceError::Internal(e.to_string()))
}
