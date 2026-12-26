use crate::error::{ServiceError, ServiceResult};
use crate::OxideContext;
use chrono::Utc;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct TimeSession {
    pub id: String,
    pub client_event_id: String,
    pub user_id: String,
    pub task_label: String,
    pub started_at: String,
    pub stopped_at: Option<String>,
    pub duration_secs: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfflineStopEvent {
    pub client_event_id: String,
    pub task_label: String,
    pub started_at: String,
    pub stopped_at: Option<String>,
    pub duration_secs: i64,
}

/// Start a stopwatch session. Idempotent by `client_event_id` so offline retries never duplicate.
pub async fn start_session(
    ctx: &OxideContext,
    actor: &UserRecord,
    client_event_id: &str,
    task_label: &str,
) -> ServiceResult<TimeSession> {
    let cid = client_event_id.trim();
    let label = task_label.trim();
    if cid.is_empty() || label.is_empty() {
        return Err(ServiceError::BadRequest(
            "client_event_id and task_label are required.".into(),
        ));
    }

    if let Some(existing) = find_by_client_event_id(ctx, cid).await? {
        return Ok(existing);
    }

    let id = format!("TM-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE timetracker_sessions CONTENT {
                id: $id, client_event_id: $cid, user_id: $uid,
                task_label: $lbl, started_at: $now, stopped_at: NONE, duration_secs: 0
            };",
        )
        .bind(("id", id.clone()))
        .bind(("cid", cid.to_string()))
        .bind(("uid", actor.id.clone()))
        .bind(("lbl", label.to_string()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(TimeSession {
        id,
        client_event_id: cid.to_string(),
        user_id: actor.id.clone(),
        task_label: label.to_string(),
        started_at: now,
        stopped_at: None,
        duration_secs: 0,
    })
}

/// Stop an active stopwatch session owned by `actor`.
pub async fn stop_session(
    ctx: &OxideContext,
    actor: &UserRecord,
    session_id: &str,
    duration_secs: i64,
) -> ServiceResult<TimeSession> {
    let now = Utc::now().to_rfc3339();
    let safe_dur = duration_secs.max(0);
    let mut res = ctx
        .db
        .inner
        .query(
            "UPDATE timetracker_sessions \
             SET stopped_at = $now, duration_secs = $dur \
             WHERE (type::string(id) = $id OR id = type::record('timetracker_sessions', $id) OR string::contains(type::string(id), $id)) AND user_id = $uid \
             RETURN type::string(id) AS id, client_event_id, user_id, task_label, started_at, \
             (IF stopped_at IS NULL THEN NONE ELSE stopped_at END) AS stopped_at, duration_secs;",
        )
        .bind(("id", session_id.trim().to_string()))
        .bind(("uid", actor.id.clone()))
        .bind(("now", now))
        .bind(("dur", safe_dur))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<TimeSession> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    rows.into_iter()
        .next()
        .ok_or_else(|| ServiceError::NotFound(format!("Session '{session_id}' not found.")))
}

/// Replay a batch of offline queued stopwatch events idempotently by `client_event_id`.
pub async fn sync_offline_batch(
    ctx: &OxideContext,
    actor: &UserRecord,
    events: Vec<OfflineStopEvent>,
) -> ServiceResult<usize> {
    let mut inserted = 0usize;
    for ev in events {
        let cid = ev.client_event_id.trim();
        if cid.is_empty() {
            continue;
        }
        if find_by_client_event_id(ctx, cid).await?.is_some() {
            continue;
        }
        let id = format!("TM-{}", &Uuid::new_v4().simple().to_string()[..10]);
        ctx.db
            .inner
            .query(
                "CREATE timetracker_sessions CONTENT {
                    id: $id, client_event_id: $cid, user_id: $uid,
                    task_label: $lbl, started_at: $st, stopped_at: $sp, duration_secs: $dur
                };",
            )
            .bind(("id", id))
            .bind(("cid", cid.to_string()))
            .bind(("uid", actor.id.clone()))
            .bind(("lbl", ev.task_label))
            .bind(("st", ev.started_at))
            .bind(("sp", ev.stopped_at))
            .bind(("dur", ev.duration_secs.max(0)))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        inserted += 1;
    }
    Ok(inserted)
}

pub async fn list_user_sessions(
    ctx: &OxideContext,
    user_id: &str,
    limit: usize,
) -> ServiceResult<Vec<TimeSession>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, client_event_id, user_id, task_label, started_at, \
             (IF stopped_at IS NULL THEN NONE ELSE stopped_at END) AS stopped_at, duration_secs \
             FROM timetracker_sessions WHERE user_id = $uid \
             ORDER BY started_at DESC LIMIT $lim;",
        )
        .bind(("uid", user_id.to_string()))
        .bind(("lim", limit.clamp(1, 100)))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

async fn find_by_client_event_id(
    ctx: &OxideContext,
    cid: &str,
) -> ServiceResult<Option<TimeSession>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, client_event_id, user_id, task_label, started_at, \
             (IF stopped_at IS NULL THEN NONE ELSE stopped_at END) AS stopped_at, duration_secs \
             FROM timetracker_sessions WHERE client_event_id = $cid LIMIT 1;",
        )
        .bind(("cid", cid.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<TimeSession> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(rows.into_iter().next())
}
