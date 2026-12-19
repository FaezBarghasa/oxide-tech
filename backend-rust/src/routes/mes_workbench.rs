use crate::db::surreal::AppState;
use crate::math::oxide_math::compute_strike_penalty_irr;
use crate::routes::auth::AuthUser;
use actix_web::{get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

#[get("/mes/overview")]
pub async fn mes_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "mes:overview") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM mes_lots ORDER BY created_at DESC LIMIT 100;
             SELECT * FROM mes_routing_steps ORDER BY sequence ASC;
             SELECT * FROM mes_andon_alerts ORDER BY created_at DESC LIMIT 50;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let lots: Vec<Value> = res.take(0).unwrap_or_default();
    let routing_steps: Vec<Value> = res.take(1).unwrap_or_default();
    let andon_alerts: Vec<Value> = res.take(2).unwrap_or_default();

    state.store_and_serve_json(
        &req,
        "mes:overview".into(),
        &json!({
            "lots": lots,
            "routingSteps": routing_steps,
            "andonAlerts": andon_alerts,
        }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateMesLotBody {
    pub order_id: Option<String>,
    pub kit_id: String,
    pub kit_code: Option<String>,
    pub qty: i64,
}

#[post("/mes/lots")]
pub async fn create_mes_lot(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateMesLotBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if body.qty <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "تعداد بچ تولید باید مثبت باشد.",
            "errorEn": "Lot quantity must be positive."
        }));
    }
    let lot_id = format!("LOT-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let stages = ["KITTING", "SMT_REFLOW", "THT_WAVE", "ICT_TEST_JIG", "BURN_IN_QA"];
    let steps: Vec<Value> = stages
        .iter()
        .enumerate()
        .map(|(i, st)| {
            json!({
                "id": format!("STP-{}-{}", &lot_id[4..8], i + 1),
                "lot_id": lot_id,
                "sequence": (i + 1) as i64,
                "stage": st,
                "status": if i == 0 { "IN_PROGRESS" } else { "PENDING" },
                "operator": auth.user.full_name_en,
                "updated_at": now
            })
        })
        .collect();

    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             CREATE mes_lots CONTENT {
                 id: $lid, order_id: $oid, kit_id: $kid, kit_code: $kcode, qty: $qty,
                 current_stage: 'KITTING', bom_verified: false, status: 'ACTIVE', created_at: $now
             };
             FOR $step IN $steps {
                 CREATE mes_routing_steps CONTENT $step;
             };
             COMMIT TRANSACTION;",
        )
        .bind(("lid", lot_id.clone()))
        .bind(("oid", body.order_id.clone().unwrap_or_default()))
        .bind(("kid", body.kit_id.clone()))
        .bind(("kcode", body.kit_code.clone().unwrap_or_else(|| body.kit_id.clone())))
        .bind(("qty", body.qty))
        .bind(("now", now))
        .bind(("steps", steps))
        .await;

    state.bump_generation();
    state.emit_event("mes", &lot_id, &auth.user.full_name_en, "Created MES production lot");
    HttpResponse::Created().json(json!({ "ok": true, "id": lot_id }))
}

#[post("/mes/lots/{id}/bom-check")]
pub async fn mes_lot_bom_check(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let lot_id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE mes_lots SET bom_verified = true WHERE id = $id;")
        .bind(("id", lot_id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "lotId": lot_id, "bomVerified": true }))
}

