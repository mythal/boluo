//! The content of a document: a log of updates and the snapshots which cover it.

use futures::TryStreamExt;
use serde::Serialize;
use sqlx::PgPool;
use std::sync::Arc;
use time::OffsetDateTime;
use uuid::Uuid;

use super::access::lock_access;
use super::computation;
use super::kind::{Compacted, ValidateError};
use super::models::DocumentKind;
use super::snapshots;
use crate::error::{AppError, ModelError};

/// Even a few kilobytes can take long to compact, so more is only stored after trying.
pub(super) const MAX_UNMERGED_BYTES: usize = 8 * 1024;
pub(super) const MAX_UPDATE_BYTES: usize = 1024 * 1024;
pub(super) const MAX_DOCUMENT_BYTES: usize = 512 * 1024;
const MAX_CONTINUATION_BYTES: usize = 1024 * 1024;
const MAX_MERGE_ATTEMPTS: usize = 3;
/// Opening the document again from its snapshot is cheaper than a longer replay.
const MAX_CONTINUATION_UPDATES: i64 = 1000;

pub(super) mod base64_bytes {
    use base64::{Engine as _, engine::general_purpose::STANDARD};
    use serde::{Deserialize as _, Deserializer, Serializer, de::Error as _};

    pub fn serialize<S: Serializer>(bytes: &[u8], serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&STANDARD.encode(bytes))
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<u8>, D::Error> {
        let encoded = String::deserialize(deserializer)?;
        STANDARD.decode(encoded).map_err(D::Error::custom)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentUpdate {
    #[specta(type = f64)]
    pub seq: i64,
    pub submission_id: Uuid,
    pub author_id: Option<Uuid>,
    pub format: i32,
    #[serde(with = "base64_bytes")]
    #[specta(type = String)]
    pub payload: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSnapshot {
    /// The last update which the state includes.
    #[specta(type = f64)]
    pub seq: i64,
    pub format: i32,
    #[serde(with = "base64_bytes")]
    #[specta(type = String)]
    pub state: Vec<u8>,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct OpenedDocument {
    pub snapshot: Option<DocumentSnapshot>,
    /// All updates after the snapshot, without gaps.
    pub updates: Vec<DocumentUpdate>,
    #[specta(type = f64)]
    pub head_seq: i64,
}

/// How to read on from a known sequence number.
#[derive(Debug, PartialEq, Eq, Serialize, specta::Type)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum Continuation {
    /// All updates after the known sequence number, without gaps.
    Updates {
        updates: Vec<DocumentUpdate>,
        #[specta(type = f64)]
        head_seq: i64,
    },
    /// Too far behind, or some of the updates no longer exist. The document has to
    /// be opened again.
    Reset,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AppendedUpdate {
    #[specta(type = f64)]
    pub seq: i64,
    pub continuation: Continuation,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentVersion {
    #[specta(type = f64)]
    pub seq: i64,
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub created: OffsetDateTime,
    pub name: Option<String>,
    pub named_by: Option<Uuid>,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentPreview {
    pub text: String,
}

pub struct NewUpdate {
    pub submission_id: Uuid,
    pub author_id: Uuid,
    pub format: i32,
    pub payload: Vec<u8>,
}

pub struct Appended {
    pub seq: i64,
    pub head_seq: i64,
    /// `false` when the same submission was already stored.
    pub is_new: bool,
}

/// `None` when updates are missing or too large to buffer together.
async fn read_contiguous(
    db: &mut sqlx::PgConnection,
    document_id: Uuid,
    after_seq: i64,
    head_seq: i64,
) -> Result<Option<Vec<DocumentUpdate>>, sqlx::Error> {
    if !(0..=head_seq).contains(&after_seq) {
        return Ok(None);
    }
    let mut rows = sqlx::query_file_as!(
        DocumentUpdate,
        "sql/documents/list_updates.sql",
        document_id,
        after_seq,
        head_seq,
    )
    .fetch(db);
    let mut bytes = 0;
    let mut updates = Vec::new();
    while let Some(update) = rows.try_next().await? {
        bytes += update.payload.len();
        // Large updates have matching snapshots. Reset a lagging client rather
        // than buffering several large replacements in one response.
        if bytes > MAX_CONTINUATION_BYTES {
            return Ok(None);
        }
        updates.push(update);
    }
    // Sequence numbers are unique, so the count alone shows whether one is missing.
    let is_contiguous = updates.len() as i64 == head_seq - after_seq;
    Ok(is_contiguous.then_some(updates))
}

pub async fn read_on(
    db: &mut sqlx::PgConnection,
    document_id: Uuid,
    after_seq: i64,
    head_seq: i64,
) -> Result<Continuation, sqlx::Error> {
    if after_seq < head_seq - MAX_CONTINUATION_UPDATES {
        return Ok(Continuation::Reset);
    }
    let updates = read_contiguous(db, document_id, after_seq, head_seq).await?;
    Ok(match updates {
        Some(updates) => Continuation::Updates { updates, head_seq },
        None => Continuation::Reset,
    })
}

/// Returns `None` when the document does not exist.
pub async fn open(pool: &PgPool, document_id: Uuid) -> Result<Option<OpenedDocument>, ModelError> {
    let mut transaction = pool.begin().await?;
    // The head, the snapshot and the updates must come from the same moment.
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        .execute(&mut *transaction)
        .await?;
    let Some(head) = sqlx::query_file!("sql/documents/get_head.sql", document_id)
        .fetch_optional(&mut *transaction)
        .await?
    else {
        return Ok(None);
    };
    let snapshot = if head.snapshot_seq == 0 {
        None
    } else {
        let snapshot = get_snapshot(&mut *transaction, document_id, head.snapshot_seq)
            .await?
            .ok_or_else(|| anyhow::anyhow!("the latest snapshot of {document_id} is missing"))?;
        Some(snapshot)
    };
    let updates = read_contiguous(
        &mut transaction,
        document_id,
        head.snapshot_seq,
        head.head_seq,
    )
    .await?
    .ok_or_else(|| anyhow::anyhow!("updates after the snapshot of {document_id} are missing"))?;
    transaction.commit().await?;
    Ok(Some(OpenedDocument {
        snapshot,
        updates,
        head_seq: head.head_seq,
    }))
}

/// Returns `None` when the document does not exist.
pub async fn updates_after(
    pool: &PgPool,
    document_id: Uuid,
    after_seq: i64,
) -> Result<Option<Continuation>, sqlx::Error> {
    let mut connection = pool.acquire().await?;
    let Some(head) = sqlx::query_file!("sql/documents/get_head.sql", document_id)
        .fetch_optional(&mut *connection)
        .await?
    else {
        return Ok(None);
    };
    read_on(&mut connection, document_id, after_seq, head.head_seq)
        .await
        .map(Some)
}

fn check_update(kind: DocumentKind, format: i32, size: usize) -> Result<(), AppError> {
    if size == 0 {
        return Err(AppError::BadRequest("The update is empty".to_string()));
    }
    if !kind.supports_format(format) {
        return Err(AppError::BadRequest(format!(
            "Unsupported format {format} for {kind:?}"
        )));
    }
    if size > MAX_UPDATE_BYTES {
        return Err(AppError::PayloadTooLarge);
    }
    Ok(())
}

/// What the document of `base_seq` becomes with the update, or why it cannot.
struct Candidate {
    base_seq: i64,
    result: Result<Compacted, AppError>,
}

async fn prepare_snapshot(
    pool: &PgPool,
    kind: DocumentKind,
    document_id: Uuid,
    update: Arc<NewUpdate>,
) -> Result<Candidate, AppError> {
    computation::compute(pool, document_id, move |document| Candidate {
        base_seq: document.head_seq,
        result: kind.preview_append(&document, &update.payload),
    })
    .await?
    .ok_or(AppError::NotFound("Document"))
}

pub(super) async fn lock_writer(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    document_id: Uuid,
    author_id: Uuid,
) -> Result<(), AppError> {
    let access = lock_access(transaction, [(document_id, author_id)])
        .await?
        .remove(&document_id)
        .ok_or(AppError::NotFound("Document"))?;
    if !access
        .policy
        .can_edit(access.creator_id, author_id, access.context)
    {
        return Err(AppError::NoPermission(
            "You don't have permission to edit this document".to_string(),
        ));
    }
    if access.is_archived {
        return Err(AppError::Conflict("Document is archived".to_string()));
    }
    Ok(())
}

pub async fn append(
    pool: &PgPool,
    kind: DocumentKind,
    document_id: Uuid,
    update: NewUpdate,
) -> Result<Appended, AppError> {
    // Decode without holding a connection. A retry of a stored submission still
    // gets its original receipt, even if validation rules have since changed.
    let size = update.payload.len();
    let update = Arc::new(update);
    let validated = match check_update(kind, update.format, size) {
        Ok(()) if size > MAX_UNMERGED_BYTES => {
            // `prepare_snapshot` validates it and finds its assets.
            Ok(Vec::new())
        }
        Ok(()) => kind
            .validate_update(update.clone())
            .await
            .map_err(ValidateError::into_app_error),
        Err(error) => Err(error),
    };
    let mut prepared = None;
    let mut attempts = 0;
    loop {
        let mut transaction = pool.begin().await?;
        lock_writer(&mut transaction, document_id, update.author_id).await?;
        let head = sqlx::query_file!("sql/documents/lock_head.sql", document_id)
            .fetch_optional(&mut *transaction)
            .await?
            .ok_or(AppError::NotFound("Document"))?;
        let stored_seq = sqlx::query_file_scalar!(
            "sql/documents/find_submission.sql",
            document_id,
            update.submission_id,
        )
        .fetch_optional(&mut *transaction)
        .await?;
        if let Some(seq) = stored_seq {
            transaction.commit().await?;
            return Ok(Appended {
                seq,
                head_seq: head.head_seq,
                is_new: false,
            });
        }
        let document_bytes = head.snapshot_bytes as usize + head.pending_bytes as usize;
        let validated_asset_ids = match validated {
            Ok(ref ids) => ids,
            Err(error) => return Err(error),
        };
        let is_nearly_full = document_bytes + size > MAX_DOCUMENT_BYTES;
        let must_try = is_nearly_full || head.pending_bytes as usize + size > MAX_UNMERGED_BYTES;
        let (snapshot, asset_ids) = if must_try {
            match prepared.take() {
                Some(Candidate { base_seq, result }) if base_seq == head.head_seq => {
                    (Some(result?), Vec::new())
                }
                // Someone else was faster, and might be so at every other attempt.
                Some(Candidate {
                    result: Ok(compacted),
                    ..
                }) if !is_nearly_full => (None, compacted.asset_ids),
                outdated => {
                    transaction.rollback().await?;
                    if attempts == MAX_MERGE_ATTEMPTS {
                        let refusal = outdated.and_then(|candidate| candidate.result.err());
                        return Err(refusal.unwrap_or(AppError::Unavailable {
                            reason: "Document changed during compaction",
                        }));
                    }
                    attempts += 1;
                    metrics::counter!("boluo_server_document_append_merge_total").increment(1);
                    prepared =
                        Some(prepare_snapshot(pool, kind, document_id, update.clone()).await?);
                    continue;
                }
            }
        } else {
            (None, validated_asset_ids.clone())
        };
        let seq = head.head_seq + 1;
        sqlx::query_file!(
            "sql/documents/insert_update.sql",
            document_id,
            seq,
            update.submission_id,
            update.author_id,
            update.format,
            update.payload,
        )
        .execute(&mut *transaction)
        .await?;
        if let Some(snapshot) = snapshot {
            snapshots::insert_snapshot(&mut transaction, document_id, &snapshot).await?;
            snapshots::advance_snapshot(&mut transaction, document_id, seq, &snapshot).await?;
            // Every append to a nearly full document takes this path, and
            // keeping a full snapshot for each until the cleanup adds up.
            sqlx::query_file!(
                "sql/documents/remove_superseded_snapshot.sql",
                document_id,
                head.snapshot_seq,
            )
            .execute(&mut *transaction)
            .await?;
        } else if !asset_ids.is_empty() {
            sqlx::query_file!("sql/documents/add_used_assets.sql", document_id, &asset_ids,)
                .execute(&mut *transaction)
                .await?;
        }
        transaction.commit().await?;
        return Ok(Appended {
            seq,
            head_seq: seq,
            is_new: true,
        });
    }
}

pub async fn get_snapshot<'c, T: sqlx::PgExecutor<'c>>(
    db: T,
    document_id: Uuid,
    seq: i64,
) -> Result<Option<DocumentSnapshot>, sqlx::Error> {
    sqlx::query_file_as!(
        DocumentSnapshot,
        "sql/documents/get_snapshot.sql",
        document_id,
        seq
    )
    .fetch_optional(db)
    .await
}

/// The latest version comes first.
pub async fn list_versions<'c, T: sqlx::PgExecutor<'c>>(
    db: T,
    document_id: Uuid,
) -> Result<Vec<DocumentVersion>, sqlx::Error> {
    sqlx::query_file_as!(
        DocumentVersion,
        "sql/documents/list_versions.sql",
        document_id
    )
    .fetch_all(db)
    .await
}

pub(super) struct StoredPreview {
    pub text: String,
    pub is_stale: bool,
}

pub(super) async fn get_stored_preview<'c, T: sqlx::PgExecutor<'c>>(
    db: T,
    document_id: Uuid,
) -> Result<Option<StoredPreview>, sqlx::Error> {
    sqlx::query_file_as!(StoredPreview, "sql/documents/get_preview.sql", document_id)
        .fetch_optional(db)
        .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_large_updates_up_to_the_hard_limit() {
        assert!(check_update(DocumentKind::Note, 1, MAX_UPDATE_BYTES).is_ok());
        assert!(matches!(
            check_update(DocumentKind::Note, 1, MAX_UPDATE_BYTES + 1),
            Err(AppError::PayloadTooLarge)
        ));
    }

    #[test]
    fn rejects_an_empty_update_and_an_unknown_format() {
        for (format, size) in [(1, 0), (2, 2)] {
            assert!(matches!(
                check_update(DocumentKind::Note, format, size),
                Err(AppError::BadRequest(_))
            ));
        }
    }
}
