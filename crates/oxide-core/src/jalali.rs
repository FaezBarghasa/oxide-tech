use serde::{Deserialize, Serialize};
use std::fmt;

/// Iranian Solar Hijri (Jalali / Shamsi) calendar date.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct JalaliDate {
    pub year: i32,
    pub month: u8,
    pub day: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct GregorianDate {
    pub year: i32,
    pub month: u8,
    pub day: u8,
}

pub const JALALI_MONTHS_FA: [&str; 12] = [
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
];

pub const JALALI_MONTHS_EN: [&str; 12] = [
    "Farvardin",
    "Ordibehesht",
    "Khordad",
    "Tir",
    "Mordad",
    "Shahrivar",
    "Mehr",
    "Aban",
    "Azar",
    "Dey",
    "Bahman",
    "Esfand",
];

/// Determines whether a Jalali year is a leap year (Kabiseh) using the 33-year astronomical cycle
/// verified across Iranian fiscal years 1343..=1472 (including 1399, 1403, 1408).
pub fn is_jalali_leap_year(jy: i32) -> bool {
    matches!(jy.rem_euclid(33), 1 | 5 | 9 | 13 | 17 | 22 | 26 | 30)
}

pub fn jalali_month_days(jy: i32, jm: u8) -> u8 {
    match jm {
        1..=6 => 31,
        7..=11 => 30,
        12 => {
            if is_jalali_leap_year(jy) {
                30
            } else {
                29
            }
        }
        _ => 0,
    }
}

fn gregorian_to_jdn(g: GregorianDate) -> i64 {
    let y = g.year as i64;
    let m = g.month as i64;
    let d = g.day as i64;
    let a = (14 - m) / 12;
    let y2 = y + 4800 - a;
    let m2 = m + 12 * a - 3;
    d + (153 * m2 + 2) / 5 + 365 * y2 + y2 / 4 - y2 / 100 + y2 / 400 - 32045
}

fn jdn_to_gregorian(jdn: i64) -> GregorianDate {
    let a = jdn + 32044;
    let b = (4 * a + 3) / 146097;
    let c = a - (146097 * b) / 4;
    let d = (4 * c + 3) / 1461;
    let e = c - (1461 * d) / 4;
    let m = (5 * e + 2) / 153;
    let day = (e - (153 * m + 2) / 5 + 1) as u8;
    let month = (m + 3 - 12 * (m / 10)) as u8;
    let year = (100 * b + d - 4800 + m / 10) as i32;
    GregorianDate { year, month, day }
}

fn jalali_year_start_jdn(year: i32) -> i64 {
    // Anchor: 1400-01-01 == 2021-03-21
    const ANCHOR_YEAR: i32 = 1400;
    const ANCHOR_JDN: i64 = 2459295;
    let mut jdn = ANCHOR_JDN;
    if year >= ANCHOR_YEAR {
        for y in ANCHOR_YEAR..year {
            jdn += if is_jalali_leap_year(y) { 366 } else { 365 };
        }
    } else {
        for y in year..ANCHOR_YEAR {
            jdn -= if is_jalali_leap_year(y) { 366 } else { 365 };
        }
    }
    jdn
}

fn jalali_to_jdn(j: JalaliDate) -> i64 {
    let mdays = if j.month <= 7 {
        ((j.month as i64) - 1) * 31
    } else {
        ((j.month as i64) - 1) * 30 + 6
    };
    jalali_year_start_jdn(j.year) + mdays + (j.day as i64) - 1
}

fn jdn_to_jalali(jdn: i64) -> JalaliDate {
    let mut year = 1400 + ((jdn - 2459295) as f64 / 365.24219878).floor() as i32;
    while jalali_year_start_jdn(year + 1) <= jdn {
        year += 1;
    }
    while jalali_year_start_jdn(year) > jdn {
        year -= 1;
    }
    let yday = jdn - jalali_year_start_jdn(year) + 1;
    let (month, day) = if yday <= 186 {
        (((yday - 1) / 31 + 1) as u8, ((yday - 1) % 31 + 1) as u8)
    } else {
        (((yday - 187) / 30 + 7) as u8, ((yday - 187) % 30 + 1) as u8)
    };
    JalaliDate { year, month, day }
}