#[patch("/mes/routing/{stepId}/advance")]
pub async fn mes_advance_routing_step(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let step_id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let Ok(mut res) = state
        .db
        .query("SELECT id, lot_id, sequence, stage, status FROM mes_routing_steps WHERE id = $sid LIMIT 1;")
        .bind(("sid", step_id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let Some(step) = rows.first() else {
        return HttpResponse::NotFound().json(json!({
            "errorFa": "مرحله تولید یافت نشد.",
            "errorEn": "Routing step not found."
        }));
    };
    let lot_id = step.get("lot_id").and_then(Value::as_str).unwrap_or("").to_string();
    let seq = step.get("sequence").and_then(Value::as_i64).unwrap_or(1);

    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE mes_routing_steps SET status = 'DONE', operator = $op, updated_at = $now WHERE id = $sid;
             UPDATE mes_routing_steps SET status = 'IN_PROGRESS', updated_at = $now WHERE lot_id = $lid AND sequence = $next_seq;
             COMMIT TRANSACTION;",
        )
        .bind(("sid", step_id.clone()))
        .bind(("lid", lot_id.clone()))
        .bind(("next_seq", seq + 1))
        .bind(("op", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;

    if seq >= 5 {
        let _ = state
            .db
            .query("UPDATE mes_lots SET status = 'COMPLETED', current_stage = 'COMPLETED' WHERE id = $lid;")
            .bind(("lid", lot_id.clone()))
            .await;
    } else {
        let next_stage = match seq + 1 {
            2 => "SMT_REFLOW",
            3 => "THT_WAVE",
            4 => "ICT_TEST_JIG",
            _ => "BURN_IN_QA",
        };
        let _ = state
            .db
            .query("UPDATE mes_lots SET current_stage = $st WHERE id = $lid;")
            .bind(("st", next_stage.to_string()))
            .bind(("lid", lot_id.clone()))
            .await;
    }

    state.bump_generation();
    state.emit_event("mes", &lot_id, &auth.user.full_name_en, "Advanced MES routing stage");
    HttpResponse::Ok().json(json!({ "ok": true, "stepId": step_id, "lotId": lot_id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AndonBody {
    pub station: String,
    pub severity: Option<String>,
    pub message_fa: String,
    pub message_en: Option<String>,
}

#[post("/mes/andon")]
pub async fn raise_andon_alert(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<AndonBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let id = format!("ANDON-{}", &uuid::Uuid::new_v4().simple().to_string()[..6].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query(
            "CREATE mes_andon_alerts CONTENT {
                id: $id, station: $st, severity: $sev, message_fa: $mfa, message_en: $men,
                status: 'OPEN', raised_by: $actor, created_at: $now, resolved_at: NONE
            };",
        )
        .bind(("id", id.clone()))
        .bind(("st", body.station.clone()))
        .bind(("sev", body.severity.clone().unwrap_or_else(|| "CRITICAL".into())))
        .bind(("mfa", body.message_fa.clone()))
        .bind(("men", body.message_en.clone().unwrap_or_else(|| body.message_fa.clone())))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;

    state.bump_generation();
    state.emit_event("andon", &id, &auth.user.full_name_en, &body.station);
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[patch("/mes/andon/{id}/resolve")]
pub async fn resolve_andon_alert(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE mes_andon_alerts SET status = 'RESOLVED', resolved_at = $now WHERE id = $id;")
        .bind(("now", now))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[get("/workbench/data")]
pub async fn workbench_data(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "workbench:data") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM workorders ORDER BY updated_at DESC LIMIT 100;
             SELECT * FROM worker_metrics;
             SELECT * FROM sops ORDER BY code ASC;
             SELECT * FROM test_jig_runs ORDER BY created_at DESC LIMIT 30;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let workorders: Vec<Value> = res.take(0).unwrap_or_default();
    let workers: Vec<Value> = res.take(1).unwrap_or_default();
    let sops: Vec<Value> = res.take(2).unwrap_or_default();
    let test_jig_runs: Vec<Value> = res.take(3).unwrap_or_default();

    state.store_and_serve_json(
        &req,
        "workbench:data".into(),
        &json!({
            "workorders": workorders,
            "workers": workers,
            "sops": sops,
            "testJigRuns": test_jig_runs,
        }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerSyncBody {
    pub workorder_id: String,
    pub elapsed_sec: i64,
}

#[post("/workshop/timers/sync")]
pub async fn workshop_timers_sync(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<TimerSyncBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE workorders SET elapsed_sec = $sec, updated_at = $now WHERE id = $id;")
        .bind(("sec", body.elapsed_sec.max(0)))
        .bind(("now", now))
        .bind(("id", body.workorder_id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvanceWorkorderBody {
    pub qty_done: Option<i64>,
    pub status: Option<String>,
}

#[patch("/workorders/{id}/advance")]
pub async fn advance_workorder(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<AdvanceWorkorderBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query(
            "UPDATE workorders SET
                qty_done = IF $qd != NONE THEN $qd ELSE qty_done + 1 END,
                status = IF $st != NONE THEN $st ELSE status END,
                updated_at = $now
             WHERE id = $id;",
        )
        .bind(("qd", body.qty_done))
        .bind(("st", body.status.clone()))
        .bind(("now", now))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TriageBody {
    pub worker_id: String,
    pub defect_reason: String,
    pub serial_no: Option<String>,
    pub photo_url: Option<String>,
    pub lot_id: Option<String>,
}

/// Logs a post-test fault with optional photo/note into `quality_strike_proposals` (`PENDING_OPS_APPROVAL`).
/// CRITICAL POLICY: Technician triage NEVER increments worker strike count or deducts pay directly;
/// Operations leadership (Faez / Monib) must explicitly review and approve before any strike is recorded.
#[post("/workbench/triage")]
pub async fn workbench_triage(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<TriageBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    if body.worker_id.trim().is_empty() || body.defect_reason.trim().is_empty() {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "شناسه تکنسین و شرح ایراد الزامی است.",
            "errorEn": "Worker ID and defect reason are required."
        }));
    }
    let proposal_id = format!(
        "QSP-{}",
        &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase()
    );
    let todo_id = format!(
        "TD-QSP-{}",
        &uuid::Uuid::new_v4().simple().to_string()[..6].to_uppercase()
    );
    let now = Utc::now().to_rfc3339();

    let tx = state
        .db
        .query(
            "BEGIN TRANSACTION;
             CREATE quality_strike_proposals CONTENT {
                 id: $pid, worker_id: $wid, defect_reason: $reason,
                 serial_no: $sn, lot_id: $lot, photo_url: $photo,
                 reported_by: $reporter, status: 'PENDING_OPS_APPROVAL',
                 approved_by: NONE, penalty_irr: 0, created_at: $now
             };
             CREATE todos CONTENT {
                 id: $tid, user_id: 'usr-ops-01',
                 title: $todo_title,
                 description: $todo_desc,
                 source_type: 'QUALITY_TRIAGE', source_ref_id: $pid,
                 priority: 'HIGH', status: 'TODO', due_date: $now, created_at: $now
             };
             COMMIT TRANSACTION;",
        )
        .bind(("pid", proposal_id.clone()))
        .bind(("wid", body.worker_id.trim().to_string()))
        .bind(("reason", body.defect_reason.trim().to_string()))
        .bind(("sn", body.serial_no.clone()))
        .bind(("lot", body.lot_id.clone()))
        .bind(("photo", body.photo_url.clone()))
        .bind(("reporter", auth.user.full_name_en.clone()))
        .bind(("tid", todo_id))
        .bind((
            "todo_title",
            format!("Review QA Fault Proposal {} ({})", proposal_id, body.worker_id.trim()),
        ))
        .bind((
            "todo_desc",
            format!(
                "Reported by {}: {} — Requires Faez/Monib approval before updating strikes.",
                auth.user.full_name_en,
                body.defect_reason.trim()
            ),
        ))
        .bind(("now", now))
        .await;

    if let Err(err) = tx.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "ثبت گزارش کنترل کیفیت با خطا مواجه شد.",
            "errorEn": format!("Failed to store quality triage proposal: {}", err)
        }));
    }

    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            &format!("ثبت گزارش خطای کیفیت {} (در انتظار تایید عملیات)", proposal_id),
            &format!(
                "Logged QA triage proposal {} pending Ops approval ({})",
                proposal_id,
                body.defect_reason.trim()
            ),
            &body.worker_id,
            "info",
            body.serial_no.clone(),
        )
        .await;

    HttpResponse::Created().json(json!({
        "ok": true,
        "proposalId": proposal_id,
        "workerId": body.worker_id,
        "status": "PENDING_OPS_APPROVAL",
        "strikeIncremented": false,
        "penaltyIrr": 0,
    }))
}

#[get("/workbench/triage/pending")]
pub async fn list_pending_triage(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM quality_strike_proposals ORDER BY created_at DESC LIMIT 100;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let proposals: Vec<Value> = res.take(0).unwrap_or_default();
    HttpResponse::Ok().json(json!({ "proposals": proposals }))
}

/// Operations leadership (Faez / Monib) explicit approval gate for incrementing worker strike count.
/// Reads `strike_penalty_rate_irr` from `system_settings` (defaults strictly to 0 IRR until labor-law verified).
#[post("/workbench/triage/{id}/approve")]
pub async fn approve_workbench_triage(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let proposal_id = path.into_inner();
    let Ok(mut pres) = state
        .db
        .query("SELECT * FROM quality_strike_proposals WHERE id = $pid LIMIT 1;")
        .bind(("pid", proposal_id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let proposals: Vec<Value> = pres.take(0).unwrap_or_default();
    let Some(prop) = proposals.first() else {
        return HttpResponse::NotFound().json(json!({
            "errorFa": "گزارش خطای کیفیت یافت نشد.",
            "errorEn": "Quality triage proposal not found."
        }));
    };
    if prop.get("status").and_then(Value::as_str) != Some("PENDING_OPS_APPROVAL") {
        return HttpResponse::Conflict().json(json!({
            "errorFa": "این گزارش قبلاً بررسی و نهایی شده است.",
            "errorEn": "This quality proposal has already been reviewed."
        }));
    }
    let worker_id = prop
        .get("worker_id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let defect_reason = prop
        .get("defect_reason")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();

    let Ok(mut res) = state
        .db
        .query("SELECT worker_id, strikes, penalties_irr FROM worker_metrics WHERE worker_id = $wid LIMIT 1;")
        .bind(("wid", worker_id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let current_strikes = rows
        .first()
        .and_then(|r| r.get("strikes"))
        .and_then(Value::as_u64)
        .unwrap_or(0) as u32;
    let next_strike = current_strikes + 1;
    // Labor-law safe default: 0 IRR unless explicitly set in Admin `system_settings`
    let penalty_rate = state
        .get_setting_f64("strike_penalty_rate_irr", 0.0)
        .max(0.0) as i64;
    let penalty_irr = compute_strike_penalty_irr(next_strike, penalty_rate);
    let now = Utc::now().to_rfc3339();

    let tx = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE quality_strike_proposals SET status = 'APPROVED', approved_by = $actor, approved_at = $now, strike_number = $st, penalty_irr = $pen WHERE id = $pid;
             UPDATE worker_metrics SET strikes = $st, penalties_irr += $pen WHERE worker_id = $wid;
             UPDATE todos SET status = 'DONE' WHERE source_type = 'QUALITY_TRIAGE' AND source_ref_id = $pid;
             COMMIT TRANSACTION;",
        )
        .bind(("pid", proposal_id.clone()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .bind(("st", next_strike as i64))
        .bind(("pen", penalty_irr))
        .bind(("wid", worker_id.clone()))
        .await;

    if let Err(err) = tx.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "تایید اتمیک اخطار کیفیت با خطا مواجه شد.",
            "errorEn": format!("Failed to approve strike proposal: {}", err)
        }));
    }

    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            &format!(
                "تایید اخطار کیفیت #{} برای {} (جریمه {} ریال)",
                next_strike, worker_id, penalty_irr
            ),
            &format!(
                "Approved quality strike #{} for {} — penalty {} IRR ({})",
                next_strike, worker_id, penalty_irr, defect_reason
            ),
            &worker_id,
            if penalty_irr > 0 { "warning" } else { "info" },
            Some(proposal_id.clone()),
        )
        .await;

    HttpResponse::Ok().json(json!({
        "ok": true,
        "proposalId": proposal_id,
        "workerId": worker_id,
        "strikeNumber": next_strike,
        "penaltyIrr": penalty_irr,
        "status": "APPROVED",
    }))
}

#[post("/workbench/triage/{id}/reject")]
pub async fn reject_workbench_triage(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let proposal_id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let tx = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE quality_strike_proposals SET status = 'REJECTED', approved_by = $actor, approved_at = $now WHERE id = $pid AND status = 'PENDING_OPS_APPROVAL';
             UPDATE todos SET status = 'DONE' WHERE source_type = 'QUALITY_TRIAGE' AND source_ref_id = $pid;
             COMMIT TRANSACTION;",
        )
        .bind(("pid", proposal_id.clone()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;
    if let Err(err) = tx.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "رد گزارش خطای کیفیت با خطا مواجه شد.",
            "errorEn": format!("Failed to reject strike proposal: {}", err)
        }));
    }
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "proposalId": proposal_id, "status": "REJECTED" }))
}

#[get("/workbench/test-jig")]
pub async fn list_test_jig_runs(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "workbench:test-jig") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM test_jig_runs ORDER BY created_at DESC LIMIT 60;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let runs: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "workbench:test-jig".into(),
        &json!({ "runs": runs }),
        Duration::from_secs(10),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTestJigBody {
    pub serial_no: String,
    pub kit_code: String,
    pub voltage_v: f64,
    pub current_a: f64,
    pub isolation_mohm: Option<f64>,
    pub passed: bool,
    pub notes: Option<String>,
}

#[post("/workbench/test-jig")]
pub async fn create_test_jig_run(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateTestJigBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let id = format!("JIG-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query(
            "CREATE test_jig_runs CONTENT {
                id: $id, serial_no: $sn, kit_code: $kc, voltage_v: $v, current_a: $a,
                isolation_mohm: $iso, passed: $pass, notes: $notes, operator: $op, created_at: $now
            };",
        )
        .bind(("id", id.clone()))
        .bind(("sn", body.serial_no.clone()))
        .bind(("kc", body.kit_code.clone()))
        .bind(("v", body.voltage_v))
        .bind(("a", body.current_a))
        .bind(("iso", body.isolation_mohm.unwrap_or(500.0)))
        .bind(("pass", body.passed))
        .bind(("notes", body.notes.clone().unwrap_or_default()))
        .bind(("op", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;

    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[get("/sops")]
pub async fn list_sops(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "sops:list") {
        return hit;
    }
    let Ok(mut res) = state.db.query("SELECT * FROM sops ORDER BY code ASC;").await else {
        return HttpResponse::InternalServerError().finish();
    };
    let sops: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "sops:list".into(),
        &json!({ "sops": sops }),
        Duration::from_secs(20),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSopBody {
    pub code: String,
    pub title_fa: String,
    pub title_en: String,
    pub category: String,
    pub revision: Option<String>,
    pub steps: String,
}

#[post("/sops")]
pub async fn create_sop(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateSopBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let id = format!("SOP-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query(
            "CREATE sops CONTENT {
                id: $id, code: $code, title_fa: $tfa, title_en: $ten, category: $cat,
                revision: $rev, steps: $steps, updated_at: $now
            };",
        )
        .bind(("id", id.clone()))
        .bind(("code", body.code.clone()))
        .bind(("tfa", body.title_fa.clone()))
        .bind(("ten", body.title_en.clone()))
        .bind(("cat", body.category.clone()))
        .bind(("rev", body.revision.clone().unwrap_or_else(|| "v1.0".into())))
        .bind(("steps", body.steps.clone()))
        .bind(("now", now))
        .await;

    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(mes_overview)
        .service(create_mes_lot)
        .service(mes_lot_bom_check)
        .service(mes_advance_routing_step)
        .service(raise_andon_alert)
        .service(resolve_andon_alert)
        .service(workbench_data)
        .service(workshop_timers_sync)
        .service(advance_workorder)
        .service(workbench_triage)
        .service(list_pending_triage)
        .service(approve_workbench_triage)
        .service(reject_workbench_triage)
        .service(list_test_jig_runs)
        .service(create_test_jig_run)
        .service(list_sops)
        .service(create_sop);
}
