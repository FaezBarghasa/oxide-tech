use crate::error::{ServiceError, ServiceResult};
use crate::settings::get_setting_bool;
use crate::OxideContext;
use base64::engine::general_purpose::{STANDARD as B64_STD, URL_SAFE_NO_PAD as B64_URL};
use base64::Engine;
use chrono::{Duration, Utc};
use ciborium::Value as CborValue;
use oxide_db::UserRecord;
use p256::ecdsa::{signature::Verifier, Signature as P256Signature, VerifyingKey as P256VerifyingKey};
use rsa::pkcs1v15::{Signature as RsaSignature, VerifyingKey as RsaVerifyingKey};
use rsa::sha2::Sha256 as RsaSha256;
use rsa::{BigUint, RsaPublicKey};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use surrealdb::types::SurrealValue;
use uuid::Uuid;

const CHALLENGE_TTL_SECS: i64 = 300;
const AUTH_FLAG_UP: u8 = 0x01;
const AUTH_FLAG_UV: u8 = 0x04;
const AUTH_FLAG_AT: u8 = 0x40;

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

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
struct StoredWebAuthnCredential {
    pub credential_id: String,
    pub user_id: String,
    pub public_key_cbor_b64: String,
    pub rp_id: String,
    pub sign_count: i64,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
struct ClientDataJson {
    #[serde(rename = "type")]
    kind: String,
    challenge: String,
    origin: String,
}

/// Verified payload from `navigator.credentials.get(...)` (WebAuthn assertion).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebAuthnAssertion {
    pub credential_id: String,
    pub client_data_json_b64: String,
    pub authenticator_data_b64: String,
    pub signature_b64: String,
}

/// Decoded and validated WebAuthn `authenticatorData` header.
#[derive(Debug, Clone)]
pub struct ParsedAuthenticatorData<'a> {
    pub rp_id_hash: &'a [u8],
    pub flags: u8,
    pub sign_count: u32,
    pub attested_credential_id: Option<Vec<u8>>,
    pub attested_cose_key_bytes: Option<&'a [u8]>,
}

fn ensure_enabled(ctx: &OxideContext) -> ServiceResult<()> {
    if !get_setting_bool(ctx, "allow_webauthn_biometrics", true) {
        return Err(ServiceError::Forbidden(
            "WebAuthn biometrics are disabled in system_settings.".into(),
        ));
    }
    Ok(())
}

/// Decodes base64url (no-pad), standard base64, or base64url with padding.
pub fn decode_b64_flex(input: &str) -> ServiceResult<Vec<u8>> {
    let trimmed = input.trim().trim_end_matches('=');
    B64_URL
        .decode(trimmed)
        .or_else(|_| B64_STD.decode(input.trim()))
        .map_err(|_| ServiceError::BadRequest("Invalid base64/base64url encoding.".into()))
}

