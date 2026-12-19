use crate::db::surreal::AppState;
use crate::routes::auth::AuthUser;
use actix_web::{delete, get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

// --- CRM v1 Leads Pipeline ---

#[get("/crm/leads")]
pub async fn list_crm_leads(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "crm:leads") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM crm_leads ORDER BY updated_at DESC LIMIT 100; SELECT * FROM crm_activities ORDER BY created_at DESC LIMIT 100;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let leads: Vec<Value> = res.take(0).unwrap_or_default();
    let activities: Vec<Value> = res.take(1).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "crm:leads".into(),
        &json!({ "leads": leads, "activities": activities }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateLeadBody {
    pub company_name: String,
    pub contact_name: String,
    pub phone: Option<String>,
    pub kit_interest: Option<String>,
    pub estimated_value_irr: Option<i64>,
}

#[post("/crm/leads")]
pub async fn create_crm_lead(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateLeadBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = format!("LEAD-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE crm_leads CONTENT { id: $id, company_name: $cn, contact_name: $ct, phone: $ph, stage: 'NEW', estimated_value_irr: $val, kit_interest: $kit, updated_at: $now };")
        .bind(("id", id.clone()))
        .bind(("cn", body.company_name.clone()))
        .bind(("ct", body.contact_name.clone()))
        .bind(("ph", body.phone.clone().unwrap_or_default()))
        .bind(("val", body.estimated_value_irr.unwrap_or(0)))
        .bind(("kit", body.kit_interest.clone().unwrap_or_else(|| "OX-PLC-400-IND".into())))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct StageBody {
    pub stage: String,
}

#[patch("/crm/leads/{id}/stage")]
pub async fn patch_lead_stage(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<StageBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE crm_leads SET stage = $st, updated_at = $now WHERE id = $id;")
        .bind(("st", body.stage.to_ascii_uppercase()))
        .bind(("now", now))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct LeadActivityBody {
    pub note: String,
    pub channel: Option<String>,
}

#[post("/crm/leads/{id}/activities")]
pub async fn add_lead_activity(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<LeadActivityBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let lead_id = path.into_inner();
    let id = format!("ACT-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE crm_activities CONTENT { id: $id, lead_id: $lid, channel: $ch, note: $note, actor: $actor, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("lid", lead_id))
        .bind(("ch", body.channel.clone().unwrap_or_else(|| "CALL".into())))
        .bind(("note", body.note.clone()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[post("/crm/leads/{id}/graduate")]
pub async fn graduate_lead_to_account(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let lead_id = path.into_inner();
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM crm_leads WHERE id = $id LIMIT 1;")
        .bind(("id", lead_id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let Some(lead) = rows.first() else {
        return HttpResponse::NotFound().finish();
    };
    let acc_id = format!("CRM-ACC-{}", &uuid::Uuid::new_v4().simple().to_string()[..6].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let name = lead.get("company_name").and_then(Value::as_str).unwrap_or("New OEM").to_string();
    let potential = lead.get("estimated_value_irr").and_then(Value::as_i64).unwrap_or(0);

    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE crm_leads SET stage = 'WON', updated_at = $now WHERE id = $lid;
             CREATE crm_accounts CONTENT {
                 id: $aid, name_fa: $nm, name_en: $nm, city: 'Tehran', tier: 'VIP_OEM',
                 health_score: 80, annual_potential_irr: $pot, reorder_cycle_days: 45,
                 last_order_days_ago: 0, status: 'ACTIVE', created_at: $now
             };
             COMMIT TRANSACTION;",
        )
        .bind(("lid", lead_id))
        .bind(("aid", acc_id.clone()))
        .bind(("nm", name))
        .bind(("pot", potential))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "accountId": acc_id }))
}

// --- CRM v2 360° Factory Accounts (O(1) HashMap Grouping — Zero O(N*M)) ---

#[get("/crm/v2/overview")]
pub async fn crm_v2_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "crm:v2:overview") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM crm_accounts ORDER BY health_score DESC;
             SELECT * FROM crm_contacts;
             SELECT * FROM crm_machine_fleet;
             SELECT * FROM crm_samples ORDER BY shipped_at DESC;
             SELECT * FROM crm_quotes ORDER BY created_at DESC;
             SELECT * FROM crm_leads ORDER BY updated_at DESC;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let accounts: Vec<Value> = res.take(0).unwrap_or_default();
    let contacts: Vec<Value> = res.take(1).unwrap_or_default();
    let fleets: Vec<Value> = res.take(2).unwrap_or_default();
    let samples: Vec<Value> = res.take(3).unwrap_or_default();
    let quotes: Vec<Value> = res.take(4).unwrap_or_default();
    let leads: Vec<Value> = res.take(5).unwrap_or_default();

    let mut contacts_by_acc: HashMap<String, Vec<Value>> = HashMap::new();
    for c in contacts {
        if let Some(aid) = c.get("account_id").and_then(Value::as_str) {
            contacts_by_acc.entry(aid.to_string()).or_default().push(c);
        }
    }
    let mut fleet_by_acc: HashMap<String, Vec<Value>> = HashMap::new();
    for f in fleets {
        if let Some(aid) = f.get("account_id").and_then(Value::as_str) {
            fleet_by_acc.entry(aid.to_string()).or_default().push(f);
        }
    }

    let enriched_accounts: Vec<Value> = accounts
        .into_iter()
        .map(|mut a| {
            let aid = a.get("id").and_then(Value::as_str).unwrap_or("").to_string();
            let acc_contacts = contacts_by_acc.remove(&aid).unwrap_or_default();
            let acc_fleet = fleet_by_acc.remove(&aid).unwrap_or_default();
            if let Some(obj) = a.as_object_mut() {
                obj.insert("contacts".into(), json!(acc_contacts));
                obj.insert("fleet".into(), json!(acc_fleet));
            }
            a
        })
        .collect();

    state.store_and_serve_json(
        &req,
        "crm:v2:overview".into(),
        &json!({
            "accounts": enriched_accounts,
            "samples": samples,
            "quotes": quotes,
            "leads": leads,
        }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAccountBody {
    pub name_fa: String,
    pub name_en: String,
    pub city: Option<String>,
    pub tier: Option<String>,
    pub annual_potential_irr: Option<i64>,
    pub reorder_cycle_days: Option<i64>,
}

#[post("/crm/v2/accounts")]
pub async fn create_crm_account(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateAccountBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = format!("CRM-ACC-{}", &uuid::Uuid::new_v4().simple().to_string()[..6].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE crm_accounts CONTENT { id: $id, name_fa: $fa, name_en: $en, city: $city, tier: $tier, health_score: 85, annual_potential_irr: $pot, reorder_cycle_days: $cyc, last_order_days_ago: 0, status: 'ACTIVE', created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("fa", body.name_fa.clone()))
        .bind(("en", body.name_en.clone()))
        .bind(("city", body.city.clone().unwrap_or_else(|| "Tehran".into())))
        .bind(("tier", body.tier.clone().unwrap_or_else(|| "VIP_OEM".into())))
        .bind(("pot", body.annual_potential_irr.unwrap_or(5_000_000_000)))
        .bind(("cyc", body.reorder_cycle_days.unwrap_or(45)))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateContactBody {
    pub full_name: String,
    pub title: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub is_primary: Option<bool>,
}

#[post("/crm/v2/accounts/{id}/contacts")]
pub async fn add_crm_contact(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<CreateContactBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let acc_id = path.into_inner();
    let id = format!("CNT-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let _ = state
        .db
        .query("CREATE crm_contacts CONTENT { id: $id, account_id: $aid, full_name: $fn, title: $t, phone: $ph, email: $em, is_primary: $p };")
        .bind(("id", id.clone()))
        .bind(("aid", acc_id))
        .bind(("fn", body.full_name.clone()))
        .bind(("t", body.title.clone().unwrap_or_default()))
        .bind(("ph", body.phone.clone().unwrap_or_default()))
        .bind(("em", body.email.clone().unwrap_or_default()))
        .bind(("p", body.is_primary.unwrap_or(false)))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateFleetBody {
    pub machine_model: String,
    pub units_count: i64,
    pub controller_board: String,
    pub notes: Option<String>,
}

#[post("/crm/v2/accounts/{id}/fleet")]
pub async fn add_crm_fleet(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<CreateFleetBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let acc_id = path.into_inner();
    let id = format!("FLT-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let _ = state
        .db
        .query("CREATE crm_machine_fleet CONTENT { id: $id, account_id: $aid, machine_model: $mm, units_count: $uc, controller_board: $cb, notes: $n };")
        .bind(("id", id.clone()))
        .bind(("aid", acc_id))
        .bind(("mm", body.machine_model.clone()))
        .bind(("uc", body.units_count.max(1)))
        .bind(("cb", body.controller_board.clone()))
        .bind(("n", body.notes.clone().unwrap_or_default()))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[post("/crm/v2/accounts/{id}/outreach-todo")]
pub async fn create_outreach_todo(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let acc_id = path.into_inner();
    let id = format!("TODO-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE todos CONTENT { id: $id, title: $t, priority: 'HIGH', owner: $own, done: false, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("t", format!("OEM Reorder Follow-up for Account {}", acc_id)))
        .bind(("own", auth.user.id.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "todoId": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSampleBody {
    pub account_id: String,
    pub kit_code: String,
    pub qty: i64,
}

#[post("/crm/v2/samples")]
pub async fn create_crm_sample(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateSampleBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = format!("SMP-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE crm_samples CONTENT { id: $id, account_id: $aid, kit_code: $kc, qty: $q, status: 'DISPATCHED', shipped_at: $now };")
        .bind(("id", id.clone()))
        .bind(("aid", body.account_id.clone()))
        .bind(("kc", body.kit_code.clone()))
        .bind(("q", body.qty.max(1)))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
pub struct PatchSampleBody {
    pub status: String,
}

#[patch("/crm/v2/samples/{id}")]
pub async fn patch_crm_sample(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchSampleBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE crm_samples SET status = $st WHERE id = $id;")
        .bind(("st", body.status.to_ascii_uppercase()))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateQuoteBody {
    pub account_id: String,
    pub kit_id: String,
    pub kit_code: Option<String>,
    pub qty: i64,
    pub unit_price_irr: i64,
}

#[post("/crm/v2/quotes")]
pub async fn create_crm_quote(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateQuoteBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let id = format!("QT-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let total = body.qty.max(1).saturating_mul(body.unit_price_irr.max(0));
    let _ = state
        .db
        .query("CREATE crm_quotes CONTENT { id: $id, account_id: $aid, kit_id: $kid, kit_code: $kc, qty: $q, unit_price_irr: $up, total_irr: $tot, status: 'SENT', created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("aid", body.account_id.clone()))
        .bind(("kid", body.kit_id.clone()))
        .bind(("kc", body.kit_code.clone().unwrap_or_else(|| body.kit_id.clone())))
        .bind(("q", body.qty.max(1)))
        .bind(("up", body.unit_price_irr))
        .bind(("tot", total))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id, "totalIrr": total }))
}

#[post("/crm/v2/quotes/{id}/convert-order")]
pub async fn convert_quote_to_order(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let qid = path.into_inner();
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM crm_quotes WHERE id = $id LIMIT 1;")
        .bind(("id", qid.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let Some(q) = rows.first() else {
        return HttpResponse::NotFound().finish();
    };
    let ord_id = format!("ORD-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let total = q.get("total_irr").and_then(Value::as_i64).unwrap_or(0);
    let prepay_pct = state.get_setting_f64("default_prepayment_pct", 50.0);
    let deposit_req = ((total as f64) * prepay_pct / 100.0).round() as i64;

    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE crm_quotes SET status = 'CONVERTED' WHERE id = $qid;
             CREATE production_orders CONTENT {
                 id: $oid, kit_id: $kid, kit_name: $kc, qty: $qty, unit_price_irr: $up,
                 total_irr: $tot, deposit_required_irr: $dep, deposit_verified: false, balance_verified: false,
                 client_user_id: $uid, client_name: $aid, status: 'AWAITING_DEPOSIT', sla_deadline: $now, created_at: $now
             };
             COMMIT TRANSACTION;",
        )
        .bind(("qid", qid))
        .bind(("oid", ord_id.clone()))
        .bind(("kid", q.get("kit_id").and_then(Value::as_str).unwrap_or("").to_string()))
        .bind(("kc", q.get("kit_code").and_then(Value::as_str).unwrap_or("").to_string()))
        .bind(("qty", q.get("qty").and_then(Value::as_i64).unwrap_or(1)))
        .bind(("up", q.get("unit_price_irr").and_then(Value::as_i64).unwrap_or(0)))
        .bind(("tot", total))
        .bind(("dep", deposit_req))
        .bind(("uid", auth.user.id.clone()))
        .bind(("aid", q.get("account_id").and_then(Value::as_str).unwrap_or("").to_string()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "orderId": ord_id }))
}

// --- Sales Orders, 2-Step SLA Verification & RMA ---

#[get("/orders")]
pub async fn list_orders(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let cache_key = if auth.has_permission("ops:inventory") {
        "orders:all".to_string()
    } else {
        format!("orders:user:{}", auth.user.id)
    };
    if let Some(hit) = state.try_serve_cached(&req, &cache_key) {
        return hit;
    }

    let res = if auth.has_permission("ops:inventory") {
        state
            .db
            .query("SELECT * FROM production_orders ORDER BY created_at DESC LIMIT 100;")
            .await
    } else {
        state
            .db
            .query("SELECT * FROM production_orders WHERE client_user_id = $uid ORDER BY created_at DESC LIMIT 100;")
            .bind(("uid", auth.user.id.clone()))
            .await
    };
    let Ok(mut res) = res else {
        return HttpResponse::InternalServerError().finish();
    };
    let orders: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        cache_key,
        &json!({ "orders": orders }),
        Duration::from_secs(12),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateOrderBody {
    pub kit_id: String,
    pub qty: i64,
    pub unit_price_irr: Option<i64>,
    pub client_name: Option<String>,
}

#[post("/orders")]
pub async fn create_order(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateOrderBody>,
) -> HttpResponse {
    if body.qty <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "تعداد سفارش باید مثبت باشد.",
            "errorEn": "Order quantity must be positive."
        }));
    }
    let unit_price = body.unit_price_irr.unwrap_or(78_000_000).max(0);
    let total = body.qty.saturating_mul(unit_price);
    let prepay_pct = state.get_setting_f64("default_prepayment_pct", 50.0);
    let deposit_req = ((total as f64) * prepay_pct / 100.0).round() as i64;
    let id = format!("ORD-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let client = body
        .client_name
        .clone()
        .unwrap_or_else(|| auth.user.full_name_fa.clone());

    let _ = state
        .db
        .query(
            "CREATE production_orders CONTENT {
                id: $id, kit_id: $kid, kit_name: $kid, qty: $qty, unit_price_irr: $up,
                total_irr: $tot, deposit_required_irr: $dep, deposit_verified: false, balance_verified: false,
                client_user_id: $uid, client_name: $cn, status: 'AWAITING_DEPOSIT',
                sla_deadline: $now, created_at: $now
            };",
        )
        .bind(("id", id.clone()))
        .bind(("kid", body.kit_id.clone()))
        .bind(("qty", body.qty))
        .bind(("up", unit_price))
        .bind(("tot", total))
        .bind(("dep", deposit_req))
        .bind(("uid", auth.user.id.clone()))
        .bind(("cn", client))
        .bind(("now", now))
        .await;

    state.bump_generation();
    state.emit_event("orders", &id, &auth.user.full_name_en, "Created production order");
    HttpResponse::Created().json(json!({
        "ok": true,
        "id": id,
        "totalIrr": total,
        "depositRequiredIrr": deposit_req,
    }))
}

#[patch("/sales/orders/{id}/verify-deposit")]
pub async fn verify_order_deposit(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE production_orders SET deposit_verified = true, status = 'IN_PRODUCTION' WHERE id = $id;")
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    state.emit_event("sales", &id, &auth.user.full_name_en, "Verified 50% deposit");
    HttpResponse::Ok().json(json!({ "ok": true, "id": id, "status": "IN_PRODUCTION" }))
}

#[patch("/sales/orders/{id}/verify-balance")]
pub async fn verify_order_balance(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE production_orders SET balance_verified = true, status = 'READY_TO_SHIP' WHERE id = $id;")
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    state.emit_event("sales", &id, &auth.user.full_name_en, "Verified final balance");
    HttpResponse::Ok().json(json!({ "ok": true, "id": id, "status": "READY_TO_SHIP" }))
}

#[post("/sales/sla-run")]
pub async fn sales_sla_run(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let prepay_days = state.get_setting_f64("prepayment_deadline_days", 5.0) as i64;
    let hold_days = state.get_setting_f64("delivery_grace_hold_days", 10.0) as i64;
    let report =
        crate::jobs::sla_worker::run_hourly_maintenance_cycle(&state, &auth.user.full_name_en)
            .await;
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            "اجرای بررسی خودکار SLA سفارش‌ها",
            "Executed automated Sales SLA sweep",
            "production_orders",
            "info",
            None,
        )
        .await;
    HttpResponse::Ok().json(json!({
        "ok": true,
        "prepaymentDeadlineDays": prepay_days,
        "deliveryGraceHoldDays": hold_days,
        "report": report,
        "sweptAt": Utc::now().to_rfc3339(),
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRmaBody {
    pub serial_no: Option<String>,
    pub kit_code: String,
    pub fault_desc: String,
    pub client_name: Option<String>,
    pub warranty: Option<bool>,
}

#[post("/sales/rma")]
pub async fn create_sales_rma(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateRmaBody>,
) -> HttpResponse {
    let id = format!("RMA-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE rma_repairs CONTENT { id: $id, serial_no: $sn, client_name: $cn, kit_code: $kc, fault_desc: $fd, status: 'RECEIVED', warranty: $w, created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("sn", body.serial_no.clone().unwrap_or_default()))
        .bind(("cn", body.client_name.clone().unwrap_or_else(|| auth.user.full_name_fa.clone())))
        .bind(("kc", body.kit_code.clone()))
        .bind(("fd", body.fault_desc.clone()))
        .bind(("w", body.warranty.unwrap_or(true)))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

// --- VIP OEM Portal & B2B Cart ---

#[get("/vip/portal")]
pub async fn vip_portal(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let key = format!("vip:portal:{}", auth.user.id);
    if let Some(hit) = state.try_serve_cached(&req, &key) {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM kits ORDER BY code ASC;
             SELECT * FROM production_orders WHERE client_user_id = $uid ORDER BY created_at DESC LIMIT 50;
             SELECT * FROM vip_cart WHERE user_id = $uid;",
        )
        .bind(("uid", auth.user.id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let kits: Vec<Value> = res.take(0).unwrap_or_default();
    let orders: Vec<Value> = res.take(1).unwrap_or_default();
    let cart: Vec<Value> = res.take(2).unwrap_or_default();

    state.store_and_serve_json(
        &req,
        key,
        &json!({
            "kits": kits,
            "orders": orders,
            "cart": cart,
            "prepaymentPct": state.get_setting_f64("default_prepayment_pct", 50.0),
        }),
        Duration::from_secs(12),
    )
}

#[post("/vip/orders")]
pub async fn vip_create_order(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateOrderBody>,
) -> HttpResponse {
    create_order(auth, state, body).await
}

#[post("/vip/orders/{id}/reorder")]
pub async fn vip_reorder(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    let prev_id = path.into_inner();
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM production_orders WHERE id = $id LIMIT 1;")
        .bind(("id", prev_id))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let Some(prev) = rows.first() else {
        return HttpResponse::NotFound().finish();
    };
    let new_id = format!("ORD-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let total = prev.get("total_irr").and_then(Value::as_i64).unwrap_or(0);
    let dep = prev.get("deposit_required_irr").and_then(Value::as_i64).unwrap_or(total / 2);

    let _ = state
        .db
        .query("CREATE production_orders CONTENT { id: $id, kit_id: $kid, kit_name: $kn, qty: $q, unit_price_irr: $up, total_irr: $tot, deposit_required_irr: $dep, deposit_verified: false, balance_verified: false, client_user_id: $uid, client_name: $cn, status: 'AWAITING_DEPOSIT', sla_deadline: $now, created_at: $now };")
        .bind(("id", new_id.clone()))
        .bind(("kid", prev.get("kit_id").and_then(Value::as_str).unwrap_or("").to_string()))
        .bind(("kn", prev.get("kit_name").and_then(Value::as_str).unwrap_or("").to_string()))
        .bind(("q", prev.get("qty").and_then(Value::as_i64).unwrap_or(1)))
        .bind(("up", prev.get("unit_price_irr").and_then(Value::as_i64).unwrap_or(0)))
        .bind(("tot", total))
        .bind(("dep", dep))
        .bind(("uid", auth.user.id.clone()))
        .bind(("cn", auth.user.full_name_fa.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": new_id }))
}

#[get("/vip/cart")]
pub async fn get_vip_cart(auth: AuthUser, state: web::Data<Arc<AppState>>) -> HttpResponse {
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM vip_cart WHERE user_id = $uid;")
        .bind(("uid", auth.user.id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let items: Vec<Value> = res.take(0).unwrap_or_default();
    HttpResponse::Ok().json(json!({ "items": items }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddCartBody {
    pub kit_id: String,
    pub kit_code: Option<String>,
    pub qty: i64,
    pub unit_price_irr: i64,
}

#[post("/vip/cart")]
pub async fn add_vip_cart(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<AddCartBody>,
) -> HttpResponse {
    let id = format!("CRT-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let _ = state
        .db
        .query("CREATE vip_cart CONTENT { id: $id, user_id: $uid, kit_id: $kid, kit_code: $kc, qty: $q, unit_price_irr: $up };")
        .bind(("id", id.clone()))
        .bind(("uid", auth.user.id.clone()))
        .bind(("kid", body.kit_id.clone()))
        .bind(("kc", body.kit_code.clone().unwrap_or_else(|| body.kit_id.clone())))
        .bind(("q", body.qty.max(1)))
        .bind(("up", body.unit_price_irr.max(0)))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[delete("/vip/cart/{id}")]
pub async fn remove_vip_cart(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    let id = path.into_inner();
    let _ = state
        .db
        .query("DELETE vip_cart WHERE id = $id AND user_id = $uid;")
        .bind(("id", id))
        .bind(("uid", auth.user.id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[post("/vip/cart/checkout")]
pub async fn checkout_vip_cart(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM vip_cart WHERE user_id = $uid;")
        .bind(("uid", auth.user.id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let items: Vec<Value> = res.take(0).unwrap_or_default();
    if items.is_empty() {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "سبد خرید خالی است.",
            "errorEn": "Cart is empty."
        }));
    }
    let now = Utc::now().to_rfc3339();
    let prepay_pct = state.get_setting_f64("default_prepayment_pct", 50.0);
    let mut created_ids = Vec::new();
    for item in items {
        let oid = format!("ORD-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
        let q = item.get("qty").and_then(Value::as_i64).unwrap_or(1);
        let up = item.get("unit_price_irr").and_then(Value::as_i64).unwrap_or(0);
        let tot = q.saturating_mul(up);
        let dep = ((tot as f64) * prepay_pct / 100.0).round() as i64;
        let _ = state
            .db
            .query("CREATE production_orders CONTENT { id: $id, kit_id: $kid, kit_name: $kc, qty: $q, unit_price_irr: $up, total_irr: $tot, deposit_required_irr: $dep, deposit_verified: false, balance_verified: false, client_user_id: $uid, client_name: $cn, status: 'AWAITING_DEPOSIT', sla_deadline: $now, created_at: $now };")
            .bind(("id", oid.clone()))
            .bind(("kid", item.get("kit_id").and_then(Value::as_str).unwrap_or("").to_string()))
            .bind(("kc", item.get("kit_code").and_then(Value::as_str).unwrap_or("").to_string()))
            .bind(("q", q))
            .bind(("up", up))
            .bind(("tot", tot))
            .bind(("dep", dep))
            .bind(("uid", auth.user.id.clone()))
            .bind(("cn", auth.user.full_name_fa.clone()))
            .bind(("now", now.clone()))
            .await;
        created_ids.push(oid);
    }
    let _ = state
        .db
        .query("DELETE vip_cart WHERE user_id = $uid;")
        .bind(("uid", auth.user.id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "orderIds": created_ids }))
}

// --- Public OEM Quote / Contact Inquiry ---

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicInquiryBody {
    pub company_name: String,
    pub contact_name: String,
    pub phone: String,
    pub email: Option<String>,
    pub message: String,
}

#[post("/inquiries")]
pub async fn create_public_inquiry(
    req: HttpRequest,
    state: web::Data<Arc<AppState>>,
    body: web::Json<PublicInquiryBody>,
) -> HttpResponse {
    let ip = req
        .connection_info()
        .realip_remote_addr()
        .unwrap_or("unknown")
        .to_string();
    let (allowed, retry) = state
        .rate_limiter
        .check(&format!("inquiry:{}", ip), 5, Duration::from_secs(600));
    if !allowed {
        return HttpResponse::TooManyRequests()
            .insert_header(("Retry-After", retry.to_string()))
            .json(json!({
                "errorFa": "تعداد درخواست‌ها بیش از حد مجاز است.",
                "errorEn": "Too many inquiries submitted. Please wait."
            }));
    }
    let id = format!("INQ-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             CREATE inquiries CONTENT { id: $id, company_name: $cn, contact_name: $ct, phone: $ph, email: $em, message: $msg, created_at: $now };
             CREATE crm_leads CONTENT { id: $lid, company_name: $cn, contact_name: $ct, phone: $ph, stage: 'NEW', estimated_value_irr: 0, kit_interest: 'PUBLIC_INQUIRY', updated_at: $now };
             COMMIT TRANSACTION;",
        )
        .bind(("id", id.clone()))
        .bind(("lid", format!("LEAD-{}", &id[4..])))
        .bind(("cn", body.company_name.clone()))
        .bind(("ct", body.contact_name.clone()))
        .bind(("ph", body.phone.clone()))
        .bind(("em", body.email.clone().unwrap_or_default()))
        .bind(("msg", body.message.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(list_crm_leads)
        .service(create_crm_lead)
        .service(patch_lead_stage)
        .service(add_lead_activity)
        .service(graduate_lead_to_account)
        .service(crm_v2_overview)
        .service(create_crm_account)
        .service(add_crm_contact)
        .service(add_crm_fleet)
        .service(create_outreach_todo)
        .service(create_crm_sample)
        .service(patch_crm_sample)
        .service(create_crm_quote)
        .service(convert_quote_to_order)
        .service(list_orders)
        .service(create_order)
        .service(verify_order_deposit)
        .service(verify_order_balance)
        .service(sales_sla_run)
        .service(create_sales_rma)
        .service(vip_portal)
        .service(vip_create_order)
        .service(vip_reorder)
        .service(get_vip_cart)
        .service(add_vip_cart)
        .service(remove_vip_cart)
        .service(checkout_vip_cart)
        .service(create_public_inquiry);
}
