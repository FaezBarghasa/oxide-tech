use crate::money::{MoneyError, Rial};

pub fn normalize_username(raw: &str) -> String {
    raw.trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .collect()
}

pub fn is_valid_email(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.len() < 5 || trimmed.len() > 128 || trimmed.contains(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = trimmed.split_once('@') else {
        return false;
    };
    !local.is_empty() && domain.contains('.') && !domain.starts_with('.') && !domain.ends_with('.')
}

/// Validates Iranian mobile phone formats (`09XXXXXXXXX`, `+989XXXXXXXXX`, `989XXXXXXXXX`).
pub fn is_valid_iran_phone(raw: &str) -> bool {
    let digits: String = raw
        .trim()
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '+')
        .collect();
    if let Some(rest) = digits.strip_prefix("+98") {
        rest.len() == 10 && rest.starts_with('9') && rest.chars().all(|c| c.is_ascii_digit())
    } else if let Some(rest) = digits.strip_prefix("98") {
        rest.len() == 10 && rest.starts_with('9') && rest.chars().all(|c| c.is_ascii_digit())
    } else {
        digits.len() == 11 && digits.starts_with("09") && digits.chars().all(|c| c.is_ascii_digit())
    }
}

/// Validates optional rclone/rsync backup remote target strings against shell metacharacters.
pub fn is_safe_backup_remote_target(target: &str) -> bool {
    if target.is_empty() {
        return true;
    }
    if target.len() > 256 {
        return false;
    }
    target.chars().all(|c| {
        c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '@' | '/' | '+' | '-')
    })
}

pub fn is_valid_telegram_chat_id(chat_id: &str) -> bool {
    if chat_id.is_empty() {
        return true;
    }
    if chat_id.len() > 64 {
        return false;
    }
    chat_id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '@' | '_' | '-'))
}

pub fn validate_non_negative_rial(amount: Rial) -> Result<Rial, MoneyError> {
    if amount.0 < 0 {
        Err(MoneyError::NegativeNotAllowed(amount.0))
    } else {
        Ok(amount)
    }
}

pub fn validate_positive_qty(qty: i64) -> Result<i64, &'static str> {
    if qty <= 0 {
        Err("Quantity must be greater than zero")
    } else {
        Ok(qty)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_phone_and_backup_validation() {
        assert!(is_valid_iran_phone("09123069848"));
        assert!(is_valid_iran_phone("+989355085393"));
        assert!(!is_valid_iran_phone("12345"));
        assert!(is_valid_email("faez@oxide-tech.com"));
        assert!(!is_valid_email("not-an-email"));
        assert!(is_safe_backup_remote_target("s3:oxide-backups/prod"));
        assert!(!is_safe_backup_remote_target("s3:bucket; rm -rf /"));
    }
}
