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
        .query("UPDATE users SET phone_verified = $v, phone_verified_by = $by WHERE id = $uid;")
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
        .query("SELECT * FROM users ORDER BY created_at DESC;")
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(res.take(0).unwrap_or_default())
}
