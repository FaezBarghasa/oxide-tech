use oxide_db::OxideDb;
use oxide_services::auth::{
    bootstrap_status, change_password, claim_super_admin, login, verify_session,
};
use oxide_services::users::list_users;
use oxide_services::{OxideContext, ServiceError};

#[tokio::test]
async fn auth_full_lifecycle_in_memory_surreal() {
    let db = OxideDb::connect_memory().await.expect("in-memory db");
    let ctx = OxideContext::init(db).await.expect("oxide context");

    // 1. Fresh DB requires initial Super Admin claim
    let st = bootstrap_status(&ctx).await.expect("bootstrap_status");
    assert!(st.admin_claim_required);

    // 2. Claim succeeds once and persists optional phone
    claim_super_admin(
        &ctx,
        Some("fateh".into()),
        Some("09123456789".into()),
        "StrongPass123!".into(),
    )
    .await
    .expect("claim_super_admin");

    // 3. Second claim must conflict (atomic guard)
    let second =
        claim_super_admin(&ctx, Some("hacker".into()), None, "HackerPass123!".into()).await;
    assert!(matches!(second, Err(ServiceError::Conflict(_))));

    // 4. Login succeeds with real RecordId -> String deserialization and phone persisted
    let sess = login(&ctx, "fateh", "StrongPass123!", "test-client")
        .await
        .expect("login must succeed after claim");
    assert_eq!(sess.username, "fateh");
    assert_eq!(sess.role, "super_admin");
    assert_eq!(sess.phone.as_deref(), Some("09123456789"));
    assert!(!sess.user_id.is_empty());

    // 5. verify_session succeeds and list_users returns real rows
    let user = verify_session(&ctx, &sess.token)
        .await
        .expect("verify_session");
    assert_eq!(user.id, sess.user_id);

    let all_users = list_users(&ctx, &user).await.expect("list_users");
    assert!(!all_users.is_empty());

    // 6. Rate-limit isolation: 12 bad logins for other identifiers must not block fateh
    for i in 0..12 {
        let ident = format!("attacker_{}", i);
        let err = login(&ctx, &ident, "wrong", &format!("id:{}", ident)).await;
        assert!(matches!(err, Err(ServiceError::Unauthorized(_))));
    }
    let still_ok = login(&ctx, "fateh", "StrongPass123!", "id:fateh").await;
    assert!(
        still_ok.is_ok(),
        "attacker bad logins must not lock out admin"
    );

    // 7. Password change works and invalidates old cached session
    change_password(&ctx, &user, "StrongPass123!", "NewStrongPass456!")
        .await
        .expect("change_password");
    let old_login = login(&ctx, "fateh", "StrongPass123!", "id:fateh-old").await;
    assert!(matches!(old_login, Err(ServiceError::Unauthorized(_))));
    let new_login = login(&ctx, "fateh", "NewStrongPass456!", "id:fateh-new").await;
    assert!(new_login.is_ok());

    // 8. Non-super_admin cannot call admin_verify_phone
    let mut non_admin = (*user).clone();
    non_admin.role = "worker".into();
    let denied = oxide_services::users::admin_verify_phone(&ctx, &non_admin, &user.id, true).await;
    assert!(matches!(denied, Err(ServiceError::Forbidden(_))));
    // Super Admin can call admin_verify_phone
    oxide_services::users::admin_verify_phone(&ctx, &user, &user.id, true)
        .await
        .expect("super_admin verify_phone");

    // 9. Inactive user is rejected at both login and verify_session
    let active_sess = new_login.unwrap();
    ctx.db
        .inner
        .query("UPDATE users SET status = 'inactive' WHERE type::string(id) = $uid;")
        .bind(("uid", user.id.clone()))
        .await
        .expect("deactivate user");
    ctx.invalidate_user_sessions(&user.id);
    let inactive_login = login(&ctx, "fateh", "NewStrongPass456!", "id:fateh-inactive").await;
    assert!(matches!(inactive_login, Err(ServiceError::Forbidden(_))));
    let inactive_sess = verify_session(&ctx, &active_sess.token).await;
    assert!(matches!(inactive_sess, Err(ServiceError::Forbidden(_))));
}

