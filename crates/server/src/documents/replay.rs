//! The timeline of a grid map, and from where players may replay it.

use std::collections::HashMap;

use futures::TryStreamExt;
use serde::Serialize;
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use super::computation;
use super::content::{self, DocumentSnapshot, DocumentUpdate, DocumentVersion, get_snapshot};
use super::grid_map::{self, GridMap, GridMapError};
use super::kind::Compacted;
use super::models::DocumentKind;
use super::snapshots;
use crate::error::AppError;

const MAX_REPLAY_UPDATES_PAGE: usize = 250;
const MAX_CHUNK_BYTES: usize = grid_map::MAX_STATE_BYTES;
const MAX_CHUNK_UPDATES: usize = 32;

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentTimeline {
    #[specta(type = f64)]
    pub first_replay_seq: i64,
    #[specta(type = Option<f64>)]
    pub replay_from_seq: Option<i64>,
    #[specta(type = f64)]
    pub head_seq: i64,
    pub checkpoints: Vec<DocumentVersion>,
    pub authors: HashMap<Uuid, String>,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentReplayUpdates {
    pub updates: Vec<DocumentUpdate>,
    pub has_more: bool,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentReplayStart {
    #[specta(type = f64)]
    pub first_replay_seq: i64,
    #[specta(type = Option<f64>)]
    pub replay_from_seq: Option<i64>,
}

/// Keeps players from spoilers by accident, not from secrets: whoever can view the map can also
/// read its updates.
fn effective_replay_floor(
    is_editor: bool,
    first_replay_seq: i64,
    replay_from_seq: Option<i64>,
) -> Result<i64, AppError> {
    if is_editor {
        Ok(first_replay_seq)
    } else {
        replay_from_seq
            .map(|seq| seq.max(first_replay_seq))
            .ok_or_else(|| AppError::NoPermission("Replay is not open to players".to_string()))
    }
}

pub async fn get_timeline(
    pool: &PgPool,
    document_id: Uuid,
    is_editor: bool,
) -> Result<Option<DocumentTimeline>, AppError> {
    let Some(head) = sqlx::query_file!("sql/documents/get_replay_head.sql", document_id)
        .fetch_optional(pool)
        .await?
    else {
        return Ok(None);
    };
    let floor = match effective_replay_floor(is_editor, head.first_replay_seq, head.replay_from_seq)
    {
        Ok(floor) => floor,
        Err(_) => {
            return Ok(Some(DocumentTimeline {
                first_replay_seq: head.first_replay_seq,
                replay_from_seq: head.replay_from_seq,
                head_seq: head.head_seq,
                checkpoints: Vec::new(),
                authors: HashMap::new(),
            }));
        }
    };
    let checkpoints = sqlx::query_file_as!(
        DocumentVersion,
        "sql/documents/list_replay_checkpoints.sql",
        document_id,
        floor,
    )
    .fetch_all(pool)
    .await?;
    let authors: HashMap<Uuid, String> =
        sqlx::query_file!("sql/documents/list_replay_authors.sql", document_id, floor)
            .fetch_all(pool)
            .await?
            .into_iter()
            .map(|row| (row.id, row.nickname))
            .collect();
    Ok(Some(DocumentTimeline {
        first_replay_seq: head.first_replay_seq,
        replay_from_seq: head.replay_from_seq,
        head_seq: head.head_seq,
        checkpoints,
        authors,
    }))
}

pub async fn get_replay_snapshot(
    pool: &PgPool,
    document_id: Uuid,
    seq: i64,
    is_editor: bool,
) -> Result<DocumentSnapshot, AppError> {
    let head = sqlx::query_file!("sql/documents/get_replay_head.sql", document_id)
        .fetch_optional(pool)
        .await?
        .ok_or(AppError::NotFound("Document"))?;
    let floor = effective_replay_floor(is_editor, head.first_replay_seq, head.replay_from_seq)?;
    if seq < floor {
        return Err(AppError::NoPermission(
            "Replay snapshot is before the allowed start".to_string(),
        ));
    }
    get_snapshot(pool, document_id, seq)
        .await?
        .ok_or(AppError::NotFound("Document version"))
}

pub async fn get_replay_updates(
    pool: &PgPool,
    document_id: Uuid,
    after_seq: i64,
    limit: Option<u16>,
    is_editor: bool,
) -> Result<DocumentReplayUpdates, AppError> {
    let head = sqlx::query_file!("sql/documents/get_replay_head.sql", document_id)
        .fetch_optional(pool)
        .await?
        .ok_or(AppError::NotFound("Document"))?;
    let floor = effective_replay_floor(is_editor, head.first_replay_seq, head.replay_from_seq)?;
    let start_after = after_seq.max(floor);
    let page_limit = usize::from(limit.unwrap_or(MAX_REPLAY_UPDATES_PAGE as u16))
        .clamp(1, MAX_REPLAY_UPDATES_PAGE);
    let fetch_limit = (page_limit + 1) as i64;
    let mut rows = sqlx::query_file_as!(
        DocumentUpdate,
        "sql/documents/list_replay_updates.sql",
        document_id,
        start_after,
        fetch_limit,
    )
    .fetch(pool);

    let mut updates = Vec::new();
    let mut bytes = 0usize;
    let mut has_more = false;
    while let Some(row) = rows.try_next().await? {
        let row_bytes = row.payload.len();
        if updates.len() >= page_limit
            || (!updates.is_empty() && bytes + row_bytes > grid_map::MAX_UPDATE_BYTES)
        {
            has_more = true;
            break;
        }
        bytes += row_bytes;
        updates.push(row);
    }
    Ok(DocumentReplayUpdates { updates, has_more })
}

/// Requires the lock on the head.
async fn store_replay_start(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    document_id: Uuid,
    target: Option<i64>,
) -> Result<DocumentReplayStart, AppError> {
    sqlx::query_file_as!(
        DocumentReplayStart,
        "sql/documents/set_replay_start.sql",
        document_id,
        target,
    )
    .fetch_optional(&mut **transaction)
    .await?
    .ok_or_else(|| {
        AppError::Conflict("Replay start sequence is before first replay seq".to_string())
    })
}

async fn lock_for_replay_start(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    document_id: Uuid,
    author_id: Uuid,
    target: Option<i64>,
) -> Result<(), AppError> {
    content::lock_writer(transaction, document_id, author_id).await?;
    let head = content::lock_head(transaction, document_id).await?;
    if target.is_some_and(|seq| !(head.first_replay_seq..=head.head_seq).contains(&seq)) {
        return Err(AppError::BadRequest(
            "Replay start sequence is out of range".to_string(),
        ));
    }
    Ok(())
}

/// Players can only start from a stored snapshot, so this stores one at `target` if needed.
/// `None` closes the replay to players.
pub async fn set_replay_start(
    pool: &PgPool,
    document_id: Uuid,
    author_id: Uuid,
    target: Option<i64>,
) -> Result<DocumentReplayStart, AppError> {
    let mut transaction = pool.begin().await?;
    lock_for_replay_start(&mut transaction, document_id, author_id, target).await?;
    let missing = match target {
        None => None,
        // Under the lock, no append can remove the snapshot before it becomes the start.
        Some(seq) => {
            let exists =
                sqlx::query_file_scalar!("sql/documents/snapshot_exists.sql", document_id, seq)
                    .fetch_one(&mut *transaction)
                    .await?;
            (!exists).then_some(seq)
        }
    };
    let Some(seq) = missing else {
        let start = store_replay_start(&mut transaction, document_id, target).await?;
        transaction.commit().await?;
        return Ok(start);
    };
    transaction.rollback().await?;

    let past = materialize(pool, document_id, seq).await?;
    let mut transaction = pool.begin().await?;
    lock_for_replay_start(&mut transaction, document_id, author_id, target).await?;
    snapshots::insert_snapshot_from(&mut transaction, document_id, &past.compacted, past.created)
        .await?;
    let start = store_replay_start(&mut transaction, document_id, target).await?;
    transaction.commit().await?;
    Ok(start)
}

pub(super) struct PastVersion {
    pub compacted: Compacted,
    /// `None` when `compacted` is the snapshot it started from, without updates.
    created: Option<OffsetDateTime>,
}

async fn apply_updates(mut map: GridMap, payloads: Vec<Vec<u8>>) -> Result<GridMap, AppError> {
    computation::run_blocking(DocumentKind::GridMap, move || {
        for payload in &payloads {
            grid_map::apply_step_bytes(&mut map, payload)?;
        }
        Ok::<_, GridMapError>(map)
    })
    .await?
    .map_err(|error| {
        AppError::Unexpected(anyhow::anyhow!(
            "Stored grid map update failed to apply: {error}"
        ))
    })
}

/// The document as it was at `target`. Reads the updates in chunks, since many large ones may
/// lie between two snapshots.
pub(super) async fn materialize(
    pool: &PgPool,
    document_id: Uuid,
    target: i64,
) -> Result<PastVersion, AppError> {
    let incomplete =
        || AppError::Conflict("Updates before this version are incomplete".to_string());
    let check_format = |format: i32, seq: i64| {
        if format == grid_map::GRID_MAP_FORMAT {
            return Ok(());
        }
        Err(AppError::Unexpected(anyhow::anyhow!(
            "Unsupported grid map format {format} at seq {seq} of {document_id}"
        )))
    };
    let mut transaction = pool.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        .execute(&mut *transaction)
        .await?;
    let base = sqlx::query_file_as!(
        DocumentSnapshot,
        "sql/documents/get_snapshot_at_or_before.sql",
        document_id,
        target,
    )
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or_else(|| AppError::Conflict("This version is no longer available".to_string()))?;
    check_format(base.format, base.seq)?;
    let DocumentSnapshot {
        seq: mut last_seq,
        state,
        ..
    } = base;
    let mut map = computation::run_blocking(DocumentKind::GridMap, move || {
        grid_map::decode_grid_map_bytes(&state)
    })
    .await?
    .map_err(|error| {
        AppError::Unexpected(anyhow::anyhow!(
            "Stored grid map snapshot failed to decode: {error}"
        ))
    })?;

    let mut created = None;
    let mut chunk: Vec<Vec<u8>> = Vec::new();
    let mut chunk_bytes = 0;
    let mut rows = sqlx::query_file!(
        "sql/documents/list_updates_with_created.sql",
        document_id,
        last_seq,
        target,
    )
    .fetch(&mut *transaction);
    while let Some(row) = rows.try_next().await? {
        if row.seq != last_seq + 1 {
            return Err(incomplete());
        }
        check_format(row.format, row.seq)?;
        last_seq = row.seq;
        created = Some(row.created);
        chunk_bytes += row.payload.len();
        chunk.push(row.payload);
        if chunk_bytes >= MAX_CHUNK_BYTES || chunk.len() >= MAX_CHUNK_UPDATES {
            map = apply_updates(map, std::mem::take(&mut chunk)).await?;
            chunk_bytes = 0;
        }
    }
    drop(rows);
    transaction.commit().await?;
    if last_seq != target {
        return Err(incomplete());
    }
    let map = apply_updates(map, chunk).await?;
    let compacted = computation::run_blocking(DocumentKind::GridMap, move || {
        grid_map::compact_map(&map, target, false)
    })
    .await?
    .map_err(|error| {
        AppError::Unexpected(anyhow::anyhow!(
            "Failed to materialize grid map snapshot at seq {target}: {error}"
        ))
    })?;
    Ok(PastVersion { compacted, created })
}
