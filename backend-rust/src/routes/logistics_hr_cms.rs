use crate::db::surreal::AppState;
use crate::routes::auth::AuthUser;
use crate::security::generate_session_token;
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

#[get("/realtime/stream")]
pub async fn realtime_stream(auth: AuthUser, state: web::Data<Arc<AppState>>) -> HttpResponse {
    let _ = auth;
    let rx = state.events_tx.subscribe();
    let stream = stream::unfold(rx, |mut rx| async move {
        match rx.recv().await {
            Ok(evt) => {
                let data = serde_json::to_string(&evt).unwrap_or_else(|_| "{}".into());
                let chunk = format!("event: {}\ndata: {}\n\n", evt.topic, data);
                Some((Ok::<web::Bytes, actix_web::Error>(web::Bytes::from(chunk)), rx))
            }
            Err(_) => None,
        }
    });
    HttpResponse::Ok()
        .insert_header(("Content-Type", "text/event-stream"))
        .insert_header(("Cache-Control", "no-cache"))
        .streaming(stream)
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
        .service(realtime_stream);
}