#[tokio::test]
async fn admin_creates_worker_and_vip_no_sms_plus_rbac_and_revoke() {
    let db = OxideDb::connect_memory().await.expect("in-memory db");
    let ctx = OxideContext::init(db).await.expect("oxide context");

    claim_super_admin(
        &ctx,
        Some("fateh".into()),
        Some("09120000001".into()),
        "StrongPass123!".into(),
    )
    .await
    .expect("claim");
    let admin_sess = login(&ctx, "fateh", "StrongPass123!", "id:fateh")
        .await
        .unwrap();
    let admin = verify_session(&ctx, &admin_sess.token).await.unwrap();

    // 1. Default require_sms_verification is false
    assert!(
        !bootstrap_status(&ctx)
            .await
            .unwrap()
            .require_sms_verification
    );

    // 2. Admin creates Worker & VIP OEM with zero SMS requirement
    let worker = oxide_services::users::create_user(
        &ctx,
        &admin,
        oxide_services::users::CreateUserInput {
            username: "karen_bench".into(),
            full_name_fa: "کارن تست".into(),
            full_name_en: "Karen Test".into(),
            email: "karen@oxide-tech.local".into(),
            role: "worker".into(),
            phone: Some("09121112233".into()),
            department_fa: "لحیم‌کاری".into(),
            department_en: "WS-BOARD-SOLDER".into(),
            employee_code: "EMP-01".into(),
            password: "WorkerPass123!".into(),
        },
    )
    .await
    .expect("create worker");

    let vip = oxide_services::users::create_user(
        &ctx,
        &admin,
        oxide_services::users::CreateUserInput {
            username: "oem_shakibaei".into(),
            full_name_fa: "شکیبایی".into(),
            full_name_en: "Shakibaei OEM".into(),
            email: "vip@oxide-tech.local".into(),
            role: "vip_client".into(),
            phone: Some("09124445566".into()),
            department_fa: "OEM".into(),
            department_en: "OEM".into(),
            employee_code: "VIP-01".into(),
            password: "VipClientPass123!".into(),
        },
    )
    .await
    .expect("create vip");

    // 3. Both log in immediately without SMS OTP
    let worker_sess = login(&ctx, "karen_bench", "WorkerPass123!", "id:karen")
        .await
        .expect("worker login without SMS");
    let _vip_sess = login(&ctx, "oem_shakibaei", "VipClientPass123!", "id:vip")
        .await
        .expect("vip login without SMS");
    let worker_user = verify_session(&ctx, &worker_sess.token).await.unwrap();

    // 4. Cross-role 403 privilege escalation checks
    let esc_status =
        oxide_services::users::set_user_status(&ctx, &worker_user, &vip.id, false).await;
    assert!(matches!(esc_status, Err(ServiceError::Forbidden(_))));
    let esc_revoke =
        oxide_services::users::revoke_all_sessions(&ctx, &worker_user, &admin.id).await;
    assert!(matches!(esc_revoke, Err(ServiceError::Forbidden(_))));

    // 5. Revoke all sessions deletes DB session and invalidates token
    oxide_services::users::revoke_all_sessions(&ctx, &admin, &worker.id)
        .await
        .expect("revoke all");
    assert!(matches!(
        verify_session(&ctx, &worker_sess.token).await,
        Err(ServiceError::Unauthorized(_))
    ));

    // 6. Suspend VIP blocks login; reactivate restores login
    oxide_services::users::set_user_status(&ctx, &admin, &vip.id, false)
        .await
        .expect("suspend vip");
    assert!(matches!(
        login(&ctx, "oem_shakibaei", "VipClientPass123!", "id:vip-susp").await,
        Err(ServiceError::Forbidden(_))
    ));
    oxide_services::users::set_user_status(&ctx, &admin, &vip.id, true)
        .await
        .expect("reactivate vip");
    assert!(
        login(&ctx, "oem_shakibaei", "VipClientPass123!", "id:vip-ok")
            .await
            .is_ok()
    );

    // 7. Enable require_sms_verification -> blocks unverified worker; 6-digit OTP + 3-attempt lock works
    oxide_services::settings::update_setting(&ctx, &admin, "require_sms_verification", "true")
        .await
        .expect("enable sms setting");
    assert!(matches!(
        login(&ctx, "karen_bench", "WorkerPass123!", "id:karen-sms").await,
        Err(ServiceError::Forbidden(_))
    ));

    let otp1 = oxide_services::auth::issue_sms_otp(&ctx, "09121112233")
        .await
        .expect("issue otp");
    assert_eq!(otp1.len(), 6);
    assert!(
        oxide_services::auth::verify_sms_otp(&ctx, "09121112233", "000000")
            .await
            .is_err()
    );
    assert!(
        oxide_services::auth::verify_sms_otp(&ctx, "09121112233", "000001")
            .await
            .is_err()
    );
    assert!(matches!(
        oxide_services::auth::verify_sms_otp(&ctx, "09121112233", "000002").await,
        Err(ServiceError::Forbidden(_))
    ));

    let otp2 = oxide_services::auth::issue_sms_otp(&ctx, "09121112233")
        .await
        .expect("reissue otp");
    oxide_services::auth::verify_sms_otp(&ctx, "09121112233", &otp2)
        .await
        .expect("verify otp");
    assert!(
        login(&ctx, "karen_bench", "WorkerPass123!", "id:karen-verified")
            .await
            .is_ok()
    );
}