/// Parses raw WebAuthn `authenticatorData`, verifies `SHA256(rp_id)`, `UP` flag, optional `UV` flag,
/// and returns `sign_count` plus optional `attestedCredentialData` (when `AT` bit is set).
pub fn parse_and_check_auth_data<'a>(
    auth_data: &'a [u8],
    expected_rp_id: &str,
    require_uv: bool,
) -> ServiceResult<ParsedAuthenticatorData<'a>> {
    if auth_data.len() < 37 {
        return Err(ServiceError::Unauthorized(
            "WebAuthn authenticatorData is truncated (< 37 bytes).".into(),
        ));
    }
    let rp_id_hash = &auth_data[0..32];
    let expected_hash = Sha256::digest(expected_rp_id.trim().as_bytes());
    if rp_id_hash.ct_eq(expected_hash.as_slice()).unwrap_u8() != 1 {
        return Err(ServiceError::Unauthorized(
            "WebAuthn RP ID hash mismatch.".into(),
        ));
    }
    let flags = auth_data[32];
    if (flags & AUTH_FLAG_UP) == 0 {
        return Err(ServiceError::Unauthorized(
            "WebAuthn User Present (UP) flag is not set.".into(),
        ));
    }
    if require_uv && (flags & AUTH_FLAG_UV) == 0 {
        return Err(ServiceError::Unauthorized(
            "WebAuthn User Verified (UV) flag is required.".into(),
        ));
    }
    let sign_count = u32::from_be_bytes([auth_data[33], auth_data[34], auth_data[35], auth_data[36]]);

    let mut attested_credential_id = None;
    let mut attested_cose_key_bytes = None;
    if (flags & AUTH_FLAG_AT) != 0 {
        if auth_data.len() < 55 {
            return Err(ServiceError::BadRequest(
                "WebAuthn attestedCredentialData is truncated.".into(),
            ));
        }
        // Bytes 37..53 are AAGUID (16 bytes); bytes 53..55 are big-endian credentialIdLength.
        let cred_len = u16::from_be_bytes([auth_data[53], auth_data[54]]) as usize;
        let cred_end = 55usize
            .checked_add(cred_len)
            .ok_or_else(|| ServiceError::BadRequest("Invalid credentialId length.".into()))?;
        if auth_data.len() <= cred_end {
            return Err(ServiceError::BadRequest(
                "WebAuthn attestedCredentialData missing credentialId or COSE key.".into(),
            ));
        }
        attested_credential_id = Some(auth_data[55..cred_end].to_vec());
        attested_cose_key_bytes = Some(&auth_data[cred_end..]);
    }

    Ok(ParsedAuthenticatorData {
        rp_id_hash,
        flags,
        sign_count,
        attested_credential_id,
        attested_cose_key_bytes,
    })
}

fn cbor_map_get(entries: &[(CborValue, CborValue)], key: i128) -> Option<&CborValue> {
    for (k, v) in entries {
        if let CborValue::Integer(ik) = k
            && i128::from(*ik) == key
        {
            return Some(v);
        }
    }
    None
}

fn cbor_as_i128(v: &CborValue) -> Option<i128> {
    match v {
        CborValue::Integer(i) => Some(i128::from(*i)),
        _ => None,
    }
}

fn cbor_as_bytes(v: &CborValue) -> Option<&[u8]> {
    match v {
        CborValue::Bytes(b) => Some(b.as_slice()),
        _ => None,
    }
}

/// Verifies a CBOR-encoded COSE public key supports ES256 (`-7`, P-256) or RS256 (`-257`, RSA)
/// and validates its structure before persisting.
pub fn validate_cose_public_key(cose_key_bytes: &[u8]) -> ServiceResult<i128> {
    let value: CborValue = ciborium::from_reader(cose_key_bytes)
        .map_err(|_| ServiceError::BadRequest("Invalid CBOR COSE public key.".into()))?;
    let CborValue::Map(entries) = value else {
        return Err(ServiceError::BadRequest("COSE key must be a CBOR map.".into()));
    };
    let kty = cbor_map_get(&entries, 1).and_then(cbor_as_i128).unwrap_or(0);
    let alg = cbor_map_get(&entries, 3).and_then(cbor_as_i128).unwrap_or(0);

    match (kty, alg) {
        (2, -7) => {
            let crv = cbor_map_get(&entries, -1).and_then(cbor_as_i128).unwrap_or(0);
            let x = cbor_map_get(&entries, -2).and_then(cbor_as_bytes);
            let y = cbor_map_get(&entries, -3).and_then(cbor_as_bytes);
            if crv != 1 || x.map(|b| b.len()) != Some(32) || y.map(|b| b.len()) != Some(32) {
                return Err(ServiceError::BadRequest(
                    "ES256 COSE key must use P-256 (crv=1) with 32-byte x/y coordinates.".into(),
                ));
            }
            let mut sec1 = Vec::with_capacity(65);
            sec1.push(0x04);
            sec1.extend_from_slice(x.unwrap_or(&[]));
            sec1.extend_from_slice(y.unwrap_or(&[]));
            P256VerifyingKey::from_sec1_bytes(&sec1)
                .map_err(|_| ServiceError::BadRequest("Invalid P-256 public key point.".into()))?;
            Ok(-7)
        }
        (3, -257) => {
            let n = cbor_map_get(&entries, -1).and_then(cbor_as_bytes);
            let e = cbor_map_get(&entries, -2).and_then(cbor_as_bytes);
            let (Some(n_bytes), Some(e_bytes)) = (n, e) else {
                return Err(ServiceError::BadRequest(
                    "RS256 COSE key missing modulus (n) or exponent (e).".into(),
                ));
            };
            RsaPublicKey::new(BigUint::from_bytes_be(n_bytes), BigUint::from_bytes_be(e_bytes))
                .map_err(|_| ServiceError::BadRequest("Invalid RSA public key.".into()))?;
            Ok(-257)
        }
        _ => Err(ServiceError::BadRequest(format!(
            "Unsupported COSE key type/algorithm (kty={kty}, alg={alg}); expected ES256 or RS256."
        ))),
    }
}

