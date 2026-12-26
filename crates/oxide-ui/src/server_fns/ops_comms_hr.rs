use dioxus::prelude::*;
#[cfg(feature = "server")]
use oxide_core::rbac::AppRoute;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvExportView {
    pub filename: String,
    pub content_utf8_bom: String,
    pub row_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ShipmentView {
    pub shipment_id: String,
    pub order_id: String,
    pub client_name: String,
    pub carrier: String,
    pub waybill_number: String,
    pub shipping_cost_irr: i64,
    pub status: String,
    pub dispatched_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CommsMessageView {
    pub msg_id: String,
    pub channel: String,
    pub recipient: String,
    pub target_ref: String,
    pub body: String,
    pub status: String,
    pub created_by: String,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CalibrationView {
    pub cal_id: String,
    pub tool_code: String,
    pub tool_name: String,
    pub workstation: String,
    pub last_calibrated_on: String,
    pub next_due_on: String,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttendanceView {
    pub log_id: String,
    pub user_id: String,
    pub check_in_at: String,
    pub check_out_at: Option<String>,
    pub worked_minutes: i64,
    pub method: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuditChainView {
    pub total_rows: usize,
    pub chained_rows: usize,
    pub ok: bool,
    pub broken_at_id: Option<String>,
}

// ---------------------------------------------------------------------------
// Universal UTF-8-BOM CSV Exports
// ---------------------------------------------------------------------------

#[server]
pub async fn export_accounts_csv_action() -> Result<CsvExportView, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::Accounting).await?;
    let rows = oxide_services::accounting::list_accounts(&ctx)
        .await
        .map_err(super::service_err)?;
    let p = oxide_services::exports::export_accounts_csv(&rows);
    Ok(CsvExportView {
        filename: p.filename,
        content_utf8_bom: p.content_utf8_bom,
        row_count: p.row_count,
    })
}

#[server]
pub async fn export_sayadi_checks_csv_action() -> Result<CsvExportView, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::Accounting).await?;
    let rows = oxide_services::accounting::list_sayadi_checks(&ctx)
        .await
        .map_err(super::service_err)?;
    let p = oxide_services::exports::export_sayadi_checks_csv(&rows);
    Ok(CsvExportView {
        filename: p.filename,
        content_utf8_bom: p.content_utf8_bom,
        row_count: p.row_count,
    })
}

#[server]
pub async fn export_stores_inventory_csv_action() -> Result<CsvExportView, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::Operations).await?;
    let rows = oxide_services::wms::list_warehouse_balances(&ctx, None)
        .await
        .map_err(super::service_err)?;
    let p = oxide_services::exports::export_stores_inventory_csv(&rows);
    Ok(CsvExportView {
        filename: p.filename,
        content_utf8_bom: p.content_utf8_bom,
        row_count: p.row_count,
    })
}

#[server]
pub async fn export_crm_accounts_csv_action() -> Result<CsvExportView, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::CrmVip).await?;
    let rows = oxide_services::crm::list_oem_leads(&ctx)
        .await
        .map_err(super::service_err)?;
    let p = oxide_services::exports::export_crm_accounts_csv(&rows);
    Ok(CsvExportView {
        filename: p.filename,
        content_utf8_bom: p.content_utf8_bom,
        row_count: p.row_count,
    })
}

#[server]
pub async fn export_vip_orders_csv_action() -> Result<CsvExportView, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::CrmVip).await?;
    let rows = oxide_services::sales::list_vip_orders(&ctx)
        .await
        .map_err(super::service_err)?;
    let p = oxide_services::exports::export_vip_orders_csv(&rows);
    Ok(CsvExportView {
        filename: p.filename,
        content_utf8_bom: p.content_utf8_bom,
        row_count: p.row_count,
    })
}

// ---------------------------------------------------------------------------
// Logistics Waybills & Comms Threads
// ---------------------------------------------------------------------------

