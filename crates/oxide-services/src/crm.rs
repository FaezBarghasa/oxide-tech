use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

/// The 7 flagship Iranian OEM factory profiles.
pub const OEM_PROFILES: [&str; 7] = [
    "Shakibaei",
    "Tashakor",
    "Monzavi",
    "Kermani",
    "Shimaz",
    "Hastaran",
    "Badraqnezhad",
];

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct OemLead {
    pub lead_id: String,
    pub company_name: String,
    pub contact_name: String,
    pub phone: String,
    pub email: String,
    pub machine_fleet_note: String,
    pub status: String, // "NEW" | "GRADUATED"
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicLeadInput {
    pub company_name: String,
    pub contact_name: String,
    pub phone: String,
    pub email: String,
    pub machine_fleet_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct EngineeringSample {
    pub sample_id: String,
    pub account_name: String,
    pub kit_code: String,
    pub qty: i64,
    pub status: String, // "DISPATCHED" | "EVALUATING" | "APPROVED" | "REJECTED"
    pub feedback: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraduateLeadResult {
    pub lead_id: String,
    pub account_name: String,
    pub vip_user_id: String,
    pub role: String,
}

/// Public wall "Call Us / Request OEM Quote" lead intake (zero public prices exposed).
pub async fn submit_public_oem_lead(
    ctx: &OxideContext,
    input: PublicLeadInput,
) -> ServiceResult<OemLead> {
    let company = input.company_name.trim();
    let contact = input.contact_name.trim();
    let phone = input.phone.trim();
    if company.is_empty() || contact.is_empty() || phone.is_empty() {
        return Err(ServiceError::BadRequest(
            "company_name, contact_name, and phone are required.".into(),
        ));
    }
    let lead_id = format!("LEAD-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE oem_leads CONTENT { \
                lead_id: $lid, company_name: $comp, contact_name: $cont, \
                phone: $phone, email: $email, machine_fleet_note: $fleet, \
                status: 'NEW', created_at: $now \
             };",
        )
        .bind(("lid", lead_id.clone()))
        .bind(("comp", company.to_string()))
        .bind(("cont", contact.to_string()))
        .bind(("phone", phone.to_string()))
        .bind(("email", input.email.trim().to_string()))
        .bind(("fleet", input.machine_fleet_note.trim().to_string()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(OemLead {
        lead_id,
        company_name: company.to_string(),
        contact_name: contact.to_string(),
        phone: phone.to_string(),
        email: input.email.trim().to_string(),
        machine_fleet_note: input.machine_fleet_note.trim().to_string(),
        status: "NEW".to_string(),
        created_at: now,
    })
}

pub async fn list_oem_leads(ctx: &OxideContext) -> ServiceResult<Vec<OemLead>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT lead_id, company_name, contact_name, phone, email, machine_fleet_note, status, created_at \
             FROM oem_leads ORDER BY created_at DESC LIMIT 100;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

/// 1-click "Graduate Lead to VIP Account": marks lead `GRADUATED`, creates `crm_accounts` record
/// and provisions a `vip_client` user row (optional SMS verification off by default).
pub async fn graduate_lead_to_vip(
    ctx: &OxideContext,
    actor: &UserRecord,
    lead_id: &str,
) -> ServiceResult<GraduateLeadResult> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT lead_id, company_name, contact_name, phone, email, machine_fleet_note, status, created_at \
             FROM oem_leads WHERE lead_id = $lid LIMIT 1;",
        )
        .bind(("lid", lead_id.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<OemLead> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let lead = rows
        .into_iter()
        .next()
        .ok_or_else(|| ServiceError::NotFound(format!("Lead '{lead_id}' not found.")))?;
    if lead.status == "GRADUATED" {
        return Err(ServiceError::Conflict("Lead is already graduated.".into()));
    }

    let now = Utc::now().to_rfc3339();
    let short_id = &Uuid::new_v4().simple().to_string()[..8];
    let vip_user_id = format!("USR-VIP-{short_id}");
    let username = format!("vip_{}", short_id.to_ascii_lowercase());
    let email = if lead.email.is_empty() {
        format!("{username}@oem.local")
    } else {
        lead.email.clone()
    };

    ctx.db
        .inner
        .query("UPDATE oem_leads SET status = 'GRADUATED' WHERE lead_id = $lid;")
        .bind(("lid", lead.lead_id.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.db
        .inner
        .query(
            "CREATE crm_accounts CONTENT { \
                id: $aid, company_name: $comp, primary_contact: $cont, \
                phone: $phone, machine_fleet: $fleet, tier: 'VIP', \
                health_score: 80, created_at: $now \
             };",
        )
        .bind(("aid", format!("CRM-{short_id}")))
        .bind(("comp", lead.company_name.clone()))
        .bind(("cont", lead.contact_name.clone()))
        .bind(("phone", lead.phone.clone()))
        .bind(("fleet", lead.machine_fleet_note.clone()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.db
        .inner
        .query(
            "CREATE users CONTENT { \
                id: $uid, username: $uname, full_name_fa: $comp, full_name_en: $comp, \
                email: $email, role: 'vip_client', department_fa: 'مشتری OEM', \
                department_en: 'VIP OEM Client', employee_code: $uid, \
                phone: $phone, phone_verified: false, status: 'active', created_at: $now \
             };",
        )
        .bind(("uid", vip_user_id.clone()))
        .bind(("uname", username))
        .bind(("comp", lead.company_name.clone()))
        .bind(("email", email))
        .bind(("phone", lead.phone.clone()))
        .bind(("now", now))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ارتقاء سرنخ به مشتری VIP",
        &format!(
            "Graduated lead {} ({}) to VIP {}",
            lead.lead_id, lead.company_name, vip_user_id
        ),
        &vip_user_id,
        "info",
    )
    .await;

    Ok(GraduateLeadResult {
        lead_id: lead.lead_id,
        account_name: lead.company_name,
        vip_user_id,
        role: "vip_client".to_string(),
    })
}

/// Pure OEM Health Score (0..=100) from order cadence, payment reliability, and sample approvals.
pub fn compute_oem_health_score(
    orders_last_90d: u32,
    on_time_payment_pct: u32,
    sample_approved: bool,
) -> u32 {
    let freq_pts = (orders_last_90d * 10).min(40);
    let pay_pts = (on_time_payment_pct.min(100) * 45) / 100;
    let sample_pts = if sample_approved { 15 } else { 0 };
    (freq_pts + pay_pts + sample_pts).min(100)
}

/// Volume-tiered quote price in exact integer Rials (5% off >= 10, 10% off >= 25, 15% off >= 50).
pub fn compute_volume_tier_price_irr(base_unit_irr: i64, qty: i64) -> i64 {
    let discount_bps: i64 = if qty >= 50 {
        1_500
    } else if qty >= 25 {
        1_000
    } else if qty >= 10 {
        500
    } else {
        0
    };
    let num = (base_unit_irr.max(0) as i128) * ((10_000 - discount_bps) as i128);
    ((num + 5_000) / 10_000).clamp(0, i64::MAX as i128) as i64
}

pub async fn create_engineering_sample(
    ctx: &OxideContext,
    actor: &UserRecord,
    account_name: &str,
    kit_code: &str,
    qty: i64,
    feedback: &str,
) -> ServiceResult<EngineeringSample> {
    let sample_id = format!("SMP-{}", &Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE engineering_samples CONTENT { \
                sample_id: $sid, account_name: $acc, kit_code: $kit, \
                qty: $qty, status: 'DISPATCHED', feedback: $fb, created_at: $now \
             };",
        )
        .bind(("sid", sample_id.clone()))
        .bind(("acc", account_name.trim().to_string()))
        .bind(("kit", kit_code.trim().to_string()))
        .bind(("qty", qty.max(1)))
        .bind(("fb", feedback.trim().to_string()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ارسال نمونه اولیه مهندسی",
        &format!(
            "Dispatched sample {} ({} x {}) to {}",
            sample_id, qty, kit_code, account_name
        ),
        &sample_id,
        "info",
    )
    .await;

    Ok(EngineeringSample {
        sample_id,
        account_name: account_name.trim().to_string(),
        kit_code: kit_code.trim().to_string(),
        qty: qty.max(1),
        status: "DISPATCHED".to_string(),
        feedback: feedback.trim().to_string(),
        created_at: now,
    })
}

pub async fn list_engineering_samples(ctx: &OxideContext) -> ServiceResult<Vec<EngineeringSample>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT sample_id, account_name, kit_code, qty, status, feedback, created_at \
             FROM engineering_samples ORDER BY created_at DESC LIMIT 100;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}
