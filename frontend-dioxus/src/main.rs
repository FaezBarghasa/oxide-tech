mod api;
mod browser_bridge;
mod components;
mod models;
mod pages;
mod state;

use crate::pages::{dashboard::WorkspacePage, index::IndexPage, login::LoginPage};
use crate::state::{sync_document_lang, AppStore};
use dioxus::prelude::*;

const OXIDE_CSS: Asset = asset!("/assets/oxide.css");

#[derive(Routable, Clone, Debug, PartialEq)]
pub enum Route {
    #[route("/")]
    Index {},
    #[route("/login")]
    Login {},
    #[route("/workspace")]
    Workspace {},
}

#[component]
fn Index() -> Element {
    rsx! { IndexPage {} }
}

#[component]
fn Login() -> Element {
    rsx! { LoginPage {} }
}

#[component]
fn Workspace() -> Element {
    rsx! { WorkspacePage {} }
}

#[component]
fn App() -> Element {
    let store = AppStore::provide();

    use_effect(move || {
        sync_document_lang(*store.lang.read());
    });

    use_effect(move || {
        browser_bridge::register_service_worker();
    });

    rsx! {
        document::Stylesheet { href: OXIDE_CSS }
        document::Link { rel: "manifest", href: "/assets/manifest.webmanifest" }
        document::Link { rel: "icon", href: "/assets/icon.svg" }
        document::Link { rel: "apple-touch-icon", href: "/assets/apple-touch-icon.png" }
        Router::<Route> {}
    }
}

fn main() {
    dioxus::launch(App);
}
