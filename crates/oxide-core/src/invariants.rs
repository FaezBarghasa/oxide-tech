//! Compile-time conservation newtypes enforcing Oxide-OS domain invariants:
//! - `BasisPoints(i32)` (`10_000 = 100.00%`)
//! - `NonNegativeQty(u64)` (rejects underflow)
//! - `BalancedJournal` (private constructor verifying `SUM(debit) == SUM(credit)`)
//! - `ApprovedStrike` (conflict-of-interest lock: Strike > 3 requires Operations or SuperAdmin)
//! - `ArchivedBom<T>` (strictly read-only wrapper preventing post-archive mutation)

use crate::money::{MoneyError, Rial, RialSum, verify_double_entry_balanced};
use crate::rbac::Role;
use serde::{Deserialize, Serialize};
use std::fmt;

/// Integer basis points (`10_000 = 100.00%`, `150 = 1.50%`, `1_500 = 15.00%`).
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize,
)]
#[serde(transparent)]
pub struct BasisPoints(pub i32);

impl BasisPoints {
    pub const ZERO: Self = Self(0);
    pub const HUNDRED_PCT: Self = Self(10_000);

    pub const fn new(bps: i32) -> Self {
        Self(bps)
    }

    pub const fn as_i32(self) -> i32 {
        self.0
    }

    /// Computes `amount * (10_000 + self.0) / 10_000` with integer half-away-from-zero rounding.
    pub fn apply_markup_to_rial(self, amount: Rial) -> Result<Rial, MoneyError> {
        let total_bps = (10_000i64)
            .checked_add(self.0 as i64)
            .ok_or(MoneyError::Overflow)?;
        amount.apply_bps(total_bps)
    }

    /// Computes `amount * self.0 / 10_000` with integer half-away-from-zero rounding.
    pub fn portion_of_rial(self, amount: Rial) -> Result<Rial, MoneyError> {
        amount.apply_bps(self.0 as i64)
    }
}

/// Strict non-negative integer inventory quantity preventing negative stock balances.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize,
)]
#[serde(transparent)]
pub struct NonNegativeQty(pub u64);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InvariantError {
    QuantityOverflow,
    InsufficientStock { available: u64, requested: u64 },
    StrikeApprovalUnauthorized { strike_number: u32, role: Role },
    EmptyStrikeReason,
    Money(MoneyError),
}

impl From<MoneyError> for InvariantError {
    fn from(err: MoneyError) -> Self {
        Self::Money(err)
    }
}

impl fmt::Display for InvariantError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::QuantityOverflow => write!(f, "Quantity integer overflow"),
            Self::InsufficientStock {
                available,
                requested,
            } => write!(
                f,
                "Insufficient stock: available={available}, requested={requested}"
            ),
            Self::StrikeApprovalUnauthorized {
                strike_number,
                role,
            } => write!(
                f,
                "Strike #{strike_number} wage deduction requires Operations or SuperAdmin approval (got {role:?})"
            ),
            Self::EmptyStrikeReason => write!(f, "Strike approval reason cannot be empty"),
            Self::Money(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for InvariantError {}

impl NonNegativeQty {
    pub const ZERO: Self = Self(0);

    pub const fn new(qty: u64) -> Self {
        Self(qty)
    }

    pub const fn as_u64(self) -> u64 {
        self.0
    }

    pub fn checked_add(self, rhs: u64) -> Result<Self, InvariantError> {
        self.0
            .checked_add(rhs)
            .map(Self)
            .ok_or(InvariantError::QuantityOverflow)
    }

    pub fn checked_sub(self, rhs: u64) -> Result<Self, InvariantError> {
        self.0
            .checked_sub(rhs)
            .map(Self)
            .ok_or(InvariantError::InsufficientStock {
                available: self.0,
                requested: rhs,
            })
    }
}

/// Single double-entry journal line denominated in exact integer Iranian Rials.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LedgerLine {
    pub account_code: String,
    pub debit: Rial,
    pub credit: Rial,
}

/// Proof-carrying double-entry journal entry.
/// Its inner lines are private and can only be built through `BalancedJournal::try_new`,
/// guaranteeing `SUM(debit) == SUM(credit)` at compile time.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BalancedJournal {
    lines: Vec<LedgerLine>,
    total: RialSum,
}

impl BalancedJournal {
    pub fn try_new(lines: Vec<LedgerLine>) -> Result<Self, InvariantError> {
        let debits: Vec<Rial> = lines.iter().map(|l| l.debit).collect();
        let credits: Vec<Rial> = lines.iter().map(|l| l.credit).collect();
        let total = verify_double_entry_balanced(&debits, &credits)?;
        Ok(Self { lines, total })
    }

    pub fn lines(&self) -> &[LedgerLine] {
        &self.lines
    }

