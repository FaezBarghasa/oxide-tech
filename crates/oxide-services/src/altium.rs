use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue, PartialEq, Eq)]
pub struct AltiumBomRow {
    pub designator: String,
    pub part_code: String,
    pub description: String,
    pub qty: i64,
    pub matched_in_stores: bool,
    pub firmware_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AltiumImportInput {
    pub kit_code: String,
    pub revision: String,
    pub firmware_notes: String,
    pub csv_content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct BomRevisionRecord {
    pub bom_id: String,
    pub kit_code: String,
    pub revision: String,
    pub status: String, // "ACTIVE" | "ARCHIVED"
    pub read_only: bool,
    pub firmware_notes: String,
    pub matched_count: i64,
    pub unmatched_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AltiumImportResult {
    pub bom_id: String,
    pub kit_code: String,
    pub revision: String,
    pub archived_bom_ids: Vec<String>,
    pub matched_parts: usize,
    pub unmatched_parts: usize,
    pub firmware_notes: String,
    pub rows: Vec<AltiumBomRow>,
}

fn split_csv_line_delim(line: &str, delim: char) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();
    while let Some(ch) = chars.next() {
        match ch {
            '"' => {
                if in_quotes && chars.peek() == Some(&'"') {
                    chars.next();
                    cur.push('"');
                } else {
                    in_quotes = !in_quotes;
                }
            }
            c if c == delim && !in_quotes => {
                out.push(cur.trim().to_string());
                cur.clear();
            }
            _ => cur.push(ch),
        }
    }
    out.push(cur.trim().to_string());
    out
}

fn find_col(headers: &[String], aliases: &[&str]) -> Option<usize> {
    headers.iter().position(|h| {
        let norm = h.trim().to_ascii_lowercase().replace([' ', '_', '-'], "");
        aliases.iter().any(|a| norm == *a)
    })
}

fn count_designators(raw: &str) -> i64 {
    let c = raw
        .split([',', ';', ' '])
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .count();
    c.max(1) as i64
}

/// Pure CSV parser for Altium Designer BOM exports.
/// Handles UTF-8 BOM, comma or semicolon delimiters, and multi-designator expansion (`R1, R2, R3`).
pub fn parse_altium_csv(csv_text: &str) -> ServiceResult<Vec<AltiumBomRow>> {
    let cleaned = csv_text.trim_start_matches('\u{feff}');
    let mut lines = cleaned.lines().map(str::trim).filter(|l| !l.is_empty());
    let header_line = lines
        .next()
        .ok_or_else(|| ServiceError::BadRequest("Altium CSV is empty.".into()))?;
    let delim = if header_line.matches(';').count() > header_line.matches(',').count() {
        ';'
    } else {
        ','
    };
    let headers = split_csv_line_delim(header_line, delim);

    let designator_col = find_col(&headers, &["designator", "refdes", "reference"]);
    let part_col = find_col(
        &headers,
        &[
            "partcode",
            "partnumber",
            "mpn",
            "manufacturerpartnumber",
            "comment",
            "part",
        ],
    )
    .ok_or_else(|| {
        ServiceError::BadRequest(
            "Altium CSV must include a part column (Part Code, Part Number, MPN, or Comment)."
                .into(),
        )
    })?;
    let desc_col = find_col(&headers, &["description", "desc", "comment"]);
    let qty_col = find_col(&headers, &["quantity", "qty", "count"]);
    let fw_col = find_col(&headers, &["firmware", "firmwarenote", "note", "notes"]);

    let mut rows = Vec::new();
    for line in lines {
        let cols = split_csv_line_delim(line, delim);
        let part_code = cols.get(part_col).cloned().unwrap_or_default();
        if part_code.is_empty() {
            continue;
        }
        let designator = designator_col
            .and_then(|i| cols.get(i))
            .cloned()
            .unwrap_or_default();
        let qty = match qty_col
            .and_then(|i| cols.get(i))
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
        {
            Some(raw) => raw.parse::<i64>().unwrap_or(1).max(1),
            None => count_designators(&designator),
        };
        rows.push(AltiumBomRow {
            designator,
            part_code,
            description: desc_col
                .and_then(|i| cols.get(i))
                .cloned()
                .unwrap_or_default(),
            qty,
            matched_in_stores: false,
            firmware_note: fw_col
                .and_then(|i| cols.get(i))
                .cloned()
                .unwrap_or_default(),
        });
    }

    if rows.is_empty() {
        return Err(ServiceError::BadRequest(
            "Altium CSV contained no valid BOM rows.".into(),
        ));
    }
    Ok(rows)
}

/// Imports an Altium CSV BOM, matches parts against `stores_parts`, saves text-only firmware notes,
/// and archives all prior active revisions for the same `kit_code` as read-only ECO docs.
pub async fn import_altium_bom(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: AltiumImportInput,
) -> ServiceResult<AltiumImportResult> {
    let kit_code = input.kit_code.trim();
    let revision = input.revision.trim();
    if kit_code.is_empty() || revision.is_empty() {
        return Err(ServiceError::BadRequest(
            "kit_code and revision are required.".into(),
        ));
    }

    let mut rows = parse_altium_csv(&input.csv_content)?;

    // Lookup existing part codes in `stores_parts`
    let mut part_res = ctx
        .db
        .inner
        .query("SELECT VALUE part_code FROM stores_parts;")
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let known_parts: Vec<String> = part_res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    let mut matched_parts = 0usize;
    let mut unmatched_parts = 0usize;
    for row in &mut rows {
        if known_parts
            .iter()
            .any(|p| p.eq_ignore_ascii_case(&row.part_code))
        {
            row.matched_in_stores = true;
            matched_parts += 1;
        } else {
            row.matched_in_stores = false;
            unmatched_parts += 1;
        }
    }

    let now = Utc::now().to_rfc3339();
    // Archive any previous active BOM revision for this kit as a read-only ECO doc
    let mut arch_res = ctx
        .db
        .inner
        .query(
            "UPDATE bom_revisions SET status = 'ARCHIVED', read_only = true, archived_at = $now \
             WHERE kit_code = $kit AND status = 'ACTIVE' \
             RETURN VALUE bom_id;",
        )
        .bind(("now", now.clone()))
        .bind(("kit", kit_code.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let archived_bom_ids: Vec<String> = arch_res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    let bom_id = format!("ECO-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let fw_notes = input.firmware_notes.trim().to_string();
    let rows_json =
        serde_json::to_value(&rows).map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.db
        .inner
        .query(
            "CREATE bom_revisions CONTENT { \
                bom_id: $bom_id, kit_code: $kit, revision: $rev, \
                status: 'ACTIVE', read_only: false, firmware_notes: $fw, \
                matched_count: $matched, unmatched_count: $unmatched, \
                rows: $rows, created_by: $by, created_at: $now \
             };",
        )
        .bind(("bom_id", bom_id.clone()))
        .bind(("kit", kit_code.to_string()))
        .bind(("rev", revision.to_string()))
        .bind(("fw", fw_notes.clone()))
        .bind(("matched", matched_parts as i64))
        .bind(("unmatched", unmatched_parts as i64))
        .bind(("rows", rows_json))
        .bind(("by", actor.id.clone()))
        .bind(("now", now))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ورود لیست قطعات آلتیوم",
        &format!(
            "Imported Altium BOM {} rev {} ({} matched, {} unmatched, {} archived)",
            kit_code,
            revision,
            matched_parts,
            unmatched_parts,
            archived_bom_ids.len()
        ),
        &bom_id,
        "info",
    )
    .await;

    Ok(AltiumImportResult {
        bom_id,
        kit_code: kit_code.to_string(),
        revision: revision.to_string(),
        archived_bom_ids,
        matched_parts,
        unmatched_parts,
        firmware_notes: fw_notes,
        rows,
    })
}

pub async fn list_bom_revisions(
    ctx: &OxideContext,
    kit_code: Option<&str>,
) -> ServiceResult<Vec<BomRevisionRecord>> {
    let (sql, bind_kit) = match kit_code.map(str::trim).filter(|s| !s.is_empty()) {
        Some(k) => (
            "SELECT bom_id, kit_code, revision, status, read_only, firmware_notes, \
             matched_count, unmatched_count, created_at \
             FROM bom_revisions WHERE kit_code = $kit ORDER BY created_at DESC;",
            Some(k.to_string()),
        ),
        None => (
            "SELECT bom_id, kit_code, revision, status, read_only, firmware_notes, \
             matched_count, unmatched_count, created_at \
             FROM bom_revisions ORDER BY created_at DESC LIMIT 100;",
            None,
        ),
    };
    let mut q = ctx.db.inner.query(sql);
    if let Some(k) = bind_kit {
        q = q.bind(("kit", k));
    }
    let mut res = q.await.map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

/// Strictly rejects edits to any archived/read-only ECO BOM revision.
pub async fn update_bom_firmware_notes(
    ctx: &OxideContext,
    actor: &UserRecord,
    bom_id: &str,
    firmware_notes: &str,
) -> ServiceResult<()> {
    let mut res = ctx
        .db
        .inner
        .query("SELECT bom_id, status, read_only FROM bom_revisions WHERE bom_id = $bid LIMIT 1;")
        .bind(("bid", bom_id.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<serde_json::Value> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let Some(row) = rows.into_iter().next() else {
        return Err(ServiceError::NotFound(format!("BOM '{bom_id}' not found.")));
    };
    let is_ro = row
        .get("read_only")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
        || row.get("status").and_then(|v| v.as_str()) == Some("ARCHIVED");
    if is_ro {
        return Err(ServiceError::Forbidden(format!(
            "ECO revision '{bom_id}' is archived and strictly read-only."
        )));
    }
    ctx.db
        .inner
        .query("UPDATE bom_revisions SET firmware_notes = $fw WHERE bom_id = $bid AND read_only = false;")
        .bind(("fw", firmware_notes.trim().to_string()))
        .bind(("bid", bom_id.trim().to_string()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "بروزرسانی یادداشت فریم‌ور BOM",
        &format!("Updated firmware notes on active BOM {bom_id}"),
        bom_id,
        "info",
    )
    .await;
    Ok(())
}
