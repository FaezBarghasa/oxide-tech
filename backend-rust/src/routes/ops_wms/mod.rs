pub mod altium_rma;
pub mod wms_mrp;

use actix_web::web;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(altium_rma::list_kits)
        .service(altium_rma::ops_overview)
        .service(altium_rma::schedule_ops_order)
        .service(altium_rma::import_altium_bom)
        .service(altium_rma::record_ops_purchase)
        .service(altium_rma::complete_paid_rma)
        .service(altium_rma::patch_rma_status)
        .service(wms_mrp::list_wms_parts)
        .service(wms_mrp::wms_overview)
        .service(wms_mrp::wms_forecast)
        .service(wms_mrp::wms_transfer)
        .service(wms_mrp::wms_cycle_count)
        .service(wms_mrp::mrp_plan)
        .service(wms_mrp::mrp_simulate)
        .service(wms_mrp::predictions_overview);
}
