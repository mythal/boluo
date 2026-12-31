//! Snapshots of document contents.
//!
//! A periodic scan turns the updates since the last snapshot into a new one,
//! once there are many of them or the document has been left alone. Every hour,
//! old updates which a snapshot covers and old versions are removed.

use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use sqlx::PgPool;
use uuid::Uuid;

use super::computation::{self, compute};
use super::content::{self, DocumentPreview, DocumentVersion, MAX_DOCUMENT_BYTES};
use super::grid_map;
use super::kind::{CompactError, Compacted};
use super::models::DocumentKind;
use crate::error::{AppError, ModelError};

const SCAN_INTERVAL_SECONDS: u64 = 15;
const SCAN_BATCH_SIZE: i64 = 100;
const BATCH_YIELD_DELAY: Duration = Duration::from_millis(100);
const DUE_UPDATES: i64 = 200;
const DUE_IDLE_SECONDS: f64 = 60.0;

const CLEANUP_INTERVAL: Duration = Duration::from_secs(60 * 60);
const FIRST_CLEANUP_DELAY: Duration = Duration::from_secs(10 * 60);
/// How long a client can be offline and still catch up without a reset.
const UPDATE_DAYS: i32 = 7;
const HOURLY_VERSION_HOURS: i32 = 24;
const DAILY_VERSION_DAYS: i32 = 30;

/// Leaves out what cleanup_snapshots.sql is going to delete, so that the list does
/// not depend on when it last ran. Takes the latest version first.
pub(super) fn visible_versions(mut versions: Vec<DocumentVersion>) -> Vec<DocumentVersion> {
    let now = time::OffsetDateTime::now_utc();
    let hourly_since = now - time::Duration::hours(HOURLY_VERSION_HOURS.into());
    let daily_since = now - time::Duration::days(DAILY_VERSION_DAYS.into());
    let latest = versions.first().map(|version| version.seq);
    let mut hours = HashSet::new();
    let mut days = HashSet::new();
    versions.retain(|version| {
        let created = version.created.to_offset(time::UtcOffset::UTC);
        let hourly = created >= hourly_since && hours.insert((created.date(), created.hour()));
        let daily = created >= daily_since && days.insert(created.date());
        Some(version.seq) == latest || version.name.is_some() || hourly || daily
    });
    versions
}

#[derive(Debug, thiserror::Error)]
enum SnapshotError {
    #[error("{0}")]
    Db(sqlx::Error),
    #[error("{error:#}")]
    Content { head_seq: i64, error: anyhow::Error },
    #[error("{0:#}")]
    Unavailable(anyhow::Error),
    #[error("{0:#}")]
    Runtime(anyhow::Error),
}

impl SnapshotError {
    fn into_app_error(self) -> AppError {
        match self {
            Self::Unavailable(_) => AppError::Unavailable {
                reason: "Document computation unavailable",
            },
            other => ModelError::from(other).into(),
        }
    }
}

impl From<ModelError> for SnapshotError {
    fn from(error: ModelError) -> Self {
        match error {
            ModelError::Db(error) => Self::Db(error),
            other => Self::Runtime(other.into()),
        }
    }
}

impl From<SnapshotError> for ModelError {
    fn from(error: SnapshotError) -> Self {
        match error {
            SnapshotError::Db(error) => ModelError::Db(error),
            SnapshotError::Content { error, .. }
            | SnapshotError::Unavailable(error)
            | SnapshotError::Runtime(error) => ModelError::Unexpected(error),
        }
    }
}

/// Returns `None` when the latest snapshot covers all updates, or the document does not exist.
async fn compact_latest(
    pool: &PgPool,
    kind: DocumentKind,
    document_id: Uuid,
) -> Result<Option<Compacted>, SnapshotError> {
    compute(pool, kind, document_id, move |document| {
        if document.updates.is_empty() {
            return Ok(None);
        }
        kind.compact(&document)
            .map(Some)
            .map_err(|error| match error {
                CompactError::Content(error) => SnapshotError::Content {
                    head_seq: document.head_seq,
                    error,
                },
                CompactError::Unavailable(error) => SnapshotError::Unavailable(error),
            })
    })
    .await?
    .transpose()
    .map(Option::flatten)
}

/// Returns the beginning of the document text. Includes the newest updates unless other
/// documents are being compacted or this one cannot be.
pub async fn get_fresh_preview(
    pool: &PgPool,
    kind: DocumentKind,
    document_id: Uuid,
) -> Result<Option<DocumentPreview>, sqlx::Error> {
    let Some(mut preview) = content::get_stored_preview(pool, document_id).await? else {
        return Ok(None);
    };
    if preview.is_stale && !computation::is_busy(kind) {
        match take_snapshot(pool, kind, document_id).await {
            Ok(()) => {
                let Some(fresh) = content::get_stored_preview(pool, document_id).await? else {
                    return Ok(None);
                };
                preview = fresh;
            }
            Err(error) => {
                tracing::warn!(%document_id, %error, "preview compaction failed; using stored text");
            }
        }
    }
    match kind {
        DocumentKind::Note => Ok(Some(DocumentPreview::Note { text: preview.text })),
        DocumentKind::GridMap => {
            let snapshot = if preview.snapshot_seq == 0 {
                None
            } else {
                content::get_snapshot(pool, document_id, preview.snapshot_seq).await?
            };
            Ok(Some(DocumentPreview::GridMap { snapshot }))
        }
    }
}

