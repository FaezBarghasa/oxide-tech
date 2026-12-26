use dioxus::prelude::*;

/// Accessible slide-over sub-drawer for rich detail views, Non-VAT invoices,
/// and printable party statements without losing scroll context.
#[component]
pub fn SlideDrawer(
    title: String,
    open: Signal<bool>,
    children: Element,
) -> Element {
    if !*open.read() {
        return rsx! {};
    }
    rsx! {
        div {
            class: "ox-drawer-backdrop",
            onclick: move |_| open.set(false),
            aside {
                class: "ox-drawer-panel",
                role: "dialog",
                aria_label: "{title}",
                onclick: move |e| e.stop_propagation(),
                div { class: "ox-drawer-head",
                    h3 { style: "margin:0;font-size:1.1rem;", "{title}" }
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        aria_label: "Close",
                        onclick: move |_| open.set(false),
                        "✕"
                    }
                }
                div { class: "ox-drawer-body", {children} }
            }
        }
    }
}