/// Verifies a WebAuthn assertion signature using the stored CBOR COSE public key (ES256 or RS256)
/// over `authenticatorData || SHA256(clientDataJSON)`.
pub fn verify_cose_signature(
    cose_key_bytes: &[u8],
    signed_data: &[u8],
    signature_bytes: &[u8],
) -> ServiceResult<()> {
    let value: CborValue = ciborium::from_reader(cose_key_bytes)
        .map_err(|_| ServiceError::Unauthorized("Stored COSE public key is malformed.".into()))?;
    let CborValue::Map(entries) = value else {
        return Err(ServiceError::Unauthorized("Stored COSE key is not a map.".into()));
    };
    let kty = cbor_map_get(&entries, 1).and_then(cbor_as_i128).unwrap_or(0);
    let alg = cbor_map_get(&entries, 3).and_then(cbor_as_i128).unwrap_or(0);

    match (kty, alg) {
        (2, -7) => {
            let x = cbor_map_get(&entries, -2)
                .and_then(cbor_as_bytes)
                .ok_or_else(|| ServiceError::Unauthorized("ES256 key missing x.".into()))?;
            let y = cbor_map_get(&entries, -3)
                .and_then(cbor_as_bytes)
                .ok_or_else(|| ServiceError::Unauthorized("ES256 key missing y.".into()))?;
            let mut sec1 = Vec::with_capacity(65);
            sec1.push(0x04);
            sec1.extend_from_slice(x);
            sec1.extend_from_slice(y);
            let vk = P256VerifyingKey::from_sec1_bytes(&sec1)
                .map_err(|_| ServiceError::Unauthorized("Invalid P-256 verifying key.".into()))?;
            let sig = P256Signature::from_der(signature_bytes)
                .or_else(|_| P256Signature::from_slice(signature_bytes))
                .map_err(|_| ServiceError::Unauthorized("Invalid ES256 signature encoding.".into()))?;
            vk.verify(signed_data, &sig).map_err(|_| {
                ServiceError::Unauthorized("WebAuthn ES256 signature verification failed.".into())
            })
        }
        (3, -257) => {
            let n = cbor_map_get(&entries, -1)
                .and_then(cbor_as_bytes)
                .ok_or_else(|| ServiceError::Unauthorized("RS256 key missing n.".into()))?;
            let e = cbor_map_get(&entries, -2)
                .and_then(cbor_as_bytes)
                .ok_or_else(|| ServiceError::Unauthorized("RS256 key missing e.".into()))?;
            let pk = RsaPublicKey::new(BigUint::from_bytes_be(n), BigUint::from_bytes_be(e))
                .map_err(|_| ServiceError::Unauthorized("Invalid RSA verifying key.".into()))?;
            let vk = RsaVerifyingKey::<RsaSha256>::new(pk);
            let sig = RsaSignature::try_from(signature_bytes)
                .map_err(|_| ServiceError::Unauthorized("Invalid RS256 signature encoding.".into()))?;
            vk.verify(signed_data, &sig).map_err(|_| {
                ServiceError::Unauthorized("WebAuthn RS256 signature verification failed.".into())
            })
        }
        _ => Err(ServiceError::Unauthorized(
            "Unsupported COSE key algorithm.".into(),
        )),
    }
}

