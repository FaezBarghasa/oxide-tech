use crate::error::{ServiceError, ServiceResult};
use crate::OxideContext;
use chrono::Utc;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct CmsEntry {
    pub slug: String,
    pub title_fa: String,
    pub title_en: String,
    pub body_fa: String,
    pub body_en: String,
    pub datasheet_url: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpsertCmsInput {
    pub slug: String,
    pub title_fa: String,
    pub title_en: String,
    pub body_fa: String,
    pub body_en: String,
    pub datasheet_url: String,
}

pub async fn upsert_cms_entry(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: UpsertCmsInput,
) -> ServiceResult<CmsEntry> {
    let slug = input.slug.trim().to_ascii_lowercase();
    if slug.is_empty() {
        return Err(ServiceError::BadRequest("slug is required.".into()));
    }
    let now = Utc::now().to_rfc3339();
    let mut upd = ctx
        .db
        .inner
        .query(
            "UPDATE cms_entries SET title_fa = $tfa, title_en = $ten, \
             body_fa = $bfa, body_en = $ben, datasheet_url = $url, updated_at = $now \
             WHERE slug = $slug RETURN VALUE slug;",
        )
        .bind(("slug", slug.clone()))
        .bind(("tfa", input.title_fa.trim().to_string()))
        .bind(("ten", input.title_en.trim().to_string()))
        .bind(("bfa", input.body_fa.trim().to_string()))
        .bind(("ben", input.body_en.trim().to_string()))
        .bind(("url", input.datasheet_url.trim().to_string()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<String> = upd
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if rows.is_empty() {
        ctx.db
            .inner
            .query(
                "CREATE cms_entries CONTENT { \
                    slug: $slug, title_fa: $tfa, title_en: $ten, \
                    body_fa: $bfa, body_en: $ben, datasheet_url: $url, updated_at: $now \
                 };",
            )
            .bind(("slug", slug.clone()))
            .bind(("tfa", input.title_fa.trim().to_string()))
            .bind(("ten", input.title_en.trim().to_string()))
            .bind(("bfa", input.body_fa.trim().to_string()))
            .bind(("ben", input.body_en.trim().to_string()))
            .bind(("url", input.datasheet_url.trim().to_string()))
            .bind(("now", now.clone()))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
    }

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "بروزرسانی محتوای CMS",
        &format!("Updated CMS entry '{slug}'"),
        &slug,
        "info",
    )
    .await;

    Ok(CmsEntry {
        slug,
        title_fa: input.title_fa.trim().to_string(),
        title_en: input.title_en.trim().to_string(),
        body_fa: input.body_fa.trim().to_string(),
        body_en: input.body_en.trim().to_string(),
        datasheet_url: input.datasheet_url.trim().to_string(),
        updated_at: now,
    })
}

pub async fn list_cms_entries(ctx: &OxideContext) -> ServiceResult<Vec<CmsEntry>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT slug, \
             (IF title_fa IS NONE OR title_fa IS NULL THEN '' ELSE title_fa END) AS title_fa, \
             (IF title_en IS NONE OR title_en IS NULL THEN '' ELSE title_en END) AS title_en, \
             (IF body_fa IS NONE OR body_fa IS NULL THEN '' ELSE body_fa END) AS body_fa, \
             (IF body_en IS NONE OR body_en IS NULL THEN '' ELSE body_en END) AS body_en, \
             (IF datasheet_url IS NONE OR datasheet_url IS NULL THEN '' ELSE datasheet_url END) AS datasheet_url, \
             (IF updated_at IS NONE OR updated_at IS NULL THEN '' ELSE updated_at END) AS updated_at \
             FROM cms_entries WHERE slug != NONE AND slug != NULL ORDER BY slug ASC;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}
