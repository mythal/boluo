use sqlx::PgPool;
use tokio::sync::{Semaphore, SemaphorePermit};
use uuid::Uuid;

use super::content::{self, OpenedDocument};
use super::grid_map;
use super::models::DocumentKind;
use super::note;
use crate::error::ModelError;

static NOTE_LIMIT: Semaphore = Semaphore::const_new(note::COMPACT_CONCURRENCY);
static GRID_MAP_LIMIT: Semaphore = Semaphore::const_new(grid_map::COMPACT_CONCURRENCY);

fn limit_for(kind: DocumentKind) -> &'static Semaphore {
    match kind {
        DocumentKind::Note => &NOTE_LIMIT,
        DocumentKind::GridMap => &GRID_MAP_LIMIT,
    }
}

pub(super) fn is_busy(kind: DocumentKind) -> bool {
    limit_for(kind).available_permits() == 0
}

pub(super) fn all_busy() -> bool {
    is_busy(DocumentKind::Note) && is_busy(DocumentKind::GridMap)
}

async fn acquire(kind: DocumentKind) -> SemaphorePermit<'static> {
    limit_for(kind)
        .acquire()
        .await
        .expect("semaphore stays open")
}

async fn run_with<T: Send + 'static>(
    permit: SemaphorePermit<'static>,
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, ModelError> {
    let result = tokio::spawn(async move {
        let _permit = permit;
        tokio::task::spawn_blocking(work).await
    })
    .await
    .map_err(anyhow::Error::from)?
    .map_err(anyhow::Error::from)?;
    Ok(result)
}

/// Loads a document and computes on it outside of the async threads. Returns
/// `None` when the document does not exist.
///
/// Waits for its turn before loading, so that only a few documents are in memory
/// at once. The turn lasts until the computation ends, which is not stopped when
/// this future is dropped.
pub(super) async fn compute<T: Send + 'static>(
    pool: &PgPool,
    kind: DocumentKind,
    document_id: Uuid,
    work: impl FnOnce(OpenedDocument) -> T + Send + 'static,
) -> Result<Option<T>, ModelError> {
    let permit = acquire(kind).await;
    let Some(document) = content::open(pool, document_id).await? else {
        return Ok(None);
    };
    run_with(permit, move || work(document)).await.map(Some)
}

/// Like `compute`, for work which does not start from the current document.
pub(super) async fn run_blocking<T: Send + 'static>(
    kind: DocumentKind,
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, ModelError> {
    let permit = acquire(kind).await;
    run_with(permit, work).await
}

#[cfg(test)]
pub(super) async fn acquire_permit_for_test(kind: DocumentKind) -> SemaphorePermit<'static> {
    acquire(kind).await
}
