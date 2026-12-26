use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct TodoItem {
    pub id: String,
    pub owner_id: String,
    pub title: String,
    pub source: String,   // "personal" | "factory_alert"
    pub priority: String, // "normal" | "urgent"
    pub done: bool,
    pub created_at: String,
}

pub async fn list_for_user(ctx: &OxideContext, owner_id: &str) -> ServiceResult<Vec<TodoItem>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, owner_id, title, source, priority, done, created_at \
             FROM todos WHERE owner_id = $uid \
             ORDER BY done ASC, created_at DESC LIMIT 100;",
        )
        .bind(("uid", owner_id.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

pub async fn create_personal(
    ctx: &OxideContext,
    actor: &UserRecord,
    title: &str,
    priority: &str,
) -> ServiceResult<TodoItem> {
    insert_todo(ctx, &actor.id, title, "personal", priority).await
}

/// Inject an automated factory alert directly into a target user's Smart To-Do Hub.
pub async fn inject_factory_alert(
    ctx: &OxideContext,
    target_user_id: &str,
    title: &str,
    urgent: bool,
) -> ServiceResult<TodoItem> {
    let pri = if urgent { "urgent" } else { "normal" };
    insert_todo(ctx, target_user_id, title, "factory_alert", pri).await
}

pub async fn toggle_done(
    ctx: &OxideContext,
    actor: &UserRecord,
    todo_id: &str,
    done: bool,
) -> ServiceResult<TodoItem> {
    let mut res = ctx
        .db
        .inner
        .query(
            "UPDATE todos SET done = $done \
             WHERE (type::string(id) = $id OR id = type::record('todos', $id) OR string::contains(type::string(id), $id)) \
             AND owner_id = $uid \
             RETURN type::string(id) AS id, owner_id, title, source, priority, done, created_at;",
        )
        .bind(("id", todo_id.trim().to_string()))
        .bind(("uid", actor.id.clone()))
        .bind(("done", done))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<TodoItem> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    rows.into_iter()
        .next()
        .ok_or_else(|| ServiceError::NotFound(format!("Todo '{todo_id}' not found.")))
}

async fn insert_todo(
    ctx: &OxideContext,
    owner_id: &str,
    title: &str,
    source: &str,
    priority: &str,
) -> ServiceResult<TodoItem> {
    let clean = title.trim();
    if clean.is_empty() {
        return Err(ServiceError::BadRequest(
            "Todo title cannot be empty.".into(),
        ));
    }
    let pri = match priority {
        "urgent" | "normal" => priority,
        _ => "normal",
    };
    let id = format!("TD-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE todos CONTENT {
                id: $id, owner_id: $uid, title: $title,
                source: $src, priority: $pri, done: false, created_at: $ts
            };",
        )
        .bind(("id", id.clone()))
        .bind(("uid", owner_id.to_string()))
        .bind(("title", clean.to_string()))
        .bind(("src", source.to_string()))
        .bind(("pri", pri.to_string()))
        .bind(("ts", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(TodoItem {
        id,
        owner_id: owner_id.to_string(),
        title: clean.to_string(),
        source: source.to_string(),
        priority: pri.to_string(),
        done: false,
        created_at: now,
    })
}
