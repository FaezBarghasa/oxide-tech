#[cfg(feature = "server")]
use super::{require_route_access, service_err};
use dioxus::prelude::*;
use serde::{Deserialize, Serialize};

// ---------- Phase 4: CRM v2, VIP OEM E-Shop, SLA Sweep & Headless CMS ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OemLeadDto {
    pub lead_id: String,
    pub company_name: String,
    pub contact_name: String,
    pub phone: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CmsEntryDto {
    pub slug: String,
    pub title_fa: String,
    pub title_en: String,
    pub datasheet_url: String,
}

#[server]
pub async fn list_oem_leads_action() -> Result<Vec<OemLeadDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Crm).await?;
        let rows = oxide_services::crm::list_oem_leads(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| OemLeadDto {
                lead_id: r.lead_id,
                company_name: r.company_name,
                contact_name: r.contact_name,
                phone: r.phone,
                status: r.status,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn graduate_lead_action(lead_id: String) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Crm).await?;
        let res = oxide_services::crm::graduate_lead_to_vip(&ctx, &user, &lead_id)
            .await
            .map_err(service_err)?;
        Ok(format!("{} -> {}", res.account_name, res.vip_user_id))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_cms_entries_action() -> Result<Vec<CmsEntryDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Admin).await?;
        let rows = oxide_services::cms::list_cms_entries(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|r| CmsEntryDto {
                slug: r.slug,
                title_fa: r.title_fa,
                title_en: r.title_en,
                datasheet_url: r.datasheet_url,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn run_sla_sweep_now_action() -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Admin).await?;
        let s = oxide_services::sla_worker::run_sla_sweep_now(&ctx)
            .await
            .map_err(service_err)?;
        Ok(format!(
            "step1_cancelled={}, paused={}, step2_to_credit={}",
            s.step1_cancelled.len(),
            s.step1_paused_for_slip.len(),
            s.step2_cancelled_to_credit.len()
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

// ---------- Phase 5: Executive BI & Backup Verification ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutiveBiDto {
    pub scrap_events: usize,
    pub total_scrap_qty: i64,
    pub rma_repairs_count: usize,
    pub rma_revenue_irr: i64,
    pub procurement_margin_irr: i64,
    pub historical_profit_irr: i64,
    pub crc_real_margin_irr: i64,
    pub trial_balance_ok: bool,
    pub strike_proposals_count: usize,
    pub crm_leads_new: usize,
    pub crm_leads_graduated: usize,
}

#[server]
pub async fn get_executive_bi_action() -> Result<ExecutiveBiDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Executive).await?;
        let bi = oxide_services::analytics::get_executive_bi_snapshot(&ctx)
            .await
            .map_err(service_err)?;
        Ok(ExecutiveBiDto {
            scrap_events: bi.scrap_events,
            total_scrap_qty: bi.total_scrap_qty,
            rma_repairs_count: bi.rma_repairs_count,
            rma_revenue_irr: bi.rma_revenue_irr,
            procurement_margin_irr: bi.procurement_margin_irr,
            historical_profit_irr: bi.historical_profit_irr,
            crc_real_margin_irr: bi.crc_real_margin_irr,
            trial_balance_ok: bi.trial_balance_ok,
            strike_proposals_count: bi.strike_proposals_count,
            crm_leads_new: bi.crm_leads_new,
            crm_leads_graduated: bi.crm_leads_graduated,
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

// ---------- Sprint B: System Settings Editor & Public OEM Lead Intake ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemSettingDto {
    pub key: String,
    pub value: String,
    pub value_type: String,
    pub category: String,
    pub label_fa: String,
    pub label_en: String,
}

#[server]
pub async fn list_system_settings_action() -> Result<Vec<SystemSettingDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Admin).await?;
        let rows = oxide_services::settings::list_settings(&ctx);
        Ok(rows
            .into_iter()
            .map(|r| SystemSettingDto {
                key: r.key,
                value: r.value,
                value_type: r.value_type,
                category: r.category,
                label_fa: r.label_fa,
                label_en: r.label_en,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn update_system_setting_action(
    key: String,
    value: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Admin).await?;
        let rec = oxide_services::settings::update_setting(&ctx, &user, &key, &value)
            .await
            .map_err(service_err)?;
        Ok(format!("{} = {}", rec.key, rec.value))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn submit_public_oem_lead_action(
    company_name: String,
    contact_name: String,
    phone: String,
    email: String,
    machine_fleet_note: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let ctx = crate::server_ctx::get_context()
            .await
            .map_err(ServerFnError::new)?;
        let lead = oxide_services::crm::submit_public_oem_lead(
            &ctx,
            oxide_services::crm::PublicLeadInput {
                company_name,
                contact_name,
                phone,
                email,
                machine_fleet_note,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(lead.lead_id)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

// ---------- Brutal-Review Fixes: Live Stopwatch Sync, Smart To-Dos & VIP Orders/Slip Pause ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TodoItemDto {
    pub id: String,
    pub title: String,
    pub source: String,
    pub priority: String,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VipOrderDto {
    pub order_id: String,
    pub client_name: String,
    pub kit_code: String,
    pub qty: i64,
    pub total_irr: i64,
    pub status: String,
    pub slip_pending_review: bool,
}

#[server]
pub async fn sync_stopwatch_batch_action(
    events: Vec<crate::browser_bridge::QueuedStopwatchEvent>,
) -> Result<usize, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let mapped = events
            .into_iter()
            .map(|e| oxide_services::timetracker::OfflineStopEvent {
                client_event_id: e.client_event_id,
                task_label: e.task_label,
                started_at: e.started_at,
                stopped_at: e.stopped_at,
                duration_secs: e.duration_secs,
            })
            .collect();
        oxide_services::timetracker::sync_offline_batch(&ctx, &user, mapped)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_todos_action() -> Result<Vec<TodoItemDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let rows = oxide_services::todos::list_for_user(&ctx, &user.id)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|t| TodoItemDto {
                id: t.id,
                title: t.title,
                source: t.source,
                priority: t.priority,
                done: t.done,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn create_todo_action(title: String, priority: String) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let t = oxide_services::todos::create_personal(&ctx, &user, &title, &priority)
            .await
            .map_err(service_err)?;
        Ok(t.id)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn toggle_todo_action(todo_id: String, done: bool) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let _ = oxide_services::todos::toggle_done(&ctx, &user, &todo_id, done)
            .await
            .map_err(service_err)?;
        Ok(())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn list_vip_orders_action() -> Result<Vec<VipOrderDto>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Crm).await?;
        let rows = oxide_services::sales::list_vip_orders(&ctx)
            .await
            .map_err(service_err)?;
        Ok(rows
            .into_iter()
            .map(|o| VipOrderDto {
                order_id: o.order_id,
                client_name: o.client_name,
                kit_code: o.kit_code,
                qty: o.qty,
                total_irr: o.total_irr,
                status: o.status,
                slip_pending_review: o.slip_pending_review,
            })
            .collect())
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn upload_bank_slip_action(
    order_id: String,
    slip_ref: String,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Crm).await?;
        oxide_services::sales::upload_bank_slip(&ctx, &user, &order_id, &slip_ref)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct MyVipPortalDto {
    pub store_credit_irr: i64,
    pub orders: Vec<VipOrderDto>,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct PlaceVipOrderLineRequest {
    pub kit_code: String,
    pub variant_label: String,
    pub qty: i64,
}

#[server]
pub async fn get_my_vip_portal_action() -> Result<MyVipPortalDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::VipPortal).await?;
        let client_name = user.full_name_en.trim().to_string();
        let (orders, credit) = if user.role == "vip_client" {
            let rows = oxide_services::sales::list_vip_orders_for_client(&ctx, &client_name)
                .await
                .map_err(service_err)?;
            let c = oxide_services::sales::get_vip_store_credit(&ctx, &client_name)
                .await
                .unwrap_or(0);
            (rows, c)
        } else {
            let rows = oxide_services::sales::list_vip_orders(&ctx)
                .await
                .map_err(service_err)?;
            (rows, 0)
        };
        Ok(MyVipPortalDto {
            store_credit_irr: credit,
            orders: orders
                .into_iter()
                .map(|o| VipOrderDto {
                    order_id: o.order_id,
                    client_name: o.client_name,
                    kit_code: o.kit_code,
                    qty: o.qty,
                    total_irr: o.total_irr,
                    status: o.status,
                    slip_pending_review: o.slip_pending_review,
                })
                .collect(),
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

/// Places orders from the VIP cart using authoritative server-side kit prices from SurrealDB.
#[server]
pub async fn place_my_vip_orders_action(
    lines: Vec<PlaceVipOrderLineRequest>,
) -> Result<Vec<String>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        if lines.is_empty() {
            return Err(super::http_err(400, "Cart is empty."));
        }
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::VipPortal).await?;
        let client_name = user.full_name_en.trim().to_string();
        let mut created = Vec::with_capacity(lines.len());
        for line in lines {
            if line.qty <= 0 {
                return Err(super::http_err(400, "Order quantity must be > 0."));
            }
            let mut res = ctx
                .db
                .inner
                .query(
                    "SELECT code, name_fa, name_en, category, sale_price_irr, stock_qty, spec_summary \
                     FROM kits WHERE code = $code LIMIT 1;",
                )
                .bind(("code", line.kit_code.trim().to_string()))
                .await
                .map_err(|e| super::http_err(500, e.to_string()))?;
            let rows: Vec<oxide_db::KitRow> = res.take(0).unwrap_or_default();
            let Some(kit) = rows.first() else {
                return Err(super::http_err(
                    404,
                    format!("Kit '{}' not found.", line.kit_code),
                ));
            };
            if kit.sale_price_irr <= 0 {
                return Err(super::http_err(
                    400,
                    format!("Kit '{}' has no published VIP price.", kit.code),
                ));
            }
            let order = oxide_services::sales::place_vip_order(
                &ctx,
                &user,
                oxide_services::sales::PlaceOrderInput {
                    client_name: client_name.clone(),
                    kit_code: kit.code.clone(),
                    variant_label: line.variant_label,
                    qty: line.qty,
                    unit_price_irr: kit.sale_price_irr,
                    created_at_override: None,
                },
            )
            .await
            .map_err(service_err)?;
            created.push(order.order_id);
        }
        Ok(created)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn upload_my_bank_slip_action(
    order_id: String,
    slip_ref: String,
) -> Result<(), ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::VipPortal).await?;
        oxide_services::sales::upload_bank_slip_for_client(&ctx, &user, &order_id, &slip_ref)
            .await
            .map_err(service_err)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn generate_my_invoice_pdf_action(order_id: String) -> Result<Vec<u8>, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::VipPortal).await?;
        let orders = if user.role == "vip_client" {
            oxide_services::sales::list_vip_orders_for_client(&ctx, user.full_name_en.trim())
                .await
                .map_err(service_err)?
        } else {
            oxide_services::sales::list_vip_orders(&ctx)
                .await
                .map_err(service_err)?
        };
        let Some(order) = orders.into_iter().find(|o| o.order_id == order_id.trim()) else {
            return Err(super::http_err(404, "Order not found."));
        };
        let unit = if order.qty > 0 {
            order.total_irr / order.qty
        } else {
            0
        };
        let branding = oxide_services::pdf_tools::PdfBranding::from_context(&ctx);
        let pdf = oxide_services::pdf_tools::generate_non_vat_invoice_pdf_with_branding(
            &oxide_services::pdf_tools::PdfInvoiceInput {
                invoice_id: format!("INV-{}", order.order_id),
                customer_name: order.client_name,
                issue_date: order.created_at.chars().take(10).collect(),
                lines: vec![oxide_services::pdf_tools::PdfInvoiceLine {
                    description: format!("{} ({})", order.kit_code, order.variant_label),
                    qty: order.qty,
                    unit_price_irr: unit,
                }],
            },
            &branding,
        );
        Ok(pdf)
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn record_triage_action(
    workorder_id: String,
    outcome: String,
    qty: i64,
    spare_part_code: Option<String>,
    spare_part_qty: Option<i64>,
    fault_note: Option<String>,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let res = oxide_services::mes::record_triage(
            &ctx,
            &user,
            oxide_services::mes::TriageInput {
                workorder_id,
                worker_id: user.id.clone(),
                outcome,
                qty,
                spare_part_code,
                spare_part_qty,
                fault_note,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "{} x {} -> {}",
            res.qty, res.outcome, res.destination
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn record_strike_action(
    worker_id: String,
    reason: String,
    fault_photo_url: Option<String>,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Workbench).await?;
        let res = oxide_services::mes::record_quality_strike(
            &ctx,
            &user,
            &worker_id,
            &reason,
            fault_photo_url.as_deref(),
        )
        .await
        .map_err(service_err)?;
        Ok(format!(
            "Strike #{} (pending={})",
            res.strike_number, res.penalty_pending
        ))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn post_simple_voucher_action(
    description: String,
    period_key: String,
    debit_account: String,
    credit_account: String,
    amount_irr: i64,
    party_name: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Accounting).await?;
        let party = if party_name.trim().is_empty() {
            None
        } else {
            Some(party_name.trim().to_string())
        };
        let je = oxide_services::accounting::post_journal_entry(
            &ctx,
            &user,
            oxide_services::accounting::JournalEntryInput {
                description,
                reference_id: "MANUAL-UI".into(),
                period_key,
                lines: vec![
                    oxide_services::accounting::JournalLineInput {
                        account_code: debit_account.clone(),
                        account_name: debit_account,
                        party_name: party.clone(),
                        debit_irr: amount_irr,
                        credit_irr: 0,
                    },
                    oxide_services::accounting::JournalLineInput {
                        account_code: credit_account.clone(),
                        account_name: credit_account,
                        party_name: party,
                        debit_irr: 0,
                        credit_irr: amount_irr,
                    },
                ],
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!("{} ({} IRR)", je.entry_id, je.total_debit_irr))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}
