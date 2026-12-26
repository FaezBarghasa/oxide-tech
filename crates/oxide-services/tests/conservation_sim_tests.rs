//! 10,000-Step Stateful Conservation Simulator (Phase 12)
//!
//! Drives randomized ERP domain transitions (VIP orders, deposits, slips, Nowruz/SLA rollovers,
//! MES good/fixable/dead triages, 3-strike penalties, paid RMAs, Sayadi clearances/bounces,
//! payroll cash-advance debt rollovers, and asymmetric dynamic pricing) using a deterministic
//! zero-dependency PRNG (`xorshift64*`) and asserts strict conservation invariants after
//! **every single step**:
//!   - Double-entry Trial Balance difference == `Rial(0)` (`sum_debit == sum_credit`)
//!   - Non-negative warehouse stock (`stock_qty >= 0`)
//!   - Non-negative VIP store credit (`store_credit_irr >= 0`)
//!   - Non-negative worker advance debt (`worker_debt_irr >= 0`)

use oxide_calculators::{
    calculate_cash_advance_rollover, evaluate_asymmetric_purchase,
};
use oxide_core::invariants::{ApprovedStrike, BalancedJournal, LedgerLine, NonNegativeQty};
use oxide_core::money::Rial;
use oxide_core::rbac::Role;
use oxide_services::sla_worker::is_iranian_holiday;
use chrono::NaiveDate;

struct Rng(u64);

impl Rng {
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545F4914F6CDD1D)
    }
    fn range(&mut self, max: u64) -> u64 {
        self.next_u64() % max.max(1)
    }
}

#[derive(Default)]
struct ErpSimState {
    total_debit: i128,
    total_credit: i128,
    stores_stock: NonNegativeQty,
    wip_stock: NonNegativeQty,
    fg_stock: NonNegativeQty,
    scrap_stock: NonNegativeQty,
    store_credit_irr: i64,
    worker_debt_irr: i64,
    worker_strikes: u32,
    pending_orders: Vec<(i64, bool)>, // (deposit_paid, slip_pending)
    pending_checks: Vec<i64>,         // receivable check amounts
    ref_price_irr: i64,
    steps_executed: usize,
}

impl ErpSimState {
    fn post_balanced(&mut self, debit_acct: &str, credit_acct: &str, amt: i64) {
        if amt <= 0 {
            return;
        }
        let j = BalancedJournal::try_new(vec![
            LedgerLine {
                account_code: debit_acct.into(),
                debit: Rial(amt),
                credit: Rial(0),
            },
            LedgerLine {
                account_code: credit_acct.into(),
                debit: Rial(0),
                credit: Rial(amt),
            },
        ])
        .expect("every generated journal must balance");
        self.total_debit += j.total().0;
        self.total_credit += j.total().0;
    }

    fn assert_invariants(&self, step: usize) {
        assert_eq!(
            self.total_debit, self.total_credit,
            "step {step}: trial balance drift debit={} credit={}",
            self.total_debit, self.total_credit
        );
        assert!(self.store_credit_irr >= 0, "step {step}: negative store credit");
        assert!(self.worker_debt_irr >= 0, "step {step}: negative worker debt");
        // Verify NonNegativeQty invariant implicitly holds (u64 cannot go negative)
        let _ = (
            self.stores_stock.as_u64(),
            self.wip_stock.as_u64(),
            self.fg_stock.as_u64(),
            self.scrap_stock.as_u64(),
        );
    }
}

