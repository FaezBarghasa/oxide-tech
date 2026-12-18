use crate::db::surreal::{AppState, UserRecord};
use crate::routes::auth::{serialize_user, AuthUser};
use crate::security::{hash_password, normalize_username, ALL_VALID_PERMISSIONS};
use actix_web::{delete, get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use std::sync::Arc;
use std::time::Duration;

fn is_valid_role(role: &str) -> bool {
    matches!(
        role,
        "super_admin" | "operations" | "accountant" | "worker" | "vip_client" | "visitor"
    )
}

#[get("/users")]
pub async fn list_users(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("users:view") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "users:list") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT id, username, full_name_fa, full_name_en, email, role, department_fa, department_en, employee_code, phone, phone_verified, custom_permissions, password_hash, status, created_at, last_login_at FROM users ORDER BY created_at ASC;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<UserRecord> = res.take(0).unwrap_or_default();
    let serialized: Vec<serde_json::Value> = rows.iter().map(serialize_user).collect();
    state.store_and_serve_json(
        &req,
        "users:list".into(),
        &json!({
            "users": serialized,
            "allPermissions": ALL_VALID_PERMISSIONS
        }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateUserBody {
    pub username: String,
    pub email: String,
    pub password: String,
    pub full_name_fa: String,
    pub full_name_en: String,
    pub role: String,
    pub department_fa: Option<String>,
    pub department_en: Option<String>,
    pub employee_code: Option<String>,
    pub phone: Option<String>,
    pub custom_permissions: Option<Vec<String>>,
}

#[post("/users")]
pub async fn create_user(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateUserBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("users:manage") {
        return resp;
    }
    let uname = normalize_username(&body.username);
    if uname.len() < 3 || body.password.len() < 8 || !is_valid_role(&body.role) {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "اطلاعات کاربر نامعتبر است (نام کاربری حداقل ۳ حرف، رمز حداقل ۸ کاراکتر، نقش معتبر).",
            "errorEn": "Invalid user payload (min 3-char username, 8-char password, valid role)."
        }));
    }

    let pw = body.password.clone();
    let Ok(Ok(ph)) = tokio::task::spawn_blocking(move || hash_password(&pw)).await else {
        return HttpResponse::InternalServerError().finish();
    };
    let id = format!("usr-{}", &uuid::Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    let filtered_perms = body.custom_permissions.as_ref().map(|list| {
        list.iter()
            .filter(|p| ALL_VALID_PERMISSIONS.contains(&p.as_str()))
            .cloned()
            .collect::<Vec<_>>()
    });

    let rec = UserRecord {
        id: id.clone(),
        username: uname,
        full_name_fa: body.full_name_fa.trim().to_string(),
        full_name_en: body.full_name_en.trim().to_string(),
        email: body.email.trim().to_ascii_lowercase(),
        role: body.role.clone(),
        department_fa: body
            .department_fa
            .clone()
            .unwrap_or_else(|| "عملیات".to_string()),
        department_en: body
            .department_en
            .clone()
            .unwrap_or_else(|| "Operations".to_string()),
        employee_code: body
            .employee_code
            .clone()
            .unwrap_or_else(|| format!("OX-{}", &id[4..8].to_uppercase())),
        phone: body.phone.clone(),
        phone_verified: false,
        custom_permissions: filtered_perms,
        password_hash: Some(ph),
        status: "active".to_string(),
        created_at: now,
        last_login_at: None,
    };

    if state
        .db
        .query("CREATE users CONTENT $rec;")
        .bind(("rec", rec.clone()))
        .await
        .is_err()
    {
        return HttpResponse::Conflict().json(json!({
            "errorFa": "نام کاربری یا ایمیل تکراری است.",
            "errorEn": "Username or email already exists."
        }));
    }

    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            &format!("ایجاد حساب کاربری {}", rec.username),
            &format!("Created user account {}", rec.username),
            &id,
            "info",
            None,
        )
        .await;

    HttpResponse::Created().json(json!({ "ok": true, "user": serialize_user(&rec) }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchUserProfileBody {
    pub full_name_fa: Option<String>,
    pub full_name_en: Option<String>,
    pub email: Option<String>,
    pub department_fa: Option<String>,
    pub department_en: Option<String>,
    pub phone: Option<String>,
}

#[patch("/users/{id}/profile")]
pub async fn patch_user_profile(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchUserProfileBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("users:manage") {
        return resp;
    }
    let uid = path.into_inner();
    let _ = state
        .db
        .query(
            "UPDATE users SET
                full_name_fa = IF $nfa != NONE THEN $nfa ELSE full_name_fa END,
                full_name_en = IF $nen != NONE THEN $nen ELSE full_name_en END,
                email = IF $em != NONE THEN $em ELSE email END,
                department_fa = IF $dfa != NONE THEN $dfa ELSE department_fa END,
                department_en = IF $den != NONE THEN $den ELSE department_en END,
                phone = IF $ph != NONE THEN $ph ELSE phone END
             WHERE id = $uid;",
        )
        .bind(("nfa", body.full_name_fa.clone()))
        .bind(("nen", body.full_name_en.clone()))
        .bind(("em", body.email.clone()))
        .bind(("dfa", body.department_fa.clone()))
        .bind(("den", body.department_en.clone()))
        .bind(("ph", body.phone.clone()))
        .bind(("uid", uid.clone()))
        .await;

    state.invalidate_user_sessions(&uid);
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[derive(Deserialize)]
pub struct PatchRoleBody {
    pub role: String,
}

#[patch("/users/{id}/role")]
pub async fn patch_user_role(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchRoleBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("roles:assign") {
        return resp;
    }
    if !is_valid_role(&body.role) {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "نقش انتخاب‌شده معتبر نیست.",
            "errorEn": "Invalid role."
        }));
    }
    let uid = path.into_inner();
    let _ = state
        .db
        .query("UPDATE users SET role = $r WHERE id = $uid;")
        .bind(("r", body.role.clone()))
        .bind(("uid", uid.clone()))
        .await;

    state.invalidate_user_sessions(&uid);
    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            &format!("تغییر نقش کاربر به {}", body.role),
            &format!("Updated user role to {}", body.role),
            &uid,
            "warning",
            None,
        )
        .await;
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchAccessBody {
    pub custom_permissions: Option<Vec<String>>,
}

#[patch("/users/{id}/access")]
pub async fn patch_user_access(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchAccessBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("roles:assign") {
        return resp;
    }
    let uid = path.into_inner();
    let filtered = body.custom_permissions.as_ref().map(|list| {
        list.iter()
            .filter(|p| ALL_VALID_PERMISSIONS.contains(&p.as_str()))
            .cloned()
            .collect::<Vec<_>>()
    });
    let _ = state
        .db
        .query("UPDATE users SET custom_permissions = $cp WHERE id = $uid;")
        .bind(("cp", filtered))
        .bind(("uid", uid.clone()))
        .await;

    state.invalidate_user_sessions(&uid);
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[derive(Deserialize)]
pub struct PatchStatusBody {
    pub status: String,
}

#[patch("/users/{id}/status")]
pub async fn patch_user_status(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchStatusBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("users:manage") {
        return resp;
    }
    let status = match body.status.as_str() {
        "active" | "suspended" | "disabled" => body.status.as_str(),
        _ => {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "وضعیت کاربر معتبر نیست.",
                "errorEn": "Invalid status (active/suspended/disabled)."
            }))
        }
    };
    let uid = path.into_inner();
    if uid == auth.user.id && status != "active" {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "امکان غیرفعال‌سازی حساب خودتان وجود ندارد.",
            "errorEn": "Cannot suspend your own active Super Admin account."
        }));
    }

    let _ = state
        .db
        .query("BEGIN TRANSACTION; UPDATE users SET status = $st WHERE id = $uid; IF $st != 'active' THEN DELETE sessions WHERE user_id = $uid END; COMMIT TRANSACTION;")
        .bind(("st", status.to_string()))
        .bind(("uid", uid.clone()))
        .await;

    state.invalidate_user_sessions(&uid);
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[derive(Deserialize)]
pub struct PatchPasswordBody {
    pub password: String,
}