#[tokio::test]
async fn webauthn_real_es256_verify_and_negative_security_tests() {
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD as B64_URL;
    use ciborium::Value as CborValue;
    use p256::ecdsa::signature::Signer;
    use p256::ecdsa::{Signature, SigningKey};
    use sha2::{Digest, Sha256};

    let db = OxideDb::connect_memory().await.expect("in-memory db");
    let ctx = OxideContext::init(db).await.expect("oxide context");

    claim_super_admin(&ctx, Some("fateh".into()), None, "StrongPass123!".into())
        .await
        .unwrap();
    let sess = login(&ctx, "fateh", "StrongPass123!", "id:fateh-wa")
        .await
        .unwrap();
    let user = verify_session(&ctx, &sess.token).await.unwrap();

    let rp_id = "erp.oxide-tech.com";
    let origin = "https://erp.oxide-tech.com";

    // Generate real P-256 keypair and build COSE ES256 CBOR map
    let mut seed = [0u8; 32];
    rand::fill(&mut seed);
    let sk = SigningKey::from_slice(&seed).expect("p256 key");
    let pt = sk.verifying_key().to_encoded_point(false);
    let cose_map = CborValue::Map(vec![
        (CborValue::Integer(1.into()), CborValue::Integer(2.into())), // kty: EC2
        (
            CborValue::Integer(3.into()),
            CborValue::Integer((-7).into()),
        ), // alg: ES256
        (
            CborValue::Integer((-1).into()),
            CborValue::Integer(1.into()),
        ), // crv: P-256
        (
            CborValue::Integer((-2).into()),
            CborValue::Bytes(pt.x().unwrap().to_vec()),
        ),
        (
            CborValue::Integer((-3).into()),
            CborValue::Bytes(pt.y().unwrap().to_vec()),
        ),
    ]);
    let mut cose_bytes = Vec::new();
    ciborium::into_writer(&cose_map, &mut cose_bytes).unwrap();
    let cred_id = "cred-real-es256-01";

    let reg_ch =
        oxide_services::webauthn::issue_challenge(&ctx, &user.id, "register", rp_id, origin)
            .await
            .unwrap();
    oxide_services::webauthn::register_credential(
        &ctx,
        &user,
        &reg_ch.challenge,
        cred_id,
        &B64_URL.encode(&cose_bytes),
        0,
        rp_id,
        origin,
    )
    .await
    .expect("register ES256 credential");

    let build_assertion =
        |challenge_hex: &str, origin_s: &str, rp_s: &str, flags: u8, count: u32, tamper: bool| {
            let ch_b64 = B64_URL.encode(hex::decode(challenge_hex).unwrap());
            let client_json = serde_json::json!({
                "type": "webauthn.get",
                "challenge": ch_b64,
                "origin": origin_s
            })
            .to_string();
            let mut auth_data = Vec::with_capacity(37);
            auth_data.extend_from_slice(&Sha256::digest(rp_s.as_bytes()));
            auth_data.push(flags);
            auth_data.extend_from_slice(&count.to_be_bytes());
            let mut signed = auth_data.clone();
            signed.extend_from_slice(&Sha256::digest(client_json.as_bytes()));
            let sig: Signature = sk.sign(&signed);
            let mut sig_bytes = sig.to_der().as_bytes().to_vec();
            if tamper && let Some(last) = sig_bytes.last_mut() {
                *last ^= 0xFF;
            }
            oxide_services::webauthn::WebAuthnAssertion {
                credential_id: cred_id.into(),
                client_data_json_b64: B64_URL.encode(client_json.as_bytes()),
                authenticator_data_b64: B64_URL.encode(&auth_data),
                signature_b64: B64_URL.encode(&sig_bytes),
            }
        };

    // 1. Valid assertion with UP+UV and sign_count = 1 succeeds and logs user in
    let ch1 =
        oxide_services::webauthn::issue_challenge(&ctx, "anon", "authenticate", rp_id, origin)
            .await
            .unwrap();
    let a1 = build_assertion(&ch1.challenge, origin, rp_id, 0x05, 1, false);
    let wa_sess =
        oxide_services::auth::login_with_webauthn(&ctx, &ch1.challenge, rp_id, origin, true, &a1)
            .await
            .expect("valid ES256 assertion login");
    assert_eq!(wa_sess.user_id, user.id);

    // 2. Replay / counter rollback (sign_count = 1 <= stored 1) MUST be rejected
    let ch2 =
        oxide_services::webauthn::issue_challenge(&ctx, "anon", "authenticate", rp_id, origin)
            .await
            .unwrap();
    let a2 = build_assertion(&ch2.challenge, origin, rp_id, 0x05, 1, false);
    assert!(matches!(
        oxide_services::auth::login_with_webauthn(&ctx, &ch2.challenge, rp_id, origin, true, &a2)
            .await,
        Err(ServiceError::Unauthorized(_))
    ));

    // 3. Wrong RP_ID hash rejected
    let ch3 =
        oxide_services::webauthn::issue_challenge(&ctx, "anon", "authenticate", rp_id, origin)
            .await
            .unwrap();
    let a3 = build_assertion(&ch3.challenge, origin, "evil.example.com", 0x05, 2, false);
    assert!(matches!(
        oxide_services::auth::login_with_webauthn(&ctx, &ch3.challenge, rp_id, origin, true, &a3)
            .await,
        Err(ServiceError::Unauthorized(_))
    ));

    // 4. Missing UP flag rejected
    let ch4 =
        oxide_services::webauthn::issue_challenge(&ctx, "anon", "authenticate", rp_id, origin)
            .await
            .unwrap();
    let a4 = build_assertion(&ch4.challenge, origin, rp_id, 0x00, 2, false);
    assert!(matches!(
        oxide_services::auth::login_with_webauthn(&ctx, &ch4.challenge, rp_id, origin, true, &a4)
            .await,
        Err(ServiceError::Unauthorized(_))
    ));

    // 5. Tampered signature rejected
    let ch5 =
        oxide_services::webauthn::issue_challenge(&ctx, "anon", "authenticate", rp_id, origin)
            .await
            .unwrap();
    let a5 = build_assertion(&ch5.challenge, origin, rp_id, 0x05, 2, true);
    assert!(matches!(
        oxide_services::auth::login_with_webauthn(&ctx, &ch5.challenge, rp_id, origin, true, &a5)
            .await,
        Err(ServiceError::Unauthorized(_))
    ));
}

