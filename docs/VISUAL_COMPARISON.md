# Visual Comparison — Legacy TS/React vs Rust (`oxide-os` v2.0)

Side-by-side reference gallery comparing every captured route of **Legacy TS/React (`legacy/v1-ts-react/`)** against **Pure Rust (`oxide-os` v2.0, Dioxus 0.7 fullstack)**.

> **Capture Note:** Legacy TS/React screenshots (`docs/assets/screenshots/legacy/`) were captured unauthenticated in `compare_1to1/`, so protected routes (`/executive`, `/ops`, `/workbench`, `/vip-portal`) redirected to the `/login` gate. Rust screenshots show both public and live authenticated states backed by embedded SurrealDB 4.1.5 (`mem://`).

---

## 1. Desktop Routes (`1440×900`)

### `/` — Public Showcase (FA / RTL)
| Legacy TS/React | Rust (`oxide-os` v2.0) |
| :---: | :---: |
| ![Legacy Desktop Home](assets/screenshots/legacy/desktop-home.png) | ![Rust Desktop Home FA](assets/screenshots/desktop-home-fa.png) |

### `/` — Public Showcase (EN / LTR — Rust v2.0)
![Rust Desktop Home EN](assets/screenshots/desktop-home-en.png)

### `/login` — Initial Super Admin Claim & Auth
| Legacy TS/React | Rust (`oxide-os` v2.0) |
| :---: | :---: |
| ![Legacy Desktop Login](assets/screenshots/legacy/desktop-login.png) | ![Rust Desktop Login](assets/screenshots/desktop-login.png) |

### `/executive` — Executive Dashboard & Audit Log
| Legacy TS/React (Auth Redirect) | Rust (FA / RTL) | Rust (EN / LTR) |
| :---: | :---: | :---: |
| ![Legacy Executive](assets/screenshots/legacy/desktop-executive.png) | ![Rust Executive FA](assets/screenshots/desktop-executive-fa.png) | ![Rust Executive EN](assets/screenshots/desktop-executive-en.png) |

### `/ops` — Operations & Warehouse Inventory
| Legacy TS/React (Auth Redirect) | Rust (`+10` / `-1` Live Mutation) |
| :---: | :---: |
| ![Legacy Ops](assets/screenshots/legacy/desktop-ops.png) | ![Rust Ops](assets/screenshots/desktop-ops.png) |

### `/workbench` — SMT Shop-Floor Workbench
| Legacy TS/React (Auth Redirect) | Rust (Live Workorder Controls) |
| :---: | :---: |
| ![Legacy Workbench](assets/screenshots/legacy/desktop-workbench.png) | ![Rust Workbench](assets/screenshots/desktop-workbench.png) |

### `/vip-portal` — OEM Partner Catalog
| Legacy TS/React (Auth Redirect) | Rust (Public OEM Catalog) |
| :---: | :---: |
| ![Legacy VIP Portal](assets/screenshots/legacy/desktop-vip-portal.png) | ![Rust VIP Portal](assets/screenshots/desktop-vip-portal.png) |

### `404` — Not Found (Rust v2.0)
![Rust 404](assets/screenshots/desktop-404.png)

---

## 2. Mobile Routes (`390×844`)

### `/` — Mobile Home
| Legacy TS/React | Rust (`oxide-os` v2.0) |
| :---: | :---: |
| ![Legacy Mobile Home](assets/screenshots/legacy/mobile-home.png) | ![Rust Mobile Home](assets/screenshots/mobile-home.png) |

### `/login` — Mobile Auth
| Legacy TS/React | Rust (`oxide-os` v2.0) |
| :---: | :---: |
| ![Legacy Mobile Login](assets/screenshots/legacy/mobile-login.png) | ![Rust Mobile Login](assets/screenshots/mobile-login.png) |

### `/vip-portal` — Mobile Workspace Topbar & Drawer (Rust v2.0)
| Sticky Topbar | Open Drawer |
| :---: | :---: |
| ![Rust Mobile VIP Portal](assets/screenshots/mobile-vip-portal.png) | ![Rust Mobile VIP Drawer](assets/screenshots/mobile-vip-drawer.png) |
