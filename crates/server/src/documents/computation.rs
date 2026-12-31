use sqlx::PgPool;
use tokio::sync::Semaphore;
use uuid::Uuid;

use super::content::{self, OpenedDocument};
use super::note::COMPACT_CONCURRENCY;
use crate::error::ModelError;

static LIMIT: Semaphore = Semaphore::const_new(COMPACT_CONCURRENCY);

pub(super) fn is_busy() -> bool {
    LIMIT.available_permits() == 0
}

/// Loads a document and computes on it outside of the async threads. Returns
/// `None` when the document does not exist.
///
/// Waits for its turn before loading, so that only a few documents are in memory
/// at once. The turn lasts until the computation ends, which is not stopped when
/// this future is dropped.
pub(super) async fn compute<T: Send + 'static>(
    pool: &PgPool,
    document_id: Uuid,
    work: impl FnOnce(OpenedDocument) -> T + Send + 'static,
) -> Result<Option<T>, ModelError> {
    let permit = LIMIT.acquire().await.expect("semaphore stays open");
    let Some(document) = content::open(pool, document_id).await? else {
        return Ok(None);
    };
    let result = tokio::spawn(async move {
        let _permit = permit;
        tokio::task::spawn_blocking(move || work(document)).await
    })
    .await
    .map_err(anyhow::Error::from)?
    .map_err(anyhow::Error::from)?;
    Ok(Some(result))
}

#[cfg(test)]
pub(super) async fn acquire_permit_for_test() -> tokio::sync::SemaphorePermit<'static> {
    LIMIT.acquire().await.expect("semaphore stays open")
}
