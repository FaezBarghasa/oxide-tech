use actix_web::web;

/// Master Oxide-OS API route aggregator: registers all 100% feature-parity ERP modules
/// under `/api` with zero duplicate paths.
pub fn configure_all(cfg: &mut web::ServiceConfig) {
    cfg.configure(crate::routes::auth::configure)
        .configure(crate::routes::users::configure)
        .configure(crate::routes::settings::configure)
        .configure(crate::routes::ops_wms::configure)
        .configure(crate::routes::mes_workbench::configure)
        .configure(crate::routes::pricing_exec::configure)
        .configure(crate::routes::accounting::configure)
        .configure(crate::routes::crm_sales::configure)
        .configure(crate::routes::logistics_hr_cms::configure)
        .configure(crate::realtime::configure);
}
