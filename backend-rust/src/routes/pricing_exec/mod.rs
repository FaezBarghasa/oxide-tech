mod exec_bi;
mod pricing;

use actix_web::web;
use exec_bi::*;
use pricing::*;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(pricing_overview)
        .service(patch_macro_index)
        .service(patch_part_reference)
        .service(pricing_purchase_evaluate)
        .service(executive_analytics)
        .service(executive_bi)
        .service(approve_proposal)
        .service(reject_proposal)
        .service(patch_kit_pricing)
        .service(telemetry_live)
        .service(telemetry_history)
        .service(iot_telemetry_get)
        .service(telemetry_ingest)
        .service(iot_telemetry_post)
        .service(telemetry_load_step)
        .service(telemetry_stream)
        .service(copilot_snapshot)
        .service(copilot_ask);
}

