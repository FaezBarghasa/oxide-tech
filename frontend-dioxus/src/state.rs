use crate::api::load_stored_session;
use crate::models::{Lang, StoredSession};
use dioxus::prelude::*;

#[derive(Clone, Copy)]
pub struct AppStore {
    pub lang: Signal<Lang>,
    pub session: Signal<Option<StoredSession>>,
    pub active_product_idx: Signal<usize>,
    pub preview_role: Signal<Option<String>>,
}

impl AppStore {
    pub fn provide() -> Self {
        let store = Self {
            lang: use_signal(|| Lang::Fa),
            session: use_signal(load_stored_session),
            active_product_idx: use_signal(|| 0usize),
            preview_role: use_signal(|| Option::<String>::None),
        };
        use_context_provider(|| store);
        store
    }

    pub fn use_store() -> Self {
        use_context::<Self>()
    }

    pub fn token(&self) -> Option<String> {
        self.session.read().as_ref().map(|s| s.token.clone())
    }

    pub fn actual_role(&self) -> String {
        self.session
            .read()
            .as_ref()
            .map(|s| s.user.role.clone())
            .unwrap_or_default()
    }

    pub fn effective_role(&self) -> String {
        let actual = self.actual_role();
        if actual == "super_admin" {
            if let Some(ref pr) = *self.preview_role.read() {
                if !pr.is_empty() {
                    return pr.clone();
                }
            }
        }
        actual
    }

    pub fn is_super_admin(&self) -> bool {
        self.actual_role() == "super_admin"
    }

    pub fn has_permission(&self, perm: &str) -> bool {
        let guard = self.session.read();
        let Some(sess) = guard.as_ref() else {
            return false;
        };
        let actual = sess.user.role.as_str();
        let preview = self.preview_role.read().clone();
        if actual == "super_admin" {
            let effective = preview.as_deref().unwrap_or("super_admin");
            return oxide_shared::rbac::user_has_permission(effective, None, perm);
        }
        oxide_shared::rbac::user_has_permission(
            actual,
            sess.user.custom_permissions.as_deref(),
            perm,
        )
    }
}

/// Synchronizes `<html lang="..." dir="...">` immediately when language toggles.
pub fn sync_document_lang(lang: Lang) {
    if let Some(window) = web_sys::window() {
        if let Some(doc) = window.document() {
            if let Some(root) = doc.document_element() {
                let _ = root.set_attribute("lang", lang.code());
                let _ = root.set_attribute("dir", lang.dir());
            }
        }
    }
}
