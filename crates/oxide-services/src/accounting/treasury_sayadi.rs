use super::{
    AccountNode, BankWallet, JournalEntryInput, RegisterSayadiInput, SayadiCheck, jline,
    post_journal_entry,
};
use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use crate::todos::inject_factory_alert;
use chrono::Utc;
use oxide_db::UserRecord;
use uuid::Uuid;

pub async fn list_accounts(ctx: &OxideContext) -> ServiceResult<Vec<AccountNode>> {
    let mut res = ctx
        .db
        .inner
        .query("SELECT code, name_fa, name_en, account_type FROM accounts ORDER BY code ASC;")
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

pub async fn list_wallets(ctx: &OxideContext) -> ServiceResult<Vec<BankWallet>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, name_fa, name_en, wallet_type, account_code, balance_irr, iban, updated_at \
             FROM bank_petty_wallets ORDER BY id ASC;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

pub async fn list_sayadi_checks(ctx: &OxideContext) -> ServiceResult<Vec<SayadiCheck>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, sayadi_id, direction, party_name, bank_name, amount_irr, due_date, status, created_at \
             FROM sayadi_checks ORDER BY due_date ASC LIMIT 200;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

pub async fn register_sayadi_check(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: RegisterSayadiInput,
) -> ServiceResult<SayadiCheck> {
    if input.amount_irr <= 0 {
        return Err(ServiceError::BadRequest("Check amount must be > 0.".into()));
    }
    let dir = input.direction.trim().to_ascii_uppercase();
    if dir != "RECEIVABLE" && dir != "PAYABLE" {
        return Err(ServiceError::BadRequest(
            "direction must be RECEIVABLE or PAYABLE.".into(),
        ));
    }
    let sayadi_clean = oxide_core::validation::normalize_digits_to_ascii(&input.sayadi_id);
    if !oxide_core::validation::is_valid_sayadi_id(&sayadi_clean) {
        return Err(ServiceError::BadRequest(
            "Sayadi check ID must be exactly 16 digits.".into(),
        ));
    }
    let id = format!("CHK-{}", &Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE sayadi_checks CONTENT { \
                id: $id, sayadi_id: $sid, direction: $dir, party_name: $party, \
                bank_name: $bank, amount_irr: $amt, due_date: $due, \
                status: 'REGISTERED', created_at: $now \
             };",
        )
        .bind(("id", id.clone()))
        .bind(("sid", sayadi_clean.clone()))
        .bind(("dir", dir.clone()))
        .bind(("party", input.party_name.trim().to_string()))
        .bind(("bank", input.bank_name.trim().to_string()))
        .bind(("amt", input.amount_irr))
        .bind(("due", input.due_date.trim().to_string()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ثبت چک صیادی",
        &format!("Registered Sayadi check {} ({} IRR)", id, input.amount_irr),
        &id,
        "info",
    )
    .await;

    Ok(SayadiCheck {
        id,
        sayadi_id: input.sayadi_id.trim().to_string(),
        direction: dir,
        party_name: input.party_name.trim().to_string(),
        bank_name: input.bank_name.trim().to_string(),
        amount_irr: input.amount_irr,
        due_date: input.due_date.trim().to_string(),
        status: "REGISTERED".to_string(),
        created_at: now,
    })
}

/// Transitions a Sayadi check to `CLEARED` or `BOUNCED`.
/// - `CLEARED`: posts balanced GL settlement entry.
/// - `BOUNCED`: posts automatic reversal GL entry and injects an urgent To-Do alert.
pub async fn transition_sayadi_check(
    ctx: &OxideContext,
    actor: &UserRecord,
    check_id: &str,
    next_status: &str,
    period_key: &str,
) -> ServiceResult<SayadiCheck> {
    let status = next_status.trim().to_ascii_uppercase();
    if status != "CLEARED" && status != "BOUNCED" {
        return Err(ServiceError::BadRequest(
            "Sayadi check transition must be CLEARED or BOUNCED.".into(),
        ));
    }

    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, sayadi_id, direction, party_name, bank_name, amount_irr, due_date, status, created_at \
             FROM sayadi_checks WHERE type::string(id) = $id OR id = type::record('sayadi_checks', $id) OR string::contains(type::string(id), $id) LIMIT 1;",
        )
        .bind(("id", check_id.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<SayadiCheck> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let mut chk = rows
        .into_iter()
        .next()
        .ok_or_else(|| ServiceError::NotFound(format!("Sayadi check '{check_id}' not found.")))?;

    if chk.status == "CLEARED" || chk.status == "BOUNCED" {
        return Err(ServiceError::Conflict(format!(
            "Sayadi check '{check_id}' is already finalized ({}).",
            chk.status
        )));
    }

    let mut upd = ctx
        .db
        .inner
        .query("UPDATE sayadi_checks SET status = $st WHERE type::string(id) = $id RETURN VALUE type::string(id);")
        .bind(("st", status.clone()))
        .bind(("id", chk.id.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let updated: Vec<String> = upd
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if updated.is_empty() {
        return Err(ServiceError::NotFound("Check update failed.".into()));
    }

    let (amt, party) = (chk.amount_irr, chk.party_name.as_str());
    let lines = if status == "CLEARED" {
        if chk.direction == "RECEIVABLE" {
            vec![
                jline("1010", "Bank Mellat Checking", party, amt, 0),
                jline("1150", "Sayadi Checks Receivable", party, 0, amt),
            ]
        } else {
            vec![
                jline("2150", "Sayadi Checks Payable", party, amt, 0),
                jline("1010", "Bank Mellat Checking", party, 0, amt),
            ]
        }
    } else {
        vec![
            jline("1200", "Accounts Receivable", party, amt, 0),
            jline("1150", "Sayadi Checks Receivable", party, 0, amt),
        ]
    };

    post_journal_entry(
        ctx,
        actor,
        JournalEntryInput {
            description: format!("Sayadi check {} -> {}", chk.id, status),
            reference_id: chk.id.clone(),
            period_key: period_key.to_string(),
            lines,
        },
    )
    .await?;

    if status == "BOUNCED"
        && let Err(e) = inject_factory_alert(
            ctx,
            &actor.id,
            &format!(
                "چک صیادی برگشت خورد: {} ({} - {} IRR)",
                chk.sayadi_id, chk.party_name, amt
            ),
            true,
        )
        .await
    {
        tracing::error!(check_id = %chk.id, error = %e, "Failed to inject Sayadi BOUNCED alert");
    }

    chk.status = status;
    Ok(chk)
}