/// Makes the latest snapshot cover all updates which exist now.
async fn take_snapshot(
    pool: &PgPool,
    kind: DocumentKind,
    document_id: Uuid,
) -> Result<(), SnapshotError> {
    let Some(compacted) = compact_latest(pool, kind, document_id).await? else {
        return Ok(());
    };
    match commit_snapshot(pool, document_id, compacted).await {
        // The document was deleted in the meantime.
        Err(ModelError::NotFound(_)) => Ok(()),
        result => result.map_err(Into::into),
    }
}

pub(super) async fn insert_snapshot(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    document_id: Uuid,
    compacted: &Compacted,
) -> Result<(), sqlx::Error> {
    sqlx::query_file!(
        "sql/documents/insert_snapshot.sql",
        document_id,
        compacted.seq,
        compacted.format,
        compacted.state,
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

pub(super) async fn insert_initial_snapshot(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    document_id: Uuid,
    compacted: &Compacted,
) -> Result<(), sqlx::Error> {
    insert_snapshot(transaction, document_id, compacted).await?;
    sqlx::query_file!(
        "sql/documents/set_initial_snapshot.sql",
        document_id,
        compacted.state.len() as i32,
        compacted.summary.as_ref(),
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

/// Requires the lock on the head, and a snapshot newer than its current one.
pub(super) async fn advance_snapshot(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    document_id: Uuid,
    head_seq: i64,
    compacted: &Compacted,
) -> Result<(), sqlx::Error> {
    sqlx::query_file!(
        "sql/documents/advance_snapshot.sql",
        document_id,
        compacted.seq,
        compacted.state.len() as i32,
        compacted.text,
        compacted.summary.as_ref(),
        compacted.changes_layout,
    )
    .execute(&mut **transaction)
    .await?;
    // Newer appends may already have protected assets absent from this snapshot.
    // Only a snapshot of the current head can safely remove references.
    if head_seq == compacted.seq {
        sqlx::query_file!(
            "sql/documents/remove_unused_assets.sql",
            document_id,
            &compacted.asset_ids,
        )
        .execute(&mut **transaction)
        .await?;
    }
    sqlx::query_file!(
        "sql/documents/add_used_assets.sql",
        document_id,
        &compacted.asset_ids,
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

/// Stores nothing when a snapshot which covers as much came first.
async fn commit_snapshot(
    pool: &PgPool,
    document_id: Uuid,
    compacted: Compacted,
) -> Result<(), ModelError> {
    let mut transaction = pool.begin().await?;
    let head = content::lock_head(&mut transaction, document_id).await?;
    if head.snapshot_seq < compacted.seq {
        insert_snapshot(&mut transaction, document_id, &compacted).await?;
        advance_snapshot(&mut transaction, document_id, head.head_seq, &compacted).await?;
        transaction.commit().await?;
    }
    Ok(())
}

/// Requires the lock on the head.
pub(super) async fn keep_as_version(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    document_id: Uuid,
    compacted: &Compacted,
    name: &str,
    user_id: Uuid,
) -> Result<(), sqlx::Error> {
    sqlx::query_file!(
        "sql/documents/keep_as_version.sql",
        document_id,
        compacted.seq,
        compacted.format,
        compacted.state,
        name,
        user_id,
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

/// Names the given snapshot, or the latest one when there is nothing new to store.
async fn commit_named_version(
    pool: &PgPool,
    kind: DocumentKind,
    document_id: Uuid,
    compacted: Option<Compacted>,
    name: &str,
    user_id: Uuid,
) -> Result<Option<DocumentVersion>, AppError> {
    let mut transaction = pool.begin().await?;
    content::lock_writer(&mut transaction, document_id, user_id).await?;
    let head = content::lock_head(&mut transaction, document_id).await?;
    let (version, asset_ids) = match compacted {
        Some(compacted) => {
            let version = sqlx::query_file_as!(
                DocumentVersion,
                "sql/documents/upsert_named_snapshot.sql",
                document_id,
                compacted.seq,
                compacted.format,
                compacted.state,
                name,
                user_id,
            )
            .fetch_optional(&mut *transaction)
            .await?;
            if version.is_some() && head.snapshot_seq < compacted.seq {
                advance_snapshot(&mut transaction, document_id, head.head_seq, &compacted).await?;
            }
            (version, compacted.asset_ids)
        }
        None => {
            if head.snapshot_seq == 0 {
                return Ok(None);
            }
            let version = sqlx::query_file_as!(
                DocumentVersion,
                "sql/documents/name_snapshot.sql",
                document_id,
                head.snapshot_seq,
                name,
                user_id,
            )
            .fetch_optional(&mut *transaction)
            .await?;
            let text = sqlx::query_file_scalar!("sql/documents/get_head_text.sql", document_id)
                .fetch_one(&mut *transaction)
                .await?;
            (version, kind.referenced_assets(&text))
        }
    };
    let version =
        version.ok_or_else(|| AppError::Conflict("A name by someone else".to_string()))?;
    if !asset_ids.is_empty() {
        sqlx::query_file!(
            "sql/documents/add_snapshot_assets.sql",
            document_id,
            version.seq,
            &asset_ids,
        )
        .execute(&mut *transaction)
        .await?;
    }
    transaction.commit().await?;
    Ok(Some(version))
}

/// Returns `None` when the document has no content yet.
pub async fn name_current_version(
    pool: &PgPool,
    kind: DocumentKind,
    document_id: Uuid,
    name: &str,
    user_id: Uuid,
) -> Result<Option<DocumentVersion>, AppError> {
    let latest = compact_latest(pool, kind, document_id)
        .await
        .map_err(SnapshotError::into_app_error)?;
    commit_named_version(pool, kind, document_id, latest, name, user_id).await
}

/// Documents whose content cannot be compacted, with their head at that time.
/// They are tried again once they have new updates.
type Failed = HashMap<Uuid, i64>;

fn record_failure(
    failed: &mut Failed,
    document_id: Uuid,
    fallback_head_seq: i64,
    error: &SnapshotError,
) -> i64 {
    match error {
        SnapshotError::Content { head_seq, .. } => {
            failed.insert(document_id, *head_seq);
            *head_seq
        }
        SnapshotError::Db(_) | SnapshotError::Unavailable(_) | SnapshotError::Runtime(_) => {
            fallback_head_seq
        }
    }
}

async fn scan(
    pool: &PgPool,
    failed: &mut Failed,
    yield_to_foreground: bool,
) -> Result<(), sqlx::Error> {
    if yield_to_foreground && computation::all_busy() {
        return Ok(());
    }
    let (failed_ids, failed_seqs): (Vec<Uuid>, Vec<i64>) = failed.iter().unzip();
    let due = sqlx::query_file!(
        "sql/documents/list_snapshot_due.sql",
        DUE_UPDATES,
        DUE_IDLE_SECONDS,
        MAX_DOCUMENT_BYTES as i32,
        &failed_ids,
        &failed_seqs,
        SCAN_BATCH_SIZE,
    )
    .fetch_all(pool)
    .await?;
    for (index, document) in due.into_iter().enumerate() {
        if yield_to_foreground {
            if index > 0 {
                tokio::time::sleep(BATCH_YIELD_DELAY).await;
            }
            if computation::all_busy() {
                break;
            }
            if computation::is_busy(document.kind) {
                continue;
            }
        }
        let started = Instant::now();
        match take_snapshot(pool, document.kind, document.document_id).await {
            Ok(()) => {
                failed.remove(&document.document_id);
                metrics::counter!("boluo_server_document_snapshot_total", "result" => "success")
                    .increment(1);
                metrics::histogram!("boluo_server_document_snapshot_duration_seconds")
                    .record(started.elapsed().as_secs_f64());
            }
            // The connection failed, not this document.
            Err(SnapshotError::Db(error)) if error.as_database_error().is_none() => {
                return Err(error);
            }
            Err(error) => {
                let head_seq =
                    record_failure(failed, document.document_id, document.head_seq, &error);
                metrics::counter!("boluo_server_document_snapshot_total", "result" => "failure")
                    .increment(1);
                tracing::error!(
                    event = "document_snapshot.failed",
                    document_id = %document.document_id,
                    head_seq,
                    %error,
                    "Failed to compact a document; its updates are kept"
                );
            }
        }
    }
    Ok(())
}

async fn prune_grid_map_history(
    pool: &PgPool,
    max_updates: i64,
) -> Result<(u64, u64), sqlx::Error> {
    let due_ids =
        sqlx::query_file_scalar!("sql/documents/list_grid_map_prune_due.sql", max_updates,)
            .fetch_all(pool)
            .await?;
    let mut removed_updates = 0u64;
    let mut removed_snapshots = 0u64;
    for document_id in due_ids {
        let mut tx = pool.begin().await?;
        let Some(head) = sqlx::query_file!("sql/documents/lock_head.sql", document_id)
            .fetch_optional(&mut *tx)
            .await?
        else {
            continue;
        };
        let earliest_seq = head.first_replay_seq.max(head.head_seq - max_updates);
        let cutoff_seq = sqlx::query_file_scalar!(
            "sql/documents/find_grid_map_prune_cutoff.sql",
            document_id,
            earliest_seq,
            head.snapshot_seq,
        )
        .fetch_one(&mut *tx)
        .await?;
        if cutoff_seq <= head.first_replay_seq {
            continue;
        }
        sqlx::query_file!(
            "sql/documents/advance_first_replay_seq.sql",
            document_id,
            cutoff_seq,
        )
        .execute(&mut *tx)
        .await?;
        removed_updates += sqlx::query_file!(
            "sql/documents/delete_pruned_grid_map_updates.sql",
            document_id,
            cutoff_seq,
        )
        .execute(&mut *tx)
        .await?
        .rows_affected();
        removed_snapshots += sqlx::query_file!(
            "sql/documents/delete_pruned_grid_map_snapshots.sql",
            document_id,
            cutoff_seq,
        )
        .execute(&mut *tx)
        .await?
        .rows_affected();
        tx.commit().await?;
    }
    Ok((removed_updates, removed_snapshots))
}

async fn cleanup(pool: &PgPool) -> Result<(), sqlx::Error> {
    let mut updates = sqlx::query_file!("sql/documents/cleanup_updates.sql", UPDATE_DAYS)
        .execute(pool)
        .await?
        .rows_affected();
    let mut snapshots = sqlx::query_file!(
        "sql/documents/cleanup_snapshots.sql",
        HOURLY_VERSION_HOURS,
        DAILY_VERSION_DAYS,
        grid_map::CHECKPOINT_INTERVAL,
    )
    .execute(pool)
    .await?
    .rows_affected();
    let (pruned_updates, pruned_snapshots) =
        prune_grid_map_history(pool, grid_map::MAX_REPLAY_UPDATES).await?;
    updates += pruned_updates;
    snapshots += pruned_snapshots;
    metrics::counter!("boluo_server_document_updates_removed_total").increment(updates);
    metrics::counter!("boluo_server_document_snapshots_removed_total").increment(snapshots);
    tracing::info!(
        event = "document_cleanup.finished",
        updates,
        snapshots,
        "Removed old document updates and versions"
    );
    Ok(())
}

async fn scan_periodically(pool: &PgPool) {
    let mut failed = Failed::new();
    let mut interval = crate::utils::cleaner_interval(SCAN_INTERVAL_SECONDS);
    loop {
        interval.tick().await;
        if let Err(error) = scan(pool, &mut failed, true).await {
            tracing::error!(
                event = "document_snapshot.scan_failed",
                %error,
                "Failed to scan for documents which need a snapshot"
            );
        }
    }
}

async fn cleanup_periodically(pool: &PgPool) {
    let mut interval = tokio::time::interval_at(
        tokio::time::Instant::now() + FIRST_CLEANUP_DELAY,
        CLEANUP_INTERVAL,
    );
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    loop {
        interval.tick().await;
        if let Err(error) = cleanup(pool).await {
            tracing::error!(
                event = "document_cleanup.failed",
                %error,
                "Failed to remove old document updates and versions"
            );
        }
    }
}

/// Stopping in the middle is safe: every change is a single transaction.
pub fn start(pool: PgPool) {
    tokio::spawn(async move {
        tokio::select! {
            () = scan_periodically(&pool) => {}
            () = cleanup_periodically(&pool) => {}
            () = crate::shutdown::SHUTDOWN.notified() => {}
        }
    });
}

#[cfg(test)]
mod tests {
    use time::OffsetDateTime;

    use super::super::content;
    use super::super::models::DocumentMetadata;
    use super::super::test_support::{
        NoteEditor, compact_now, create_asset, create_document, create_grid_map, create_space,
        store_update,
    };
    use super::*;
    use crate::assets::models::Asset;
    use crate::spaces::AccessPolicy;

    async fn create_note(pool: &PgPool) -> DocumentMetadata {
        let (space_id, creator) = create_space(pool).await;
        create_document(pool, space_id, creator, AccessPolicy::Public, None).await
    }

    async fn head(pool: &PgPool, document_id: Uuid) -> (i64, i64, String) {
        sqlx::query_as(
            "SELECT head_seq, snapshot_seq, text FROM document_heads WHERE document_id = $1",
        )
        .bind(document_id)
        .fetch_one(pool)
        .await
        .expect("failed to read the head")
    }

    async fn make_idle(pool: &PgPool, document_id: Uuid) {
        sqlx::query(
            "UPDATE document_heads SET modified = now() - interval '2 minutes'
             WHERE document_id = $1",
        )
        .bind(document_id)
        .execute(pool)
        .await
        .expect("failed to change modified");
    }

    async fn scan_once(pool: &PgPool, failed: &mut Failed) {
        scan(pool, failed, false).await.expect("scan failed");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_scan_takes_due_snapshots(pool: PgPool) {
        let idle = create_note(&pool).await;
        let active = create_note(&pool).await;
        let many = create_note(&pool).await;
        let full = create_note(&pool).await;
        store_update(&pool, &idle, NoteEditor::new().push("idle")).await;
        make_idle(&pool, idle.id).await;
        store_update(&pool, &active, NoteEditor::new().push("active")).await;
        for _ in 0..DUE_UPDATES {
            store_update(&pool, &many, vec![0, 0]).await;
        }
        store_update(&pool, &full, NoteEditor::new().push("full")).await;
        sqlx::query("UPDATE document_heads SET snapshot_bytes = $2 WHERE document_id = $1")
            .bind(full.id)
            .bind(MAX_DOCUMENT_BYTES as i32)
            .execute(&pool)
            .await
            .expect("failed to mark document full");

        scan_once(&pool, &mut Failed::new()).await;
        assert_eq!(head(&pool, idle.id).await, (1, 1, "idle".to_string()));
        assert_eq!(head(&pool, active.id).await, (1, 0, String::new()));
        assert_eq!(head(&pool, many.id).await.1, DUE_UPDATES);
        assert_eq!(head(&pool, full.id).await, (1, 1, "full".to_string()));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_updates_are_compacted_when_stored_before_they_add_up(pool: PgPool) {
        let note = create_note(&pool).await;
        let editor = NoteEditor::new();
        let half = "x".repeat(content::MAX_UNMERGED_BYTES / 2);
        store_update(&pool, &note, editor.push(&half)).await;
        assert_eq!(head(&pool, note.id).await, (1, 0, String::new()));
        store_update(&pool, &note, editor.push(&half)).await;
        assert_eq!(head(&pool, note.id).await, (2, 2, half.repeat(2)));
        store_update(&pool, &note, editor.push(&half)).await;
        assert_eq!(head(&pool, note.id).await.1, 2);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_failure_is_kept_apart_until_a_new_update(pool: PgPool) {
        let broken = create_note(&pool).await;
        let unknown = create_note(&pool).await;
        let healthy = create_note(&pool).await;
        store_update(&pool, &broken, vec![0, 0]).await;
        sqlx::query("UPDATE document_updates SET payload = '\\x010203' WHERE document_id = $1")
            .bind(broken.id)
            .execute(&pool)
            .await
            .expect("failed to corrupt payload");
        store_update(&pool, &unknown, NoteEditor::new().push("future")).await;
        sqlx::query("UPDATE document_updates SET format = 2 WHERE document_id = $1")
            .bind(unknown.id)
            .execute(&pool)
            .await
            .expect("failed to change the format");
        store_update(&pool, &healthy, NoteEditor::new().push("healthy")).await;
        for document in [&broken, &unknown, &healthy] {
            make_idle(&pool, document.id).await;
        }

        let mut failed = Failed::new();
        scan_once(&pool, &mut failed).await;
        assert_eq!(failed, Failed::from([(broken.id, 1), (unknown.id, 1)]));
        assert_eq!(head(&pool, healthy.id).await.1, 1);
        assert_eq!(head(&pool, broken.id).await, (1, 0, String::new()));

        // Would succeed now, but only a new update makes it worth another try.
        sqlx::query("UPDATE document_updates SET payload = '\\x0000' WHERE document_id = $1")
            .bind(broken.id)
            .execute(&pool)
            .await
            .expect("failed to repair");
        scan_once(&pool, &mut failed).await;
        assert_eq!(head(&pool, broken.id).await.1, 0);
        store_update(&pool, &broken, NoteEditor::new().push("new")).await;
        make_idle(&pool, broken.id).await;
        scan_once(&pool, &mut failed).await;
        assert_eq!(head(&pool, broken.id).await, (2, 2, "new".to_string()));
        assert_eq!(failed, Failed::from([(unknown.id, 1)]));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_late_snapshot_does_not_go_back(pool: PgPool) {
        let note = create_note(&pool).await;
        let editor = NoteEditor::new();
        store_update(&pool, &note, editor.push("一")).await;
        let early = compact_now(&pool, &note).await;
        store_update(&pool, &note, editor.push("二")).await;
        let late = compact_now(&pool, &note).await;
        store_update(&pool, &note, editor.push("三")).await;
        let pending = || async {
            sqlx::query_scalar::<_, i32>(
                "SELECT pending_bytes FROM document_heads WHERE document_id = $1",
            )
            .bind(note.id)
            .fetch_one(&pool)
            .await
            .expect("failed to read the head")
        };
        let all_pending = pending().await;

        commit_snapshot(&pool, note.id, late)
            .await
            .expect("commit failed");
        assert!((1..all_pending).contains(&pending().await));
        commit_snapshot(&pool, note.id, early)
            .await
            .expect("commit failed");
        assert_eq!(head(&pool, note.id).await, (3, 2, "一二".to_string()));
        let versions = content::list_versions(&pool, note.id)
            .await
            .expect("failed to list versions");
        assert_eq!(versions.len(), 1);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_late_named_snapshot_keeps_both_names_without_going_back(pool: PgPool) {
        let note = create_note(&pool).await;
        let creator = note.creator_id.expect("note creator");
        let editor = NoteEditor::new();
        store_update(&pool, &note, editor.push("一")).await;
        let early = compact_now(&pool, &note).await;
        store_update(&pool, &note, editor.push("二")).await;
        let late = compact_now(&pool, &note).await;

        let after = commit_named_version(&pool, note.kind, note.id, Some(late), "After", creator)
            .await
            .expect("late commit failed")
            .expect("missing version");
        let before =
            commit_named_version(&pool, note.kind, note.id, Some(early), "Before", creator)
                .await
                .expect("early commit failed")
                .expect("missing version");
        assert_eq!((after.seq, after.name.as_deref()), (2, Some("After")));
        assert_eq!((before.seq, before.name.as_deref()), (1, Some("Before")));
        assert_eq!(head(&pool, note.id).await, (2, 2, "一二".to_string()));
        let versions = content::list_versions(&pool, note.id)
            .await
            .expect("failed to list versions");
        assert_eq!(versions, [after, before]);
    }

    async fn delete_asset(pool: &PgPool, asset_id: Uuid) -> Result<bool, ModelError> {
        let mut transaction = pool.begin().await?;
        let deleted = Asset::delete(&mut transaction, asset_id).await?;
        transaction.commit().await?;
        Ok(deleted)
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_referenced_asset_cannot_be_deleted(pool: PgPool) {
        let note = create_note(&pool).await;
        let elsewhere = create_note(&pool).await;
        let used = create_asset(&pool, &note).await;
        let foreign = create_asset(&pool, &elsewhere).await;
        let missing = Uuid::new_v4();
        let editor = NoteEditor::new();
        store_update(&pool, &note, editor.push("Intro")).await;
        let earlier = compact_now(&pool, &note).await;
        let text = format!("![](AsSeT:{used}) ![](asset:{foreign}) ![](asset:{missing})");
        store_update(&pool, &note, editor.push(&text)).await;
        assert!(matches!(
            delete_asset(&pool, used).await,
            Err(ModelError::Conflict(_))
        ));
        commit_snapshot(&pool, note.id, earlier)
            .await
            .expect("commit failed");
        assert!(matches!(
            delete_asset(&pool, used).await,
            Err(ModelError::Conflict(_))
        ));
        take_snapshot(&pool, note.kind, note.id)
            .await
            .expect("invalid references failed the snapshot");

        assert!(matches!(
            delete_asset(&pool, used).await,
            Err(ModelError::Conflict(_))
        ));
        assert!(delete_asset(&pool, foreign).await.expect("delete failed"));
        store_update(&pool, &note, editor.push("still there")).await;
        take_snapshot(&pool, note.kind, note.id)
            .await
            .expect("snapshot failed");
        assert!(delete_asset(&pool, used).await.is_err());

        store_update(&pool, &note, editor.clear()).await;
        take_snapshot(&pool, note.kind, note.id)
            .await
            .expect("snapshot failed");
        assert!(delete_asset(&pool, used).await.expect("delete failed"));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_assets_of_named_versions_are_kept_until_those_are_deleted(pool: PgPool) {
        let note = create_note(&pool).await;
        let creator = note.creator_id.expect("note creator");
        let asset_uncompacted = create_asset(&pool, &note).await;
        let asset_compacted = create_asset(&pool, &note).await;
        let editor = NoteEditor::new();

        let text_a = format!("![](asset:{asset_uncompacted})");
        store_update(&pool, &note, editor.push(&text_a)).await;
        name_current_version(&pool, note.kind, note.id, "Uncompacted", creator)
            .await
            .expect("naming uncompacted version failed")
            .expect("missing version");

        let text_b = format!("![](asset:{asset_compacted})");
        store_update(&pool, &note, editor.push(&text_b)).await;
        take_snapshot(&pool, note.kind, note.id)
            .await
            .expect("snapshot failed");
        name_current_version(&pool, note.kind, note.id, "Compacted", creator)
            .await
            .expect("naming compacted version failed")
            .expect("missing version");

        store_update(&pool, &note, editor.clear()).await;
        take_snapshot(&pool, note.kind, note.id)
            .await
            .expect("snapshot failed");
        assert!(matches!(
            delete_asset(&pool, asset_uncompacted).await,
            Err(ModelError::Conflict(_))
        ));
        assert!(matches!(
            delete_asset(&pool, asset_compacted).await,
            Err(ModelError::Conflict(_))
        ));

        sqlx::query("DELETE FROM document_snapshots WHERE document_id = $1 AND name IS NOT NULL")
            .bind(note.id)
            .execute(&pool)
            .await
            .expect("failed to delete named snapshots");
        assert!(
            delete_asset(&pool, asset_uncompacted)
                .await
                .expect("delete failed")
        );
        assert!(
            delete_asset(&pool, asset_compacted)
                .await
                .expect("delete failed")
        );
    }

    async fn update_seqs(pool: &PgPool, document_id: Uuid) -> Vec<i64> {
        sqlx::query_scalar("SELECT seq FROM document_updates WHERE document_id = $1 ORDER BY seq")
            .bind(document_id)
            .fetch_all(pool)
            .await
            .expect("failed to list updates")
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_cleanup_removes_only_the_oldest_covered_updates(pool: PgPool) {
        let mixed = create_note(&pool).await;
        let old = create_note(&pool).await;
        for (document, days) in [(&mixed, [9, 8, 1, 8, 1]), (&old, [9, 9, 9, 9, 9])] {
            for days in days {
                let seq = store_update(&pool, document, vec![0, 0]).await;
                sqlx::query(
                    "UPDATE document_updates SET created = now() - make_interval(days => $3)
                     WHERE document_id = $1 AND seq = $2",
                )
                .bind(document.id)
                .bind(seq)
                .bind(days)
                .execute(&pool)
                .await
                .expect("failed to change created");
                if seq == 4 {
                    take_snapshot(&pool, document.kind, document.id)
                        .await
                        .expect("snapshot failed");
                }
            }
        }

        cleanup(&pool).await.expect("cleanup failed");
        assert_eq!(update_seqs(&pool, mixed.id).await, [3, 4, 5]);
        assert_eq!(update_seqs(&pool, old.id).await, [5]);
        content::open(&pool, old.id)
            .await
            .expect("the document cannot be opened after the cleanup");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_cleanup_thins_out_old_versions(pool: PgPool) {
        use time::Duration;

        let note = create_note(&pool).await;
        let now = OffsetDateTime::now_utc();
        let hour = now.replace_time(time::Time::from_hms(now.hour(), 0, 0).expect("valid time"));
        let day = now.replace_time(time::Time::MIDNIGHT);
        let versions = [
            // More than 30 days ago.
            (day - Duration::days(40), Some("Named"), true),
            (day - Duration::days(40) + Duration::hours(1), None, false),
            // One of each day, not of each hour.
            (day - Duration::days(5) + Duration::hours(1), None, false),
            (day - Duration::days(5) + Duration::hours(2), None, true),
            (day - Duration::days(4) + Duration::hours(1), None, true),
            // One of each hour.
            (hour - Duration::hours(3), None, false),
            (hour - Duration::hours(3) + Duration::minutes(1), None, true),
            (hour - Duration::hours(2), None, true),
            // The latest.
            (hour - Duration::hours(1), None, true),
        ];
        for (i, (created, name, _)) in versions.iter().enumerate() {
            sqlx::query(
                "INSERT INTO document_snapshots (document_id, seq, format, state, name, created)
                 VALUES ($1, $2, 1, '\\x0000', $3, $4)",
            )
            .bind(note.id)
            .bind(i as i64 + 1)
            .bind(name)
            .bind(created)
            .execute(&pool)
            .await
            .expect("failed to insert snapshot");
        }
        sqlx::query(
            "UPDATE document_heads SET head_seq = $2, snapshot_seq = $2 WHERE document_id = $1",
        )
        .bind(note.id)
        .bind(versions.len() as i64)
        .execute(&pool)
        .await
        .expect("failed to set the head");

        let before = content::list_versions(&pool, note.id)
            .await
            .expect("failed to list versions");
        let visible: Vec<_> = visible_versions(before)
            .into_iter()
            .rev()
            .map(|version| version.seq)
            .collect();
        cleanup(&pool).await.expect("cleanup failed");
        let mut kept: Vec<i64> = content::list_versions(&pool, note.id)
            .await
            .expect("failed to list versions")
            .into_iter()
            .map(|version| version.seq)
            .collect();
        kept.reverse();
        let expected: Vec<i64> = (1..)
            .zip(versions)
            .filter_map(|(seq, (_, _, is_kept))| is_kept.then_some(seq))
            .collect();
        assert_eq!(visible, expected);
        assert_eq!(kept, expected);
    }

    #[test]
    fn unavailable_error_is_retried_and_returns_503() {
        let doc_id = Uuid::new_v4();
        let mut failed = Failed::new();

        let unavailable = SnapshotError::Unavailable(anyhow::anyhow!("timeout"));
        assert_eq!(record_failure(&mut failed, doc_id, 5, &unavailable), 5);
        assert!(failed.is_empty());
        assert!(matches!(
            unavailable.into_app_error(),
            AppError::Unavailable { .. }
        ));

        let content_err = SnapshotError::Content {
            head_seq: 4,
            error: anyhow::anyhow!("corrupt"),
        };
        assert_eq!(record_failure(&mut failed, doc_id, 5, &content_err), 4);
        assert_eq!(failed.get(&doc_id), Some(&4));
        assert!(matches!(
            content_err.into_app_error(),
            AppError::Unexpected(_)
        ));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_get_fresh_preview_compacts_on_demand_and_falls_back_when_busy(
        pool: sqlx::PgPool,
    ) {
        let note = create_note(&pool).await;
        let editor = NoteEditor::new();
        store_update(&pool, &note, editor.push("第一段线索。")).await;

        let preview = get_fresh_preview(&pool, note.kind, note.id)
            .await
            .expect("fresh preview failed")
            .expect("note missing");
        assert!(matches!(preview, DocumentPreview::Note { ref text } if text == "第一段线索。"));

        let (head_seq, snapshot_seq, stored_text) = head(&pool, note.id).await;
        assert_eq!(head_seq, 1);
        assert_eq!(snapshot_seq, 1);
        assert_eq!(stored_text, "第一段线索。");

        store_update(&pool, &note, editor.push("\n第二段新增内容。")).await;
        let busy = computation::acquire_permit_for_test(note.kind).await;
        let fallback = get_fresh_preview(&pool, note.kind, note.id)
            .await
            .expect("fallback preview failed")
            .expect("note missing");
        assert!(matches!(fallback, DocumentPreview::Note { ref text } if text == "第一段线索。"));
        drop(busy);

        let updated = get_fresh_preview(&pool, note.kind, note.id)
            .await
            .expect("updated preview failed")
            .expect("note missing");
        assert!(
            matches!(updated, DocumentPreview::Note { ref text } if text == "第一段线索。\n第二段新增内容。")
        );
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_scan_does_not_spam_snapshots_for_large_active_grid_maps(pool: PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let doc = create_grid_map(
            &pool,
            space_id,
            creator,
            crate::spaces::ResourceAccess {
                access_policy: AccessPolicy::Public,
                access_channel_id: None,
            },
        )
        .await;
        sqlx::query("UPDATE document_heads SET snapshot_bytes = $2 WHERE document_id = $1")
            .bind(doc.id)
            .bind((MAX_DOCUMENT_BYTES + 100_000) as i32)
            .execute(&pool)
            .await
            .expect("pretend that the map is large");

        paint_cell(&pool, &doc, creator, 1).await;

        scan_once(&pool, &mut Failed::new()).await;
        assert_eq!(head(&pool, doc.id).await.1, 1);
    }

    async fn paint_cell(pool: &PgPool, map: &DocumentMetadata, author_id: Uuid, base_seq: i64) {
        let steps = format!(
            r##"[{{"type":"cells","kind":"paint","dict":[{{"bg":"#112233"}}],"layers":[{{"id":"terrain","patchRuns":[{base_seq},1,1]}}]}}]"##
        );
        content::append(
            pool,
            map.kind,
            map.id,
            super::super::api::AppendPrecondition::AtSeq { base_seq },
            content::NewUpdate {
                submission_id: Uuid::new_v4(),
                author_id,
                format: 1,
                payload: steps.into_bytes(),
            },
        )
        .await
        .expect("append");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_pruning_advances_the_replay_start_and_keeps_named_versions(pool: PgPool) {
        const NAMED_SEQ: i64 = 2;
        const CUTOFF_SEQ: i64 = 4;
        const HEAD_SEQ: i64 = 7;
        let (space_id, creator) = create_space(&pool).await;
        let doc = create_grid_map(
            &pool,
            space_id,
            creator,
            crate::spaces::ResourceAccess {
                access_policy: AccessPolicy::Public,
                access_channel_id: None,
            },
        )
        .await;
        for seq in 2..=HEAD_SEQ {
            paint_cell(&pool, &doc, creator, seq - 1).await;
            match seq {
                NAMED_SEQ => {
                    name_current_version(&pool, doc.kind, doc.id, "Keep Named", creator)
                        .await
                        .expect("name version");
                }
                CUTOFF_SEQ | HEAD_SEQ => {
                    take_snapshot(&pool, doc.kind, doc.id)
                        .await
                        .expect("take snapshot");
                }
                _ => {}
            }
        }
        let max_updates = HEAD_SEQ - CUTOFF_SEQ;
        let (removed_updates, removed_snapshots) = prune_grid_map_history(&pool, max_updates)
            .await
            .expect("prune");
        assert_eq!(removed_updates, 3);
        assert_eq!(removed_snapshots, 1);

        let first_replay_seq: i64 = sqlx::query_scalar(
            "SELECT first_replay_seq FROM document_heads WHERE document_id = $1",
        )
        .bind(doc.id)
        .fetch_one(&pool)
        .await
        .expect("head first_replay_seq");
        assert_eq!(first_replay_seq, CUTOFF_SEQ);

        let snapshot_seqs: Vec<i64> = sqlx::query_scalar(
            "SELECT seq FROM document_snapshots WHERE document_id = $1 ORDER BY seq",
        )
        .bind(doc.id)
        .fetch_all(&pool)
        .await
        .expect("snapshot seqs");
        assert_eq!(snapshot_seqs, [NAMED_SEQ, CUTOFF_SEQ, HEAD_SEQ]);

        let update_seqs: Vec<i64> = sqlx::query_scalar(
            "SELECT seq FROM document_updates WHERE document_id = $1 ORDER BY seq",
        )
        .bind(doc.id)
        .fetch_all(&pool)
        .await
        .expect("update seqs");
        assert_eq!(update_seqs, [5, 6, 7]);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_preview_of_a_grid_map_includes_its_latest_edit(pool: PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let doc = create_grid_map(
            &pool,
            space_id,
            creator,
            crate::spaces::ResourceAccess {
                access_policy: AccessPolicy::Public,
                access_channel_id: None,
            },
        )
        .await;
        paint_cell(&pool, &doc, creator, 1).await;
        let preview = get_fresh_preview(&pool, doc.kind, doc.id)
            .await
            .expect("preview")
            .expect("exists");
        assert!(matches!(
            preview,
            DocumentPreview::GridMap {
                snapshot: Some(ref snapshot)
            } if snapshot.seq == 2
        ));
    }
}
