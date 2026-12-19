// Single source of truth moved to `crates/oxide-shared` (Pure Rust Workspace Track C).
// Re-exported here to preserve existing route imports with zero logic duplication.
pub use oxide_shared::math::*;
pub use oxide_shared::money::{
    format_irr, format_money, irr_to_toman, toman_to_irr, verify_double_entry_balanced,
    CurrencyDisplay, MoneyError, Rial, RialSum,
};