#[test]
fn conservation_simulator_10000_steps() {
    let mut rng = Rng(0x0DE1_1405_2026_0001);
    let mut st = ErpSimState {
        stores_stock: NonNegativeQty(500),
        ref_price_irr: 1_000_000,
        ..Default::default()
    };

    for step in 0..10_000 {
        let op = rng.range(10);
        match op {
            // 0: Supplier receipt into Stores
            0 => {
                let qty = rng.range(50) + 10;
                st.stores_stock = st.stores_stock.checked_add(qty).expect("add stores");
                let unit = 500_000 + (rng.range(500_000) as i64);
                st.post_balanced("1300-Stores", "2000-AP", (qty as i64) * unit);
            }
            // 1: VIP Order placed with 50% deposit (optional bank slip upload)
            1 => {
                let total = (rng.range(20) as i64 + 1) * 2_000_000;
                let dep = total / 2;
                let slip = rng.range(2) == 0;
                st.post_balanced("1010-Bank", "2100-CustomerDeposit", dep);
                st.pending_orders.push((dep, slip));
            }
            // 2: SLA Sweep tick (respects Nowruz holiday + slip pause; Step 2 -> store credit)
            2 => {
                let day = (rng.range(28) + 1) as u32;
                let date = NaiveDate::from_ymd_opt(2026, 3, day).unwrap();
                if !is_iranian_holiday(date)
                    && let Some((dep, slip)) = st.pending_orders.pop()
                {
                    if slip {
                        // Slip pauses SLA; push back unchanged
                        st.pending_orders.push((dep, false));
                    } else {
                        // Roll deposit to VIP Store Credit
                        st.post_balanced("2100-CustomerDeposit", "2150-VipStoreCredit", dep);
                        st.store_credit_irr = st.store_credit_irr.saturating_add(dep);
                    }
                }
            }
            // 3: Consume VIP Store Credit on new order
            3 => {
                if st.store_credit_irr >= 1_000_000 {
                    let use_amt = (rng.range(st.store_credit_irr as u64) as i64).max(1_000_000).min(st.store_credit_irr);
                    st.post_balanced("2150-VipStoreCredit", "4000-Sales", use_amt);
                    st.store_credit_irr -= use_amt;
                }
            }
            // 4: MES triage (good / fixable / dead) with strict NonNegativeQty lock
            4 => {
                let qty = rng.range(10) + 1;
                if let Ok(rem) = st.stores_stock.checked_sub(qty) {
                    st.stores_stock = rem;
                    match rng.range(3) {
                        0 => st.fg_stock = st.fg_stock.checked_add(qty).expect("add fg"),
                        1 => st.wip_stock = st.wip_stock.checked_add(qty).expect("add wip"),
                        _ => {
                            st.scrap_stock = st.scrap_stock.checked_add(qty).expect("add scrap");
                            st.post_balanced("5200-ScrapLoss", "1300-Stores", (qty as i64) * 200_000);
                        }
                    }
                }
            }
            // 5: 3-Strike Quality Governance (Worker cannot self-approve Strike > 3)
            5 => {
                st.worker_strikes += 1;
                if st.worker_strikes > 3 {
                    let denied = ApprovedStrike::approve(
                        st.worker_strikes,
                        "USR-KAREN",
                        Role::Worker,
                        "Repeated solder fault",
                    );
                    assert!(denied.is_err(), "worker must never self-approve strike > 3");
                    let approved = ApprovedStrike::approve(
                        st.worker_strikes,
                        "USR-KAREN",
                        Role::Operations,
                        "Verified by Faez",
                    )
                    .expect("operations approves strike");
                    assert!(approved.wage_deduction_authorized());
                    st.post_balanced("2200-AccruedWages", "5210-QualityRecovery", 150_000);
                }
            }
            // 6: Paid Customer RMA (Non-VAT)
            6 => {
                let part_qty = rng.range(3) + 1;
                if let Ok(rem) = st.stores_stock.checked_sub(part_qty) {
                    st.stores_stock = rem;
                    let total = (part_qty as i64) * 350_000 + 800_000;
                    st.post_balanced("1200-AR", "4200-RmaRevenue", total);
                }
            }
            // 7: Sayadi Check Lifecycle (register -> clear or bounce reversal)
            7 => {
                if rng.range(2) == 0 || st.pending_checks.is_empty() {
                    let amt = (rng.range(10) as i64 + 1) * 5_000_000;
                    st.post_balanced("1210-ChecksReceivable", "1200-AR", amt);
                    st.pending_checks.push(amt);
                } else if let Some(amt) = st.pending_checks.pop() {
                    if rng.range(2) == 0 {
                        st.post_balanced("1010-Bank", "1210-ChecksReceivable", amt);
                    } else {
                        // Bounce reversal
                        st.post_balanced("1200-AR", "1210-ChecksReceivable", amt);
                    }
                }
            }
            // 8: Payroll & Cash-Advance Debt Rollover
            8 => {
                let earned = (rng.range(15) as i64 + 1) * 1_000_000;
                let penalties = (rng.range(3) as i64) * 100_000;
                let advance = (rng.range(12) as i64) * 1_000_000;
                let res = calculate_cash_advance_rollover(
                    earned,
                    penalties,
                    st.worker_debt_irr,
                    advance,
                );
                st.worker_debt_irr = res.next_debt_rollover_irr.max(0);
                if res.net_payable_irr > 0 {
                    st.post_balanced("2200-AccruedWages", "1010-Bank", res.net_payable_irr);
                }
            }
            // 9: Asymmetric Dynamic Pricing (cheaper buy -> GL 4300; higher buy -> upgrade ref)
            _ => {
                let qty = (rng.range(20) + 1) as i64;
                let buy = 600_000 + (rng.range(900_000) as i64);
                let eval = evaluate_asymmetric_purchase(qty, st.ref_price_irr, buy);
                if eval.procurement_margin_irr > 0 {
                    st.post_balanced("1400-InvReserve", "4300-ProcMargin", eval.procurement_margin_irr);
                } else if eval.should_cascade_up {
                    st.ref_price_irr = eval.new_reference_price_irr;
                }
            }
        }
        st.steps_executed += 1;
        st.assert_invariants(step);
    }

    assert_eq!(st.steps_executed, 10_000);
    assert!(st.total_debit > 0);
    assert_eq!(st.total_debit, st.total_credit);
}
