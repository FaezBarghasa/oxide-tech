# Security & Authentication Architecture

Oxide-OS v2.0 enforces fail-closed authentication, role-based access control (RBAC), native HTTP error semantics, and audited mutations inside a single trusted Rust process.

---

## 1. Session Lifecycle (Cookie-Only Authority)

- **Zero `localStorage` tokens:** Client WASM never stores or reads raw session tokens.
- **Zero token in response JSON:** `SessionInfo` intentionally omits the session token string.
- **Cookie attributes:** Set on `login_action` via `FullstackContext::add_response_header(SET_COOKIE, ...)`:
  ```text
  oxide_session=<64-hex-chars>; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800[; Secure]
  ```
  Enable `; Secure` in HTTPS production with `OXIDE_COOKIE_SECURE=true`.
- **Storage at rest:** Only `SHA-256(token)` is persisted in `sessions.token_hash` (unique index `idx_sessions_hash`).
- **Cache invalidation:** `logout_action` removes the hash from `OxideContext.auth_cache` (`DashMap`), deletes the row from `sessions`, and overwrites the cookie with `Max-Age=0`.
- **Account status check:** Both `login()` and `verify_session()` reject users where `status != "active"`.

---

## 2. Password Hashing & Rate Limiting

| Control | Implementation | Location |
| :--- | :--- | :--- |
| Password KDF | `scrypt` executed on `tokio::task::spawn_blocking` (never blocks async executor) | [security.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/security.rs), [auth.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/auth.rs) |
| Token Entropy | 32 random bytes (`rand`) hex-encoded to 64 chars | `security::generate_session_token()` |
| Rate Limit Key | Per-identifier key `format!("id:{}", identifier.trim().to_ascii_lowercase())` with dynamic `max_login_attempts` (default `10`, clamped `3..=1000` as `u32`) | [server_fns/auth_exec.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-ui/src/server_fns/auth_exec.rs), [auth.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/auth.rs) |
| Dynamic Auth Settings | `require_sms_verification` (default `false`), `allow_webauthn_biometrics` (`true`), `session_ttl_hours` (`12`), `max_login_attempts` (`10`) read live from `system_settings` | [auth.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/auth.rs) |
| Admin User Creation | `create_user(...)` requires `users:manage`, hashes passwords off-thread, audits creation, and works with SMS disabled | [users.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/users.rs) |
| WebAuthn Browser Bridge + Anti-Replay | Browser `navigator.credentials.{create,get}` plus server-side single-use CSPRNG challenges (5-min TTL, origin/purpose/owner checks) and strictly monotonic `sign_count` rollback protection *(COSE/ECDSA signature verification awaits `webauthn-rs` at TLS `RP_ID` deployment)* | [browser_bridge.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-ui/src/browser_bridge.rs), [webauthn.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/webauthn.rs) |
| Audit Log Tamper Verification | Deterministic SHA-256 hash-chain helpers (`compute_chain_hash`, `verify_hash_chain`) detecting any modified or broken link | [audit.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/audit.rs) |
| Production Env Guard | Fail-closed startup exit if `OXIDE_ENV=production` and `SESSION_SECRET` is missing or `< 32` bytes | [src/main.rs](file:///home/jrad/WebstormProjects/oxide-tech/src/main.rs) |
| Initial Admin Claim | Atomic conditional update `WHERE role = 'super_admin' AND password_hash IS NONE RETURN type::string(id) AS id` — second claim always returns `HTTP 409` | [auth.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/auth.rs) |
| Phone Persistence | Optional admin phone collected on `/login` claim form is persisted on `users.phone` | [auth.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-services/src/auth.rs) |

---

## 3. Native HTTP Status Code Mapping

Dioxus `#[server]` functions map `ServiceError` directly to `ServerFnError::ServerError { code, message, details: None }`:

| `ServiceError` Variant | HTTP Status | Example Trigger |
| :--- | :--- | :--- |
| `BadRequest` | `400` | Invalid workorder status, password `< 8` chars |
| `Unauthorized` | `401` | Missing/invalid cookie, wrong credentials, inactive user |
| `Forbidden` | `403` | Authenticated user lacks `AppRoute` permission |
| `NotFound` | `404` | Unknown `part_code` or `wo_id` on write |
| `Conflict` | `409` | Double `claim_super_admin` attempt |
| `RateLimited(s)` | `429` | Brute-force login threshold exceeded |
| `Internal` | `500` | Unexpected database/runtime error |

---

## 4. Public vs Protected Surface

- **Public endpoints:** `get_health()` (returns `{ status, db_ok }` **only** — engine/version fingerprint stripped), `get_bootstrap_status()`, `list_kits_action()`, `login_action()`, `claim_admin_action()`, `logout_action()`.
- **Authenticated / RBAC-gated:** Every ERP read/write calls `require_route_access(AppRoute::...)` server-side before querying SurrealDB:
  - `AppRoute::Executive` → `get_executive_summary_action` (includes engine diagnostics), `list_audit_logs_action`
  - `AppRoute::Ops` → `list_parts_action`, `adjust_part_stock_action`
  - `AppRoute::Workbench` → `list_workorders_action`, `update_workorder_progress_action`
  - `AppRoute::VipPortal` → owner-scoped `get_my_vip_portal_action`, `place_my_vip_orders_action` (authoritative server-side kit pricing), `upload_my_bank_slip_action` (403 on cross-OEM IDOR), `generate_my_invoice_pdf_action`
  - `super_admin` only → `admin_verify_phone_action`

---

## 5. Audit Logging Integrity Rule

> **Never log unconfirmed writes.** Every mutation (`adjust_part_stock_action`, `update_workorder_progress_action`, `claim_super_admin`) uses `RETURN VALUE ...` and returns `404`/`409` if zero rows were updated **before** calling `ctx.record_audit(...)`.

---

## 6. Hardening Checklist for Production

- [x] Fail-closed `SESSION_SECRET` ($\ge 32$ bytes) guard active when `OXIDE_ENV=production`.
- [ ] Set `OXIDE_COOKIE_SECURE=true` behind TLS reverse proxy (Caddy/Nginx).
- [ ] Run initial `/login` Super Admin claim immediately after first deploy; verify subsequent claims return `HTTP 409`.
- [ ] Restrict reverse-proxy access to `SURREALDB_*` storage directory (`0700` owned by service user).
- [ ] Enforce cgroup/memory limits on the host (SurrealKV 4.1.5 logs large default cache/memtable capacities on startup).