#[tokio::test]
async fn webauthn_real_attestation_registration_verified() {
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD as B64_URL;
    use ciborium::Value as CborValue;
    use p256::ecdsa::SigningKey;
    use sha2::{Digest, Sha256};

    let db = OxideDb::connect_memory().await.expect("in-memory db");
    let ctx = OxideContext::init(db).await.expect("oxide context");

    claim_super_admin(&ctx, Some("fateh".into()), None, "StrongPass123!".into())
        .await
        .unwrap();
    let sess = login(&ctx, "fateh", "StrongPass123!", "id:fateh-att")
        .await
        .unwrap();
    let user = verify_session(&ctx, &sess.token).await.unwrap();

    let rp_id = "erp.oxide-tech.com";
    let origin = "https://erp.oxide-tech.com";

    let mut seed = [9u8; 32];
    seed[0] = 17;
    let sk = SigningKey::from_slice(&seed).expect("p256 key");
    let pt = sk.verifying_key().to_encoded_point(false);
    let cose_map = CborValue::Map(vec![
        (CborValue::Integer(1.into()), CborValue::Integer(2.into())),
        (
            CborValue::Integer(3.into()),
            CborValue::Integer((-7).into()),
        ),
        (
            CborValue::Integer((-1).into()),
            CborValue::Integer(1.into()),
        ),
        (
            CborValue::Integer((-2).into()),
            CborValue::Bytes(pt.x().unwrap().to_vec()),
        ),
        (
            CborValue::Integer((-3).into()),
            CborValue::Bytes(pt.y().unwrap().to_vec()),
        ),
    ]);
    let mut cose_bytes = Vec::new();
    ciborium::into_writer(&cose_map, &mut cose_bytes).unwrap();

    let build_att = |ch_hex: &str, origin_s: &str, rp_s: &str, flags: u8| {
        let ch_b64 = B64_URL.encode(hex::decode(ch_hex).unwrap());
        let client_json = serde_json::json!({
            "type": "webauthn.create",
            "challenge": ch_b64,
            "origin": origin_s
        })
        .to_string();
        let cred_id_raw = b"browser-cred-001";
        let mut auth_data = Vec::new();
        auth_data.extend_from_slice(&Sha256::digest(rp_s.as_bytes()));
        auth_data.push(flags); // 0x45 = UP | UV | AT
        auth_data.extend_from_slice(&0u32.to_be_bytes()); // sign_count = 0
        auth_data.extend_from_slice(&[0u8; 16]); // AAGUID
        auth_data.extend_from_slice(&(cred_id_raw.len() as u16).to_be_bytes());
        auth_data.extend_from_slice(cred_id_raw);
        auth_data.extend_from_slice(&cose_bytes);
        let att_obj = CborValue::Map(vec![
            (
                CborValue::Text("fmt".into()),
                CborValue::Text("none".into()),
            ),
            (
                CborValue::Text("authData".into()),
                CborValue::Bytes(auth_data),
            ),
        ]);
        let mut att_bytes = Vec::new();
        ciborium::into_writer(&att_obj, &mut att_bytes).unwrap();
        (
            B64_URL.encode(client_json.as_bytes()),
            B64_URL.encode(&att_bytes),
        )
    };

    // Valid attestationObject registration succeeds and extracts credential_id + COSE key
    let ch_ok =
        oxide_services::webauthn::issue_challenge(&ctx, &user.id, "register", rp_id, origin)
            .await
            .unwrap();
    let (cd_ok, att_ok) = build_att(&ch_ok.challenge, origin, rp_id, 0x45);
    let reg = oxide_services::webauthn::register_credential_verified(
        &ctx,
        &user,
        &ch_ok.challenge,
        rp_id,
        origin,
        true,
        &cd_ok,
        &att_ok,
    )
    .await
    .expect("verified registration");
    assert_eq!(reg.credential_id, B64_URL.encode(b"browser-cred-001"));

    // Wrong RP_ID hash rejected
    let ch_bad_rp =
        oxide_services::webauthn::issue_challenge(&ctx, &user.id, "register", rp_id, origin)
            .await
            .unwrap();
    let (cd_brp, att_brp) = build_att(&ch_bad_rp.challenge, origin, "evil.example.com", 0x45);
    assert!(matches!(
        oxide_services::webauthn::register_credential_verified(
            &ctx,
            &user,
            &ch_bad_rp.challenge,
            rp_id,
            origin,
            true,
            &cd_brp,
            &att_brp,
        )
        .await,
        Err(ServiceError::Unauthorized(_))
    ));

    // Missing UP flag rejected
    let ch_no_up =
        oxide_services::webauthn::issue_challenge(&ctx, &user.id, "register", rp_id, origin)
            .await
            .unwrap();
    let (cd_nup, att_nup) = build_att(&ch_no_up.challenge, origin, rp_id, 0x40);
    assert!(matches!(
        oxide_services::webauthn::register_credential_verified(
            &ctx,
            &user,
            &ch_no_up.challenge,
            rp_id,
            origin,
            true,
            &cd_nup,
            &att_nup,
        )
        .await,
        Err(ServiceError::Unauthorized(_))
    ));
}