    pub fn total(&self) -> RialSum {
        self.total
    }
}

/// Proof-carrying quality strike authorization record.
/// Strikes 1..=3 are advisory warnings. Strikes > 3 enforce a conflict-of-interest lock:
/// only `Role::Operations` or `Role::SuperAdmin` (e.g., Faez/Monib/Fateh) may approve a deduction.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ApprovedStrike {
    strike_number: u32,
    operator_id: String,
    approver_role: Role,
    reason: String,
    wage_deduction_authorized: bool,
}

impl ApprovedStrike {
    pub fn approve(
        strike_number: u32,
        operator_id: impl Into<String>,
        approver_role: Role,
        reason: impl Into<String>,
    ) -> Result<Self, InvariantError> {
        let reason = reason.into().trim().to_string();
        if reason.is_empty() {
            return Err(InvariantError::EmptyStrikeReason);
        }
        let wage_deduction_authorized = strike_number > 3;
        if wage_deduction_authorized
            && !matches!(approver_role, Role::Operations | Role::SuperAdmin)
        {
            return Err(InvariantError::StrikeApprovalUnauthorized {
                strike_number,
                role: approver_role,
            });
        }
        Ok(Self {
            strike_number,
            operator_id: operator_id.into(),
            approver_role,
            reason,
            wage_deduction_authorized,
        })
    }

    pub fn strike_number(&self) -> u32 {
        self.strike_number
    }

    pub fn operator_id(&self) -> &str {
        &self.operator_id
    }

    pub fn approver_role(&self) -> Role {
        self.approver_role
    }

    pub fn reason(&self) -> &str {
        &self.reason
    }

    pub fn wage_deduction_authorized(&self) -> bool {
        self.wage_deduction_authorized
    }
}

/// Strictly immutable wrapper for archived ECO BOM revisions.
/// Exposes only shared references (`&T`); no mutable accessor exists.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ArchivedBom<T> {
    inner: T,
}

impl<T> ArchivedBom<T> {
    pub fn freeze(inner: T) -> Self {
        Self { inner }
    }

    pub fn get(&self) -> &T {
        &self.inner
    }
}

impl<T> AsRef<T> for ArchivedBom<T> {
    fn as_ref(&self) -> &T {
        &self.inner
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn basis_points_and_qty_invariants() {
        assert_eq!(
            BasisPoints::new(1_500).apply_markup_to_rial(Rial(1_000_000)),
            Ok(Rial(1_150_000))
        );
        assert_eq!(
            BasisPoints::new(250).portion_of_rial(Rial(2_000_000)),
            Ok(Rial(50_000))
        );
        let q = NonNegativeQty::new(10);
        assert_eq!(q.checked_sub(4), Ok(NonNegativeQty(6)));
        assert!(matches!(
            q.checked_sub(11),
            Err(InvariantError::InsufficientStock {
                available: 10,
                requested: 11
            })
        ));
    }

    #[test]
    fn balanced_journal_private_constructor() {
        let ok = BalancedJournal::try_new(vec![
            LedgerLine {
                account_code: "1101".into(),
                debit: Rial(500_000),
                credit: Rial::ZERO,
            },
            LedgerLine {
                account_code: "4101".into(),
                debit: Rial::ZERO,
                credit: Rial(500_000),
            },
        ]);
        assert_eq!(ok.expect("balanced").total(), RialSum(500_000));

        let bad = BalancedJournal::try_new(vec![
            LedgerLine {
                account_code: "1101".into(),
                debit: Rial(500_000),
                credit: Rial::ZERO,
            },
            LedgerLine {
                account_code: "4101".into(),
                debit: Rial::ZERO,
                credit: Rial(499_999),
            },
        ]);
        assert!(matches!(
            bad,
            Err(InvariantError::Money(MoneyError::UnbalancedLedger {
                diff: 1,
                ..
            }))
        ));
    }

    #[test]
    fn approved_strike_conflict_of_interest_lock() {
        let warn = ApprovedStrike::approve(2, "karen", Role::Worker, "Solder bridge");
        assert!(!warn.expect("advisory strike").wage_deduction_authorized());

        let blocked = ApprovedStrike::approve(4, "karen", Role::Worker, "Self-approved");
        assert!(matches!(
            blocked,
            Err(InvariantError::StrikeApprovalUnauthorized {
                strike_number: 4,
                ..
            })
        ));

        let ok = ApprovedStrike::approve(4, "karen", Role::Operations, "Reviewed by Faez");
        assert!(ok.expect("ops approved").wage_deduction_authorized());
    }

    #[test]
    fn archived_bom_is_read_only() {
        let archived = ArchivedBom::freeze("Rev 2.3");
        assert_eq!(*archived.as_ref(), "Rev 2.3");
    }
}