pub fn gregorian_to_jalali(g: GregorianDate) -> JalaliDate {
    jdn_to_jalali(gregorian_to_jdn(g))
}

pub fn jalali_to_gregorian(j: JalaliDate) -> GregorianDate {
    jdn_to_gregorian(jalali_to_jdn(j))
}

impl JalaliDate {
    pub fn new(year: i32, month: u8, day: u8) -> Option<Self> {
        if !(1..=12).contains(&month) {
            return None;
        }
        let max_d = jalali_month_days(year, month);
        if day < 1 || day > max_d {
            return None;
        }
        Some(Self { year, month, day })
    }

    pub fn fiscal_year_code(self) -> String {
        format!("FY-{}", self.year)
    }

    /// Returns inclusive `(start, end)` dates for a Jalali fiscal year (e.g. `1405/01/01..=1405/12/29`).
    pub fn fiscal_year_bounds(year: i32) -> (Self, Self) {
        (
            Self {
                year,
                month: 1,
                day: 1,
            },
            Self {
                year,
                month: 12,
                day: jalali_month_days(year, 12),
            },
        )
    }

    /// Returns `true` during the 13-day Iranian Nowruz closure (Farvardin 1..=13).
    pub fn is_nowruz_holiday(self) -> bool {
        self.month == 1 && (1..=13).contains(&self.day)
    }

    pub fn format_iso(self) -> String {
        format!("{:04}/{:02}/{:02}", self.year, self.month, self.day)
    }

    pub fn format_fa(self) -> String {
        let m = JALALI_MONTHS_FA
            .get((self.month.saturating_sub(1)) as usize)
            .copied()
            .unwrap_or("");
        format!("{} {} {}", self.day, m, self.year)
    }

    pub fn format_en(self) -> String {
        let m = JALALI_MONTHS_EN
            .get((self.month.saturating_sub(1)) as usize)
            .copied()
            .unwrap_or("");
        format!("{} {} {}", self.day, m, self.year)
    }
}

impl fmt::Display for JalaliDate {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:04}/{:02}/{:02}", self.year, self.month, self.day)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_known_nowruz_1400_to_1405() {
        // Nowruz 1400 = 2021-03-21
        assert_eq!(
            gregorian_to_jalali(GregorianDate {
                year: 2021,
                month: 3,
                day: 21
            }),
            JalaliDate {
                year: 1400,
                month: 1,
                day: 1
            }
        );
        // Nowruz 1403 (leap year) = 2024-03-20
        assert!(is_jalali_leap_year(1403));
        assert_eq!(jalali_month_days(1403, 12), 30);
        assert_eq!(
            gregorian_to_jalali(GregorianDate {
                year: 2024,
                month: 3,
                day: 20
            }),
            JalaliDate {
                year: 1403,
                month: 1,
                day: 1
            }
        );
        // Esfand 30, 1403 = 2025-03-20
        assert_eq!(
            jalali_to_gregorian(JalaliDate {
                year: 1403,
                month: 12,
                day: 30
            }),
            GregorianDate {
                year: 2025,
                month: 3,
                day: 20
            }
        );
        // Nowruz 1404 = 2025-03-21
        assert_eq!(
            gregorian_to_jalali(GregorianDate {
                year: 2025,
                month: 3,
                day: 21
            }),
            JalaliDate {
                year: 1404,
                month: 1,
                day: 1
            }
        );
        // Nowruz 1405 = 2026-03-21
        assert_eq!(
            gregorian_to_jalali(GregorianDate {
                year: 2026,
                month: 3,
                day: 21
            }),
            JalaliDate {
                year: 1405,
                month: 1,
                day: 1
            }
        );
    }

    #[test]
    fn test_roundtrip_1390_to_1420() {
        for y in 1390..=1420 {
            for m in 1..=12 {
                for d in [1u8, 15, jalali_month_days(y, m)] {
                    let j = JalaliDate {
                        year: y,
                        month: m,
                        day: d,
                    };
                    let g = jalali_to_gregorian(j);
                    assert_eq!(gregorian_to_jalali(g), j);
                }
            }
        }
    }
}
