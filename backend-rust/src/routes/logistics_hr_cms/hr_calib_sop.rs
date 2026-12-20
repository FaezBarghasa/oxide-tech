use crate::db::surreal::{AppState, RealtimeEvent};
use crate::routes::auth::AuthUser;
use crate::security::generate_session_token;
use crate::services::sms::dispatch_omnichannel_alert;
use actix_web::{delete, get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use oxide_shared::money::{Rial, RialSum};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

#[get("/timetracker/overview")]
pub async fn timetracker_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let key = format!("tt:{}", auth.user.id);
    if let Some(hit) = state.try_serve_cached(&req, &key) {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM time_entries WHERE user_id = $uid ORDER BY started_at DESC LIMIT 60;")
        .bind(("uid", auth.user.id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let entries: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        key,
        &json!({ "entries": entries }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartTimerBody {
    pub task_label: String,
    pub workorder_id: Option<String>,
}

#[post("/timetracker/start")]
pub async fn timetracker_start(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<StartTimerBody>,
) -> HttpResponse {
    let id = format!("TE-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE time_entries CONTENT { id: $id, user_id: $uid, user_name: $un, task_label: $tl, workorder_id: $wo, started_at: $now, stopped_at: NONE, status: 'RUNNING' };")
        .bind(("id", id.clone()))
        .bind(("uid", auth.user.id.clone()))
        .bind(("un", auth.user.full_name_en.clone()))
        .bind(("tl", body.task_label.clone()))
        .bind(("wo", body.workorder_id.clone().unwrap_or_default()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct StopTimerBody {
    pub id: Option<String>,
}

#[post("/timetracker/stop")]
pub async fn timetracker_stop(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<StopTimerBody>,
) -> HttpResponse {
    let now = Utc::now().to_rfc3339();
    if let Some(ref tid) = body.id {
        let _ = state
            .db
            .query("UPDATE time_entries SET stopped_at = $now, status = 'STOPPED' WHERE id = $id AND user_id = $uid;")
            .bind(("now", now))
            .bind(("id", tid.clone()))
            .bind(("uid", auth.user.id.clone()))
            .await;
    } else {
        let _ = state
            .db
            .query("UPDATE time_entries SET stopped_at = $now, status = 'STOPPED' WHERE user_id = $uid AND status = 'RUNNING';")
            .bind(("now", now))
            .bind(("uid", auth.user.id.clone()))
            .await;
    }
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

// --- HR Attendance & Leave ---

#[get("/attendance/overview")]
pub async fn attendance_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let key = format!("att:{}", auth.user.id);
    if let Some(hit) = state.try_serve_cached(&req, &key) {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM attendance_logs ORDER BY timestamp DESC LIMIT 80; SELECT * FROM leave_requests ORDER BY created_at DESC LIMIT 50;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let logs: Vec<Value> = res.take(0).unwrap_or_default();
    let leaves: Vec<Value> = res.take(1).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        key,
        &json!({ "logs": logs, "leaves": leaves }),
        Duration::from_secs(10),
    )
}

#[post("/attendance/check-in")]
pub async fn attendance_check_in(auth: AuthUser, state: web::Data<Arc<AppState>>) -> HttpResponse {
    let id = format!("ATT-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE attendance_logs CONTENT { id: $id, user_id: $uid, user_name: $un, event: 'CHECK_IN', timestamp: $now };")
        .bind(("id", id.clone()))
        .bind(("uid", auth.user.id.clone()))
        .bind(("un", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[post("/attendance/check-out")]
pub async fn attendance_check_out(auth: AuthUser, state: web::Data<Arc<AppState>>) -> HttpResponse {
    let id = format!("ATT-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE attendance_logs CONTENT { id: $id, user_id: $uid, user_name: $un, event: 'CHECK_OUT', timestamp: $now };")
        .bind(("id", id.clone()))
        .bind(("uid", auth.user.id.clone()))
        .bind(("un", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeaveBody {
    pub leave_type: String,
    pub from_date: String,
    pub to_date: String,
    pub reason: String,
}

#[post("/attendance/leave")]
pub async fn create_leave_request(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<LeaveBody>,
) -> HttpResponse {
    let id = format!("LV-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE leave_requests CONTENT { id: $id, user_id: $uid, user_name: $un, leave_type: $lt, from_date: $fd, to_date: $td, reason: $r, status: 'PENDING', created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("uid", auth.user.id.clone()))
        .bind(("un", auth.user.full_name_en.clone()))
        .bind(("lt", body.leave_type.clone()))
        .bind(("fd", body.from_date.clone()))
        .bind(("td", body.to_date.clone()))
        .bind(("r", body.reason.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct PatchLeaveBody {
    pub status: String,
}

#[patch("/attendance/leave/{id}")]
pub async fn patch_leave_request(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchLeaveBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE leave_requests SET status = $st WHERE id = $id;")
        .bind(("st", body.status.to_ascii_uppercase()))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

// --- Equipment Calibration ---

#[get("/equipment/calibrations")]
pub async fn list_calibrations(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "equip:calibrations") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM equipment_calibrations ORDER BY asset_code ASC;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let items: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "equip:calibrations".into(),
        &json!({ "calibrations": items }),
        Duration::from_secs(20),
    )
}

#[post("/equipment/calibrations/{id}/certify")]
pub async fn certify_calibration(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = path.into_inner();
    let today = Utc::now().format("%Y-%m-%d").to_string();
    let _ = state
        .db
        .query("UPDATE equipment_calibrations SET status = 'VALID', last_calibrated = $dt WHERE id = $id;")
        .bind(("dt", today))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[post("/equipment/calibrations/sync-reminders")]
pub async fn sync_calibration_reminders(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    HttpResponse::Ok().json(json!({ "ok": true, "syncedAt": Utc::now().to_rfc3339() }))
}

// --- To-Do Board ---