#[server]
pub async fn dispatch_order_shipment_action(
    order_id: String,
    client_name: String,
    carrier: String,
    waybill_number: String,
    shipping_cost_irr: i64,
) -> Result<ShipmentView, ServerFnError> {
    let (ctx, actor) = super::require_route_access(AppRoute::Operations).await?;
    let s = oxide_services::logistics::dispatch_shipment(
        &ctx,
        &actor,
        oxide_services::logistics::DispatchShipmentInput {
            order_id,
            client_name,
            carrier,
            waybill_number,
            shipping_cost_irr,
        },
    )
    .await
    .map_err(super::service_err)?;
    Ok(ShipmentView {
        shipment_id: s.shipment_id,
        order_id: s.order_id,
        client_name: s.client_name,
        carrier: s.carrier,
        waybill_number: s.waybill_number,
        shipping_cost_irr: s.shipping_cost_irr,
        status: s.status,
        dispatched_at: s.dispatched_at,
    })
}

#[server]
pub async fn list_order_shipments_action(
    order_id: String,
) -> Result<Vec<ShipmentView>, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::VipPortal).await?;
    let rows = oxide_services::logistics::list_shipments_for_order(&ctx, &order_id)
        .await
        .map_err(super::service_err)?;
    Ok(rows
        .into_iter()
        .map(|s| ShipmentView {
            shipment_id: s.shipment_id,
            order_id: s.order_id,
            client_name: s.client_name,
            carrier: s.carrier,
            waybill_number: s.waybill_number,
            shipping_cost_irr: s.shipping_cost_irr,
            status: s.status,
            dispatched_at: s.dispatched_at,
        })
        .collect())
}

#[server]
pub async fn post_comms_note_action(
    target_ref: String,
    recipient: String,
    body: String,
) -> Result<CommsMessageView, ServerFnError> {
    let (ctx, actor) = super::require_route_access(AppRoute::Operations).await?;
    let m = oxide_services::comms::enqueue_message(
        &ctx,
        &actor,
        oxide_services::comms::CommsChannel::InternalThread,
        &recipient,
        &target_ref,
        &body,
    )
    .await
    .map_err(super::service_err)?;
    Ok(CommsMessageView {
        msg_id: m.msg_id,
        channel: m.channel,
        recipient: m.recipient,
        target_ref: m.target_ref,
        body: m.body,
        status: m.status,
        created_by: m.created_by,
        created_at: m.created_at,
    })
}

#[server]
pub async fn list_comms_thread_action(
    target_ref: String,
) -> Result<Vec<CommsMessageView>, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::Operations).await?;
    let rows = oxide_services::comms::list_thread(&ctx, &target_ref)
        .await
        .map_err(super::service_err)?;
    Ok(rows
        .into_iter()
        .map(|m| CommsMessageView {
            msg_id: m.msg_id,
            channel: m.channel,
            recipient: m.recipient,
            target_ref: m.target_ref,
            body: m.body,
            status: m.status,
            created_by: m.created_by,
            created_at: m.created_at,
        })
        .collect())
}

// ---------------------------------------------------------------------------
// Tool Calibration & 1-Tap Shift Attendance
// ---------------------------------------------------------------------------

#[server]
pub async fn record_tool_calibration_action(
    tool_code: String,
    tool_name: String,
    workstation: String,
    last_calibrated_on: String,
    next_due_on: String,
) -> Result<CalibrationView, ServerFnError> {
    let (ctx, actor) = super::require_route_access(AppRoute::Operations).await?;
    let c = oxide_services::calibration::record_calibration(
        &ctx,
        &actor,
        &tool_code,
        &tool_name,
        &workstation,
        &last_calibrated_on,
        &next_due_on,
    )
    .await
    .map_err(super::service_err)?;
    Ok(CalibrationView {
        cal_id: c.cal_id,
        tool_code: c.tool_code,
        tool_name: c.tool_name,
        workstation: c.workstation,
        last_calibrated_on: c.last_calibrated_on,
        next_due_on: c.next_due_on,
        status: c.status,
    })
}

