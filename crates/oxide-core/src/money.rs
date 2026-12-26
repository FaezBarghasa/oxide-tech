use serde::{Deserialize, Serialize};
use std::fmt;
use std::ops::{Add, Neg, Sub};

/// Exact integer Iranian Rial (IRR) accounting unit.
/// Eliminates IEEE-754 floating-point drift across BOM costing, payroll, and double-entry GL.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize,
)]
#[serde(transparent)]
pub struct Rial(pub i64);

/// 128-bit accumulator for multi-line General Ledger trial balances and fiscal-year rollups.
/// Guarantees zero overflow even across multi-trillion Rial ledgers.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize,
)]
#[serde(transparent)]
pub struct RialSum(pub i128);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum CurrencyDisplay {
    Irr,
    Toman,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MoneyError {
    Overflow,
    NegativeNotAllowed(i64),
    UnbalancedLedger {
        total_debit: RialSum,
        total_credit: RialSum,
        diff: i128,
    },
    EmptyJournalEntry,
}

impl fmt::Display for MoneyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            MoneyError::Overflow => write!(f, "Integer overflow in Rial monetary calculation"),
            MoneyError::NegativeNotAllowed(v) => {
                write!(f, "Negative Rial amount is not allowed: {}", v)
            }
            MoneyError::UnbalancedLedger {
                total_debit,
                total_credit,
                diff,
            } => write!(
                f,
                "Double-entry imbalance: debit={} IRR, credit={} IRR (diff={})",
                total_debit.0, total_credit.0, diff
            ),
            MoneyError::EmptyJournalEntry => {
                write!(f, "Journal entry must contain at least one line")
            }
        }
    }
}

impl std::error::Error for MoneyError {}

impl Rial {
    pub const ZERO: Self = Self(0);

    pub const fn new(irr: i64) -> Self {
        Self(irr)
    }

    pub const fn from_toman(toman: i64) -> Self {
        Self(toman.saturating_mul(10))
    }

    pub const fn as_i64(self) -> i64 {
        self.0
    }

    pub const fn as_i128(self) -> i128 {
        self.0 as i128
    }

    pub fn to_toman_rounded(self) -> i64 {
        irr_to_toman(self.0)
    }

    pub fn checked_add(self, rhs: Self) -> Result<Self, MoneyError> {
        self.0
            .checked_add(rhs.0)
            .map(Self)
            .ok_or(MoneyError::Overflow)
    }

    pub fn checked_sub(self, rhs: Self) -> Result<Self, MoneyError> {
        self.0
            .checked_sub(rhs.0)
            .map(Self)
            .ok_or(MoneyError::Overflow)
    }

    pub fn checked_mul(self, qty: i64) -> Result<Self, MoneyError> {
        self.0
            .checked_mul(qty)
            .map(Self)
            .ok_or(MoneyError::Overflow)
    }

    pub const fn saturating_add(self, rhs: Self) -> Self {
        Self(self.0.saturating_add(rhs.0))
    }

    pub const fn saturating_sub(self, rhs: Self) -> Self {
        Self(self.0.saturating_sub(rhs.0))
    }

    pub const fn saturating_mul(self, qty: i64) -> Self {
        Self(self.0.saturating_mul(qty))
    }

    pub const fn abs(self) -> Self {
        Self(self.0.saturating_abs())
    }

    /// Applies an integer basis-points adjustment (10_000 bps = 100%, 1_500 bps = +15% CRC buffer)
    /// using 128-bit half-away-from-zero rounding so monetary math never uses floating point.
    pub fn apply_bps(self, bps: i64) -> Result<Self, MoneyError> {
        let num = (self.0 as i128)
            .checked_mul(bps as i128)
            .ok_or(MoneyError::Overflow)?;
        let rounded = if num >= 0 {
            (num + 5_000) / 10_000
        } else {
            (num - 5_000) / 10_000
        };
        i64::try_from(rounded)
            .map(Self)
            .map_err(|_| MoneyError::Overflow)
    }

    pub fn format(self, display: CurrencyDisplay) -> String {
        format_money(self.0, display)
    }
}

impl RialSum {
    pub const ZERO: Self = Self(0);

    pub const fn from_rial(r: Rial) -> Self {
        Self(r.0 as i128)
    }

    pub fn checked_add(self, rhs: Rial) -> Result<Self, MoneyError> {
        self.0
            .checked_add(rhs.0 as i128)
            .map(Self)
            .ok_or(MoneyError::Overflow)
    }

    pub fn try_into_rial(self) -> Result<Rial, MoneyError> {
        i64::try_from(self.0)
            .map(Rial)
            .map_err(|_| MoneyError::Overflow)
    }
}

