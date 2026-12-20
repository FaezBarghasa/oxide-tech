use crate::db::surreal::AppState;
use crate::kernel::event_bus::{publish_domain_event, DomainTopic};
use crate::math::oxide_math::{
    calculate_bom_cascade_delta, calculate_dynamic_suggested_price, evaluate_asymmetric_purchase,
    verify_double_entry_balanced, Rial,
};
use crate::routes::auth::AuthUser;
use actix_web::{get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use futures_util::stream;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

#[get("/pricing/overview")]
pub async fn pricing_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "pricing:overview") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM macro_indices ORDER BY code ASC;
             SELECT * FROM stores_parts ORDER BY part_code ASC;
             SELECT * FROM kits ORDER BY code ASC;
             SELECT * FROM procurement_margin_logs ORDER BY created_at DESC LIMIT 50;
             SELECT * FROM price_proposals ORDER BY created_at DESC LIMIT 30;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let indices: Vec<Value> = res.take(0).unwrap_or_default();
    let parts: Vec<Value> = res.take(1).unwrap_or_default();
    let kits: Vec<Value> = res.take(2).unwrap_or_default();
    let margin_logs: Vec<Value> = res.take(3).unwrap_or_default();
    let proposals: Vec<Value> = res.take(4).unwrap_or_default();

    let usd_base = indices
        .iter()
        .find(|i| i.get("code").and_then(Value::as_str) == Some("USD_FREE"))
        .and_then(|i| i.get("base_value").and_then(Value::as_f64))
        .unwrap_or(580_000.0);
    let usd_curr = indices
        .iter()
        .find(|i| i.get("code").and_then(Value::as_str) == Some("USD_FREE"))
        .and_then(|i| i.get("current_value").and_then(Value::as_f64))
        .unwrap_or(usd_base);
    let buffer_pct = state.get_setting_f64("default_inflation_buffer_pct", 15.0);

    let suggested_kits: Vec<Value> = kits
        .iter()
        .map(|k| {
            let base = k.get("base_cost_irr").and_then(Value::as_i64).unwrap_or(0);
            let margin = k.get("margin_pct").and_then(Value::as_f64).unwrap_or(38.0);
            let dyn_p = calculate_dynamic_suggested_price(base, usd_base, usd_curr, buffer_pct, margin);
            json!({
                "id": k.get("id"),
                "code": k.get("code"),
                "nameFa": k.get("name_fa"),
                "nameEn": k.get("name_en"),
                "baseCostIrr": base,
                "currentSalePriceIrr": k.get("sale_price_irr"),
                "dynamicSuggested": dyn_p
            })
        })
        .collect();

    state.store_and_serve_json(
        &req,
        "pricing:overview".into(),
        &json!({
            "indices": indices,
            "parts": parts,
            "kits": kits,
            "suggestedKits": suggested_kits,
            "marginLogs": margin_logs,
            "proposals": proposals,
            "inflationBufferPct": buffer_pct,
        }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchIndexBody {
    pub current_value: f64,
}

#[patch("/pricing/indices/{code}")]
pub async fn patch_macro_index(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchIndexBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    if !body.current_value.is_finite() || body.current_value <= 0.0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "مقدار شاخص باید عددی مثبت باشد.",
            "errorEn": "Index value must be a positive finite number."
        }));
    }
    let code = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE macro_indices SET current_value = $v, updated_at = $now WHERE code = $c;")
        .bind(("v", body.current_value))
        .bind(("now", now))
        .bind(("c", code.clone()))
        .await;

    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "code": code, "currentValue": body.current_value }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchPartRefBody {
    pub ref_unit_price_irr: i64,
}

