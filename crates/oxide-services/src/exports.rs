//! Excel-safe UTF-8-BOM CSV exports with spreadsheet formula-injection sanitization.
//!
//! Every exported table prepends `\u{FEFF}` so Persian text opens cleanly in Microsoft Excel,
//! and prefixes cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'` to neutralize
//! CSV formula-injection attacks.

use crate::accounting::{AccountNode, PartyStatementLine, SayadiCheck};
use crate::crm::CrmAccount;
use crate::sales::VipOrderView;
use crate::wms::StorePartView;
use serde::{Deserialize, Serialize};

pub const UTF8_BOM: char = '\u{FEFF}';

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvExportPayload {
    pub filename: String,
    pub content_utf8_bom: String,
    pub row_count: usize,
}

/// Escapes a single CSV field (RFC 4180) and neutralizes formula injection.
pub fn sanitize_csv_cell(raw: &str) -> String {
    let needs_prefix = raw
        .chars()
        .next()
        .is_some_and(|c| matches!(c, '=' | '+' | '-' | '@' | '\t' | '\r'));
    let safe = if needs_prefix {
        format!("'{raw}")
    } else {
        raw.to_string()
    };
    if safe.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

/// Builds a UTF-8-BOM CSV document from a header row and data rows.
pub fn build_csv_bom(filename: &str, headers: &[&str], rows: Vec<Vec<String>>) -> CsvExportPayload {
    let row_count = rows.len();
    let mut out = String::with_capacity(64 + row_count * 96);
    out.push(UTF8_BOM);
    out.push_str(
        &headers
            .iter()
            .map(|h| sanitize_csv_cell(h))
            .collect::<Vec<_>>()
            .join(","),
    );
    out.push_str("\r\n");
    for row in rows {
        out.push_str(
            &row.iter()
                .map(|c| sanitize_csv_cell(c))
                .collect::<Vec<_>>()
                .join(","),
        );
        out.push_str("\r\n");
    }
    CsvExportPayload {
        filename: filename.to_string(),
        content_utf8_bom: out,
        row_count,
    }
}

pub fn export_accounts_csv(rows: &[AccountNode]) -> CsvExportPayload {
    build_csv_bom(
        "oxide-chart-of-accounts.csv",
        &["code", "name_fa", "name_en", "account_type"],
        rows.iter()
            .map(|r| {
                vec![
                    r.code.clone(),
                    r.name_fa.clone(),
                    r.name_en.clone(),
                    r.account_type.clone(),
                ]
            })
            .collect(),
    )
}

pub fn export_party_statement_csv(party: &str, rows: &[PartyStatementLine]) -> CsvExportPayload {
    let slug: String = party
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    build_csv_bom(
        &format!("oxide-statement-{}.csv", slug.trim_matches('-')),
        &[
            "entry_id",
            "account_code",
            "account_name",
            "party_name",
            "debit_irr",
            "credit_irr",
            "created_at",
        ],
        rows.iter()
            .map(|r| {
                vec![
                    r.entry_id.clone(),
                    r.account_code.clone(),
                    r.account_name.clone(),
                    r.party_name.clone(),
                    r.debit_irr.to_string(),
                    r.credit_irr.to_string(),
                    r.created_at.clone(),
                ]
            })
            .collect(),
    )
}

pub fn export_sayadi_checks_csv(rows: &[SayadiCheck]) -> CsvExportPayload {
    build_csv_bom(
        "oxide-sayadi-checks.csv",
        &[
            "id",
            "sayadi_id",
            "direction",
            "party_name",
            "bank_name",
            "amount_irr",
            "due_date",
            "status",
        ],
        rows.iter()
            .map(|r| {
                vec![
                    r.id.clone(),
                    r.sayadi_id.clone(),
                    r.direction.clone(),
                    r.party_name.clone(),
                    r.bank_name.clone(),
                    r.amount_irr.to_string(),
                    r.due_date.clone(),
                    r.status.clone(),
                ]
            })
            .collect(),
    )
}

pub fn export_stores_inventory_csv(rows: &[StorePartView]) -> CsvExportPayload {
    build_csv_bom(
        "oxide-stores-inventory.csv",
        &[
            "part_code",
            "name_en",
            "name_fa",
            "actual_qty",
            "reorder_level",
            "unit_price_irr",
            "bin_code",
        ],
        rows.iter()
            .map(|r| {
                vec![
                    r.part_code.clone(),
                    r.name_en.clone(),
                    r.name_fa.clone(),
                    r.actual_qty.to_string(),
                    r.reorder_level.to_string(),
                    r.unit_price_irr.to_string(),
                    r.bin_code.clone(),
                ]
            })
            .collect(),
    )
}

pub fn export_crm_accounts_csv(rows: &[CrmAccount]) -> CsvExportPayload {
    build_csv_bom(
        "oxide-crm-accounts.csv",
        &[
            "id",
            "company_name_en",
            "company_name_fa",
            "tier",
            "contact_name",
            "phone",
            "machine_fleet",
            "store_credit_irr",
        ],
        rows.iter()
            .map(|r| {
                vec![
                    r.id.clone(),
                    r.company_name_en.clone(),
                    r.company_name_fa.clone(),
                    r.tier.clone(),
                    r.contact_name.clone(),
                    r.phone.clone(),
                    r.machine_fleet.clone(),
                    r.store_credit_irr.to_string(),
                ]
            })
            .collect(),
    )
}

pub fn export_vip_orders_csv(rows: &[VipOrderView]) -> CsvExportPayload {
    build_csv_bom(
        "oxide-vip-orders.csv",
        &[
            "order_id",
            "customer_name",
            "kit_code",
            "qty",
            "total_irr",
            "prepayment_irr",
            "status",
            "slip_pending_review",
        ],
        rows.iter()
            .map(|r| {
                vec![
                    r.order_id.clone(),
                    r.customer_name.clone(),
                    r.kit_code.clone(),
                    r.qty.to_string(),
                    r.total_irr.to_string(),
                    r.prepayment_irr.to_string(),
                    r.status.clone(),
                    r.slip_pending_review.to_string(),
                ]
            })
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_has_utf8_bom_exact_integers_and_neutralizes_formulas() {
        let csv = build_csv_bom(
            "test.csv",
            &["name", "amount_irr", "note"],
            vec![vec![
                "=SUM(A1:A2)".into(),
                "15000000".into(),
                "اکساید, \"تست\"".into(),
            ]],
        );
        assert!(csv.content_utf8_bom.starts_with(UTF8_BOM));
        assert!(csv.content_utf8_bom.contains("'=SUM(A1:A2)"));
        assert!(csv.content_utf8_bom.contains(",15000000,"));
        assert!(csv.content_utf8_bom.contains("\"اکساید, \"\"تست\"\"\""));
        assert_eq!(csv.row_count, 1);
    }
}