#[patch("/users/{id}/password")]
pub async fn patch_user_password(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchPasswordBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("users:manage") {
        return resp;
    }
    if body.password.len() < 8 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "رمز عبور جدید باید حداقل ۸ کاراکتر باشد.",
            "errorEn": "New password must be at least 8 characters."
        }));
    }
    let uid = path.into_inner();
    let pw = body.password.clone();
    let Ok(Ok(ph)) = tokio::task::spawn_blocking(move || hash_password(&pw)).await else {
        return HttpResponse::InternalServerError().finish();
    };

    // Atomic password update + immediate session revocation
    let _ = state
        .db
        .query("BEGIN TRANSACTION; UPDATE users SET password_hash = $ph WHERE id = $uid; DELETE sessions WHERE user_id = $uid; COMMIT TRANSACTION;")
        .bind(("ph", ph))
        .bind(("uid", uid.clone()))
        .await;

    state.invalidate_user_sessions(&uid);
    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            "بازنشانی رمز عبور کاربر و ابطال نشست‌ها",
            "Reset user password and revoked active sessions",
            &uid,
            "warning",
            None,
        )
        .await;
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[delete("/users/{id}")]
pub async fn delete_user(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("users:manage") {
        return resp;
    }
    let uid = path.into_inner();
    if uid == auth.user.id {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "امکان حذف حساب کاربری فعال خودتان وجود ندارد.",
            "errorEn": "Cannot delete your own active account."
        }));
    }

    let _ = state
        .db
        .query("BEGIN TRANSACTION; DELETE sessions WHERE user_id = $uid; DELETE users WHERE id = $uid AND role != 'super_admin'; COMMIT TRANSACTION;")
        .bind(("uid", uid.clone()))
        .await;

    state.invalidate_user_sessions(&uid);
    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            "حذف کاربر و ابطال تمام نشست‌ها",
            "Deleted user and revoked sessions",
            &uid,
            "critical",
            None,
        )
        .await;
    HttpResponse::Ok().json(json!({ "ok": true }))
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(list_users)
        .service(create_user)
        .service(patch_user_profile)
        .service(patch_user_role)
        .service(patch_user_access)
        .service(patch_user_status)
        .service(patch_user_password)
        .service(delete_user);
}
