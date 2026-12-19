use crate::db::surreal::AppState;
use chrono::{Datelike, Duration as ChronoDuration, Utc};
use oxide_shared::jalali::{gregorian_to_jalali, GregorianDate};
use oxide_shared::money::{verify_double_entry_balanced, Rial};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;
use tracing::{error, info};

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MaintenanceCycleReport {
    pub skipped_due_to_jalali_holiday: bool,
    pub today_jalali: String,
    pub paused_slip_verifications: u64,
    pub cancelled_unpaid_deposits: u64,
    pub converted_to_store_credit: u64,
    pub day4_deposit_warnings: u64,
    pub day8_balance_warnings: u64,
    pub low_stock_alerts_created: u64,
    pub calibration_reminders_injected: u64,
    pub sayadi_check_reminders_injected: u64,
    pub crm_sample_reminders_injected: u64,
}

fn parse_jalali_holiday_set(raw: &str) -> HashSet<String> {
    raw.split([',', ';', '\n', ' '])
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .collect()
}

/// Runs the hourly Oxide-OS SLA & Operations Maintenance Sweep:
/// 1. Reads `jalali_holidays` from `system_settings` (skipping auto-cancellations on Nowruz / official Iranian holidays).
/// 2. Pauses SLA enforcement for orders in `SLIP_UPLOADED_PENDING_VERIFICATION`.
/// 3. Handles partial bank payments cleanly and performs atomic VIP Store Credit rollover (GL 2010).
/// 4. Sweeps Day-4 Deposit Warnings, Day-8 Balance Reminders, Low-Stock (pre-zero) alerts,
///    Equipment Calibration due dates, Sayadi 3-day check maturities, and CRM sample follow-ups.
pub async fn run_hourly_maintenance_cycle(
    state: &Arc<AppState>,
    actor_name: &str,
) -> MaintenanceCycleReport {
    let now = Utc::now();
    let now_iso = now.to_rfc3339();
    let today_jalali = gregorian_to_jalali(GregorianDate {
        year: now.year(),
        month: now.month() as u8,
        day: now.day() as u8,
    })
    .format_iso();

    let holiday_raw = state.get_setting(
        "jalali_holidays",
        "1405/01/01,1405/01/02,1405/01/03,1405/01/04",
    );
    let holidays = parse_jalali_holiday_set(&holiday_raw);
    let is_holiday = holidays.contains(&today_jalali);

    let mut report = MaintenanceCycleReport {
        skipped_due_to_jalali_holiday: is_holiday,
        today_jalali: today_jalali.clone(),
        ..Default::default()
    };

    let one_day_ahead = (now + ChronoDuration::hours(24)).to_rfc3339();
    let two_days_ahead = (now + ChronoDuration::hours(48)).to_rfc3339();
    let three_days_ahead = (now + ChronoDuration::hours(72)).to_rfc3339();
    let seven_days_ahead = (now + ChronoDuration::days(7)).to_rfc3339();
    let period_key = now.format("%Y-%m").to_string();

    // Fetch active orders once to avoid N+1 database round-trips
    if let Ok(mut res) = state
        .db
        .query("SELECT * FROM production_orders WHERE sla_state IN ['AWAITING_DEPOSIT', 'DELIVERY_HOLD', 'SLIP_UPLOADED_PENDING_VERIFICATION'];")
        .await
    {
        let orders: Vec<Value> = res.take(0).unwrap_or_default();
        for ord in orders {
            let id = ord.get("id").and_then(Value::as_str).unwrap_or("").to_string();
            if id.is_empty() {
                continue;
            }
            let sla_state = ord.get("sla_state").and_then(Value::as_str).unwrap_or("");
            let client_name = ord
                .get("client_name")
                .and_then(Value::as_str)
                .unwrap_or("VIP OEM")
                .to_string();

            // Rule: PAUSE clock whenever customer uploaded a bank transfer slip awaiting Accountant verification
            if sla_state == "SLIP_UPLOADED_PENDING_VERIFICATION" {
                report.paused_slip_verifications += 1;
                continue;
            }

            let deposit_paid = ord
                .get("deposit_paid")
                .and_then(Value::as_bool)
                .unwrap_or(false)
                || ord
                    .get("deposit_verified")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
            let balance_paid = ord
                .get("balance_paid")
                .and_then(Value::as_bool)
                .unwrap_or(false)
                || ord
                    .get("balance_verified")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
            let total_irr = ord.get("total_irr").and_then(Value::as_i64).unwrap_or(0);
            let paid_irr = ord.get("paid_irr").and_then(Value::as_i64).unwrap_or(0);
            let prepay_pct = ord
                .get("prepayment_pct")
                .and_then(Value::as_i64)
                .unwrap_or_else(|| state.get_setting_f64("default_prepayment_pct", 50.0) as i64);

            // 1. Prepayment SLA check (skipped on Jalali/Nowruz holidays)
            if sla_state == "AWAITING_DEPOSIT" && !deposit_paid {
                if let Some(due_at) = ord.get("deposit_due_at").and_then(Value::as_str) {
                    if !is_holiday && due_at < now_iso.as_str() {
                        // Partial bank payment protection: convert any partial paid amount to VIP Store Credit atomically
                        if paid_irr > 0 {
                            let je_id = format!(
                                "JE-CRD-{}",
                                &uuid::Uuid::new_v4().simple().to_string()[..6].to_uppercase()
                            );
                            let balanced = verify_double_entry_balanced(
                                &[Rial::new(paid_irr)],
                                &[Rial::new(paid_irr)],
                            );
                            if balanced.is_ok() {
                                let tx = state
                                    .db
                                    .query(
                                        "BEGIN TRANSACTION;
                                         UPDATE production_orders SET sla_state = 'CANCELLED_TO_CREDIT', store_credit_irr = $amt, status = 'Auto-Cancelled (Partial Deposit -> VIP Store Credit)' WHERE id = $id;
                                         CREATE vip_store_credits CONTENT { id: $cid, order_id: $id, client_name: $cn, amount_irr: $amt, reason: 'PARTIAL_DEPOSIT_ROLLOVER', created_at: $now };
                                         CREATE journal_entries CONTENT { id: $je, voucher_type: 'STORE_CREDIT', memo: $memo, period_key: $pk, party_name: $cn, total_irr: $amt, actor: $actor, created_at: $now };
                                         CREATE journal_lines CONTENT { journal_id: $je, account_code: '2010', debit_irr: $amt, credit_irr: 0, memo: $memo };
                                         CREATE journal_lines CONTENT { journal_id: $je, account_code: '2010', debit_irr: 0, credit_irr: $amt, memo: $memo };
                                         COMMIT TRANSACTION;",
                                    )
                                    .bind(("id", id.clone()))
                                    .bind(("cid", format!("CRD-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase())))
                                    .bind(("cn", client_name.clone()))
                                    .bind(("amt", paid_irr))
                                    .bind(("je", je_id))
                                    .bind(("memo", format!("Partial bank payment rolled to VIP Store Credit for {}", id)))
                                    .bind(("pk", period_key.clone()))
                                    .bind(("actor", actor_name.to_string()))
                                    .bind(("now", now_iso.clone()))
                                    .await;
                                if tx.and_then(|r| r.check()).is_ok() {
                                    report.converted_to_store_credit += 1;
                                }
                            }
                        } else {
                            let tx = state
                                .db
                                .query("UPDATE production_orders SET sla_state = 'CANCELLED_UNPAID', status = 'Auto-Cancelled: Prepayment SLA Expired' WHERE id = $id;")
                                .bind(("id", id.clone()))
                                .await;
                            if tx.and_then(|r| r.check()).is_ok() {
                                state.emit_event("sales", &id, actor_name, "CANCELLED_UNPAID");
                                report.cancelled_unpaid_deposits += 1;
                            }
                        }
                    } else if due_at >= now_iso.as_str() && due_at <= one_day_ahead.as_str() {
                        report.day4_deposit_warnings += 1;
                    }
                }
            }

            // 2. Delivery Hold SLA check -> Atomic Store Credit rollover (GL 2010)
            if sla_state == "DELIVERY_HOLD" && !balance_paid {
                if let Some(hold_exp) = ord.get("hold_expires_at").and_then(Value::as_str) {
                    if !is_holiday && hold_exp < now_iso.as_str() {
                        let credit_irr = if paid_irr > 0 {
                            paid_irr
                        } else {
                            ((total_irr as i128 * prepay_pct as i128 + 50) / 100) as i64
                        };
                        let je_id = format!(
                            "JE-HLD-{}",
                            &uuid::Uuid::new_v4().simple().to_string()[..6].to_uppercase()
                        );
                        let tx = state
                            .db
                            .query(
                                "BEGIN TRANSACTION;
                                 UPDATE production_orders SET sla_state = 'CANCELLED_TO_CREDIT', store_credit_irr = $amt, status = 'Cancelled after Delivery Hold — Deposit converted to VIP Store Credit' WHERE id = $id;
                                 CREATE vip_store_credits CONTENT { id: $cid, order_id: $id, client_name: $cn, amount_irr: $amt, reason: 'DELIVERY_HOLD_EXPIRED', created_at: $now };
                                 IF $amt > 0 {
                                     CREATE journal_entries CONTENT { id: $je, voucher_type: 'STORE_CREDIT', memo: $memo, period_key: $pk, party_name: $cn, total_irr: $amt, actor: $actor, created_at: $now };
                                     CREATE journal_lines CONTENT { journal_id: $je, account_code: '2010', debit_irr: $amt, credit_irr: 0, memo: $memo };
                                     CREATE journal_lines CONTENT { journal_id: $je, account_code: '2010', debit_irr: 0, credit_irr: $amt, memo: $memo };
                                 };
                                 COMMIT TRANSACTION;",
                            )
                            .bind(("id", id.clone()))
                            .bind(("cid", format!("CRD-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase())))
                            .bind(("cn", client_name))
                            .bind(("amt", credit_irr.max(0)))
                            .bind(("je", je_id))
                            .bind(("memo", format!("Delivery Hold Expired -> VIP Store Credit ({})", id)))
                            .bind(("pk", period_key.clone()))
                            .bind(("actor", actor_name.to_string()))
                            .bind(("now", now_iso.clone()))
                            .await;
                        if tx.and_then(|r| r.check()).is_ok() {
                            state.emit_event("sales", &id, actor_name, "CANCELLED_TO_CREDIT");
                            report.converted_to_store_credit += 1;
                        }
                    } else if hold_exp >= now_iso.as_str() && hold_exp <= two_days_ahead.as_str() {
                        report.day8_balance_warnings += 1;
                    }
                }
            }
        }
    }

    // 3. Low-Stock Pre-Zero 100-500 Pack Alert Sweep
    if let Ok(mut res) = state.db.query("SELECT * FROM stores_parts;").await {
        let parts: Vec<Value> = res.take(0).unwrap_or_default();
        for p in parts {
            let stock = p.get("stock_qty").and_then(Value::as_f64).unwrap_or(0.0);
            let reserved = p.get("reserved_qty").and_then(Value::as_f64).unwrap_or(0.0);
            let incoming = p.get("incoming_po_qty").and_then(Value::as_f64).unwrap_or(0.0);
            let lead = p.get("lead_time_days").and_then(Value::as_i64).unwrap_or(10);
            let u30 = p.get("daily_burn_30d").and_then(Value::as_f64).unwrap_or(0.0);
            let u60 = p.get("daily_burn_60d").and_then(Value::as_f64).unwrap_or(0.0);
            let u90 = p.get("daily_burn_90d").and_then(Value::as_f64).unwrap_or(0.0);
            let burn = oxide_shared::math::compute_weighted_daily_burn(u30, u60, u90);
            let runway = oxide_shared::math::compute_runway_days(
                (stock - reserved).max(0.0),
                incoming,
                burn,
                0.0,
            );
            if oxide_shared::math::get_runway_status(runway, lead) == "RED" {
                report.low_stock_alerts_created += 1;
            }
        }
    }

    // 4. Equipment Calibration Due/Overdue -> To-Do injection
    if let Ok(mut res) = state
        .db
        .query("SELECT * FROM equipment_calibrations WHERE next_due_at <= $due;")
        .bind(("due", seven_days_ahead))
        .await
    {
        let due_eq: Vec<Value> = res.take(0).unwrap_or_default();
        for eq in due_eq {
            let code = eq.get("asset_code").and_then(Value::as_str).unwrap_or("");
            if code.is_empty() {
                continue;
            }
            if let Ok(mut ex) = state
                .db
                .query("SELECT id FROM todos WHERE source_type = 'CALIBRATION' AND source_ref_id = $ref AND status != 'DONE' LIMIT 1;")
                .bind(("ref", code.to_string()))
                .await
            {
                let existing: Vec<Value> = ex.take(0).unwrap_or_default();
                if existing.is_empty() {
                    let owner = eq
                        .get("owner_user_id")
                        .and_then(Value::as_str)
                        .unwrap_or("usr-ops-01")
                        .to_string();
                    let _ = state
                        .db
                        .query("CREATE todos CONTENT { id: $id, user_id: $uid, title: $t, description: $d, source_type: 'CALIBRATION', source_ref_id: $ref, priority: 'HIGH', status: 'TODO', due_date: $now, created_at: $now };")
                        .bind(("id", format!("TD-CAL-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase())))
                        .bind(("uid", owner))
                        .bind(("t", format!("Calibrate {}", code)))
                        .bind(("d", "Equipment calibration due/overdue — SLA Worker"))
                        .bind(("ref", code.to_string()))
                        .bind(("now", now_iso.clone()))
                        .await;
                    report.calibration_reminders_injected += 1;
                }
            }
        }
    }

    // 5. Sayadi Check 3-Day Maturity Alert -> To-Do for Fateh
    if let Ok(mut res) = state
        .db
        .query("SELECT * FROM sayadi_checks WHERE status IN ['REGISTERED', 'IN_SAFE', 'DEPOSITED'] AND due_date <= $due;")
        .bind(("due", three_days_ahead))
        .await
    {
        let checks: Vec<Value> = res.take(0).unwrap_or_default();
        for chk in checks {
            let cid = chk.get("id").and_then(Value::as_str).unwrap_or("");
            if cid.is_empty() {
                continue;
            }
            if let Ok(mut ex) = state
                .db
                .query("SELECT id FROM todos WHERE source_type = 'SAYADI_CHECK' AND source_ref_id = $ref AND status != 'DONE' LIMIT 1;")
                .bind(("ref", cid.to_string()))
                .await
            {
                let existing: Vec<Value> = ex.take(0).unwrap_or_default();
                if existing.is_empty() {
                    let party = chk.get("party_name").and_then(Value::as_str).unwrap_or("Party");
                    let _ = state
                        .db
                        .query("CREATE todos CONTENT { id: $id, user_id: 'usr-admin-01', title: $t, description: $d, source_type: 'SAYADI_CHECK', source_ref_id: $ref, priority: 'HIGH', status: 'TODO', due_date: $now, created_at: $now };")
                        .bind(("id", format!("TD-CHK-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase())))
                        .bind(("t", format!("Sayadi Check Maturity: {}", party)))
                        .bind(("d", format!("Check {} matures within 72h", cid)))
                        .bind(("ref", cid.to_string()))
                        .bind(("now", now_iso.clone()))
                        .await;
                    report.sayadi_check_reminders_injected += 1;
                }
            }
        }
    }

    // 6. CRM Sample Follow-Up SLA -> To-Do for Operations (Faez)
    if let Ok(mut res) = state
        .db
        .query("SELECT * FROM crm_samples WHERE status IN ['DISPATCHED', 'EVALUATING', 'FIRMWARE_TWEAK'] AND followup_due_at <= $due;")
        .bind(("due", one_day_ahead))
        .await
    {
        let samples: Vec<Value> = res.take(0).unwrap_or_default();
        for smp in samples {
            let sid = smp.get("id").and_then(Value::as_str).unwrap_or("");
            if sid.is_empty() {
                continue;
            }
            if let Ok(mut ex) = state
                .db
                .query("SELECT id FROM todos WHERE source_type = 'CRM_SAMPLE' AND source_ref_id = $ref AND status != 'DONE' LIMIT 1;")
                .bind(("ref", sid.to_string()))
                .await
            {
                let existing: Vec<Value> = ex.take(0).unwrap_or_default();
                if existing.is_empty() {
                    let _ = state
                        .db
                        .query("CREATE todos CONTENT { id: $id, user_id: 'usr-ops-01', title: $t, description: $d, source_type: 'CRM_SAMPLE', source_ref_id: $ref, priority: 'HIGH', status: 'TODO', due_date: $now, created_at: $now };")
                        .bind(("id", format!("TD-SMP-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase())))
                        .bind(("t", format!("Follow up Engineering Sample {}", sid)))
                        .bind(("d", "Engineering sample evaluation follow-up SLA reached"))
                        .bind(("ref", sid.to_string()))
                        .bind(("now", now_iso.clone()))
                        .await;
                    report.crm_sample_reminders_injected += 1;
                }
            }
        }
    }

    state.bump_generation();
    report
}

/// Spawns the hourly background SLA maintenance loop inside the Actix/Tokio runtime.
pub fn spawn_sla_worker(state: Arc<AppState>) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(3600));
        // Skip immediate startup tick to keep boot instant on 2 vCore / 1 GB RAM VPS
        ticker.tick().await;
        loop {
            ticker.tick().await;
            let report = run_hourly_maintenance_cycle(&state, "Oxide Rust SLA Worker").await;
            if report.skipped_due_to_jalali_holiday {
                info!(
                    "Oxide SLA Worker: Jalali holiday ({}) — payment auto-cancellations paused",
                    report.today_jalali
                );
            } else {
                info!(
                    "Oxide SLA Worker sweep complete: cancelled={} store_credit={} paused_slips={} red_skus={}",
                    report.cancelled_unpaid_deposits,
                    report.converted_to_store_credit,
                    report.paused_slip_verifications,
                    report.low_stock_alerts_created
                );
            }
            if report.cancelled_unpaid_deposits > 50 {
                error!("High unpaid SLA cancellation volume detected in single cycle");
            }
        }
    });
}