#[patch("/pricing/parts/{partCode}/reference")]
pub async fn patch_part_reference(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchPartRefBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    if body.ref_unit_price_irr <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "قیمت مرجع باید مثبت باشد.",
            "errorEn": "Reference price must be positive."
        }));
    }
    let code = path.into_inner();
    let old_ref = state
        .db
        .query("SELECT ref_unit_price_irr FROM stores_parts WHERE part_code = $c LIMIT 1;")
        .bind(("c", code.clone()))
        .await
        .ok()
        .and_then(|mut r| r.take::<Vec<Value>>(0).ok())
        .and_then(|rows| rows.first().and_then(|r| r.get("ref_unit_price_irr")).and_then(Value::as_i64))
        .unwrap_or(0);

    let now = Utc::now().to_rfc3339();
    let res = state
        .db
        .query("UPDATE stores_parts SET ref_unit_price_irr = $p, updated_at = $now WHERE part_code = $c;")
        .bind(("p", body.ref_unit_price_irr))
        .bind(("now", now.clone()))
        .bind(("c", code.clone()))
        .await;
    if let Err(err) = res.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "بروزرسانی قیمت مرجع ناموفق بود.",
            "errorEn": format!("Failed to update reference price: {}", err)
        }));
    }

    // Reference-hike alert + Fateh To-Do whenever reference price increases
    if old_ref > 0 && body.ref_unit_price_irr > old_ref {
        let todo_id = format!("TD-REF-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
        let _ = state
            .db
            .query(
                "CREATE todos CONTENT {
                    id: $tid,
                    title_fa: $tfa,
                    title_en: $ten,
                    assignee_id: 'usr-admin-01',
                    priority: 'HIGH',
                    status: 'OPEN',
                    source_type: 'REF_PRICE_HIKE',
                    source_id: $code,
                    created_at: $now
                };",
            )
            .bind(("tid", todo_id))
            .bind(("tfa", format!("رشد قیمت مرجع {} از {} به {} ریال", code, old_ref, body.ref_unit_price_irr)))
            .bind(("ten", format!("Reference price hike on {}: {} -> {} IRR", code, old_ref, body.ref_unit_price_irr)))
            .bind(("code", code.clone()))
            .bind(("now", now))
            .await;
        publish_domain_event(
            &state,
            DomainTopic::PricingRefHike,
            &code,
            &auth.user.full_name_en,
            format!("Ref price hike {} ({} -> {} IRR)", code, old_ref, body.ref_unit_price_irr),
        );
    }

    state.bump_generation();
    HttpResponse::Ok().json(json!({
        "ok": true,
        "partCode": code,
        "oldRefIrr": old_ref,
        "newRefIrr": body.ref_unit_price_irr,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseEvaluateBody {
    pub part_code: String,
    pub qty: i64,
    pub buy_unit_irr: i64,
    pub apply_cascade_live: Option<bool>,
}

#[post("/pricing/purchase-evaluate")]
pub async fn pricing_purchase_evaluate(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<PurchaseEvaluateBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    if body.qty <= 0 || body.buy_unit_irr <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "تعداد و قیمت خرید واحد باید بزرگ‌تر از صفر باشد.",
            "errorEn": "Quantity and buy_unit_irr must be positive integers."
        }));
    }
    let Ok(mut res) = state
        .db
        .query("SELECT part_code, ref_unit_price_irr FROM stores_parts WHERE part_code = $code LIMIT 1;")
        .bind(("code", body.part_code.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let ref_unit = rows
        .first()
        .and_then(|r| r.get("ref_unit_price_irr"))
        .and_then(Value::as_i64)
        .unwrap_or(body.buy_unit_irr);

    let eval = evaluate_asymmetric_purchase(body.qty, ref_unit, body.buy_unit_irr);
    let now = Utc::now().to_rfc3339();
    let log_id = format!("PML-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);

    if eval.rule == "CHEAPER_BUY_MARGIN_CAPTURED" && eval.procurement_margin_irr > 0 {
        let margin_rial = Rial::new(eval.procurement_margin_irr);
        if let Err(err) = verify_double_entry_balanced(&[margin_rial], &[margin_rial]) {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "تراز سند سود خرید برقرار نیست.",
                "errorEn": err.to_string()
            }));
        }
        let je_id = format!("JE-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
        let tx = state
            .db
            .query(
                "BEGIN TRANSACTION;
                 CREATE procurement_margin_logs CONTENT {
                     id: $id, part_code: $code, qty: $qty, ref_unit_irr: $ref_u, buy_unit_irr: $buy_u,
                     margin_irr: $margin, rule: $rule, actor: $actor, created_at: $now
                 };
                 CREATE journal_entries CONTENT {
                     id: $je_id, voucher_type: 'PROCUREMENT_MARGIN', memo: $memo,
                     total_irr: $margin, actor: $actor, created_at: $now
                 };
                 CREATE journal_lines CONTENT { journal_id: $je_id, account_code: '1200', debit_irr: $margin, credit_irr: 0 };
                 CREATE journal_lines CONTENT { journal_id: $je_id, account_code: '4300', debit_irr: 0, credit_irr: $margin };
                 COMMIT TRANSACTION;",
            )
            .bind(("id", log_id))
            .bind(("je_id", je_id))
            .bind(("code", body.part_code.clone()))
            .bind(("qty", body.qty))
            .bind(("ref_u", ref_unit))
            .bind(("buy_u", body.buy_unit_irr))
            .bind(("margin", margin_rial.as_i64()))
            .bind(("rule", eval.rule.to_string()))
            .bind(("memo", format!("Rule #1 Procurement Margin Capture ({})", body.part_code)))
            .bind(("actor", auth.user.full_name_en.clone()))
            .bind(("now", now))
            .await;
        if let Err(err) = tx.and_then(|r| r.check()) {
            return HttpResponse::InternalServerError().json(json!({
                "errorFa": "ثبت اتمیک سود خرید (حساب ۴۳۰۰) ناموفق بود.",
                "errorEn": format!("Atomic procurement margin transaction rolled back: {}", err)
            }));
        }
    } else if eval.should_cascade_up && body.apply_cascade_live.unwrap_or(false) {
        let buffer = state.get_setting_f64("default_inflation_buffer_pct", 15.0);
        let default_margin = state.get_setting_f64("default_target_margin_pct", 35.0);
        let kits: Vec<Value> = state
            .db
            .query("SELECT id, code, name_fa, base_cost_irr, sale_price_irr, margin_pct FROM kits LIMIT 50;")
            .await
            .ok()
            .and_then(|mut r| r.take(0).ok())
            .unwrap_or_default();

        let primary_kit = kits.first();
        let kit_id = primary_kit
            .and_then(|k| k.get("id"))
            .and_then(Value::as_str)
            .unwrap_or("kit-default")
            .to_string();
        let kit_base = primary_kit
            .and_then(|k| k.get("base_cost_irr"))
            .and_then(Value::as_i64)
            .unwrap_or(ref_unit.saturating_mul(10))
            .max(1);
        let kit_sale = primary_kit
            .and_then(|k| k.get("sale_price_irr"))
            .and_then(Value::as_i64)
            .unwrap_or(kit_base);
        let kit_margin = primary_kit
            .and_then(|k| k.get("margin_pct"))
            .and_then(Value::as_f64)
            .unwrap_or(default_margin);

        let cascade = calculate_bom_cascade_delta(
            kit_base,
            1,
            ref_unit,
            eval.new_reference_price_irr,
            buffer,
            kit_margin,
        );
        let prop_id = format!("PROP-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
        let todo_id = format!("TD-CAS-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
        let tx = state
            .db
            .query(
                "BEGIN TRANSACTION;
                 UPDATE stores_parts SET ref_unit_price_irr = $new_ref, last_buy_unit_irr = $new_ref WHERE part_code = $code;
                 CREATE price_proposals CONTENT {
                     id: $pid, kit_id: $kid, kit_name: $code,
                     trigger_reason: 'Rule #3 Over-Reference Purchase Cascade',
                     old_price_irr: $old_p, proposed_price_irr: $prop_price, crc_buffer_pct: $buf,
                     status: 'PENDING', created_by: $actor, created_at: $now
                 };
                 CREATE todos CONTENT {
                     id: $tid,
                     title_fa: $tfa,
                     title_en: $ten,
                     assignee_id: 'usr-admin-01',
                     priority: 'URGENT',
                     status: 'OPEN',
                     source_type: 'BOM_CASCADE_PROPOSAL',
                     source_id: $pid,
                     created_at: $now
                 };
                 COMMIT TRANSACTION;",
            )
            .bind(("new_ref", eval.new_reference_price_irr))
            .bind(("code", body.part_code.clone()))
            .bind(("pid", prop_id.clone()))
            .bind(("kid", kit_id))
            .bind(("old_p", kit_sale))
            .bind(("prop_price", cascade.proposed_sale_price_irr))
            .bind(("buf", buffer))
            .bind(("actor", auth.user.full_name_en.clone()))
            .bind(("now", now))
            .bind(("tid", todo_id))
            .bind(("tfa", format!("تایید پیشنهاد رشد قیمت زنجیره‌ای {} ({} ریال)", body.part_code, cascade.proposed_sale_price_irr)))
            .bind(("ten", format!("Review BOM upward price cascade for {} ({} IRR)", body.part_code, cascade.proposed_sale_price_irr)))
            .await;

        if let Err(err) = tx.and_then(|r| r.check()) {
            return HttpResponse::InternalServerError().json(json!({
                "errorFa": "ثبت پیشنهاد تغییر قیمت زنجیره‌ای ناموفق بود.",
                "errorEn": format!("Atomic BOM cascade proposal failed: {}", err)
            }));
        }
        publish_domain_event(
            &state,
            DomainTopic::PricingBomCascade,
            &prop_id,
            &auth.user.full_name_en,
            format!("Rule #3 BOM cascade proposal {} for {}", prop_id, body.part_code),
        );
    }

    state.bump_generation();
    HttpResponse::Ok().json(json!({
        "evaluation": eval,
        "refUnitIrr": ref_unit,
    }))
}

