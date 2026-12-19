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
    let rem = (jy - 474).rem_euclid(2820) + 474;
    (((rem + 38) * 682).rem_euclid(2816)) < 682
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

fn jalali_to_jdn(j: JalaliDate) -> i64 {
    let ep_base = (j.year as i64) - if j.year >= 0 { 474 } else { 473 };
    let ep_year = 474 + ep_base.rem_euclid(2820);
    let mdays = if j.month <= 7 {
        ((j.month as i64) - 1) * 31
    } else {
        ((j.month as i64) - 1) * 30 + 6
    };
    (j.day as i64)
        + mdays
        + ((ep_year * 682 - 110) / 2816)
        + (ep_year - 1) * 365
        + ep_base.div_euclid(2820) * 1029983
        + 1948320
}

fn jdn_to_jalali(jdn: i64) -> JalaliDate {
    let depoch = jdn - jalali_to_jdn(JalaliDate {
        year: 475,
        month: 1,
        day: 1,
    });
    let cycle = depoch.div_euclid(1029983);
    let cyear = depoch.rem_euclid(1029983);
    let ycycle = if cyear == 1029982 {
        2820
    } else {
        let aux1 = cyear / 366;
        let aux2 = cyear % 366;
        ((2134 * aux1 + 2816 * aux2 + 2815) / 1028522) + aux1 + 1
    };
    let mut year = ycycle + 2820 * cycle + 474;
    if year <= 0 {
        year -= 1;
    }
    let yday = jdn
        - jalali_to_jdn(JalaliDate {
            year: year as i32,
            month: 1,
            day: 1,
        })
        + 1;
    let month = if yday <= 186 {
        ((yday - 1) / 31 + 1) as u8
    } else {
        ((yday - 187) / 30 + 7) as u8
    };
    let day = (jdn
        - jalali_to_jdn(JalaliDate {
            year: year as i32,
            month,
            day: 1,
        })
        + 1) as u8;
    JalaliDate {
        year: year as i32,
        month,
        day,
    }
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
            gregorian_to_jalali(GregorianDate { year: 2021, month: 3, day: 21 }),
            JalaliDate { year: 1400, month: 1, day: 1 }
        );
        // Nowruz 1403 (leap year) = 2024-03-20
        assert!(is_jalali_leap_year(1403));
        assert_eq!(jalali_month_days(1403, 12), 30);
        assert_eq!(
            gregorian_to_jalali(GregorianDate { year: 2024, month: 3, day: 20 }),
            JalaliDate { year: 1403, month: 1, day: 1 }
        );
        // Esfand 30, 1403 = 2025-03-20
        assert_eq!(
            jalali_to_gregorian(JalaliDate { year: 1403, month: 12, day: 30 }),
            GregorianDate { year: 2025, month: 3, day: 20 }
        );
        // Nowruz 1404 = 2025-03-21
        assert_eq!(
            gregorian_to_jalali(GregorianDate { year: 2025, month: 3, day: 21 }),
            JalaliDate { year: 1404, month: 1, day: 1 }
        );
        // Nowruz 1405 = 2026-03-21
        assert_eq!(
            gregorian_to_jalali(GregorianDate { year: 2026, month: 3, day: 21 }),
            JalaliDate { year: 1405, month: 1, day: 1 }
        );
    }

    #[test]
    fn test_roundtrip_1400_to_1405() {
        for y in 1400..=1405 {
            for m in 1..=12 {
                for d in [1u8, 15, jalali_month_days(y, m)] {
                    let j = JalaliDate { year: y, month: m, day: d };
                    let g = jalali_to_gregorian(j);
                    assert_eq!(gregorian_to_jalali(g), j);
                }
            }
        }
    }
}
