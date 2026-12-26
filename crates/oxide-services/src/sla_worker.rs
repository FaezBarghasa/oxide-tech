use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use crate::sales::list_vip_orders;
use crate::settings::{get_setting, get_setting_i64};
use chrono::{DateTime, Datelike, Duration, NaiveDate, Utc, Weekday};
use oxide_core::jalali::{GregorianDate, gregorian_to_jalali};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::Arc;
use tracing::{info, warn};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SlaSweepSummary {
    pub step1_cancelled: Vec<String>,
    pub step1_paused_for_slip: Vec<String>,
    pub step2_cancelled_to_credit: Vec<String>,
}

/// Returns true if the given Gregorian date is Friday or an official Nowruz holiday
/// (Farvardin 1..=4, 12, or 13).
pub fn is_iranian_holiday(date: NaiveDate) -> bool {
    if date.weekday() == Weekday::Fri {
        return true;
    }
    let j = gregorian_to_jalali(GregorianDate {
        year: date.year(),
        month: date.month() as u8,
        day: date.day() as u8,
    });
    j.month == 1 && matches!(j.day, 1..=4 | 12 | 13)
}

fn parse_extra_holidays(ctx: &OxideContext) -> HashSet<NaiveDate> {
    get_setting(ctx, "iranian_holidays_extra")
        .unwrap_or_default()
        .split(',')
        .filter_map(|s| NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").ok())
        .collect()
}

/// Counts Iranian business days strictly after `start` up to and including `end`.
pub fn count_iranian_business_days(start: NaiveDate, end: NaiveDate) -> i64 {
    count_iranian_business_days_with_extras(start, end, &HashSet::new())
}

fn count_iranian_business_days_with_extras(
    start: NaiveDate,
    end: NaiveDate,
    extras: &HashSet<NaiveDate>,
) -> i64 {
    if end <= start {
        return 0;
    }
    let mut cur = start + Duration::days(1);
    let mut count = 0i64;
    while cur <= end {
        if !is_iranian_holiday(cur) && !extras.contains(&cur) {
            count += 1;
        }
        cur += Duration::days(1);
    }
    count
}

/// Executes one deterministic sweep of the Two-Step Payment SLA:
/// - **Step 1 (`AWAITING_PREPAYMENT`):** Unpaid after `prepayment_deadline_days` business days -> auto-cancel.
///   Respects Jalali/Nowruz holidays + `iranian_holidays_extra` and **pauses the clock** while `slip_pending_review == true`.
/// - **Step 2 (`AWAITING_BALANCE`):** Unpaid `delivery_grace_hold_days` past `delivery_due_at` -> atomically cancel
///   and move the paid deposit into `vip_store_credits`.
pub async fn run_sla_sweep(
    ctx: &OxideContext,
    now: DateTime<Utc>,
) -> ServiceResult<SlaSweepSummary> {
    let orders = list_vip_orders(ctx).await?;
    let mut summary = SlaSweepSummary::default();
    let today = now.date_naive();
    let now_rfc3339 = now.to_rfc3339();
    let prepay_days = get_setting_i64(ctx, "prepayment_deadline_days", 5).max(1);
    let hold_days = get_setting_i64(ctx, "delivery_grace_hold_days", 10).max(1);
    let extra_holidays = parse_extra_holidays(ctx);

    for order in orders {
        match order.status.as_str() {
            "AWAITING_PREPAYMENT" => {
                if order.slip_pending_review {
                    summary.step1_paused_for_slip.push(order.order_id);
                    continue;
                }
                let Ok(created) = DateTime::parse_from_rfc3339(&order.created_at) else {
                    continue;
                };
                let bdays = count_iranian_business_days_with_extras(
                    created.date_naive(),
                    today,
                    &extra_holidays,
                );
                if bdays >= prepay_days {
                    ctx.db
                        .inner
                        .query(
                            "UPDATE orders SET status = 'CANCELLED' \
                             WHERE order_id = $oid AND status = 'AWAITING_PREPAYMENT';",
                        )
                        .bind(("oid", order.order_id.clone()))
                        .await
                        .map_err(|e| ServiceError::Internal(e.to_string()))?
                        .check()
                        .map_err(|e| ServiceError::Internal(e.to_string()))?;
                    summary.step1_cancelled.push(order.order_id);
                }
            }
            "AWAITING_BALANCE" => {
                if order.delivery_due_at.is_empty() {
                    continue;
                }
                let Ok(due) = DateTime::parse_from_rfc3339(&order.delivery_due_at) else {
                    continue;
                };
                let elapsed = (today - due.date_naive()).num_days();
                if elapsed >= hold_days {
                    // Single atomic transaction: cancel order and roll paid deposit into VIP store credit.
                    let credit_stmt = if order.deposit_paid_irr > 0 {
                        "LET $existing = (SELECT VALUE id FROM vip_store_credits WHERE client_name = $client LIMIT 1); \
                         IF array::len($existing) > 0 { \
                             UPDATE vip_store_credits SET balance_irr = balance_irr + $dep, updated_at = $now WHERE client_name = $client; \
                         } ELSE { \
                             CREATE vip_store_credits CONTENT { client_name: $client, balance_irr: $dep, updated_at: $now }; \
                         };"
                    } else {
                        ""
                    };
                    let tx_sql = format!(
                        "BEGIN TRANSACTION; \
                         UPDATE orders SET status = 'CANCELLED' WHERE order_id = $oid AND status = 'AWAITING_BALANCE'; \
                         {credit_stmt} \
                         COMMIT TRANSACTION;"
                    );
                    ctx.db
                        .inner
                        .query(tx_sql)
                        .bind(("oid", order.order_id.clone()))
                        .bind(("client", order.client_name.trim().to_string()))
                        .bind(("dep", order.deposit_paid_irr))
                        .bind(("now", now_rfc3339.clone()))
                        .await
                        .map_err(|e| ServiceError::Internal(e.to_string()))?
                        .check()
                        .map_err(|e| ServiceError::Internal(e.to_string()))?;
                    summary.step2_cancelled_to_credit.push(order.order_id);
                }
            }
            _ => {}
        }
    }

    Ok(summary)
}

pub async fn run_sla_sweep_now(ctx: &OxideContext) -> ServiceResult<SlaSweepSummary> {
    run_sla_sweep(ctx, Utc::now()).await
}

/// Spawns the background SLA worker on a Tokio interval.
pub fn spawn_sla_worker(ctx: Arc<OxideContext>, interval_secs: u64) {
    tokio::spawn(async move {
        let mut ticker =
            tokio::time::interval(std::time::Duration::from_secs(interval_secs.max(60)));
        loop {
            ticker.tick().await;
            match run_sla_sweep(&ctx, Utc::now()).await {
                Ok(s) => {
                    if !s.step1_cancelled.is_empty() || !s.step2_cancelled_to_credit.is_empty() {
                        info!(
                            step1_cancelled = s.step1_cancelled.len(),
                            step2_to_credit = s.step2_cancelled_to_credit.len(),
                            "SLA worker sweep completed"
                        );
                    }
                }
                Err(e) => warn!("SLA worker sweep failed: {e}"),
            }
        }
    });
}
