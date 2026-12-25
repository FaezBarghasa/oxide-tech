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
    build_create_order(auth, state, body).await
}

async fn build_create_order(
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
    build_create_order(auth, state, body).await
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

