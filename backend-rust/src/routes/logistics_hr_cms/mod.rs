pub mod cms_todos;
pub mod hr_calib_sop;
pub mod logistics_rfq;
pub mod telemetry_copilot;

use actix_web::web;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(logistics_rfq::list_shipments)
        .service(logistics_rfq::create_shipment)
        .service(logistics_rfq::patch_shipment)
        .service(logistics_rfq::list_rfqs)
        .service(logistics_rfq::create_rfq)
        .service(logistics_rfq::accept_rfq)
        .service(logistics_rfq::get_vendor_magic)
        .service(logistics_rfq::submit_vendor_magic)
        .service(logistics_rfq::list_projects)
        .service(logistics_rfq::create_project)
        .service(logistics_rfq::graduate_project)
        .service(logistics_rfq::patch_project_task)
        .service(hr_calib_sop::timetracker_overview)
        .service(hr_calib_sop::timetracker_start)
        .service(hr_calib_sop::timetracker_stop)
        .service(hr_calib_sop::attendance_overview)
        .service(hr_calib_sop::attendance_check_in)
        .service(hr_calib_sop::attendance_check_out)
        .service(hr_calib_sop::create_leave_request)
        .service(hr_calib_sop::patch_leave_request)
        .service(hr_calib_sop::list_calibrations)
        .service(hr_calib_sop::certify_calibration)
        .service(hr_calib_sop::sync_calibration_reminders)
        .service(cms_todos::list_todos)
        .service(cms_todos::create_todo)
        .service(cms_todos::patch_todo)
        .service(cms_todos::delete_todo)
        .service(cms_todos::list_comms_notifications)
        .service(cms_todos::send_comms_notification)
        .service(cms_todos::list_comms_threads)
        .service(cms_todos::create_comms_thread)
        .service(cms_todos::list_cms_public)
        .service(cms_todos::list_cms_entries)
        .service(cms_todos::create_cms_entry)
        .service(cms_todos::patch_cms_entry)
        .service(cms_todos::delete_cms_entry)
        .service(cms_todos::cms_sitemap)
        .service(cms_todos::list_audit_logs)
        .service(cms_todos::health)
        .service(cms_todos::scale_readiness)
        .service(telemetry_copilot::get_hardware_telemetry)
        .service(telemetry_copilot::ingest_hardware_telemetry)
        .service(telemetry_copilot::trigger_hardware_load_step)
        .service(telemetry_copilot::copilot_query);
}