fn verify_client_data(
    client_data_json: &[u8],
    expected_type: &str,
    expected_challenge_hex: &str,
    expected_origin: &str,
) -> ServiceResult<()> {
    let cd: ClientDataJson = serde_json::from_slice(client_data_json)
        .map_err(|_| ServiceError::Unauthorized("Invalid WebAuthn clientDataJSON.".into()))?;
    if cd.kind != expected_type {
        return Err(ServiceError::Unauthorized(format!(
            "WebAuthn clientData.type mismatch: expected '{expected_type}'."
        )));
    }
    if cd.origin.trim() != expected_origin.trim() {
        return Err(ServiceError::Unauthorized(
            "WebAuthn clientData.origin mismatch.".into(),
        ));
    }
    let ch_ok = if cd.challenge == expected_challenge_hex {
        true
    } else if let (Ok(got), Ok(exp)) = (decode_b64_flex(&cd.challenge), hex::decode(expected_challenge_hex)) {
        got.ct_eq(exp.as_slice()).unwrap_u8() == 1
    } else {
        false
    };
    if !ch_ok {
        return Err(ServiceError::Unauthorized(
            "WebAuthn clientData.challenge mismatch.".into(),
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

/// Extracts `authData` bytes from a CBOR-encoded WebAuthn `attestationObject` map.
fn extract_auth_data_from_attestation(attestation_bytes: &[u8]) -> ServiceResult<Vec<u8>> {
    let val: CborValue = ciborium::from_reader(attestation_bytes)
        .map_err(|_| ServiceError::BadRequest("Invalid CBOR attestationObject.".into()))?;
    let CborValue::Map(entries) = val else {
        return Err(ServiceError::BadRequest("attestationObject must be a CBOR map.".into()));
    };
    for (k, v) in entries {
        if let CborValue::Text(key) = k
            && key == "authData"
            && let CborValue::Bytes(b) = v
        {
            return Ok(b);
        }
    }
    Err(ServiceError::BadRequest(
        "attestationObject missing 'authData' byte string.".into(),
    ))
}

/// Full W3C WebAuthn registration verification using `clientDataJSON` + CBOR `attestationObject`:
/// 1. Consumes single-use challenge (`purpose == "register"`, matching `origin` & `actor.id`).
/// 2. Validates `clientDataJSON` (`type == "webauthn.create"`, `challenge`, `origin`).
/// 3. Decodes CBOR `attestationObject` -> extracts `authData`.
/// 4. Validates `SHA256(rp_id)`, `UP` flag, optional `UV` flag, and `AT` attestedCredentialData.
/// 5. Extracts `credential_id` and CBOR COSE public key directly from `authData`, validates ES256/RS256,
///    and persists with initial `sign_count`.
#[allow(clippy::too_many_arguments)]
pub async fn register_credential_verified(
    ctx: &OxideContext,
    actor: &UserRecord,
    challenge: &str,
    rp_id: &str,
    origin: &str,
    require_uv: bool,
    client_data_json_b64: &str,
    attestation_object_b64: &str,
) -> ServiceResult<WebAuthnCredential> {
    ensure_enabled(ctx)?;
    let ch = consume_challenge(ctx, challenge, "register", origin).await?;
    if ch.user_id != actor.id {
        return Err(ServiceError::Forbidden(
            "Challenge does not belong to authenticated user.".into(),
        ));
    }
    let client_data = decode_b64_flex(client_data_json_b64)?;
    verify_client_data(&client_data, "webauthn.create", &ch.challenge, origin)?;

    let att_bytes = decode_b64_flex(attestation_object_b64)?;
    let auth_data = extract_auth_data_from_attestation(&att_bytes)?;
    let parsed = parse_and_check_auth_data(&auth_data, rp_id, require_uv)?;
    let cid_bytes = parsed.attested_credential_id.ok_or_else(|| {
        ServiceError::BadRequest("WebAuthn registration authData missing attested credential ID.".into())
    })?;
    let cose_bytes = parsed.attested_cose_key_bytes.ok_or_else(|| {
        ServiceError::BadRequest("WebAuthn registration authData missing COSE public key.".into())
    })?;
    let _alg = validate_cose_public_key(cose_bytes)?;
    let cid = B64_URL.encode(&cid_bytes);
    let now = Utc::now().to_rfc3339();
    let rec_id = format!("wa-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let init_cnt = i64::from(parsed.sign_count);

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
        .bind(("cid", cid.clone()))
        .bind(("uid", actor.id.clone()))
        .bind(("pk", B64_URL.encode(cose_bytes)))
        .bind(("rp_id", rp_id.trim().to_string()))
        .bind(("cnt", init_cnt))
        .bind(("now", now.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(WebAuthnCredential {
        credential_id: cid,
        user_id: actor.id.clone(),
        rp_id: rp_id.trim().to_string(),
        sign_count: init_cnt,
        created_at: now,
    })
}

/// Consumes a registration challenge, validates the COSE ES256/RS256 public key,
/// and persists the credential with initial monotonic `sign_count`.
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
    let cose_bytes = decode_b64_flex(public_key_cbor_b64)?;
    let _alg = validate_cose_public_key(&cose_bytes)?;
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
        .bind(("pk", B64_URL.encode(&cose_bytes)))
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

/// Full cryptographic WebAuthn assertion verification:
/// 1. Consumes single-use challenge matching purpose & origin.
/// 2. Validates `clientDataJSON` (`type == "webauthn.get"`, `challenge`, `origin`).
/// 3. Validates `authenticatorData` (`SHA256(rp_id)`, `UP` flag, optional `UV` flag).
/// 4. Verifies COSE ES256/RS256 signature over `authenticatorData || SHA256(clientDataJSON)`.
/// 5. Enforces strictly monotonic `sign_count` replay protection.
pub async fn verify_assertion(
    ctx: &OxideContext,
    challenge: &str,
    rp_id: &str,
    origin: &str,
    require_uv: bool,
    assertion: &WebAuthnAssertion,
) -> ServiceResult<WebAuthnCredential> {
    ensure_enabled(ctx)?;
    let ch = consume_challenge(ctx, challenge, "authenticate", origin).await?;
    let client_data = decode_b64_flex(&assertion.client_data_json_b64)?;
    verify_client_data(&client_data, "webauthn.get", &ch.challenge, origin)?;

    let auth_data = decode_b64_flex(&assertion.authenticator_data_b64)?;
    let parsed = parse_and_check_auth_data(&auth_data, rp_id, require_uv)?;
    let sig_bytes = decode_b64_flex(&assertion.signature_b64)?;
    let cid = assertion.credential_id.trim();

    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT credential_id, user_id, public_key_cbor_b64, rp_id, sign_count, created_at \
             FROM webauthn_credentials WHERE credential_id = $cid LIMIT 1;",
        )
        .bind(("cid", cid.to_string()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<StoredWebAuthnCredential> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let Some(cred) = rows.into_iter().next() else {
        return Err(ServiceError::Unauthorized(
            "WebAuthn credential not found.".into(),
        ));
    };
    if cred.rp_id != rp_id.trim() {
        return Err(ServiceError::Unauthorized(
            "WebAuthn credential RP ID mismatch.".into(),
        ));
    }

    let cose_bytes = decode_b64_flex(&cred.public_key_cbor_b64)?;
    let client_hash = Sha256::digest(&client_data);
    let mut signed_data = Vec::with_capacity(auth_data.len() + 32);
    signed_data.extend_from_slice(&auth_data);
    signed_data.extend_from_slice(&client_hash);
    verify_cose_signature(&cose_bytes, &signed_data, &sig_bytes)?;

    let new_sign_count = i64::from(parsed.sign_count);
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
        credential_id: cred.credential_id,
        user_id: cred.user_id,
        rp_id: cred.rp_id,
        sign_count: new_sign_count,
        created_at: cred.created_at,
    })
}