impl From<i64> for Rial {
    fn from(value: i64) -> Self {
        Self(value)
    }
}

impl From<Rial> for i64 {
    fn from(value: Rial) -> Self {
        value.0
    }
}

impl Add for Rial {
    type Output = Self;
    fn add(self, rhs: Self) -> Self::Output {
        self.saturating_add(rhs)
    }
}

impl Sub for Rial {
    type Output = Self;
    fn sub(self, rhs: Self) -> Self::Output {
        self.saturating_sub(rhs)
    }
}

impl Neg for Rial {
    type Output = Self;
    fn neg(self) -> Self::Output {
        Self(self.0.saturating_neg())
    }
}

impl fmt::Display for Rial {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} IRR", format_irr(self.0))
    }
}

pub fn toman_to_irr(toman: i64) -> i64 {
    toman.saturating_mul(10)
}

/// Exact integer half-away-from-zero conversion from Rial to Toman (1 Toman = 10 IRR).
pub fn irr_to_toman(irr: i64) -> i64 {
    let n = irr as i128;
    if n >= 0 {
        ((n + 5) / 10) as i64
    } else {
        ((n - 5) / 10) as i64
    }
}

pub fn format_irr(value: i64) -> String {
    let neg = value < 0;
    let s = value.unsigned_abs().to_string();
    let mut out = String::with_capacity(s.len() + s.len() / 3 + 1);
    for (idx, ch) in s.chars().rev().enumerate() {
        if idx > 0 && idx % 3 == 0 {
            out.push(',');
        }
        out.push(ch);
    }
    let formatted: String = out.chars().rev().collect();
    if neg {
        format!("-{}", formatted)
    } else {
        formatted
    }
}

pub fn format_money(amount_irr: i64, display: CurrencyDisplay) -> String {
    match display {
        CurrencyDisplay::Irr => format!("{} IRR", format_irr(amount_irr)),
        CurrencyDisplay::Toman => format!("{} T", format_irr(irr_to_toman(amount_irr))),
    }
}

/// Enforces strict Iranian & IFRS double-entry accounting invariant:
/// `SUM(debits) == SUM(credits)` using 128-bit integer arithmetic with non-negative lines.
pub fn verify_double_entry_balanced(
    debits: &[Rial],
    credits: &[Rial],
) -> Result<RialSum, MoneyError> {
    if debits.is_empty() && credits.is_empty() {
        return Err(MoneyError::EmptyJournalEntry);
    }
    let mut total_debit = RialSum::ZERO;
    for &d in debits {
        if d.0 < 0 {
            return Err(MoneyError::NegativeNotAllowed(d.0));
        }
        total_debit = total_debit.checked_add(d)?;
    }
    let mut total_credit = RialSum::ZERO;
    for &c in credits {
        if c.0 < 0 {
            return Err(MoneyError::NegativeNotAllowed(c.0));
        }
        total_credit = total_credit.checked_add(c)?;
    }
    if total_debit != total_credit {
        return Err(MoneyError::UnbalancedLedger {
            total_debit,
            total_credit,
            diff: total_debit.0 - total_credit.0,
        });
    }
    Ok(total_debit)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rial_toman_exact_conversions() {
        assert_eq!(toman_to_irr(150_000), 1_500_000);
        assert_eq!(irr_to_toman(1_500_000), 150_000);
        assert_eq!(irr_to_toman(15), 2);
        assert_eq!(irr_to_toman(-15), -2);
        assert_eq!(format_irr(12_345_678), "12,345,678");
        assert_eq!(format_money(1_500_000, CurrencyDisplay::Toman), "150,000 T");
        assert_eq!(
            format_money(1_500_000, CurrencyDisplay::Irr),
            "1,500,000 IRR"
        );
    }

    #[test]
    fn test_double_entry_invariant() {
        let debits = [Rial(10_000_000), Rial(5_000_000)];
        let credits = [Rial(15_000_000)];
        assert_eq!(
            verify_double_entry_balanced(&debits, &credits),
            Ok(RialSum(15_000_000))
        );

        let unbalanced = verify_double_entry_balanced(&[Rial(10_000_000)], &[Rial(9_999_999)]);
        assert!(matches!(
            unbalanced,
            Err(MoneyError::UnbalancedLedger { diff: 1, .. })
        ));
    }

    #[test]
    fn test_bps_crc_buffer_math() {
        // +15% CRC buffer = 11_500 bps
        assert_eq!(Rial(1_000_000).apply_bps(11_500), Ok(Rial(1_150_000)));
    }
}
