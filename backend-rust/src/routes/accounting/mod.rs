pub mod coa_journals;
pub mod treasury_crc;

use actix_web::web;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(coa_journals::list_accounts)
        .service(coa_journals::post_journal)
        .service(coa_journals::accounting_overview)
        .service(coa_journals::accounting_v2_overview)
        .service(coa_journals::record_worker_advance)
        .service(coa_journals::create_account)
        .service(coa_journals::patch_account)
        .service(coa_journals::create_wallet)
        .service(coa_journals::replenish_wallet)
        .service(treasury_crc::create_check)
        .service(treasury_crc::patch_check_status)
        .service(treasury_crc::crc_margin_analysis)
        .service(treasury_crc::lock_fiscal_period)
        .service(treasury_crc::unlock_fiscal_period)
        .service(treasury_crc::party_statement)
        .service(treasury_crc::pay_invoice);
}
