//! Restoring an earlier version of a grid map.

use std::sync::Arc;

use sqlx::PgPool;
use uuid::Uuid;

use super::content::{self, Appended, NewUpdate};
use super::kind::Compacted;
use super::models::DocumentKind;
use super::{computation, grid_map, replay, snapshots};
use crate::error::AppError;

const MAX_ATTEMPTS: usize = 4;

pub struct RestoreVersion {
    /// Stays the same when the request is sent again, so it is carried out only once.
    pub submission_id: Uuid,
    pub author_id: Uuid,
    pub target_seq: i64,
    pub backup_name: String,
}

struct Prepared {
    /// The document before the restore.
    backup: Compacted,
    restored: Compacted,
}

/// Replaces the content with that of an earlier version and keeps the current one as a named
/// version. Both happen at once, so an edit by someone else is always in one of the two.
pub async fn restore_version(
    pool: &PgPool,
    document_id: Uuid,
    request: RestoreVersion,
) -> Result<Appended, AppError> {
    let RestoreVersion {
        submission_id,
        author_id,
        target_seq,
        backup_name,
    } = request;
    if let Some(stored) = find_stored(pool, document_id, submission_id).await? {
        return Ok(stored);
    }
    let past = replay::materialize(pool, document_id, target_seq).await?;
    let update = Arc::new(NewUpdate {
        submission_id,
        author_id,
        format: grid_map::GRID_MAP_FORMAT,
        payload: grid_map::replace_payload(&past.compacted.state),
    });

    for _ in 0..MAX_ATTEMPTS {
        let Prepared { backup, restored } = prepare(pool, document_id, update.clone()).await?;
        let mut transaction = pool.begin().await?;
        content::lock_writer(&mut transaction, document_id, author_id).await?;
        let head = content::lock_head(&mut transaction, document_id).await?;
        if let Some(seq) =
            content::find_submission(&mut *transaction, document_id, submission_id).await?
        {
            return Ok(Appended {
                seq,
                head_seq: head.head_seq,
                is_new: false,
            });
        }
        if head.head_seq != backup.seq {
            transaction.rollback().await?;
            continue;
        }
        snapshots::keep_as_version(
            &mut transaction,
            document_id,
            &backup,
            &backup_name,
            author_id,
        )
        .await?;
        let appended = content::store_update(
            &mut transaction,
            document_id,
            &head,
            &update,
            Some(&restored),
        )
        .await?;
        transaction.commit().await?;
        return Ok(appended);
    }
    Err(AppError::Unavailable {
        reason: "Document kept changing during the restore",
    })
}

async fn find_stored(
    pool: &PgPool,
    document_id: Uuid,
    submission_id: Uuid,
) -> Result<Option<Appended>, AppError> {
    let seq = content::find_submission(pool, document_id, submission_id).await?;
    Ok(seq.map(|seq| Appended {
        seq,
        head_seq: seq,
        is_new: false,
    }))
}

async fn prepare(
    pool: &PgPool,
    document_id: Uuid,
    update: Arc<NewUpdate>,
) -> Result<Prepared, AppError> {
    computation::compute(pool, DocumentKind::GridMap, document_id, move |document| {
        let backup = grid_map::compact(&document)
            .map_err(|error| AppError::Unexpected(anyhow::anyhow!(error)))?;
        let restored = grid_map::preview_append(&document, &update.payload)?;
        Ok(Prepared { backup, restored })
    })
    .await?
    .ok_or(AppError::NotFound("Document"))?
}
