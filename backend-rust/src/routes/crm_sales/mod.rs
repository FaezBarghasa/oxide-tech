pub mod crm_accounts;
pub mod sales_vip;

use actix_web::web;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(crm_accounts::list_crm_leads)
        .service(crm_accounts::create_crm_lead)
        .service(crm_accounts::patch_lead_stage)
        .service(crm_accounts::add_lead_activity)
        .service(crm_accounts::graduate_lead_to_account)
        .service(crm_accounts::crm_v2_overview)
        .service(crm_accounts::create_crm_account)
        .service(crm_accounts::add_crm_contact)
        .service(crm_accounts::add_crm_fleet)
        .service(crm_accounts::create_outreach_todo)
        .service(crm_accounts::create_crm_sample)
        .service(crm_accounts::patch_crm_sample)
        .service(crm_accounts::create_crm_quote)
        .service(crm_accounts::convert_quote_to_order)
        .service(sales_vip::list_orders)
        .service(sales_vip::create_order)
        .service(sales_vip::verify_order_deposit)
        .service(sales_vip::verify_order_balance)
        .service(sales_vip::sales_sla_run)
        .service(sales_vip::create_sales_rma)
        .service(sales_vip::vip_portal)
        .service(sales_vip::vip_create_order)
        .service(sales_vip::vip_reorder)
        .service(sales_vip::get_vip_cart)
        .service(sales_vip::add_vip_cart)
        .service(sales_vip::remove_vip_cart)
        .service(sales_vip::checkout_vip_cart)
        .service(sales_vip::create_public_inquiry);
}
