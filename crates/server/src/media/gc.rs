//! Garbage collection of unreferenced media.
//!
//! Every hour, media that nothing references are moved to `media_trash`, and
//! their objects are deleted from storage once they have been in the trash for
//! a while. Until then, a media can be restored:
//!
//! ```sql
//! INSERT INTO media SELECT (jsonb_populate_record(NULL::media, media)).* FROM media_trash WHERE id = '...';
//! DELETE FROM media_trash WHERE id = '...';
//! ```

use std::sync::Arc;
use std::time::Duration;

use clap::ValueEnum;
use rusty_s3::S3Action as _;
use sqlx::PgPool;
use uuid::Uuid;

use crate::s3::Storage;

/// How long a new media is kept, so an upload can be referenced after it ends.
const NEW_MEDIA_DAYS: i32 = 7;
/// How long the media of a deleted message is kept.
const DELETED_MESSAGE_DAYS: i32 = 30;
/// How long a trashed media can be restored before its object is deleted.
const TRASH_DAYS: i32 = 7;
const BATCH_SIZE: i64 = 1000;
/// Stops purging when storage seems unavailable.
const MAX_CONSECUTIVE_FAILURES: usize = 10;
const INTERVAL: Duration = Duration::from_secs(60 * 60);
const FIRST_RUN_DELAY: Duration = Duration::from_secs(5 * 60);
const DELETE_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, ValueEnum)]
pub enum Mode {
    /// Do nothing.
    #[default]
    Off,
    /// Only log what would be collected.
    DryRun,
    /// Collect media.
    On,
}

struct Collected {
    count: i64,
    bytes: i64,
    deleted_message_count: i64,
    trashed: i64,
    sample: Vec<Uuid>,
}

async fn collect(pool: &PgPool, dry_run: bool) -> Result<Collected, sqlx::Error> {
    let limit = if dry_run { i64::MAX } else { BATCH_SIZE };
    let row = sqlx::query_file!(
        "sql/media/gc_trash.sql",
        NEW_MEDIA_DAYS,
        DELETED_MESSAGE_DAYS,
        limit,
        dry_run
    )
    .fetch_one(pool)
    .await?;
    Ok(Collected {
        count: row.count,
        bytes: row.bytes,
        deleted_message_count: row.deleted_message_count,
        trashed: row.trashed,
        sample: row.sample,
    })
}

async fn delete_object(storage: &Storage, key: &str) -> Result<(), anyhow::Error> {
    let url = storage
        .bucket()
        .delete_object(Some(storage.credentials()), key)
        .sign(Duration::from_secs(60));
    // Strip the URL from errors: it is signed and would end up in logs.
    let status = storage
        .client()
        .delete(url.as_str())
        .timeout(DELETE_TIMEOUT)
        .send()
        .await
        .map_err(reqwest::Error::without_url)?
        .status();
    anyhow::ensure!(status.is_success(), "object delete returned HTTP {status}");
    Ok(())
}

/// Deletes the objects of media that have been in the trash long enough.
///
/// A media whose object fails to delete is retried after another trash period,
/// so it does not hold up the rest.
async fn purge(pool: &PgPool, storage: &Storage) -> Result<usize, anyhow::Error> {
    let ids = sqlx::query_file_scalar!("sql/media/gc_purgeable.sql", TRASH_DAYS, BATCH_SIZE)
        .fetch_all(pool)
        .await?;
    let mut purged = Vec::with_capacity(ids.len());
    let mut failed = Vec::new();
    let mut consecutive_failures = 0;
    for id in ids {
        match delete_object(storage, &id.as_hyphenated().to_string()).await {
            Ok(()) => {
                purged.push(id);
                consecutive_failures = 0;
            }
            Err(error) => {
                tracing::warn!(
                    event = "media_gc.object_delete_failed",
                    media_id = %id,
                    %error,
                    "Failed to delete a media object"
                );
                failed.push(id);
                consecutive_failures += 1;
                if consecutive_failures >= MAX_CONSECUTIVE_FAILURES {
                    break;
                }
            }
        }
    }
    sqlx::query_file!("sql/media/gc_purged.sql", &purged)
        .execute(pool)
        .await?;
    sqlx::query_file!("sql/media/gc_deferred.sql", &failed)
        .execute(pool)
        .await?;
    Ok(purged.len())
}

