use oxide_calculators::{compute_runway_days, compute_weighted_daily_burn, get_runway_status};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StockPredictionInput {
    pub part_code: String,
    pub available_stock: f64,
    pub in_transit_po_qty: f64,
    pub daily_burn_30: f64,
    pub daily_burn_60: f64,
    pub daily_burn_90: f64,
    pub lead_time_days: i64,
    pub days_since_last_move: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StockPrediction {
    pub part_code: String,
    pub weighted_daily_burn: f64,
    pub runway_days: i64,
    pub runway_status: String, // "RED" | "AMBER" | "GREEN"
    pub is_dead_stock: bool,
}

/// Computes weighted daily burn, days-to-stockout countdown, runway status, and dead-stock alert
/// (items with zero movement for >= 90 days and burn <= 0.05/day).
pub fn predict_stock_runway(input: &StockPredictionInput) -> StockPrediction {
    let weighted_daily_burn = compute_weighted_daily_burn(
        input.daily_burn_30.max(0.0),
        input.daily_burn_60.max(0.0),
        input.daily_burn_90.max(0.0),
    );
    let runway_days = compute_runway_days(
        input.available_stock.max(0.0),
        input.in_transit_po_qty.max(0.0),
        weighted_daily_burn,
        0.0,
    );
    let runway_status = get_runway_status(runway_days, input.lead_time_days).to_string();
    let is_dead_stock = input.days_since_last_move >= 90
        && weighted_daily_burn <= 0.05
        && input.available_stock > 0.0;

    StockPrediction {
        part_code: input.part_code.trim().to_string(),
        weighted_daily_burn,
        runway_days,
        runway_status,
        is_dead_stock,
    }
}
