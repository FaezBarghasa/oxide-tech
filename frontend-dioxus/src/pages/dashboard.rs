use crate::api::{api_post_json, flush_offline_timer_queue, logout_user};
use crate::models::Lang;
use serde_json::json;
use crate::pages::tabs::{
    admin_users::{SettingsAuditTab, UsersRbacTab},
    crm_vip::{CrmV2Tab, VipPortalTab},
    exec_bi::ExecutiveBiTab,
    logistics_hr_cms::{LogisticsRfqTab, ProjectsHrCalTab, TelemetryCommsCmsTab},
    mes_workbench::MesWorkbenchTab,
    ops_wms::{OpsSalesTab, WmsMrpTab},
    pricing_accounting::{AccountingV2Tab, PricingTab},
};
use crate::state::AppStore;
use crate::Route;
use dioxus::prelude::*;

#[derive(Clone, Copy, PartialEq, Eq)]
enum WorkspaceTab {
    ExecutiveBi,
    OpsSales,
    WmsMrp,
    MesWorkbench,
    Pricing,
    AccountingV2,
    CrmV2,
    VipPortal,
    LogisticsRfq,
    ProjectsHrCal,
    TelemetryCommsCms,
    UsersRbac,
    SettingsAudit,
}

#[component]
pub fn WorkspacePage() -> Element {
    let mut store = AppStore::use_store();
    let nav = use_navigator();
    let lang = *store.lang.read();
    let session = store.session.read().clone();

    let Some(sess) = session else {
        nav.push(Route::Login {});
        return rsx! { div {} };
    };

    let token = sess.token.clone();
    let effective_role = store.effective_role();
    let is_super_admin = store.is_super_admin();

    let default_tab = if store.has_permission("analytics:executive") {
        WorkspaceTab::ExecutiveBi
    } else if store.has_permission("ops:inventory") {
        WorkspaceTab::OpsSales
    } else if store.has_permission("finance:view") {
        WorkspaceTab::AccountingV2
    } else if store.has_permission("workorders:execute") {
        WorkspaceTab::MesWorkbench
    } else {
        WorkspaceTab::VipPortal
    };

    let mut active_tab = use_signal(move || default_tab);
    let mut mobile_sheet_open = use_signal(|| false);

    let nav_items: Vec<(WorkspaceTab, &'static str, &'static str, &'static str, bool)> = vec![
        (WorkspaceTab::ExecutiveBi, "BI", "هوش تجاری و BI", "Executive BI", store.has_permission("analytics:executive")),
        (WorkspaceTab::OpsSales, "OPS", "عملیات، SLA و BOM", "Ops, SLA & BOM", store.has_permission("ops:inventory")),
        (WorkspaceTab::WmsMrp, "WMS", "انبار WMS و MRP", "WMS & MRP", store.has_permission("ops:inventory")),
        (WorkspaceTab::MesWorkbench, "MES", "MES، آندون و تست", "MES & Test Jig", store.has_permission("workorders:execute")),
        (WorkspaceTab::Pricing, "CRC", "قیمت‌گذاری نامتقارن", "Asymmetric Pricing", store.has_permission("pricing:master")),
        (WorkspaceTab::AccountingV2, "ACC", "حسابداری v2 و چک صیادی", "Accounting v2", store.has_permission("finance:view")),
        (WorkspaceTab::CrmV2, "CRM", "CRM v2 مشتریان OEM", "CRM v2 & Leads", store.has_permission("ops:inventory")),
        (WorkspaceTab::VipPortal, "VIP", "پورتال و سبد VIP", "VIP OEM Portal", store.has_permission("vip:catalog") || is_super_admin),
        (WorkspaceTab::LogisticsRfq, "LOG", "لجستیک و RFQ", "Logistics & RFQs", store.has_permission("ops:inventory")),
        (WorkspaceTab::ProjectsHrCal, "R&D", "R&D، HR و کالیبراسیون", "R&D, HR & Calibrations", store.has_permission("ops:inventory") || store.has_permission("workorders:execute")),
        (WorkspaceTab::TelemetryCommsCms, "IOT", "تله‌متری، پیامک و CMS", "Telemetry, Comms & CMS", store.has_permission("analytics:executive") || store.has_permission("ops:inventory")),
        (WorkspaceTab::UsersRbac, "USR", "کاربران و RBAC", "Users & RBAC", store.has_permission("users:view")),
        (WorkspaceTab::SettingsAudit, "SYS", "تنظیمات و ممیزی", "Settings & Audit", store.has_permission("audit:view")),
    ];

    let allowed_items: Vec<(WorkspaceTab, &'static str, &'static str, &'static str)> = nav_items
        .into_iter()
        .filter(|(_, _, _, _, allowed)| *allowed)
        .map(|(t, c, fa, en, _)| (t, c, fa, en))
        .collect();

    let dock_items: Vec<(WorkspaceTab, &'static str, &'static str, &'static str)> =
        allowed_items.iter().take(4).copied().collect();

    let current_tab = *active_tab.read();
    let active_label = allowed_items
        .iter()
        .find(|(t, _, _, _)| *t == current_tab)
        .map(|(_, _, fa, en)| lang.pick(fa, en))
        .unwrap_or("Oxide-OS");

    let tok_logout = token.clone();
    let on_logout = move |_| {
        let t = tok_logout.clone();
        let l = *store.lang.read();
        spawn(async move {
            logout_user(&t, l).await;
            store.preview_role.set(None);
            store.session.set(None);
            nav.push(Route::Login {});
        });
    };

    let tok_logout_sheet = token.clone();
    let on_logout_sheet = move |_| {
        let t = tok_logout_sheet.clone();
        let l = *store.lang.read();
        mobile_sheet_open.set(false);
        spawn(async move {
            logout_user(&t, l).await;
            store.preview_role.set(None);
            store.session.set(None);
            nav.push(Route::Login {});
        });
    };

    rsx! {
        div { style: "min-height: 100vh; display: flex; flex-direction: column;",
            // Compact Workspace Topbar (54px mobile, 64px desktop)
            header { class: "topbar",
                div { class: "container topbar-inner", style: "max-width: 100%;",
                    div { style: "display: flex; align-items: center; gap: 10px; min-width: 0;",
                        Link { to: Route::Index {}, class: "brand-wordmark", "Oxide-OS" }
                        span { class: "meta-sep", "/" }
                        span { style: "font-size: 0.84rem; font-weight: 500; color: var(--ink-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;",
                            "{active_label}"
                        }
                        span { class: "desktop-only mono", style: "font-size: 0.76rem; color: var(--ink-muted);",
                            "· {sess.user.full_name_en} ({effective_role})"
                        }
                    }

                    div { style: "display: flex; align-items: center; gap: 8px; flex-shrink: 0;",
                        // Super Admin Role-Preview Switcher (Desktop inline; Mobile in Bottom Sheet)
                        if is_super_admin {
                            {
                                let tok_pr = token.clone();
                                rsx! {
                                    select {
                                        class: "select desktop-only",
                                        style: "width: auto; min-height: 34px; padding: 4px 10px; font-size: 0.78rem;",
                                        value: "{effective_role}",
                                        onchange: move |ev| {
                                            let val = ev.value();
                                            let t = tok_pr.clone();
                                            let l = *store.lang.read();
                                            if val == "super_admin" {
                                                store.preview_role.set(None);
                                            } else {
                                                store.preview_role.set(Some(val.clone()));
                                            }
                                            spawn(async move {
                                                let _ = api_post_json("/api/auth/preview-role", Some(&t), &json!({ "role": val }), l).await;
                                            });
                                        },
                                        option { value: "super_admin", "View: Super Admin" }
                                        option { value: "operations", "Preview: Operations" }
                                        option { value: "accountant", "Preview: Accountant" }
                                        option { value: "worker", "Preview: Worker" }
                                        option { value: "vip_client", "Preview: VIP OEM" }
                                        option { value: "visitor", "Preview: Visitor" }
                                    }
                                }
                            }
                        }

                        button {
                            class: "btn-ghost",
                            style: "padding: 6px 10px; font-size: 0.78rem; min-height: 38px;",
                            onclick: move |_| {
                                let next = if *store.lang.read() == Lang::Fa { Lang::En } else { Lang::Fa };
                                store.lang.set(next);
                            },
                            {lang.pick("EN", "فا")}
                        }
                        button {
                            class: "btn-ghost desktop-only",
                            style: "padding: 6px 10px; font-size: 0.78rem; min-height: 38px;",
                            onclick: on_logout,
                            {lang.pick("خروج", "Sign Out")}
                        }
                        button {
                            class: "btn-ghost mobile-only",
                            style: "padding: 6px 12px; font-size: 0.78rem; min-height: 40px;",
                            onclick: move |_| mobile_sheet_open.set(true),
                            {lang.pick("ماژول‌ها", "Menu")}
                        }
                    }
                }
            }

            // Responsive ERP Shell: Desktop Sidebar + Fluid Main Canvas
            div { class: "ws-layout", style: "flex: 1; min-height: 0;",
                aside { class: "ws-sidebar",
                    for (tab, code, lbl_fa, lbl_en) in allowed_items.iter().copied() {
                        button {
                            class: if current_tab == tab { "ws-nav-item active" } else { "ws-nav-item" },
                            onclick: move |_| active_tab.set(tab),
                            span { {lang.pick(lbl_fa, lbl_en)} }
                            span { class: "mono", style: "font-size: 0.7rem; color: var(--ink-muted);", "{code}" }
                        }
                    }
                }

                main { class: "ws-main",
                    if *store.is_offline.read() || *store.pending_offline_count.read() > 0 {
                        {
                            let tok_sync = token.clone();
                            let pending_n = *store.pending_offline_count.read();
                            let offline_now = *store.is_offline.read();
                            rsx! {
                                div { style: "padding: 8px 16px; border-bottom: 1px solid var(--hairline); background: rgba(217,119,6,0.12); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;",
                                    span { class: "mono state-copper", style: "font-size: 0.78rem;",
                                        if offline_now {
                                            {format!("{} · {} queued", lang.pick("حالت آفلاین کارگاه فعال است", "Offline Workshop Mode Active"), pending_n)}
                                        } else {
                                            {format!("{} ({})", lang.pick("رویدادهای آفلاین آماده همگام‌سازی", "Pending offline events ready to sync"), pending_n)}
                                        }
                                    }
                                    if pending_n > 0 {
                                        button {
                                            class: "btn-primary",
                                            style: "padding: 4px 10px; font-size: 0.74rem; min-height: 32px;",
                                            onclick: move |_| {
                                                let t = tok_sync.clone();
                                                let l = *store.lang.read();
                                                spawn(async move {
                                                    let (_synced, rem) = flush_offline_timer_queue(&t, l).await;
                                                    store.pending_offline_count.set(rem);
                                                    if rem == 0 {
                                                        store.is_offline.set(false);
                                                    }
                                                });
                                            },
                                            {lang.pick("همگام‌سازی فوری", "Sync Now")}
                                        }
                                    }
                                }
                            }
                        }
                    }
                    div { class: "ws-content",
                        match current_tab {
                            WorkspaceTab::ExecutiveBi => rsx! { ExecutiveBiTab { token: token.clone(), lang } },
                            WorkspaceTab::OpsSales => rsx! { OpsSalesTab { token: token.clone(), lang } },
                            WorkspaceTab::WmsMrp => rsx! { WmsMrpTab { token: token.clone(), lang } },
                            WorkspaceTab::MesWorkbench => rsx! { MesWorkbenchTab { token: token.clone(), lang } },
                            WorkspaceTab::Pricing => rsx! { PricingTab { token: token.clone(), lang } },
                            WorkspaceTab::AccountingV2 => rsx! { AccountingV2Tab { token: token.clone(), lang } },
                            WorkspaceTab::CrmV2 => rsx! { CrmV2Tab { token: token.clone(), lang } },
                            WorkspaceTab::VipPortal => rsx! { VipPortalTab { token: token.clone(), lang } },
                            WorkspaceTab::LogisticsRfq => rsx! { LogisticsRfqTab { token: token.clone(), lang } },
                            WorkspaceTab::ProjectsHrCal => rsx! { ProjectsHrCalTab { token: token.clone(), lang } },
                            WorkspaceTab::TelemetryCommsCms => rsx! { TelemetryCommsCmsTab { token: token.clone(), lang } },
                            WorkspaceTab::UsersRbac => rsx! { UsersRbacTab { token: token.clone(), lang } },
                            WorkspaceTab::SettingsAudit => rsx! { SettingsAuditTab { token: token.clone(), lang, is_admin: store.has_permission("users:manage") } },
                        }
                    }
                }
            }

            // Mobile Thumb-Zone Fixed Bottom Dock (<= 58px + safe-area)
            nav { class: "ws-mobile-dock",
                for (tab, code, lbl_fa, lbl_en) in dock_items.iter().copied() {
                    button {
                        class: if current_tab == tab { "ws-dock-btn active" } else { "ws-dock-btn" },
                        onclick: move |_| active_tab.set(tab),
                        span { class: "ws-dock-code", "{code}" }
                        span { style: "max-width: 100%; overflow: hidden; text-overflow: ellipsis;", {lang.pick(lbl_fa, lbl_en)} }
                    }
                }
                button {
                    class: if *mobile_sheet_open.read() || !dock_items.iter().any(|(t, _, _, _)| *t == current_tab) { "ws-dock-btn active" } else { "ws-dock-btn" },
                    onclick: move |_| mobile_sheet_open.set(true),
                    span { class: "ws-dock-code", "ALL" }
                    span { {lang.pick("ماژول‌ها", "Modules")} }
                }
            }

            // Mobile Slide-Up Bottom Sheet Drawer
            if *mobile_sheet_open.read() {
                div {
                    class: "ws-sheet-backdrop",
                    onclick: move |_| mobile_sheet_open.set(false),
                    div {
                        class: "ws-sheet",
                        onclick: move |e| e.stop_propagation(),
                        div { class: "ws-sheet-handle" }
                        div { style: "display: flex; align-items: center; justify-content: space-between; padding-bottom: 8px; border-bottom: 1px solid var(--hairline);",
                            div {
                                div { style: "font-weight: 600; font-size: 0.92rem;", "{sess.user.full_name_en}" }
                                div { class: "mono", style: "font-size: 0.74rem; color: var(--copper);", "{effective_role}" }
                            }
                            button {
                                class: "btn-ghost",
                                style: "padding: 6px 12px; font-size: 0.78rem;",
                                onclick: move |_| mobile_sheet_open.set(false),
                                {lang.pick("بستن", "Close")}
                            }
                        }

                        if is_super_admin {
                            {
                                let tok_pr_m = token.clone();
                                rsx! {
                                    div {
                                        label { class: "field-label", {lang.pick("پیش‌نمایش نقش مدیر کل", "Super Admin Role Preview")} }
                                        select {
                                            class: "select",
                                            value: "{effective_role}",
                                            onchange: move |ev| {
                                                let val = ev.value();
                                                let t = tok_pr_m.clone();
                                                let l = *store.lang.read();
                                                if val == "super_admin" {
                                                    store.preview_role.set(None);
                                                } else {
                                                    store.preview_role.set(Some(val.clone()));
                                                }
                                                spawn(async move {
                                                    let _ = api_post_json("/api/auth/preview-role", Some(&t), &json!({ "role": val }), l).await;
                                                });
                                            },
                                            option { value: "super_admin", "View: Super Admin" }
                                            option { value: "operations", "Preview: Operations" }
                                            option { value: "accountant", "Preview: Accountant" }
                                            option { value: "worker", "Preview: Worker" }
                                            option { value: "vip_client", "Preview: VIP OEM" }
                                            option { value: "visitor", "Preview: Visitor" }
                                        }
                                    }
                                }
                            }
                        }

                        div { style: "display: flex; flex-direction: column; gap: 4px;",
                            for (tab, code, lbl_fa, lbl_en) in allowed_items.iter().copied() {
                                button {
                                    class: if current_tab == tab { "ws-nav-item active" } else { "ws-nav-item" },
                                    style: "min-height: 44px;",
                                    onclick: move |_| {
                                        active_tab.set(tab);
                                        mobile_sheet_open.set(false);
                                    },
                                    span { {lang.pick(lbl_fa, lbl_en)} }
                                    span { class: "mono", style: "font-size: 0.72rem; color: var(--ink-muted);", "{code}" }
                                }
                            }
                        }

                        div { style: "padding-top: 10px; border-top: 1px solid var(--hairline); display: flex; gap: 8px;",
                            Link {
                                to: Route::Index {},
                                class: "btn-ghost",
                                style: "flex: 1;",
                                {lang.pick("صفحه معرفی", "Landing Page")}
                            }
                            button {
                                class: "btn-ghost",
                                style: "flex: 1; color: var(--crimson);",
                                onclick: on_logout_sheet,
                                {lang.pick("خروج از حساب", "Sign Out")}
                            }
                        }
                    }
                }
            }
        }
    }
}