async fn run(pool: &PgPool, storage: &Storage, mode: Mode) {
    let dry_run = mode == Mode::DryRun;
    match collect(pool, dry_run).await {
        Ok(collected) => {
            metrics::counter!("boluo_server_media_gc_trashed_total")
                .increment(collected.trashed as u64);
            tracing::info!(
                event = "media_gc.collected",
                dry_run,
                count = collected.count,
                bytes = collected.bytes,
                deleted_message_count = collected.deleted_message_count,
                trashed = collected.trashed,
                sample = ?collected.sample,
                "Collected unreferenced media"
            );
        }
        Err(error) => {
            tracing::error!(event = "media_gc.collect_failed", %error, "Failed to collect media");
        }
    }
    if dry_run {
        return;
    }
    if !storage.is_configured() {
        tracing::warn!(
            event = "media_gc.storage_missing",
            "Object storage is not configured; trashed media are kept"
        );
        return;
    }
    match purge(pool, storage).await {
        Ok(purged) => {
            metrics::counter!("boluo_server_media_gc_purged_total").increment(purged as u64);
            tracing::info!(event = "media_gc.purged", purged, "Purged trashed media");
        }
        Err(error) => {
            tracing::error!(event = "media_gc.purge_failed", %error, "Failed to purge media");
        }
    }
}

