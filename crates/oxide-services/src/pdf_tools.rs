use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PdfInvoiceLine {
    pub description: String,
    pub qty: i64,
    pub unit_price_irr: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PdfInvoiceInput {
    pub invoice_id: String,
    pub customer_name: String,
    pub issue_date: String,
    pub lines: Vec<PdfInvoiceLine>,
}

fn pdf_escape(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('(', "\\(")
        .replace(')', "\\)")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PdfBranding {
    pub company_title: String,
    pub company_address: String,
    pub bank_info: String,
    pub non_vat_disclaimer: String,
    pub footer_note: String,
}

impl Default for PdfBranding {
    fn default() -> Self {
        Self {
            company_title: "OXIDE-TECH — NON-VAT INVOICE".to_string(),
            company_address: String::new(),
            bank_info: String::new(),
            non_vat_disclaimer: "VAT: 0 IRR (Non-VAT)".to_string(),
            footer_note: String::new(),
        }
    }
}

impl PdfBranding {
    /// Reads live PDF branding overrides from `system_settings` cache with safe defaults.
    pub fn from_context(ctx: &crate::OxideContext) -> Self {
        let get = |k: &str| {
            ctx.settings_cache
                .get(k)
                .map(|r| r.value.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        let def = Self::default();
        let bank_parts: Vec<String> = [
            get("pdf_bank_sheba").map(|s| format!("IBAN: {s}")),
            get("pdf_bank_card").map(|c| format!("Card: {c}")),
        ]
        .into_iter()
        .flatten()
        .collect();
        Self {
            company_title: get("pdf_company_title_en").unwrap_or(def.company_title),
            company_address: get("pdf_company_address").unwrap_or(def.company_address),
            bank_info: bank_parts.join(" | "),
            non_vat_disclaimer: get("pdf_non_vat_disclaimer_en").unwrap_or(def.non_vat_disclaimer),
            footer_note: get("pdf_footer_note").unwrap_or(def.footer_note),
        }
    }
}

/// Generates a valid, self-contained **PDF 1.4** Non-VAT invoice (`vat_irr = 0`)
/// using pure Rust with exact xref offsets and zero external C/PDF dependencies.
pub fn generate_non_vat_invoice_pdf(inv: &PdfInvoiceInput) -> Vec<u8> {
    generate_non_vat_invoice_pdf_with_branding(inv, &PdfBranding::default())
}

/// Variant accepting live configurable branding from `system_settings`.
pub fn generate_non_vat_invoice_pdf_with_branding(
    inv: &PdfInvoiceInput,
    branding: &PdfBranding,
) -> Vec<u8> {
    let mut text_cmds = String::new();
    let mut y = 760i32;
    let mut push_line = |size: u8, text: String| {
        text_cmds.push_str(&format!(
            "BT /F1 {size} Tf 50 {y} Td ({}) Tj ET\n",
            pdf_escape(&text)
        ));
        y -= (size as i32) + 8;
    };

    push_line(18, branding.company_title.clone());
    if !branding.company_address.is_empty() {
        push_line(10, branding.company_address.clone());
    }
    push_line(11, format!("Invoice ID: {}", inv.invoice_id));
    push_line(11, format!("Customer: {}", inv.customer_name));
    push_line(11, format!("Date: {}", inv.issue_date));
    push_line(
        11,
        "----------------------------------------------------------------".to_string(),
    );

    let mut total_irr: i128 = 0;
    for line in &inv.lines {
        let sub = (line.qty as i128).saturating_mul(line.unit_price_irr as i128);
        total_irr = total_irr.saturating_add(sub);
        push_line(
            10,
            format!(
                "{} x {} @ {} IRR = {} IRR",
                line.qty, line.description, line.unit_price_irr, sub
            ),
        );
    }
    push_line(
        11,
        "----------------------------------------------------------------".to_string(),
    );
    push_line(11, branding.non_vat_disclaimer.clone());
    push_line(13, format!("TOTAL DUE: {total_irr} IRR"));
    if !branding.bank_info.is_empty() {
        push_line(10, branding.bank_info.clone());
    }
    if !branding.footer_note.is_empty() {
        push_line(9, branding.footer_note.clone());
    }

    let objs = vec![
        "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n".to_string(),
        "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n".to_string(),
        "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n".to_string(),
        "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n".to_string(),
        format!(
            "5 0 obj\n<< /Length {} >>\nstream\n{}endstream\nendobj\n",
            text_cmds.len(),
            text_cmds
        ),
    ];

    let mut out = Vec::with_capacity(2048);
    out.extend_from_slice(b"%PDF-1.4\n");
    let mut offsets = Vec::with_capacity(objs.len() + 1);
    offsets.push(0usize);
    for obj in &objs {
        offsets.push(out.len());
        out.extend_from_slice(obj.as_bytes());
    }
    let xref_start = out.len();
    out.extend_from_slice(format!("xref\n0 {}\n0000000000 65535 f \n", objs.len() + 1).as_bytes());
    for off in offsets.iter().skip(1) {
        out.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
            objs.len() + 1,
            xref_start
        )
        .as_bytes(),
    );
    out
}

/// Pure-Rust PDF text extractor pulling literal `(...) Tj` strings from PDF content streams.
pub fn extract_pdf_text_lines(pdf_bytes: &[u8]) -> Vec<String> {
    let raw = String::from_utf8_lossy(pdf_bytes);
    let mut lines = Vec::new();
    let mut chars = raw.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '(' {
            let mut buf = String::new();
            let mut escaped = false;
            for c in chars.by_ref() {
                if escaped {
                    buf.push(c);
                    escaped = false;
                } else if c == '\\' {
                    escaped = true;
                } else if c == ')' {
                    break;
                } else {
                    buf.push(c);
                }
            }
            let trimmed = buf.trim();
            if !trimmed.is_empty() {
                lines.push(trimmed.to_string());
            }
        }
    }
    lines
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_valid_pdf_and_extracts_invoice_text() {
        let pdf = generate_non_vat_invoice_pdf(&PdfInvoiceInput {
            invoice_id: "INV-RMA-1405-01".into(),
            customer_name: "Shakibaei OEM".into(),
            issue_date: "1405/02/15".into(),
            lines: vec![PdfInvoiceLine {
                description: "STM32H743 Controller".into(),
                qty: 2,
                unit_price_irr: 10_000_000,
            }],
        });
        assert!(pdf.starts_with(b"%PDF-1.4"));
        assert!(pdf.ends_with(b"%%EOF\n"));

        let extracted = extract_pdf_text_lines(&pdf);
        assert!(extracted.iter().any(|l| l.contains("INV-RMA-1405-01")));
        assert!(extracted.iter().any(|l| l.contains("Shakibaei OEM")));
        assert!(extracted.iter().any(|l| l.contains("20000000 IRR")));
        assert!(extracted.iter().any(|l| l.contains("VAT: 0 IRR")));
    }

    #[test]
    fn configurable_branding_renders_into_pdf() {
        let branding = PdfBranding {
            company_title: "ACME INDUSTRIAL".into(),
            company_address: "Tehran Science Park".into(),
            bank_info: "IBAN: IR000000000000000000000000".into(),
            non_vat_disclaimer: "Non-VAT Exempt".into(),
            footer_note: "Thank you for your OEM partnership.".into(),
        };
        let pdf = generate_non_vat_invoice_pdf_with_branding(
            &PdfInvoiceInput {
                invoice_id: "INV-BRAND-1".into(),
                customer_name: "OEM Partner".into(),
                issue_date: "1405/03/01".into(),
                lines: vec![],
            },
            &branding,
        );
        let extracted = extract_pdf_text_lines(&pdf);
        assert!(extracted.iter().any(|l| l.contains("ACME INDUSTRIAL")));
        assert!(extracted.iter().any(|l| l.contains("Tehran Science Park")));
        assert!(extracted.iter().any(|l| l.contains("IBAN: IR00")));
        assert!(extracted.iter().any(|l| l.contains("Non-VAT Exempt")));
    }
}
