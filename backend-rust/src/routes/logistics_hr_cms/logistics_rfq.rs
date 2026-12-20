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

