use crate::server_fns::{list_cms_entries_action, run_sla_sweep_now_action};
use crate::{AppState, AuthRequiredCard, Route, WorkspaceChrome};
use dioxus::prelude::*;

#[component]
pub fn Admin() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "مرکز کنترل سیستم و CMS"
            } else {
                "System Control Center & CMS"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let cms = use_server_future(list_cms_entries_action)?;
            rsx! {
                div { style: "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;",
                    div {
                        h1 { style: "margin:0 0 6px;font-size:1.65rem;", if is_fa { "مرکز کنترل سیستم و CMS" } else { "System Control Center & CMS" } }
                        p { style: "margin:0;color:var(--text-muted);", if is_fa { "اجرای دستی SLA دو مرحله‌ای و مدیریت محتوای دوزبانه." } else { "Manual two-step SLA sweep and bilingual headless CMS entries." } }
                    }
                    button {
                        class: "ox-btn ox-btn-primary", r#type: "button",
                        onclick: move |_| {
                            spawn(async move {
                                match run_sla_sweep_now_action().await {
                                    Ok(m) => feedback.set(Some((true, m))),
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "اجرای پایش SLA" } else { "Run SLA Sweep Now" }
                    }
                }
                if let Some((ok, msg)) = feedback.read().as_ref() {
                    div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
                }
                match &*cms.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-table-wrap",
                            table { class: "ox-table",
                                thead { tr { th { "Slug" } th { "FA Title" } th { "EN Title" } th { "Datasheet" } } }
                                tbody {
                                    for c in rows {
                                        tr {
                                            td { class: "ox-mono", "{c.slug}" }
                                            td { "{c.title_fa}" }
                                            td { "{c.title_en}" }
                                            td { class: "ox-mono", "{c.datasheet_url}" }
                                        }
                                    }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                    None => rsx! { div { class: "ox-card", "..." } },
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Admin {}, {content} } }
}