pub fn start(pool: PgPool, storage: Arc<Storage>, mode: Mode) {
    if mode == Mode::Off {
        return;
    }
    tracing::info!(
        event = "media_gc.started",
        ?mode,
        "Media garbage collection enabled"
    );
    tokio::spawn(async move {
        let mut interval =
            tokio::time::interval_at(tokio::time::Instant::now() + FIRST_RUN_DELAY, INTERVAL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            tokio::select! {
                _ = interval.tick() => run(&pool, &storage, mode).await,
                _ = crate::shutdown::SHUTDOWN.notified() => break,
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::users::User;
    use time::OffsetDateTime;

    async fn create_user(pool: &PgPool) -> User {
        let raw = Uuid::new_v4().simple().to_string();
        User::register(
            pool,
            &format!("gc_{raw}@example.com"),
            &format!("gc_{}", &raw[..8]),
            "GC Tester",
            "GcTester123!",
        )
        .await
        .expect("failed to create test user")
    }

    async fn create_media(pool: &PgPool, uploader: Uuid, age_days: i64) -> Uuid {
        let id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO media (id, uploader_id, filename, hash, size, created)
             VALUES ($1, $2, '', '', 100, $3)",
        )
        .bind(id)
        .bind(uploader)
        .bind(OffsetDateTime::now_utc() - time::Duration::days(age_days))
        .execute(pool)
        .await
        .expect("failed to create media");
        id
    }

    async fn archive_deleted_message(pool: &PgPool, media_id: Uuid, age_days: i64) {
        sqlx::query(
            "INSERT INTO deleted_messages (id, channel_id, deleted_at, message)
             VALUES ($1, $2, $3, jsonb_build_object('media_id', $4::uuid))",
        )
        .bind(Uuid::new_v4())
        .bind(Uuid::new_v4())
        .bind(OffsetDateTime::now_utc() - time::Duration::days(age_days))
        .bind(media_id)
        .execute(pool)
        .await
        .expect("failed to archive deleted message");
    }

    async fn exists(pool: &PgPool, table: &str, id: Uuid) -> bool {
        let sql = match table {
            "media" => "SELECT EXISTS (SELECT 1 FROM media WHERE id = $1)",
            "media_trash" => "SELECT EXISTS (SELECT 1 FROM media_trash WHERE id = $1)",
            _ => unreachable!("unexpected table {table}"),
        };
        sqlx::query_scalar(sql)
            .bind(id)
            .fetch_one(pool)
            .await
            .expect("failed to check row")
    }

    #[sqlx::test]
    async fn db_test_collects_only_unreferenced_media(pool: PgPool) {
        let user = create_user(&pool).await;
        let unreferenced = create_media(&pool, user.id, 8).await;
        let recent = create_media(&pool, user.id, 1).await;
        let avatar = create_media(&pool, user.id, 8).await;
        let old_deleted = create_media(&pool, user.id, 40).await;
        let recently_deleted = create_media(&pool, user.id, 40).await;
        sqlx::query("UPDATE users SET avatar_id = $1 WHERE id = $2")
            .bind(avatar)
            .bind(user.id)
            .execute(&pool)
            .await
            .expect("failed to set avatar");
        archive_deleted_message(&pool, old_deleted, 31).await;
        archive_deleted_message(&pool, recently_deleted, 29).await;

        let dry_run = collect(&pool, true).await.expect("dry run failed");
        assert_eq!(dry_run.count, 2);
        assert_eq!(dry_run.bytes, 200);
        assert_eq!(dry_run.deleted_message_count, 1);
        assert_eq!(dry_run.trashed, 0);
        assert!(exists(&pool, "media", unreferenced).await);

        let collected = collect(&pool, false).await.expect("collection failed");
        assert_eq!(collected.trashed, 2);
        for id in [unreferenced, old_deleted] {
            assert!(!exists(&pool, "media", id).await);
            assert!(exists(&pool, "media_trash", id).await);
        }
        for id in [recent, avatar, recently_deleted] {
            assert!(exists(&pool, "media", id).await);
        }

        sqlx::query(
            "INSERT INTO media SELECT (jsonb_populate_record(NULL::media, media)).*
             FROM media_trash WHERE id = $1",
        )
        .bind(unreferenced)
        .execute(&pool)
        .await
        .expect("failed to restore trashed media");
        assert!(exists(&pool, "media", unreferenced).await);
    }

    #[sqlx::test(fixtures(
        path = "../../fixtures",
        scripts(
            "0-users",
            "1-spaces-and-channels",
            "2-members",
            "3-characters",
            "4-documents",
            "5-entries",
            "6-messages"
        )
    ))]
    async fn db_test_keeps_media_of_messages_assets_and_spaces(pool: PgPool) {
        let user = create_user(&pool).await;
        let message_media = create_media(&pool, user.id, 8).await;
        let asset_media = create_media(&pool, user.id, 8).await;
        let space_icon = create_media(&pool, user.id, 8).await;
        sqlx::query(
            "UPDATE messages SET media_id = $1 WHERE id = (SELECT id FROM messages LIMIT 1)",
        )
        .bind(message_media)
        .execute(&pool)
        .await
        .expect("failed to attach media to a message");
        sqlx::query(
            "INSERT INTO assets (space_id, media_id, name)
             SELECT id, $1, 'portrait' FROM spaces LIMIT 1",
        )
        .bind(asset_media)
        .execute(&pool)
        .await
        .expect("failed to create asset");
        sqlx::query("UPDATE spaces SET icon_id = $1 WHERE id = (SELECT id FROM spaces LIMIT 1)")
            .bind(space_icon)
            .execute(&pool)
            .await
            .expect("failed to set space icon");

        let collected = collect(&pool, false).await.expect("collection failed");
        assert_eq!(collected.trashed, 0);
        assert!(exists(&pool, "media", message_media).await);
        assert!(exists(&pool, "media", asset_media).await);
        assert!(exists(&pool, "media", space_icon).await);
    }

    /// Serves object deletes, failing for keys that contain `failing` with a
    /// redirect that has no location, which reqwest does not treat as an error.
    async fn fake_storage(failing: Uuid) -> Storage {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("failed to bind fake storage");
        let addr = listener.local_addr().expect("no local address");
        let failing = failing.to_string();
        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    break;
                };
                let mut buf = [0; 4096];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                let request = String::from_utf8_lossy(&buf[..n]);
                let status = if request.contains(&failing) {
                    "302 Found"
                } else {
                    "204 No Content"
                };
                let response =
                    format!("HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                let _ = socket.write_all(response.as_bytes()).await;
            }
        });
        Storage::new(crate::s3::StorageConfig {
            endpoint_url: Some(format!("http://{addr}")),
            public_endpoint_url: None,
            bucket_name: Some("media".to_string()),
            access_key_id: Some("key".to_string()),
            secret_access_key: Some("secret".to_string()),
        })
    }

    #[sqlx::test]
    async fn db_test_purge_skips_failed_objects(pool: PgPool) {
        let user = create_user(&pool).await;
        let failing = create_media(&pool, user.id, 8).await;
        let other = create_media(&pool, user.id, 8).await;
        collect(&pool, false).await.expect("collection failed");
        sqlx::query("UPDATE media_trash SET trashed_at = now() - interval '8 days' - make_interval(secs => CASE WHEN id = $1 THEN 1 ELSE 0 END)")
            .bind(failing)
            .execute(&pool)
            .await
            .expect("failed to age trash");

        let storage = fake_storage(failing).await;
        let purged = purge(&pool, &storage).await.expect("purge failed");
        assert_eq!(purged, 1);
        assert!(!exists(&pool, "media_trash", other).await);
        assert!(exists(&pool, "media_trash", failing).await);

        let purged = purge(&pool, &storage).await.expect("purge failed");
        assert_eq!(purged, 0, "a failed media waits for another trash period");
    }

    #[sqlx::test]
    async fn db_test_purge_waits_for_trash_period(pool: PgPool) {
        let user = create_user(&pool).await;
        let old = create_media(&pool, user.id, 8).await;
        let fresh = create_media(&pool, user.id, 8).await;
        collect(&pool, false).await.expect("collection failed");
        sqlx::query("UPDATE media_trash SET trashed_at = now() - interval '8 days' WHERE id = $1")
            .bind(old)
            .execute(&pool)
            .await
            .expect("failed to age trash");

        let purgeable = sqlx::query_file_scalar!("sql/media/gc_purgeable.sql", TRASH_DAYS, 10_i64)
            .fetch_all(&pool)
            .await
            .expect("failed to list purgeable media");
        assert_eq!(purgeable, vec![old]);

        sqlx::query_file!("sql/media/gc_purged.sql", &purgeable)
            .execute(&pool)
            .await
            .expect("failed to remove purged media");
        assert!(!exists(&pool, "media_trash", old).await);
        assert!(exists(&pool, "media_trash", fresh).await);
    }
}
