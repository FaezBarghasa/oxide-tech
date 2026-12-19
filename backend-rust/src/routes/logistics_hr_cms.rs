use crate::db::surreal::{AppState, RealtimeEvent};
use crate::routes::auth::AuthUser;
use crate::security::generate_session_token;
use oxide_shared::money::{Rial, RialSum};
use crate::services::sms::dispatch_omnichannel_alert;
use actix_web::{delete, get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use futures_util::stream;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

// --- Logistics Shipments ---

#[get("/logistics/shipments")]
pub async fn list_shipments(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "logistics:shipments") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM shipments ORDER BY updated_at DESC LIMIT 100;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let shipments: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "logistics:shipments".into(),
        &json!({ "shipments": shipments }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateShipmentBody {
    pub order_id: String,
    pub carrier: String,
    pub tracking_code: String,
    pub destination: String,
}

#[post("/logistics/shipments")]
pub async fn create_shipment(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateShipmentBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = format!("SHP-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE shipments CONTENT { id: $id, order_id: $oid, carrier: $car, tracking_code: $trk, destination: $dst, status: 'DISPATCHED', updated_at: $now };")
        .bind(("id", id.clone()))
        .bind(("oid", body.order_id.clone()))
        .bind(("car", body.carrier.clone()))
        .bind(("trk", body.tracking_code.clone()))
        .bind(("dst", body.destination.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct PatchShipmentBody {
    pub status: String,
}

#[patch("/logistics/shipments/{id}")]
pub async fn patch_shipment(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchShipmentBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE shipments SET status = $st, updated_at = $now WHERE id = $id;")
        .bind(("st", body.status.to_ascii_uppercase()))
        .bind(("now", now))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

// --- Supplier RFQ Magic-Links ---

#[get("/vendor/rfqs")]
pub async fn list_rfqs(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "vendor:rfqs") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM supplier_rfqs ORDER BY created_at DESC LIMIT 100;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rfqs: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "vendor:rfqs".into(),
        &json!({ "rfqs": rfqs }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRfqBody {
    pub part_code: String,
    pub qty: i64,
    pub supplier_name: String,
    pub target_unit_irr: i64,
}

#[post("/vendor/rfqs")]
pub async fn create_rfq(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateRfqBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = format!("RFQ-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let magic = format!("oxrfq_{}", &generate_session_token()[..20]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE supplier_rfqs CONTENT { id: $id, part_code: $pc, qty: $q, supplier_name: $sn, target_unit_irr: $tu, quoted_unit_irr: NONE, magic_token: $mt, status: 'OPEN', created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("pc", body.part_code.clone()))
        .bind(("q", body.qty.max(1)))
        .bind(("sn", body.supplier_name.clone()))
        .bind(("tu", body.target_unit_irr))
        .bind(("mt", magic.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id, "magicToken": magic }))
}

#[post("/vendor/rfqs/{id}/accept")]
pub async fn accept_rfq(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE supplier_rfqs SET status = 'ACCEPTED' WHERE id = $id;")
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[get("/vendor/magic/{token}")]
pub async fn get_vendor_magic(
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    let tok = path.into_inner();
    let Ok(mut res) = state
        .db
        .query("SELECT id, part_code, qty, supplier_name, target_unit_irr, quoted_unit_irr, status FROM supplier_rfqs WHERE magic_token = $t LIMIT 1;")
        .bind(("t", tok))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let Some(rfq) = rows.first() else {
        return HttpResponse::NotFound().finish();
    };
    HttpResponse::Ok().json(json!({ "rfq": rfq }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubmitMagicQuoteBody {
    pub quoted_unit_irr: i64,
    pub lead_time_days: Option<i64>,
}

#[post("/vendor/magic/{token}/submit")]
pub async fn submit_vendor_magic(
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<SubmitMagicQuoteBody>,
) -> HttpResponse {
    let tok = path.into_inner();
    let _ = state
        .db
        .query("UPDATE supplier_rfqs SET quoted_unit_irr = $q, lead_time_days = $lt, status = 'QUOTED' WHERE magic_token = $t;")
        .bind(("q", body.quoted_unit_irr.max(1)))
        .bind(("lt", body.lead_time_days.unwrap_or(10)))
        .bind(("t", tok))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

// --- R&D Projects & Tasks ---

#[get("/projects")]
pub async fn list_projects(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "projects:list") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM projects ORDER BY created_at DESC; SELECT * FROM project_tasks ORDER BY updated_at DESC;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let projects: Vec<Value> = res.take(0).unwrap_or_default();
    let tasks: Vec<Value> = res.take(1).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "projects:list".into(),
        &json!({ "projects": projects, "tasks": tasks }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectBody {
    pub code: String,
    pub title_fa: String,
    pub title_en: String,
    pub stage: Option<String>,
}

#[post("/projects")]
pub async fn create_project(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateProjectBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = format!("PRJ-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE projects CONTENT { id: $id, code: $c, title_fa: $fa, title_en: $en, lead_engineer: $eng, stage: $st, progress_pct: 10, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("c", body.code.clone()))
        .bind(("fa", body.title_fa.clone()))
        .bind(("en", body.title_en.clone()))
        .bind(("eng", auth.user.full_name_en.clone()))
        .bind(("st", body.stage.clone().unwrap_or_else(|| "CONCEPT".into())))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[post("/projects/{id}/graduate")]
pub async fn graduate_project(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE projects SET stage = 'PRODUCTION_RELEASED', progress_pct = 100 WHERE id = $id;")
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct PatchTaskBody {
    pub status: String,
}

#[patch("/projects/tasks/{id}")]
pub async fn patch_project_task(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchTaskBody>,
) -> HttpResponse {
    let _ = auth;
    let id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE project_tasks SET status = $st, updated_at = $now WHERE id = $id;")
        .bind(("st", body.status.to_ascii_uppercase()))
        .bind(("now", now))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

// --- Piecework Time Tracker ---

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

#[get("/todos")]
pub async fn list_todos(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "todos:list") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM todos ORDER BY created_at DESC LIMIT 100;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let todos: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "todos:list".into(),
        &json!({ "todos": todos }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
pub struct CreateTodoBody {
    pub title: String,
    pub priority: Option<String>,
}

#[post("/todos")]
pub async fn create_todo(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateTodoBody>,
) -> HttpResponse {
    let id = format!("TODO-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE todos CONTENT { id: $id, title: $t, priority: $p, owner: $own, done: false, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("t", body.title.clone()))
        .bind(("p", body.priority.clone().unwrap_or_else(|| "NORMAL".into())))
        .bind(("own", auth.user.id.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct PatchTodoBody {
    pub done: Option<bool>,
    pub title: Option<String>,
}

#[patch("/todos/{id}")]
pub async fn patch_todo(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchTodoBody>,
) -> HttpResponse {
    let _ = auth;
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE todos SET done = IF $d != NONE THEN $d ELSE done END, title = IF $t != NONE THEN $t ELSE title END WHERE id = $id;")
        .bind(("d", body.done))
        .bind(("t", body.title.clone()))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[delete("/todos/{id}")]
pub async fn delete_todo(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    let _ = auth;
    let id = path.into_inner();
    let _ = state
        .db
        .query("DELETE todos WHERE id = $id;")
        .bind(("id", id))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

// --- Omnichannel Comms & Internal Threads ---

#[get("/comms/notifications")]
pub async fn list_comms_notifications(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "comms:notifications") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM comms_notifications ORDER BY created_at DESC LIMIT 60;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let cfg = state.resolve_integration_config();
    state.store_and_serve_json(
        &req,
        "comms:notifications".into(),
        &json!({
            "notifications": rows,
            "channels": {
                "smsConfigured": !cfg.sms_provider_url.is_empty() && !cfg.sms_api_key.is_empty(),
                "baleConfigured": !cfg.bale_webhook_url.is_empty(),
                "telegramConfigured": !cfg.telegram_bot_token.is_empty() && !cfg.telegram_chat_id.is_empty(),
                "whatsappConfigured": !cfg.whatsapp_webhook_url.is_empty(),
            }
        }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendCommsBody {
    pub channel: String,
    pub recipient: String,
    pub message_fa: String,
    pub message_en: String,
    pub event_type: Option<String>,
}

#[post("/comms/notify")]
pub async fn send_comms_notification(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<SendCommsBody>,
) -> HttpResponse {
    let channel = body.channel.to_ascii_uppercase();
    let event_type = body.event_type.as_deref().unwrap_or("ERP_NOTIFICATION");
    let dispatch = dispatch_omnichannel_alert(
        &state,
        &channel,
        &body.recipient,
        &body.message_fa,
        &body.message_en,
        event_type,
    )
    .await;

    let id = format!("MSG-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE comms_notifications CONTENT { id: $id, channel: $ch, recipient: $rec, event_type: $ev, message_fa: $mfa, message_en: $men, delivered: $del, sandbox_mode: $sb, provider_message: $pm, actor: $actor, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("ch", channel))
        .bind(("rec", body.recipient.clone()))
        .bind(("ev", event_type.to_string()))
        .bind(("mfa", body.message_fa.clone()))
        .bind(("men", body.message_en.clone()))
        .bind(("del", dispatch.delivered))
        .bind(("sb", dispatch.sandbox_mode))
        .bind(("pm", dispatch.provider_message.clone()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "id": id, "dispatch": dispatch }))
}

#[get("/comms/threads")]
pub async fn list_comms_threads(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "comms:threads") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM comms_threads ORDER BY created_at DESC LIMIT 80;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let threads: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "comms:threads".into(),
        &json!({ "threads": threads }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
pub struct CreateThreadBody {
    pub channel: Option<String>,
    pub subject: String,
    pub body: String,
}

#[post("/comms/threads")]
pub async fn create_comms_thread(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateThreadBody>,
) -> HttpResponse {
    let id = format!("THR-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE comms_threads CONTENT { id: $id, channel: $ch, subject: $sub, body: $b, author: $au, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("ch", body.channel.clone().unwrap_or_else(|| "GENERAL".into())))
        .bind(("sub", body.subject.clone()))
        .bind(("b", body.body.clone()))
        .bind(("au", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

// --- Bilingual CMS & Sitemap ---

#[get("/cms/public")]
pub async fn list_cms_public(req: HttpRequest, state: web::Data<Arc<AppState>>) -> HttpResponse {
    if let Some(hit) = state.try_serve_cached(&req, "cms:public") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM cms_entries WHERE status = 'PUBLISHED' ORDER BY updated_at DESC LIMIT 30;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let entries: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "cms:public".into(),
        &json!({ "entries": entries }),
        Duration::from_secs(30),
    )
}

#[get("/cms/entries")]
pub async fn list_cms_entries(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "cms:entries") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM cms_entries ORDER BY updated_at DESC LIMIT 100;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let entries: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "cms:entries".into(),
        &json!({ "entries": entries }),
        Duration::from_secs(20),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCmsBody {
    pub slug: String,
    pub title_fa: String,
    pub title_en: String,
    pub summary_fa: String,
    pub summary_en: String,
    pub category: Option<String>,
    pub status: Option<String>,
}

#[post("/cms/entries")]
pub async fn create_cms_entry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateCmsBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = format!("CMS-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE cms_entries CONTENT { id: $id, slug: $sl, title_fa: $tfa, title_en: $ten, summary_fa: $sfa, summary_en: $sen, category: $cat, status: $st, updated_at: $now };")
        .bind(("id", id.clone()))
        .bind(("sl", body.slug.trim().to_ascii_lowercase()))
        .bind(("tfa", body.title_fa.clone()))
        .bind(("ten", body.title_en.clone()))
        .bind(("sfa", body.summary_fa.clone()))
        .bind(("sen", body.summary_en.clone()))
        .bind(("cat", body.category.clone().unwrap_or_else(|| "HARDWARE".into())))
        .bind(("st", body.status.clone().unwrap_or_else(|| "PUBLISHED".into())))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchCmsBody {
    pub status: Option<String>,
    pub title_fa: Option<String>,
    pub title_en: Option<String>,
}

#[patch("/cms/entries/{id}")]
pub async fn patch_cms_entry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchCmsBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE cms_entries SET status = IF $st != NONE THEN $st ELSE status END, title_fa = IF $tfa != NONE THEN $tfa ELSE title_fa END, title_en = IF $ten != NONE THEN $ten ELSE title_en END, updated_at = $now WHERE id = $id;")
        .bind(("st", body.status.clone()))
        .bind(("tfa", body.title_fa.clone()))
        .bind(("ten", body.title_en.clone()))
        .bind(("now", now))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[delete("/cms/entries/{id}")]
pub async fn delete_cms_entry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("DELETE cms_entries WHERE id = $id;")
        .bind(("id", id))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[get("/cms/sitemap.xml")]
pub async fn cms_sitemap(req: HttpRequest, state: web::Data<Arc<AppState>>) -> HttpResponse {
    if let Some(hit) = state.try_serve_cached(&req, "cms:sitemap") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT slug, updated_at FROM cms_entries WHERE status = 'PUBLISHED' LIMIT 200;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let mut xml = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n",
    );
    xml.push_str("  <url><loc>https://oxide-tech.com/</loc><priority>1.0</priority></url>\n");
    for r in rows {
        if let Some(slug) = r.get("slug").and_then(Value::as_str) {
            xml.push_str(&format!(
                "  <url><loc>https://oxide-tech.com/articles/{}</loc><priority>0.8</priority></url>\n",
                slug
            ));
        }
    }
    xml.push_str("</urlset>\n");
    state.store_and_serve_bytes(
        &req,
        "cms:sitemap".into(),
        web::Bytes::from(xml),
        actix_web::http::header::HeaderValue::from_static("application/xml; charset=utf-8"),
        Duration::from_secs(60),
    )
}

// --- Audit Trail, Health, Scale Readiness & SSE Realtime Stream ---

#[get("/audit")]
pub async fn list_audit_logs(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("audit:view") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "audit:logs") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 120;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let logs: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "audit:logs".into(),
        &json!({ "logs": logs }),
        Duration::from_secs(10),
    )
}

#[get("/health")]
pub async fn health(state: web::Data<Arc<AppState>>) -> HttpResponse {
    let db_ok = state.check_db_healthy_cached().await;
    HttpResponse::Ok().json(json!({
        "ok": db_ok,
        "engine": "oxide-os-rust-single-binary",
        "database": state.config.surreal_url,
        "lowMemMode": state.config.low_mem,
        "workers": state.config.workers,
        "dbGeneration": state.generation(),
        "timestamp": Utc::now().to_rfc3339(),
    }))
}

#[get("/system/scale-readiness")]
pub async fn scale_readiness(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("audit:view") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "sys:scale-readiness") {
        return hit;
    }
    let cfg = state.resolve_integration_config();
    state.store_and_serve_json(
        &req,
        "sys:scale-readiness".into(),
        &json!({
            "runtime": "Rust 1.85+ Actix-Web + SurrealKV Embedded + Dioxus WASM (.rodata)",
            "allocator": "mimalloc",
            "lowMemProfile": state.config.low_mem,
            "workers": state.config.workers,
            "maxConnections": state.config.max_connections,
            "readCacheEntries": state.read_cache.len(),
            "authCacheEntries": state.auth_cache.len(),
            "dbGeneration": state.generation(),
            "tlsNative": state.config.tls_cert_path.is_some(),
            "integrations": {
                "sms": !cfg.sms_provider_url.is_empty() && !cfg.sms_api_key.is_empty(),
                "bale": !cfg.bale_webhook_url.is_empty(),
                "telegram": !cfg.telegram_bot_token.is_empty(),
                "whatsapp": !cfg.whatsapp_webhook_url.is_empty(),
                "backups": !cfg.backup_remote_target.is_empty(),
            }
        }),
        Duration::from_secs(15),
    )
}

fn can_receive_realtime_topic(auth: &AuthUser, topic: &str) -> bool {
    let t = topic.to_ascii_lowercase();
    if t.starts_with("pricing") || t.starts_with("margin") {
        return auth.has_permission("pricing:master") || auth.has_permission("finance:view");
    }
    if t.starts_with("finance") || t.starts_with("accounting") || t.starts_with("check") || t.starts_with("invoice") {
        return auth.has_permission("finance:view");
    }
    if t.starts_with("ops") || t.starts_with("inventory") || t.starts_with("rfq") || t.starts_with("rma") || t.starts_with("sla") {
        return auth.has_permission("ops:inventory") || auth.has_permission("finance:view");
    }
    if t.starts_with("telemetry") || t.starts_with("mes") || t.starts_with("strike") || t.starts_with("workorder") {
        return auth.has_permission("workorders:execute") || auth.has_permission("ops:inventory");
    }
    if t.starts_with("admin") || t.starts_with("audit") || t.starts_with("settings") {
        return auth.user.role == "super_admin";
    }
    // General public/system announcements allowed for any authenticated user
    true
}

#[get("/realtime/stream")]
pub async fn realtime_stream(auth: AuthUser, state: web::Data<Arc<AppState>>) -> HttpResponse {
    let rx = state.events_tx.subscribe();
    let stream = stream::unfold((rx, auth), |(mut rx, auth)| async move {
        loop {
            match rx.recv().await {
                Ok(evt) => {
                    if !can_receive_realtime_topic(&auth, &evt.topic) {
                        continue;
                    }
                    let data = serde_json::to_string(&evt).unwrap_or_else(|_| "{}".into());
                    let chunk = format!("event: {}\ndata: {}\n\n", evt.topic, data);
                    return Some((
                        Ok::<web::Bytes, actix_web::Error>(web::Bytes::from(chunk)),
                        (rx, auth),
                    ));
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(tokio::sync::broadcast::error::RecvError::Closed) => return None,
            }
        }
    });
    HttpResponse::Ok()
        .insert_header(("Content-Type", "text/event-stream"))
        .insert_header(("Cache-Control", "no-cache, no-store, private"))
        .insert_header(("X-Accel-Buffering", "no"))
        .streaming(stream)
}

// --- Hardware Telemetry & Edge Diagnostics ---

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryIngestBody {
    pub node_id: String,
    pub node_name: Option<String>,
    pub bus_voltage_v: f64,
    pub load_current_a: f64,
    pub chamber_temp_c: f64,
    pub heatsink_temp_c: Option<f64>,
    pub relay_cycles: Option<i64>,
    pub health_status: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryLoadStepBody {
    pub node_id: String,
    pub target_load_pct: f64,
    pub note: Option<String>,
}

#[get("/hardware/telemetry")]
pub async fn get_hardware_telemetry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if !auth.has_permission("workorders:execute") && !auth.has_permission("ops:inventory") {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "سطح دسترسی برای مشاهده تله‌متری سخت‌افزار کافی نیست.",
            "errorEn": "Forbidden: missing telemetry read permission."
        }));
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM hardware_telemetry ORDER BY updated_at DESC LIMIT 64;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let mut nodes: Vec<Value> = res.take(0).unwrap_or_default();
    if nodes.is_empty() {
        let now = Utc::now().to_rfc3339();
        nodes = vec![
            json!({
                "node_id": "OX-TEST-RIG-01",
                "node_name": "Burn-In Thermal Chamber #1",
                "bus_voltage_v": 24.02,
                "load_current_a": 1.84,
                "chamber_temp_c": 37.0,
                "heatsink_temp_c": 41.2,
                "relay_cycles": 1420,
                "health_status": "NOMINAL",
                "updated_at": now,
            }),
            json!({
                "node_id": "OX-MCU-SYNC-02",
                "node_name": "RTIC v2 Dual PT1000 Bench",
                "bus_voltage_v": 12.01,
                "load_current_a": 0.42,
                "chamber_temp_c": 25.4,
                "heatsink_temp_c": 29.8,
                "relay_cycles": 318,
                "health_status": "NOMINAL",
                "updated_at": now,
            }),
        ];
    }
    HttpResponse::Ok().json(json!({
        "nodes": nodes,
        "streamUrl": "/api/realtime/stream",
        "timestamp": Utc::now().to_rfc3339(),
    }))
}

#[post("/hardware/telemetry/ingest")]
pub async fn ingest_hardware_telemetry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<TelemetryIngestBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let node_id = body.node_id.trim();
    if node_id.is_empty() || node_id.len() > 64 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "شناسه نود سخت‌افزاری نامعتبر است.",
            "errorEn": "Invalid hardware node_id."
        }));
    }
    if !(0.0..=500.0).contains(&body.bus_voltage_v)
        || !(0.0..=500.0).contains(&body.load_current_a)
        || !(-100.0..=500.0).contains(&body.chamber_temp_c)
    {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "مقادیر تله‌متری خارج از بازه فیزیکی مجاز است.",
            "errorEn": "Telemetry reading outside valid physical bounds."
        }));
    }
    let now = Utc::now().to_rfc3339();
    let health_status = body
        .health_status
        .clone()
        .unwrap_or_else(|| {
            if body.chamber_temp_c > 110.0 || body.bus_voltage_v < 5.0 {
                "WARNING".into()
            } else {
                "NOMINAL".into()
            }
        })
        .to_ascii_uppercase();
    let node_name = body
        .node_name
        .clone()
        .unwrap_or_else(|| node_id.to_string());
    let heatsink_c = body.heatsink_temp_c.unwrap_or(body.chamber_temp_c + 4.0);
    let relay_cycles = body.relay_cycles.unwrap_or(0).max(0);

    let res = state
        .db
        .query(
            "DELETE hardware_telemetry WHERE node_id = $nid;
             CREATE hardware_telemetry CONTENT {
                 node_id: $nid,
                 node_name: $nname,
                 bus_voltage_v: $v,
                 load_current_a: $a,
                 chamber_temp_c: $t,
                 heatsink_temp_c: $ht,
                 relay_cycles: $rc,
                 health_status: $hs,
                 actor: $actor,
                 updated_at: $now
             };",
        )
        .bind(("nid", node_id.to_string()))
        .bind(("nname", node_name))
        .bind(("v", body.bus_voltage_v))
        .bind(("a", body.load_current_a))
        .bind(("t", body.chamber_temp_c))
        .bind(("ht", heatsink_c))
        .bind(("rc", relay_cycles))
        .bind(("hs", health_status.clone()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now.clone()))
        .await;

    if let Err(err) = res.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "ثبت تله‌متری با خطا مواجه شد.",
            "errorEn": format!("Failed to store telemetry: {}", err)
        }));
    }

    let _ = state.events_tx.send(RealtimeEvent {
        topic: "telemetry".into(),
        entity_id: node_id.to_string(),
        actor: auth.user.full_name_en.clone(),
        summary: format!(
            "{} | {:.2}V {:.2}A {:.1}C ({})",
            node_id, body.bus_voltage_v, body.load_current_a, body.chamber_temp_c, health_status
        ),
        timestamp: now.clone(),
    });

    HttpResponse::Ok().json(json!({
        "ok": true,
        "nodeId": node_id,
        "healthStatus": health_status,
        "updatedAt": now,
    }))
}

#[post("/hardware/telemetry/load-step")]
pub async fn trigger_hardware_load_step(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<TelemetryLoadStepBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let node_id = body.node_id.trim();
    if node_id.is_empty() || !(0.0..=100.0).contains(&body.target_load_pct) {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "شناسه نود یا درصد بار نامعتبر است (۰ تا ۱۰۰).",
            "errorEn": "Invalid node_id or target_load_pct (must be 0..=100)."
        }));
    }
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE hardware_telemetry SET target_load_pct = $pct, updated_at = $now WHERE node_id = $nid;")
        .bind(("pct", body.target_load_pct))
        .bind(("now", now.clone()))
        .bind(("nid", node_id.to_string()))
        .await;

    let _ = state.events_tx.send(RealtimeEvent {
        topic: "telemetry.load_step".into(),
        entity_id: node_id.to_string(),
        actor: auth.user.full_name_en.clone(),
        summary: format!(
            "Load step -> {:.1}% on {} ({})",
            body.target_load_pct,
            node_id,
            body.note.clone().unwrap_or_default()
        ),
        timestamp: now.clone(),
    });

    HttpResponse::Ok().json(json!({
        "ok": true,
        "nodeId": node_id,
        "targetLoadPct": body.target_load_pct,
        "dispatchedAt": now,
    }))
}

// --- Read-Only Parameterized Copilot Q&A (Zero Raw SQL, Strict RBAC Isolation) ---

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotQueryBody {
    pub prompt: String,
    pub lang: Option<String>,
}

#[post("/copilot/query")]
pub async fn copilot_query(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CopilotQueryBody>,
) -> HttpResponse {
    let raw = body.prompt.trim();
    if raw.is_empty() || raw.len() > 400 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "متن پرسش باید بین ۱ تا ۴۰۰ کاراکتر باشد.",
            "errorEn": "Query prompt must be between 1 and 400 characters."
        }));
    }
    let lower = raw.to_lowercase();

    // Fixed read-only intent router — NEVER accepts raw SurrealQL or mutations.
    let intent = if lower.contains("check")
        || lower.contains("sayadi")
        || raw.contains("چک")
        || raw.contains("صیادی")
        || raw.contains("برگشتی")
    {
        "checks"
    } else if lower.contains("crc")
        || lower.contains("margin")
        || lower.contains("price")
        || raw.contains("حاشیه")
        || raw.contains("قیمت")
        || raw.contains("تورم")
    {
        "crc_margin"
    } else if lower.contains("invoice")
        || lower.contains("receivable")
        || lower.contains("debt")
        || lower.contains("credit")
        || raw.contains("فاکتور")
        || raw.contains("بده")
        || raw.contains("مالی")
    {
        "finance"
    } else if lower.contains("stock")
        || lower.contains("shortage")
        || lower.contains("part")
        || lower.contains("bom")
        || lower.contains("inventory")
        || raw.contains("موجودی")
        || raw.contains("انبار")
        || raw.contains("قطعه")
        || raw.contains("کمبود")
    {
        "inventory"
    } else if lower.contains("work")
        || lower.contains("order")
        || lower.contains("strike")
        || lower.contains("lot")
        || raw.contains("تولید")
        || raw.contains("کارگاه")
        || raw.contains("خطا")
    {
        "production"
    } else {
        "summary"
    };

    match intent {
        "checks" => {
            if let Err(resp) = auth.require_permission("finance:view") {
                return resp;
            }
            let Ok(mut res) = state
                .db
                .query("SELECT id, sayadi_id, party_name, direction, amount_irr, status, due_date FROM sayadi_checks LIMIT 100;")
                .await
            else {
                return HttpResponse::InternalServerError().finish();
            };
            let rows: Vec<Value> = res.take(0).unwrap_or_default();
            let bounced_count = rows
                .iter()
                .filter(|r| r.get("status").and_then(|v| v.as_str()) == Some("BOUNCED"))
                .count();
            let pending_count = rows
                .iter()
                .filter(|r| r.get("status").and_then(|v| v.as_str()) == Some("PENDING"))
                .count();
            let mut pending_sum = RialSum::ZERO;
            for r in &rows {
                if r.get("status").and_then(|v| v.as_str()) == Some("PENDING") {
                    let amt = r.get("amount_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0);
                    pending_sum = pending_sum.checked_add(Rial::new(amt)).unwrap_or(pending_sum);
                }
            }
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("تعداد {} چک صیادی در جریان (جمع {} ریال) و {} چک برگشتی ثبت شده است.", pending_count, pending_sum.0, bounced_count),
                "answerEn": format!("{} pending Sayadi checks totaling {} IRR, with {} bounced checks on record.", pending_count, pending_sum.0, bounced_count),
                "data": { "pendingCount": pending_count, "bouncedCount": bounced_count, "pendingTotalIrr": pending_sum.0 }
            }))
        }
        "finance" => {
            if let Err(resp) = auth.require_permission("finance:view") {
                return resp;
            }
            let Ok(mut res) = state
                .db
                .query("SELECT id, party_name, total_irr, paid_irr, status FROM invoices LIMIT 200;")
                .await
            else {
                return HttpResponse::InternalServerError().finish();
            };
            let rows: Vec<Value> = res.take(0).unwrap_or_default();
            let mut total_ar = RialSum::ZERO;
            let mut open_count: usize = 0;
            for r in &rows {
                let tot = r.get("total_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0);
                let paid = r.get("paid_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0);
                let rem = tot.saturating_sub(paid);
                if rem > 0 {
                    open_count += 1;
                    total_ar = total_ar.checked_add(Rial::new(rem)).unwrap_or(total_ar);
                }
            }
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("تعداد {} فاکتور باز با مجموع مانده دریافتنی {} ریال وجود دارد.", open_count, total_ar.0),
                "answerEn": format!("There are {} open invoices with {} IRR outstanding receivable.", open_count, total_ar.0),
                "data": { "openInvoices": open_count, "outstandingArIrr": total_ar.0 }
            }))
        }
        "crc_margin" => {
            if !auth.has_permission("pricing:master") && !auth.has_permission("finance:view") {
                return HttpResponse::Forbidden().json(json!({
                    "errorFa": "مشاهده تحلیل حاشیه سود واقعی CRC فقط برای مدیریت مالی و قیمت‌گذاری مجاز است.",
                    "errorEn": "Forbidden: CRC margin analysis requires pricing:master or finance:view."
                }));
            }
            let crc_pct = state.get_setting_f64("crc_inflation_buffer_pct", 15.0);
            let crc_bps = (crc_pct * 100.0).round().clamp(0.0, 50_000.0) as i64;
            let Ok(mut res) = state.db.query("SELECT code, historical_cost_irr, selling_price_irr FROM kits LIMIT 100;").await else {
                return HttpResponse::InternalServerError().finish();
            };
            let kits: Vec<Value> = res.take(0).unwrap_or_default();
            let mut real_margin = RialSum::ZERO;
            for k in &kits {
                let hist = Rial::new(k.get("historical_cost_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0));
                let sell = Rial::new(k.get("selling_price_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0));
                let crc = hist.apply_bps(10_000 + crc_bps).unwrap_or(hist);
                real_margin = real_margin.checked_add(sell.saturating_sub(crc)).unwrap_or(real_margin);
            }
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("با ضریب تورم جایگزینی {:.1}٪، مجموع حاشیه سود واقعی CRC در {} کیت برابر {} ریال است.", crc_pct, kits.len(), real_margin.0),
                "answerEn": format!("At {:.1}% CRC replacement buffer across {} kits, aggregate unit CRC real margin is {} IRR.", crc_pct, kits.len(), real_margin.0),
                "data": { "kitCount": kits.len(), "crcBufferPct": crc_pct, "aggregateUnitCrcMarginIrr": real_margin.0 }
            }))
        }
        "inventory" => {
            if let Err(resp) = auth.require_permission("ops:inventory") {
                return resp;
            }
            let Ok(mut res) = state
                .db
                .query("SELECT sku, name_fa, stock_qty, reorder_point FROM stores_parts LIMIT 300;")
                .await
            else {
                return HttpResponse::InternalServerError().finish();
            };
            let parts: Vec<Value> = res.take(0).unwrap_or_default();
            let low_parts: Vec<&Value> = parts
                .iter()
                .filter(|p| {
                    let qty = p.get("stock_qty").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let rp = p.get("reorder_point").and_then(|v| v.as_f64()).unwrap_or(100.0).max(1.0);
                    qty <= rp
                })
                .collect();
            let sample_skus: Vec<String> = low_parts
                .iter()
                .take(5)
                .filter_map(|p| p.get("sku").and_then(|v| v.as_str()).map(String::from))
                .collect();
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("تعداد {} قطعه از {} قطعه به نقطه سفارش پیش‌ازصفر رسیده‌اند ({}).", low_parts.len(), parts.len(), sample_skus.join(", ")),
                "answerEn": format!("{} of {} parts hit pre-zero reorder alert ({}).", low_parts.len(), parts.len(), sample_skus.join(", ")),
                "data": { "lowStockCount": low_parts.len(), "totalParts": parts.len(), "sampleSkus": sample_skus }
            }))
        }
        "production" => {
            if !auth.has_permission("workorders:execute") && !auth.has_permission("ops:inventory") {
                return HttpResponse::Forbidden().json(json!({
                    "errorFa": "سطح دسترسی برای مشاهده گزارش تولید کافی نیست.",
                    "errorEn": "Forbidden: missing production visibility permission."
                }));
            }
            let Ok(mut res) = state
                .db
                .query("SELECT id, status FROM work_orders LIMIT 200; SELECT id, status FROM quality_strike_proposals WHERE status = 'PENDING_OPS_APPROVAL';")
                .await
            else {
                return HttpResponse::InternalServerError().finish();
            };
            let wos: Vec<Value> = res.take(0).unwrap_or_default();
            let pending_strikes: Vec<Value> = res.take(1).unwrap_or_default();
            let active = wos
                .iter()
                .filter(|w| w.get("status").and_then(|v| v.as_str()) != Some("COMPLETED"))
                .count();
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("تعداد {} دستور کار فعال در کارگاه و {} گزارش خطای در انتظار تأیید عملیات وجود دارد.", active, pending_strikes.len()),
                "answerEn": format!("{} active workshop work orders and {} fault reports awaiting Operations approval.", active, pending_strikes.len()),
                "data": { "activeWorkOrders": active, "pendingStrikeApprovals": pending_strikes.len() }
            }))
        }
        _ => {
            let lang = body.lang.as_deref().unwrap_or("fa");
            let role = auth.effective_role();
            HttpResponse::Ok().json(json!({
                "intent": "summary",
                "readOnly": true,
                "role": role,
                "lang": lang,
                "answerFa": "دستیار خواندنی Oxide-OS آماده است. درباره «موجودی انبار»، «دستور کارهای تولید»، «چک‌های صیادی»، «فاکتورها» یا «حاشیه سود CRC» بپرسید.",
                "answerEn": "Oxide-OS read-only Copilot ready. Ask about 'inventory shortages', 'active work orders', 'Sayadi checks', 'open invoices', or 'CRC margin'."
            }))
        }
    }
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(list_shipments)
        .service(create_shipment)
        .service(patch_shipment)
        .service(list_rfqs)
        .service(create_rfq)
        .service(accept_rfq)
        .service(get_vendor_magic)
        .service(submit_vendor_magic)
        .service(list_projects)
        .service(create_project)
        .service(graduate_project)
        .service(patch_project_task)
        .service(timetracker_overview)
        .service(timetracker_start)
        .service(timetracker_stop)
        .service(attendance_overview)
        .service(attendance_check_in)
        .service(attendance_check_out)
        .service(create_leave_request)
        .service(patch_leave_request)
        .service(list_calibrations)
        .service(certify_calibration)
        .service(sync_calibration_reminders)
        .service(list_todos)
        .service(create_todo)
        .service(patch_todo)
        .service(delete_todo)
        .service(list_comms_notifications)
        .service(send_comms_notification)
        .service(list_comms_threads)
        .service(create_comms_thread)
        .service(list_cms_public)
        .service(list_cms_entries)
        .service(create_cms_entry)
        .service(patch_cms_entry)
        .service(delete_cms_entry)
        .service(cms_sitemap)
        .service(list_audit_logs)
        .service(health)
        .service(scale_readiness)
        .service(realtime_stream)
        .service(get_hardware_telemetry)
        .service(ingest_hardware_telemetry)
        .service(trigger_hardware_load_step)
        .service(copilot_query);
}
