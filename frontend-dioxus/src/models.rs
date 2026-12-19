// Single source of truth: re-exported directly from `crates/oxide-shared`.
// Eliminates DTO drift between `backend-rust` and `frontend-dioxus`.
pub use oxide_shared::dto::{
    AdminSettingItem, AdminSettingsResponse, ApiError, BootstrapStatus, ChannelReadiness,
    HardwareCatalogItem, Lang, PurchaseEvaluateResponse, RealtimeEvent, ScaleReadiness,
    SettingsPatchMap, StoredSession, UserProfile, WmsForecastRow, HARDWARE_CATALOG,
};
pub use oxide_shared::jalali::{
    gregorian_to_jalali, jalali_to_gregorian, GregorianDate, JalaliDate,
};
pub use oxide_shared::money::{
    format_irr, format_money, irr_to_toman, toman_to_irr, CurrencyDisplay, Rial, RialSum,
};
