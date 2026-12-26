pub mod dto;
pub mod i18n;
pub mod invariants;
pub mod jalali;
pub mod money;
pub mod rbac;
pub mod validation;

pub use dto::*;
pub use i18n::{is_rtl, t, Lang, UiKey};
pub use invariants::{
    ApprovedStrike, ArchivedBom, BalancedJournal, BasisPoints, InvariantError, LedgerLine,
    NonNegativeQty,
};
pub use jalali::{
    gregorian_to_jalali, is_jalali_leap_year, jalali_month_days, jalali_to_gregorian,
    GregorianDate, JalaliDate,
};
pub use money::{
    format_irr, format_money, irr_to_toman, toman_to_irr, verify_double_entry_balanced,
    CurrencyDisplay, MoneyError, Rial, RialSum,
};
pub use rbac::{
    can_access_route, default_route_for_role, role_has_permission, user_has_permission, AppRoute,
    Permission, Role, ALL_VALID_PERMISSIONS,
};
pub use validation::{
    is_safe_backup_remote_target, is_safe_csv_filename, is_valid_email, is_valid_iran_phone,
    is_valid_sayadi_id, is_valid_telegram_chat_id, normalize_digits_to_ascii, normalize_username,
    validate_non_negative_rial, validate_positive_qty,
};
