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
    let second = claim_super_admin(&ctx, Some("hacker".into()), None, "HackerPass123!".into()).await;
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
    assert!(still_ok.is_ok(), "attacker bad logins must not lock out admin");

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
