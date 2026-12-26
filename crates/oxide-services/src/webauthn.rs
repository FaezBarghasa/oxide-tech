use crate::error::{ServiceError, ServiceResult};
use crate::settings::get_setting_bool;
use crate::OxideContext;
use chrono::{Duration, Utc};
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

const CHALLENGE_TTL_SECS: i64 = 300;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebAuthnChallenge {
    pub challenge: String,
    pub purpose: String, // "register" | "authenticate"
    pub rp_id: String,
    pub origin: String,
    pub expires_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
struct StoredChallenge {
    pub challenge: String,
    pub user_id: String,
    pub purpose: String,
    pub origin: String,
    pub consumed: bool,
    pub expires_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct WebAuthnCredential {
    pub credential_id: String,
    pub user_id: String,
    pub rp_id: String,
    pub sign_count: i64,
    pub created_at: String,
}

fn ensure_enabled(ctx: &OxideContext) -> ServiceResult<()> {
    if !get_setting_bool(ctx, "allow_webauthn_biometrics", true) {
        return Err(ServiceError::Forbidden(
            "WebAuthn biometrics are disabled in system_settings.".into(),
        ));
    }
    Ok(())
}

/// Generates a single-use CSPRNG WebAuthn challenge stored in `webauthn_challenges` with 5-minute TTL.
pub async fn issue_challenge(
    ctx: &OxideContext,
    user_id: &str,
    purpose: &str,
    rp_id: &str,
    origin: &str,
) -> ServiceResult<WebAuthnChallenge> {
    ensure_enabled(ctx)?;
    if !matches!(purpose, "register" | "authenticate") {
        return Err(ServiceError::BadRequest(format!(
            "Unsupported WebAuthn purpose '{purpose}'."
        )));
    }
    let mut raw = [0u8; 32];
    rand::fill(&mut raw);
    let challenge = hex::encode(raw);
    let expires_at = (Utc::now() + Duration::seconds(CHALLENGE_TTL_SECS)).to_rfc3339();
    let now = Utc::now().to_rfc3339();

    ctx.db
        .inner
        .query(
            "CREATE webauthn_challenges CONTENT {
                challenge: $ch,
                user_id: $uid,
                purpose: $purpose,
                rp_id: $rp_id,
                origin: $origin,
                consumed: false,
                created_at: $now,
                expires_at: $exp
            };",
        )
        .bind(("ch", challenge.clone()))
        .bind(("uid", user_id.trim().to_string()))
        .bind(("purpose", purpose.to_string()))
        .bind(("rp_id", rp_id.trim().to_string()))
        .bind(("origin", origin.trim().to_string()))
        .bind(("now", now))
        .bind(("exp", expires_at.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(WebAuthnChallenge {
        challenge,
        purpose: purpose.to_string(),
        rp_id: rp_id.trim().to_string(),
        origin: origin.trim().to_string(),
        expires_at,
    })
}

async fn consume_challenge(
    ctx: &OxideContext,
    challenge: &str,
    purpose: &str,
    origin: &str,
) -> ServiceResult<StoredChallenge> {
    let now = Utc::now().to_rfc3339();
    let mut res = ctx
        .db
        .inner
        .query(
            "UPDATE webauthn_challenges SET consumed = true, consumed_at = $now \
             WHERE challenge = $ch AND consumed = false AND purpose = $purpose AND origin = $origin \
             RETURN challenge, user_id, purpose, origin, consumed, expires_at;",
        )
        .bind(("now", now.clone()))
        .bind(("ch", challenge.trim().to_string()))
        .bind(("purpose", purpose.to_string()))
        .bind(("origin", origin.trim().to_string()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<StoredChallenge> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let Some(ch) = rows.into_iter().next() else {
        return Err(ServiceError::Unauthorized(
            "WebAuthn challenge is invalid, already consumed, or origin/purpose mismatch.".into(),
        ));
    };
    if ch.expires_at < now {
        return Err(ServiceError::Unauthorized(
            "WebAuthn challenge expired.".into(),
        ));
    }
    Ok(ch)
}

/// Consumes a registration challenge and persists a credential record with initial monotonic `sign_count`.
/// Note: full COSE/ECDSA attestation verification requires enabling `webauthn-rs` in TLS production.
#[allow(clippy::too_many_arguments)]
pub async fn register_credential(
    ctx: &OxideContext,
    actor: &UserRecord,
    challenge: &str,
    credential_id: &str,
    public_key_cbor_b64: &str,
    initial_sign_count: i64,
    rp_id: &str,
    origin: &str,
) -> ServiceResult<WebAuthnCredential> {
    ensure_enabled(ctx)?;
    let ch = consume_challenge(ctx, challenge, "register", origin).await?;
    if ch.user_id != actor.id {
        return Err(ServiceError::Forbidden(
            "Challenge does not belong to authenticated user.".into(),
        ));
    }
    let cid = credential_id.trim();
    if cid.is_empty() || public_key_cbor_b64.trim().is_empty() {
        return Err(ServiceError::BadRequest(
            "credential_id and public_key_cbor_b64 are required.".into(),
        ));
    }
    let now = Utc::now().to_rfc3339();
    let rec_id = format!("wa-{}", &Uuid::new_v4().simple().to_string()[..10]);
    ctx.db
        .inner
        .query(
            "CREATE webauthn_credentials CONTENT {
                id: $id,
                credential_id: $cid,
                user_id: $uid,
                public_key_cbor_b64: $pk,
                rp_id: $rp_id,
                sign_count: $cnt,
                created_at: $now
            };",
        )
        .bind(("id", rec_id))
        .bind(("cid", cid.to_string()))
        .bind(("uid", actor.id.clone()))
        .bind(("pk", public_key_cbor_b64.trim().to_string()))
        .bind(("rp_id", rp_id.trim().to_string()))
        .bind(("cnt", initial_sign_count.max(0)))
        .bind(("now", now.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(WebAuthnCredential {
        credential_id: cid.to_string(),
        user_id: actor.id.clone(),
        rp_id: rp_id.trim().to_string(),
        sign_count: initial_sign_count.max(0),
        created_at: now,
    })
}

/// Consumes an authentication challenge and enforces **strictly monotonic `sign_count`** replay protection.
pub async fn verify_and_bump_sign_count(
    ctx: &OxideContext,
    credential_id: &str,
    challenge: &str,
    new_sign_count: i64,
    origin: &str,
) -> ServiceResult<WebAuthnCredential> {
    ensure_enabled(ctx)?;
    let _ch = consume_challenge(ctx, challenge, "authenticate", origin).await?;
    let cid = credential_id.trim();

    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT credential_id, user_id, rp_id, sign_count, created_at \
             FROM webauthn_credentials WHERE credential_id = $cid LIMIT 1;",
        )
        .bind(("cid", cid.to_string()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<WebAuthnCredential> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let Some(cred) = rows.into_iter().next() else {
        return Err(ServiceError::Unauthorized(
            "WebAuthn credential not found.".into(),
        ));
    };
    if new_sign_count <= cred.sign_count {
        ctx.record_audit(
            &cred.user_id,
            "system",
            "رد تکرار/بازگشت شمارنده WebAuthn",
            &format!(
                "WebAuthn sign_count rollback rejected for {cid}: stored={} got={new_sign_count}",
                cred.sign_count
            ),
            cid,
            "security",
        )
        .await;
        return Err(ServiceError::Unauthorized(
            "WebAuthn sign_count rollback detected (possible cloned authenticator).".into(),
        ));
    }

    ctx.db
        .inner
        .query(
            "UPDATE webauthn_credentials SET sign_count = $new_cnt \
             WHERE credential_id = $cid AND sign_count = $old_cnt;",
        )
        .bind(("new_cnt", new_sign_count))
        .bind(("cid", cid.to_string()))
        .bind(("old_cnt", cred.sign_count))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(WebAuthnCredential {
        sign_count: new_sign_count,
        ..cred
    })
}