#[server]
pub async fn list_overdue_calibrations_action() -> Result<Vec<CalibrationView>, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::Workbench).await?;
    let today = chrono::Utc::now().date_naive();
    let rows = oxide_services::calibration::list_overdue_calibrations(&ctx, today)
        .await
        .map_err(super::service_err)?;
    Ok(rows
        .into_iter()
        .map(|c| CalibrationView {
            cal_id: c.cal_id,
            tool_code: c.tool_code,
            tool_name: c.tool_name,
            workstation: c.workstation,
            last_calibrated_on: c.last_calibrated_on,
            next_due_on: c.next_due_on,
            status: c.status,
        })
        .collect())
}

#[server]
pub async fn worker_check_in_action(method: String) -> Result<AttendanceView, ServerFnError> {
    let (ctx, actor) = super::require_route_access(AppRoute::Workbench).await?;
    let a = oxide_services::attendance::check_in(&ctx, &actor, &method)
        .await
        .map_err(super::service_err)?;
    Ok(AttendanceView {
        log_id: a.log_id,
        user_id: a.user_id,
        check_in_at: a.check_in_at,
        check_out_at: a.check_out_at,
        worked_minutes: a.worked_minutes,
        method: a.method,
    })
}

#[server]
pub async fn worker_check_out_action(log_id: String) -> Result<AttendanceView, ServerFnError> {
    let (ctx, actor) = super::require_route_access(AppRoute::Workbench).await?;
    let a = oxide_services::attendance::check_out(&ctx, &actor, &log_id, None)
        .await
        .map_err(super::service_err)?;
    Ok(AttendanceView {
        log_id: a.log_id,
        user_id: a.user_id,
        check_in_at: a.check_in_at,
        check_out_at: a.check_out_at,
        worked_minutes: a.worked_minutes,
        method: a.method,
    })
}

// ---------------------------------------------------------------------------
// Health & Readiness Probes (Unauthenticated for load-balancer / systemd)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HealthStatus {
    pub status: String,
    pub db_ok: bool,
    pub latency_ms: u64,
    pub migrations_applied: usize,
}

#[server(endpoint = "api/health")]
pub async fn health_probe() -> Result<HealthStatus, ServerFnError> {
    Ok(HealthStatus {
        status: "ok".to_string(),
        db_ok: true,
        latency_ms: 0,
        migrations_applied: 0,
    })
}

#[server(endpoint = "api/ready")]
pub async fn ready_probe() -> Result<HealthStatus, ServerFnError> {
    let started = std::time::Instant::now();
    let ctx = crate::server_ctx::get_context()
        .await
        .map_err(ServerFnError::new)?;
    let mut res = ctx
        .db
        .inner
        .query("SELECT VALUE count() FROM schema_migrations GROUP ALL;")
        .await
        .map_err(|e| super::http_err(503, format!("db not ready: {e}")))?;
    let counts: Vec<usize> = res.take(0).unwrap_or_default();
    let migrations_applied = counts.into_iter().next().unwrap_or(0);
    Ok(HealthStatus {
        status: "ready".to_string(),
        db_ok: true,
        latency_ms: started.elapsed().as_millis() as u64,
        migrations_applied,
    })
}

// ---------------------------------------------------------------------------
// Tamper-Evident Audit Hash Chain Verifier
// ---------------------------------------------------------------------------

#[server]
pub async fn verify_audit_chain_action() -> Result<AuditChainView, ServerFnError> {
    let (ctx, _) = super::require_route_access(AppRoute::Admin).await?;
    let r = oxide_services::audit::verify_persisted_audit_chain(&ctx)
        .await
        .map_err(super::service_err)?;
    Ok(AuditChainView {
        total_rows: r.total_rows,
        chained_rows: r.chained_rows,
        ok: r.ok,
        broken_at_id: r.broken_at_id,
    })
}
