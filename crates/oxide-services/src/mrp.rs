use crate::error::{ServiceError, ServiceResult};
use crate::OxideContext;
use oxide_calculators::{
    compute_gross_component_qty, compute_net_shortage, compute_pack_aligned_order_qty,
    compute_runway_days, compute_station_load_pct, compute_weighted_daily_burn, get_runway_status,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MrpDemandLine {
    pub part_code: String,
    pub bom_qty_per_unit: u64,
    /// Clamped to 1%..=5% scrap inflation policy.
    pub scrap_pct: f64,
    pub daily_burn_30: f64,
    pub daily_burn_60: f64,
    pub daily_burn_90: f64,
    pub incoming_po_qty: u64,
    pub reserved_qty: u64,
    pub lead_time_days: i64,
    pub pack_size: u64,
    pub target_coverage_days: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StationCapacityInput {
    pub worker_name: String, // e.g. "Fatemeh", "Marjan", "Karen"
    pub stage: String,
    pub queued_units: u64,
    pub cycle_time_sec_per_unit: u64,
    pub available_shift_sec: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MrpInput {
    pub kit_code: String,
    /// Make-to-Order demand quantity.
    pub order_qty: u64,
    /// Target Sub-Assembly Make-to-Stock buffer (default: 100 boards).
    pub subassembly_target_buffer: Option<u64>,
    pub current_subassembly_qty: u64,
    pub lines: Vec<MrpDemandLine>,
    pub stations: Vec<StationCapacityInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MrpPartPlan {
    pub part_code: String,
    pub gross_qty: u64,
    pub on_hand_stores: u64,
    pub net_shortage: u64,
    pub weighted_daily_burn: f64,
    pub runway_days: i64,
    pub runway_status: String,
    pub recommended_pack_po_qty: u64,
    pub pack_size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MrpStationLoad {
    pub worker_name: String,
    pub stage: String,
    pub load_pct: u64,
    pub overloaded: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MrpPlan {
    pub kit_code: String,
    pub order_qty: u64,
    pub buffer_replenishment_qty: u64,
    pub total_build_qty: u64,
    pub parts: Vec<MrpPartPlan>,
    pub stations: Vec<MrpStationLoad>,
}

/// Hybrid MTS/MTO MRP calculation:
/// - Replenishes the Sub-Assembly buffer (default 100 boards) + MTO `order_qty`.
/// - Applies 1%..=5% scrap inflation via `oxide-calculators`.
/// - Computes net shortage, weighted daily burn, runway status, and 100–500 pack PO qty.
/// - Evaluates Fatemeh/Marjan/Karen workstation capacity load %.
pub async fn compute_mrp_plan(ctx: &OxideContext, input: MrpInput) -> ServiceResult<MrpPlan> {
    let kit_code = input.kit_code.trim();
    if kit_code.is_empty() {
        return Err(ServiceError::BadRequest("kit_code is required.".into()));
    }

    let target_buf = input.subassembly_target_buffer.unwrap_or(100);
    let buffer_replenishment_qty = target_buf.saturating_sub(input.current_subassembly_qty);
    let total_build_qty = input.order_qty.saturating_add(buffer_replenishment_qty);

    let mut parts = Vec::with_capacity(input.lines.len());
    for line in &input.lines {
        let mut stock_res = ctx
            .db
            .inner
            .query("SELECT VALUE stock_qty FROM stores_parts WHERE part_code = $code LIMIT 1;")
            .bind(("code", line.part_code.trim().to_string()))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        let stock_rows: Vec<i64> = stock_res
            .take(0)
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        let on_hand = stock_rows.into_iter().next().unwrap_or(0).max(0) as u64;

        let clamped_scrap = line.scrap_pct.clamp(1.0, 5.0);
        let gross_qty =
            compute_gross_component_qty(total_build_qty, line.bom_qty_per_unit, clamped_scrap);
        let net_shortage = compute_net_shortage(
            gross_qty,
            on_hand,
            line.incoming_po_qty,
            line.reserved_qty,
        );

        let weighted_daily_burn = compute_weighted_daily_burn(
            line.daily_burn_30,
            line.daily_burn_60,
            line.daily_burn_90,
        );
        let runway_days = compute_runway_days(
            on_hand.saturating_sub(line.reserved_qty) as f64,
            line.incoming_po_qty as f64,
            weighted_daily_burn,
            0.0,
        );
        let runway_status = get_runway_status(runway_days, line.lead_time_days).to_string();

        let pack_size = line.pack_size.clamp(100, 500);
        let recommended_pack_po_qty = if net_shortage > 0 {
            compute_pack_aligned_order_qty(
                weighted_daily_burn.max(1.0),
                line.target_coverage_days.max(1.0),
                on_hand as f64 - gross_qty as f64,
                pack_size,
            )
        } else {
            0
        };

        parts.push(MrpPartPlan {
            part_code: line.part_code.trim().to_string(),
            gross_qty,
            on_hand_stores: on_hand,
            net_shortage,
            weighted_daily_burn,
            runway_days,
            runway_status,
            recommended_pack_po_qty,
            pack_size,
        });
    }

    let stations = input
        .stations
        .iter()
        .map(|s| {
            let load_pct = compute_station_load_pct(
                s.queued_units,
                s.cycle_time_sec_per_unit,
                s.available_shift_sec,
            );
            MrpStationLoad {
                worker_name: s.worker_name.clone(),
                stage: s.stage.clone(),
                load_pct,
                overloaded: load_pct > 100,
            }
        })
        .collect();

    Ok(MrpPlan {
        kit_code: kit_code.to_string(),
        order_qty: input.order_qty,
        buffer_replenishment_qty,
        total_build_qty,
        parts,
        stations,
    })
}
