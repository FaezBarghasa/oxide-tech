#[cfg(feature = "server")]
use super::{require_route_access, service_err};
use dioxus::prelude::*;
use serde::{Deserialize, Serialize};

// ---------- Phase 2: WMS (7 Warehouses), Altium CSV BOM, Pack PO, Paid RMA ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WarehouseBalanceDto {
    pub warehouse: String,
    pub item_code: String,
    pub qty: i64,
    pub reserved_qty: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BomRevisionDto {
    pub bom_id: String,
    pub kit_code: String,
    pub revision: String,
    pub status: String,
    pub read_only: bool,
    pub firmware_notes: String,
    pub matched_count: i64,
    pub unmatched_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurchaseDraftDto {
    pub rfq_id: String,
    pub part_code: String,
    pub supplier: String,
    pub pack_size: i64,
    pub order_qty: i64,
    pub unit_price_irr: i64,
    pub freight_irr: i64,
    pub landed_unit_cost_irr: i64,
    pub total_landed_cost_irr: i64,
    pub substitutes: Vec<String>,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RmaRepairDto {
    pub rma_id: String,
    pub invoice_id: String,
    pub journal_entry_id: String,
    pub customer_name: String,
    pub device_model: String,
    pub fault_summary: String,
    pub parts_total_irr: i64,
    pub labor_total_irr: i64,
    pub total_irr: i64,
    pub vat_irr: i64,
    pub status: String,
    pub created_at: String,
}

#[server]
pub async fn list_warehouse_balances_action(
    warehouse_filter: Option<String>,
) -> Result<Vec<WarehouseBalanceDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let rows = oxide_services::wms::list_warehouse_balances(&ctx, warehouse_filter.as_deref())
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| WarehouseBalanceDto {
                warehouse: r.warehouse,
                item_code: r.item_code,
                qty: r.qty,
                reserved_qty: r.reserved_qty,
                updated_at: r.updated_at,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn transfer_stock_action(
    from_warehouse: String,
    to_warehouse: String,
    item_code: String,
    qty: i64,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let res = oxide_services::wms::transfer_stock(
            &ctx,
            &user,
            oxide_services::wms::TransferInput {
                from_warehouse,
                to_warehouse,
                item_code,
                qty,
                note: None,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{}: {} -> {} ({} left / {} new)",
            res.transfer_id,
            res.from_warehouse,
            res.to_warehouse,
            res.from_remaining,
            res.to_new_qty
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_bom_revisions_action(
    kit_code: Option<String>,
) -> Result<Vec<BomRevisionDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let rows = oxide_services::altium::list_bom_revisions(&ctx, kit_code.as_deref())
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| BomRevisionDto {
                bom_id: r.bom_id,
                kit_code: r.kit_code,
                revision: r.revision,
                status: r.status,
                read_only: r.read_only,
                firmware_notes: r.firmware_notes,
                matched_count: r.matched_count,
                unmatched_count: r.unmatched_count,
                created_at: r.created_at,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn import_altium_bom_action(
    kit_code: String,
    revision: String,
    firmware_notes: String,
    csv_content: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let res = oxide_services::altium::import_altium_bom(
            &ctx,
            &user,
            oxide_services::altium::AltiumImportInput {
                kit_code,
                revision,
                firmware_notes,
                csv_content,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{}: matched {}, unmatched {}, archived {}",
            res.bom_id,
            res.matched_parts,
            res.unmatched_parts,
            res.archived_bom_ids.len()
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_purchase_drafts_action() -> Result<Vec<PurchaseDraftDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let rows = oxide_services::wms::list_purchase_drafts(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| PurchaseDraftDto {
                rfq_id: r.rfq_id,
                part_code: r.part_code,
                supplier: r.supplier,
                pack_size: r.pack_size,
                order_qty: r.order_qty,
                unit_price_irr: r.unit_price_irr,
                freight_irr: r.freight_irr,
                landed_unit_cost_irr: r.landed_unit_cost_irr,
                total_landed_cost_irr: r.total_landed_cost_irr,
                substitutes: r.substitutes,
                status: r.status,
                created_at: r.created_at,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DraftPackPoRequest {
    pub part_code: String,
    pub supplier: String,
    pub daily_burn: f64,
    pub target_coverage_days: f64,
    pub net_stock: f64,
    pub pack_size: u64,
    pub unit_price_irr: i64,
    pub freight_irr: i64,
}

#[server]
pub async fn draft_pack_po_action(req: DraftPackPoRequest) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let res = oxide_services::wms::draft_pack_purchase_order(
            &ctx,
            &user,
            oxide_services::wms::PurchaseDraftInput {
                part_code: req.part_code,
                supplier: req.supplier,
                daily_burn: req.daily_burn,
                target_coverage_days: req.target_coverage_days,
                net_stock: req.net_stock,
                pack_size: req.pack_size,
                unit_price_irr: req.unit_price_irr,
                freight_irr: req.freight_irr,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{}: {} units @ {} IRR landed/unit",
            res.rfq_id, res.order_qty, res.landed_unit_cost_irr
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_rma_repairs_action() -> Result<Vec<RmaRepairDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let rows = oxide_services::rma::list_rma_repairs(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| RmaRepairDto {
                rma_id: r.rma_id,
                invoice_id: r.invoice_id,
                journal_entry_id: r.journal_entry_id,
                customer_name: r.customer_name,
                device_model: r.device_model,
                fault_summary: r.fault_summary,
                parts_total_irr: r.parts_total_irr,
                labor_total_irr: r.labor_total_irr,
                total_irr: r.total_irr,
                vat_irr: r.vat_irr,
                status: r.status,
                created_at: r.created_at,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreatePaidRmaRequest {
    pub customer_name: String,
    pub device_model: String,
    pub fault_summary: String,
    pub part_code: String,
    pub part_qty: i64,
    pub part_unit_price_irr: i64,
    pub labor_hours: i64,
    pub hourly_rate_irr: i64,
}

#[server]
pub async fn create_paid_rma_action(req: CreatePaidRmaRequest) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Ops).await?;
        let parts = if !req.part_code.trim().is_empty() && req.part_qty > 0 {
            vec![oxide_services::rma::RmaPartUsage {
                part_code: req.part_code,
                qty: req.part_qty,
                unit_price_irr: req.part_unit_price_irr,
            }]
        } else {
            vec![]
        };
        let res = oxide_services::rma::create_paid_rma_repair(
            &ctx,
            &user,
            oxide_services::rma::RmaRepairInput {
                customer_name: req.customer_name,
                device_model: req.device_model,
                fault_summary: req.fault_summary,
                parts,
                labor_hours: req.labor_hours,
                hourly_rate_irr: req.hourly_rate_irr,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{} | {} | {} IRR (Non-VAT)",
            res.rma_id, res.invoice_id, res.total_irr
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}
