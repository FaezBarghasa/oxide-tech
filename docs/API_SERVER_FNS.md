# Server Functions API Reference (`oxide-ui`)

All RPC endpoints are implemented as Dioxus 0.7 `#[server]` functions in [crates/oxide-ui/src/server_fns.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-ui/src/server_fns.rs). Dioxus registers hashed POST paths under `/api/<fn_name><hash>`.

---

## 1. Public Endpoints

| Function | Inputs | Returns | Status Codes | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `get_health()` | — | `HealthSnapshot { status, db_ok }` | `200`, `500` | Strips engine/version fingerprint |
| `get_bootstrap_status()` | — | `BootstrapInfo { admin_claim_required, sms_required }` | `200`, `500` | Controls `/login` claim vs login mode |
| `list_kits_action()` | — | `Vec<KitSummary>` | `200`, `500` | Public catalog for `/` and `/vip-portal` |
| `claim_admin_action` | `(username: Option<String>, phone: Option<String>, password: String)` | `()` | `200`, `400`, `409`, `500` | Atomic one-time claim; persists optional `phone`; audits `users` |
| `login_action` | `(identifier: String, password: String)` | `SessionInfo` | `200`, `401`, `429`, `500` | Sets `oxide_session` `HttpOnly; SameSite=Lax` cookie; token **omitted** from body |
| `logout_action()` | — | `()` | `200`, `500` | Invalidates cache + DB session row + clears cookie (`Max-Age=0`) |

---

## 2. Authenticated & RBAC-Gated Endpoints

All endpoints below read `Cookie: oxide_session=<token>` exclusively via `read_session_cookie()` (`FullstackContext::extract::<HeaderMap, _>()`). Zero `token` arguments exist in any signature.

| Function | Required Gate | Inputs | Returns | Status Codes | Audit Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `get_session_action()` | Valid cookie | — | `SessionInfo` | `200`, `401` | — |
| `get_executive_summary_action()` | `AppRoute::Executive` | — | `ExecutiveSummary` | `200`, `401`, `403`, `500` | — (exposes `architecture` only here) |
| `list_audit_logs_action()` | `AppRoute::Executive` | — | `Vec<AuditLogSummary>` | `200`, `401`, `403`, `500` | — (`type::string(id) AS id`, limit 12) |
| `list_parts_action()` | `AppRoute::Ops` | — | `Vec<PartSummary>` | `200`, `401`, `403`, `500` | — |
| `adjust_part_stock_action` | `AppRoute::Ops` | `(part_code: String, delta: i64)` | `i64` (new qty) | `200`, `401`, `403`, `404`, `500` | `"تعدیل موجودی انبار"` (after `RETURN VALUE`) |
| `list_workorders_action()` | `AppRoute::Workbench` | — | `Vec<WorkorderSummary>` | `200`, `401`, `403`, `500` | — |
| `update_workorder_progress_action` | `AppRoute::Workbench` | `(wo_id: String, qty_done: i64, status: String)` | `()` | `200`, `400`, `401`, `403`, `404`, `500` | `"بروزرسانی پیشرفت دستور کار"` (after `RETURN VALUE`) |
| `admin_verify_phone_action` | `super_admin` | `(target_user_id: String, verified: bool)` | `()` | `200`, `401`, `403`, `404`, `500` | Handled by `oxide_services::users` |

Valid `status` values for `update_workorder_progress_action`: `"IN_PROGRESS"`, `"DONE"`, `"PAUSED"`.

---

## 3. Shared Error Envelope

Errors serialize as Dioxus `ServerFnError::ServerError { code, message, details: None }`, preserving native HTTP status codes in the HTTP response header itself (verified via Playwright network inspection).
