use crate::auth::require_permission;
use crate::error::{ServiceError, ServiceResult};
use crate::OxideContext;
use oxide_db::UserRecord;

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
