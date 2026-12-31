use hyper::Request;
use hyper::body::Body;
use uuid::Uuid;

use super::api::{
    AppendToDocument, NameDocumentVersion, QueryDocument, QueryDocumentUpdates,
    QueryDocumentVersion,
};
use super::content::{
    self, AppendedUpdate, Continuation, DocumentPreview, DocumentSnapshot, DocumentVersion,
    NewUpdate, OpenedDocument,
};
use super::handlers::{resolve_editable_document, resolve_viewable_document};
use super::models::DocumentMetadata;
use super::snapshots;
use crate::context::AppContext;
use crate::csrf::{authenticate, authenticate_optional};
use crate::error::AppError;
use crate::events::Update;
use crate::interface::{
    DEFAULT_JSON_BODY_LIMIT_BYTES, parse_body, parse_body_limited, parse_query,
};
use crate::validators::DOCUMENT_VERSION_NAME;

const DOCUMENT: &str = "Document";

async fn resolve_writable_document(
    ctx: &AppContext,
    space_id: Uuid,
    document_id: Uuid,
    user_id: Uuid,
) -> Result<DocumentMetadata, AppError> {
    let document = resolve_editable_document(ctx, space_id, document_id, user_id).await?;
    if document.archived_at.is_some() {
        return Err(AppError::Conflict("Document is archived".to_string()));
    }
    Ok(document)
}

pub async fn open(ctx: &AppContext, req: Request<impl Body>) -> Result<OpenedDocument, AppError> {
    let session = authenticate_optional(ctx, &req).await?;
    let QueryDocument {
        space_id,
        document_id,
    } = parse_query(req.uri())?;
    let user_id = session.map(|session| session.user_id);
    resolve_viewable_document(ctx, space_id, document_id, user_id).await?;
    content::open(&ctx.db, document_id)
        .await?
        .ok_or(AppError::NotFound(DOCUMENT))
}

pub async fn updates(ctx: &AppContext, req: Request<impl Body>) -> Result<Continuation, AppError> {
    let session = authenticate_optional(ctx, &req).await?;
    let QueryDocumentUpdates {
        space_id,
        document_id,
        after_seq,
    } = parse_query(req.uri())?;
    let user_id = session.map(|session| session.user_id);
    resolve_viewable_document(ctx, space_id, document_id, user_id).await?;
    content::updates_after(&ctx.db, document_id, after_seq)
        .await?
        .ok_or(AppError::NotFound(DOCUMENT))
}

pub async fn append(ctx: &AppContext, req: Request<impl Body>) -> Result<AppendedUpdate, AppError> {
    let session = authenticate(ctx, &req).await?;
    // Limits the memory for bodies. A chunked one does not tell its size, so it
    // counts as large.
    static LARGE_APPEND: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(2);
    const BODY_LIMIT: usize = content::MAX_UPDATE_BYTES.div_ceil(3) * 4 + 4096;
    let large = req
        .body()
        .size_hint()
        .upper()
        .is_none_or(|n| n > DEFAULT_JSON_BODY_LIMIT_BYTES as u64);
    let _permit = if large {
        Some(
            LARGE_APPEND
                .try_acquire()
                .map_err(|_| AppError::Unavailable {
                    reason: "Too many large document uploads",
                })?,
        )
    } else {
        None
    };
    let AppendToDocument {
        space_id,
        document_id,
        submission_id,
        known_seq,
        format,
        payload,
    } = parse_body_limited(req, BODY_LIMIT).await?;
    let document = resolve_writable_document(ctx, space_id, document_id, session.user_id).await?;
    let appended = content::append(
        &ctx.db,
        document.kind,
        document_id,
        NewUpdate {
            submission_id,
            author_id: session.user_id,
            format,
            payload,
        },
    )
    .await?;
    if appended.is_new {
        // Before anything else can fail: the update is stored.
        Update::document_updated(space_id, document_id, appended.seq);
    }
    let mut connection = ctx.db.acquire().await?;
    let continuation =
        content::read_on(&mut connection, document_id, known_seq, appended.head_seq).await?;
    Ok(AppendedUpdate {
        seq: appended.seq,
        continuation,
    })
}

pub async fn preview(
    ctx: &AppContext,
    req: Request<impl Body>,
) -> Result<DocumentPreview, AppError> {
    let session = authenticate_optional(ctx, &req).await?;
    let QueryDocument {
        space_id,
        document_id,
    } = parse_query(req.uri())?;
    let user_id = session.map(|session| session.user_id);
    let document = resolve_viewable_document(ctx, space_id, document_id, user_id).await?;
    snapshots::get_fresh_preview(&ctx.db, document.kind, document_id)
        .await?
        .ok_or(AppError::NotFound(DOCUMENT))
}

pub async fn versions(
    ctx: &AppContext,
    req: Request<impl Body>,
) -> Result<Vec<DocumentVersion>, AppError> {
    let session = authenticate(ctx, &req).await?;
    let QueryDocument {
        space_id,
        document_id,
    } = parse_query(req.uri())?;
    resolve_editable_document(ctx, space_id, document_id, session.user_id).await?;
    content::list_versions(&ctx.db, document_id)
        .await
        .map(snapshots::visible_versions)
        .map_err(Into::into)
}

pub async fn version(
    ctx: &AppContext,
    req: Request<impl Body>,
) -> Result<DocumentSnapshot, AppError> {
    let session = authenticate(ctx, &req).await?;
    let QueryDocumentVersion {
        space_id,
        document_id,
        seq,
    } = parse_query(req.uri())?;
    resolve_editable_document(ctx, space_id, document_id, session.user_id).await?;
    content::get_snapshot(&ctx.db, document_id, seq)
        .await?
        .ok_or(AppError::NotFound("Document version"))
}

pub async fn name_version(
    ctx: &AppContext,
    req: Request<impl Body>,
) -> Result<DocumentVersion, AppError> {
    let session = authenticate(ctx, &req).await?;
    let NameDocumentVersion {
        space_id,
        document_id,
        name,
    } = parse_body(req).await?;
    let name = name.trim();
    DOCUMENT_VERSION_NAME.run(name)?;
    let document = resolve_writable_document(ctx, space_id, document_id, session.user_id).await?;
    snapshots::name_current_version(&ctx.db, document.kind, document_id, name, session.user_id)
        .await?
        .ok_or_else(|| AppError::BadRequest("The document has no content yet".to_string()))
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use base64::{Engine as _, engine::general_purpose::STANDARD};
    use serde_json::json;

    use super::super::test_support::{
        NoteEditor, compact_now, costly_insertions, create_document, create_space, create_user,
        request, store_update,
    };
    use super::*;
    use crate::spaces::{AccessPolicy, SpaceMember};

    struct Submission {
        id: Uuid,
        known_seq: i64,
        payload: Vec<u8>,
    }

    fn submission(known_seq: i64, payload: Vec<u8>) -> Submission {
        Submission {
            id: Uuid::new_v4(),
            known_seq,
            payload,
        }
    }

    async fn append_as(
        ctx: &AppContext,
        user_id: Uuid,
        document: &DocumentMetadata,
        submission: &Submission,
    ) -> Result<AppendedUpdate, AppError> {
        let body = json!({
            "spaceId": document.space_id,
            "documentId": document.id,
            "submissionId": submission.id,
            "knownSeq": submission.known_seq,
            "format": 1,
            "payload": STANDARD.encode(&submission.payload),
        });
        append(
            ctx,
            request(ctx, user_id, "/append".to_string(), body).await,
        )
        .await
    }

    fn uri(document: &DocumentMetadata, parameters: &str) -> String {
        format!(
            "/?spaceId={}&documentId={}{parameters}",
            document.space_id, document.id
        )
    }

    async fn updates_as(
        ctx: &AppContext,
        user_id: Uuid,
        document: &DocumentMetadata,
        after_seq: i64,
    ) -> Result<Continuation, AppError> {
        let uri = uri(document, &format!("&afterSeq={after_seq}"));
        updates(ctx, request(ctx, user_id, uri, json!(null)).await).await
    }

    async fn name_as(
        ctx: &AppContext,
        user_id: Uuid,
        document: &DocumentMetadata,
        name: &str,
    ) -> Result<DocumentVersion, AppError> {
        let body = json!({
            "spaceId": document.space_id,
            "documentId": document.id,
            "name": name,
        });
        name_version(ctx, request(ctx, user_id, "/".to_string(), body).await).await
    }

    fn seqs(continuation: &Continuation) -> Vec<i64> {
        match continuation {
            Continuation::Updates { updates, head_seq } => {
                assert_eq!(updates.last().map_or(*head_seq, |last| last.seq), *head_seq);
                updates.iter().map(|update| update.seq).collect()
            }
            Continuation::Reset => panic!("unexpected reset"),
        }
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_submissions_are_stored_once_and_read_on(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let ctx = AppContext::new(pool.clone(), None);
        let first = submission(0, vec![0, 0]);
        let second = submission(0, vec![0, 0]);

        let appended = append_as(&ctx, creator, &document, &first)
            .await
            .expect("first append failed");
        assert_eq!((appended.seq, seqs(&appended.continuation)), (1, vec![1]));
        let appended = append_as(&ctx, creator, &document, &second)
            .await
            .expect("second append failed");
        assert_eq!(
            (appended.seq, seqs(&appended.continuation)),
            (2, vec![1, 2])
        );
        let retried = append_as(&ctx, creator, &document, &first)
            .await
            .expect("retry failed");
        assert_eq!((retried.seq, seqs(&retried.continuation)), (1, vec![1, 2]));

        let Continuation::Updates { updates, .. } = updates_as(&ctx, creator, &document, 1)
            .await
            .expect("updates failed")
        else {
            panic!("unexpected reset");
        };
        assert_eq!(
            updates,
            [content::DocumentUpdate {
                seq: 2,
                submission_id: second.id,
                author_id: Some(creator),
                format: 1,
                payload: vec![0, 0],
            }]
        );
        for (after_seq, expected_reset) in [(2, false), (3, true), (-1, true), (i64::MAX, true)] {
            let continuation = updates_as(&ctx, creator, &document, after_seq)
                .await
                .expect("updates failed");
            assert_eq!(
                continuation == Continuation::Reset,
                expected_reset,
                "after {after_seq}"
            );
        }
        let pending: i32 =
            sqlx::query_scalar("SELECT pending_bytes FROM document_heads WHERE document_id = $1")
                .bind(document.id)
                .fetch_one(&pool)
                .await
                .expect("failed to read the head");
        assert_eq!(pending, 4);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_removed_updates_reset_the_client_but_keep_its_submission(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let ctx = AppContext::new(pool.clone(), None);
        for _ in 0..2 {
            store_update(&pool, &document, vec![0, 0]).await;
        }
        let sent = submission(1, vec![0, 0]);
        append_as(&ctx, creator, &document, &sent)
            .await
            .expect("append failed");
        name_as(&ctx, creator, &document, "Snapshot")
            .await
            .expect("snapshot failed");
        sqlx::query("DELETE FROM document_updates WHERE document_id = $1 AND seq <= 2")
            .bind(document.id)
            .execute(&pool)
            .await
            .expect("failed to delete updates");

        assert_eq!(
            updates_as(&ctx, creator, &document, 1)
                .await
                .expect("updates failed"),
            Continuation::Reset
        );
        let retried = append_as(&ctx, creator, &document, &sent)
            .await
            .expect("retry failed");
        assert_eq!(
            (retried.seq, retried.continuation),
            (3, Continuation::Reset)
        );
        let appended = append_as(&ctx, creator, &document, &submission(1, vec![0, 0]))
            .await
            .expect("append with an old knownSeq failed");
        assert_eq!(
            (appended.seq, appended.continuation),
            (4, Continuation::Reset)
        );
        let opened = open(
            &ctx,
            request(&ctx, creator, uri(&document, ""), json!(null)).await,
        )
        .await
        .expect("open failed");
        assert_eq!(opened.snapshot.map(|snapshot| snapshot.seq), Some(3));
        assert_eq!(opened.updates.len(), 1);
        assert_eq!(opened.head_seq, 4);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_concurrent_appends_get_contiguous_seqs(pool: sqlx::PgPool) {
        const COUNT: i64 = 24;
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let mut tasks = tokio::task::JoinSet::new();
        for i in 0..COUNT {
            let (pool, document) = (pool.clone(), document.clone());
            tasks.spawn(async move {
                if i % 6 == 5 {
                    snapshots::name_current_version(
                        &pool,
                        document.kind,
                        document.id,
                        "Meanwhile",
                        creator,
                    )
                    .await
                    .expect("snapshot failed");
                }
                store_update(&pool, &document, NoteEditor::new().push("字")).await
            });
        }
        let mut seqs = tasks.join_all().await;
        seqs.sort_unstable();
        assert_eq!(seqs, (1..=COUNT).collect::<Vec<_>>());

        let (head_seq, is_pending_right): (i64, bool) = sqlx::query_as(
            "SELECT head_seq, pending_bytes = (
                 SELECT COALESCE(sum(octet_length(payload)), 0)
                 FROM document_updates
                 WHERE document_id = head.document_id AND seq > head.snapshot_seq
             )
             FROM document_heads head
             WHERE document_id = $1",
        )
        .bind(document.id)
        .fetch_one(&pool)
        .await
        .expect("failed to read the head");
        assert_eq!(head_seq, COUNT);
        assert!(is_pending_right);

        snapshots::name_current_version(&pool, document.kind, document.id, "End", creator)
            .await
            .expect("snapshot failed");
        let preview = snapshots::get_fresh_preview(&pool, document.kind, document.id)
            .await
            .expect("preview failed")
            .expect("document is missing");
        assert_eq!(preview.text, "字".repeat(COUNT as usize));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_append_rechecks_access_after_preflight(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let writer = create_user(&pool, "writer").await;
        SpaceMember::add_user(&pool, &writer, &space_id)
            .await
            .expect("add writer");
        let doc =
            create_document(&pool, space_id, creator, AccessPolicy::Collaborative, None).await;
        let ctx = AppContext::new(pool.clone(), None);
        let checked = resolve_writable_document(&ctx, space_id, doc.id, writer)
            .await
            .expect("preflight");
        let append_checked = || {
            content::append(
                &pool,
                checked.kind,
                checked.id,
                NewUpdate {
                    author_id: writer,
                    submission_id: Uuid::new_v4(),
                    format: 1,
                    payload: vec![0, 0],
                },
            )
        };
        // The metadata transaction is still in progress when append tries to lock it.
        let mut tx = pool.begin().await.expect("begin");
        sqlx::query("UPDATE documents SET archived_at = now() WHERE id = $1")
            .bind(doc.id)
            .execute(&mut *tx)
            .await
            .expect("archive");
        let pending = append_checked();
        tokio::pin!(pending);
        assert!(
            tokio::time::timeout(Duration::from_millis(100), &mut pending)
                .await
                .is_err()
        );
        tx.commit().await.expect("commit archive");
        assert!(matches!(pending.await, Err(AppError::Conflict(_))));
        sqlx::query(
            "UPDATE documents SET archived_at = NULL, access_policy = 'Personal' WHERE id = $1",
        )
        .bind(doc.id)
        .execute(&pool)
        .await
        .expect("change policy");
        assert!(matches!(
            append_checked().await,
            Err(AppError::NoPermission(_))
        ));
        sqlx::query(
            "UPDATE documents SET access_policy = 'Collaborative', sealed_at = now() WHERE id = $1",
        )
        .bind(doc.id)
        .execute(&pool)
        .await
        .expect("seal");
        assert!(matches!(append_checked().await, Err(AppError::NotFound(_))));
        sqlx::query("UPDATE documents SET sealed_at = NULL WHERE id = $1")
            .bind(doc.id)
            .execute(&pool)
            .await
            .expect("reset fixture");
        sqlx::query("DELETE FROM space_members WHERE space_id = $1 AND user_id = $2")
            .bind(space_id)
            .bind(writer)
            .execute(&pool)
            .await
            .expect("remove writer");
        assert!(matches!(
            append_checked().await,
            Err(AppError::NoPermission(_))
        ));
        assert_eq!(
            content::open(&pool, doc.id)
                .await
                .expect("open")
                .expect("doc")
                .head_seq,
            0
        );
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_append_rechecks_channel_master(pool: sqlx::PgPool) {
        use crate::channels::{Channel, ChannelMember, ChannelType};
        let (space_id, creator) = create_space(&pool).await;
        let channel = Channel::create(
            &pool,
            &space_id,
            "Private",
            false,
            Some("d20"),
            ChannelType::InGame,
        )
        .await
        .expect("create channel");
        ChannelMember::add_user(&pool, creator, channel.id, "", true)
            .await
            .expect("add channel GM");
        SpaceMember::set_game_master(&pool, &creator, &space_id, true)
            .await
            .expect("make space GM");
        let doc = create_document(
            &pool,
            space_id,
            creator,
            AccessPolicy::GameMaster,
            Some(channel.id),
        )
        .await;
        let ctx = AppContext::new(pool.clone(), None);
        let checked = resolve_writable_document(&ctx, space_id, doc.id, creator)
            .await
            .expect("preflight");
        store_update(&pool, &checked, vec![0, 0]).await;
        ChannelMember::set_master(&pool, &creator, &channel.id, false)
            .await
            .expect("remove channel GM");
        let result = content::append(
            &pool,
            checked.kind,
            checked.id,
            NewUpdate {
                author_id: creator,
                submission_id: Uuid::new_v4(),
                format: 1,
                payload: vec![0, 0],
            },
        )
        .await;
        assert!(matches!(result, Err(AppError::NoPermission(_))));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_large_restore_is_atomic_and_idempotent(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let doc = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let ctx = AppContext::new(pool.clone(), None);
        let editor = NoteEditor::new();
        let old = "旧".repeat(160_000);
        let initial = submission(0, editor.push(&old));
        append_as(&ctx, creator, &doc, &initial)
            .await
            .expect("large request");
        let rejected = submission(1, NoteEditor::new().push(&"多".repeat(30_000)));
        assert!(matches!(
            append_as(&ctx, creator, &doc, &rejected).await,
            Err(AppError::PayloadTooLarge)
        ));
        let text = compact_now(&pool, &doc).await.text;
        assert!(text == old);
        let new = "新".repeat(30_000);
        let restore = submission(1, editor.replace(&new));
        for _ in 0..2 {
            let accepted = append_as(&ctx, creator, &doc, &restore)
                .await
                .expect("restore");
            assert_eq!(accepted.seq, 2);
            assert_eq!(seqs(&accepted.continuation), [2]);
        }
        let opened = content::open(&pool, doc.id)
            .await
            .expect("open")
            .expect("exists");
        assert_eq!(opened.head_seq, 2);
        assert_eq!(opened.snapshot.expect("snapshot").seq, 2);
        assert!(opened.updates.is_empty());
        let text = compact_now(&pool, &doc).await.text;
        assert!(text == new);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_large_history_resets_to_latest_snapshot(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let doc = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let editor = NoteEditor::new();
        store_update(&pool, &doc, editor.push(&"a".repeat(400_000))).await;
        store_update(&pool, &doc, editor.replace(&"b".repeat(400_000))).await;
        let latest = "c".repeat(400_000);
        store_update(&pool, &doc, editor.replace(&latest)).await;
        assert_eq!(
            content::updates_after(&pool, doc.id, 0)
                .await
                .expect("updates"),
            Some(Continuation::Reset)
        );
        assert!(compact_now(&pool, &doc).await.text == latest);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_full_document_accepts_deletion_but_not_small_insertions(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let doc = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let editor = NoteEditor::new();
        let state = editor.push(&"a".repeat(content::MAX_DOCUMENT_BYTES - 24));
        sqlx::query("INSERT INTO document_snapshots (document_id, seq, format, state) VALUES ($1, 1, 1, $2)")
            .bind(doc.id).bind(&state).execute(&pool).await.expect("seed");
        sqlx::query("UPDATE document_heads SET snapshot_bytes = $2, head_seq = 1, snapshot_seq = 1 WHERE document_id = $1")
            .bind(doc.id).bind(state.len() as i32).execute(&pool).await.expect("set head");
        let ctx = AppContext::new(pool.clone(), None);
        let insert = submission(1, NoteEditor::new().push("x"));
        assert!(matches!(
            append_as(&ctx, creator, &doc, &insert).await,
            Err(AppError::PayloadTooLarge)
        ));
        // Removing one character in the middle splits a string block. Its
        // metadata can grow even though the visible content shrank.
        let small = submission(1, editor.delete_one());
        append_as(&ctx, creator, &doc, &small)
            .await
            .expect("small deletion");
        let deletion = submission(2, editor.clear());
        let result = append_as(&ctx, creator, &doc, &deletion)
            .await
            .expect("delete");
        assert_eq!(result.seq, 3);
        let opened = content::open(&pool, doc.id)
            .await
            .expect("open")
            .expect("exists");
        assert!(opened.snapshot.expect("snapshot").state.len() < 100);
        // Full snapshots of the same hour do not pile up until the cleanup.
        let kept: Vec<i64> =
            sqlx::query_scalar("SELECT seq FROM document_snapshots WHERE document_id = $1")
                .bind(doc.id)
                .fetch_all(&pool)
                .await
                .expect("snapshots");
        assert_eq!(kept, [3]);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_large_concurrent_updates_keep_both_writers(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let doc = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let a = NoteEditor::new().push(&"a".repeat(100_000));
        let b = NoteEditor::new().push(&"b".repeat(100_000));
        let (first, second) =
            tokio::join!(store_update(&pool, &doc, a), store_update(&pool, &doc, b));
        assert_ne!(first, second);
        let text = compact_now(&pool, &doc).await.text;
        assert_eq!(text.matches('a').count(), 100_000);
        assert_eq!(text.matches('b').count(), 100_000);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_large_update_is_stored_while_others_keep_typing(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let doc = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        // Makes each attempt take much longer than storing a small update.
        store_update(&pool, &doc, costly_insertions(0, 500)).await;
        let ctx = AppContext::new(pool.clone(), None);
        let paste = submission(1, NoteEditor::new().push(&"p".repeat(10_000)));
        let paste = append_as(&ctx, creator, &doc, &paste);
        let typing = async {
            for _ in 0..200 {
                store_update(&pool, &doc, vec![0, 0]).await;
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
        };
        tokio::pin!(paste, typing);
        let stored = tokio::select! {
            stored = &mut paste => stored,
            () = &mut typing => paste.await,
        }
        .expect("large update");
        assert!(stored.seq > 2, "nothing was typed in the meantime");
        assert!(
            compact_now(&pool, &doc)
                .await
                .text
                .contains(&"p".repeat(10_000))
        );
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_invalid_or_recursive_update_is_rejected_before_storage(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let ctx = AppContext::new(pool.clone(), None);
        let mut nested = vec![1, 1, 1, 0, 8, 1, 7];
        nested.extend(b"content");
        nested.push(1);
        nested.extend([117, 1].repeat(100));
        nested.extend([126, 0]);
        for payload in [vec![1, 2, 3], nested] {
            assert!(matches!(
                append_as(&ctx, creator, &document, &submission(0, payload)).await,
                Err(AppError::BadRequest(_))
            ));
        }
        let head_seq: i64 =
            sqlx::query_scalar("SELECT head_seq FROM document_heads WHERE document_id = $1")
                .bind(document.id)
                .fetch_one(&pool)
                .await
                .expect("failed to read head");
        assert_eq!(head_seq, 0);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_client_too_far_behind_is_reset(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        sqlx::query(
            "WITH inserted AS (
                 INSERT INTO document_updates (document_id, seq, submission_id, format, payload)
                 SELECT $1, seq, gen_random_uuid(), 1, '\\x0000' FROM generate_series(1, 1001) seq
             )
             UPDATE document_heads SET head_seq = 1001, pending_bytes = 2002
             WHERE document_id = $1",
        )
        .bind(document.id)
        .execute(&pool)
        .await
        .expect("failed to insert updates");
        let ctx = AppContext::new(pool, None);

        for (after_seq, is_reset) in [(0, true), (1, false)] {
            let continuation = updates_as(&ctx, creator, &document, after_seq)
                .await
                .expect("updates failed");
            assert_eq!(continuation == Continuation::Reset, is_reset);
        }
        let opened = open(
            &ctx,
            request(&ctx, creator, uri(&document, ""), json!(null)).await,
        )
        .await
        .expect("open failed");
        assert_eq!(opened.updates.len(), 1001);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_content_follows_the_permissions(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let reader = create_user(&pool, "reader").await;
        SpaceMember::add_user(&pool, &reader, &space_id)
            .await
            .expect("failed to add reader");
        let public = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let secret = create_document(&pool, space_id, creator, AccessPolicy::Secret, None).await;
        let ctx = AppContext::new(pool.clone(), None);
        for document in [&public, &secret] {
            append_as(
                &ctx,
                creator,
                document,
                &submission(0, NoteEditor::new().push("字")),
            )
            .await
            .expect("the creator cannot append");
            name_as(&ctx, creator, document, "First")
                .await
                .expect("the creator cannot name a version");
        }

        // An endpoint gives a `Result`, of which only the kind of error matters here.
        macro_rules! check {
            ($endpoint: ident, $user_id: expr, $document: expr, $parameters: expr) => {{
                let uri = uri($document, $parameters);
                match $endpoint(&ctx, request(&ctx, $user_id, uri, json!(null)).await).await {
                    Ok(_) => true,
                    Err(AppError::NoPermission(_)) => false,
                    Err(error) => panic!("unexpected error {error}"),
                }
            }};
        }
        for (user_id, document, can_view, can_edit) in [
            (creator, &secret, true, true),
            (reader, &public, true, false),
            (reader, &secret, false, false),
        ] {
            assert_eq!(check!(open, user_id, document, ""), can_view);
            assert_eq!(check!(updates, user_id, document, "&afterSeq=0"), can_view);
            assert_eq!(check!(preview, user_id, document, ""), can_view);
            assert_eq!(check!(versions, user_id, document, ""), can_edit);
            assert_eq!(check!(version, user_id, document, "&seq=1"), can_edit);
            let appended = append_as(&ctx, user_id, document, &submission(0, vec![0, 0])).await;
            let named = name_as(&ctx, user_id, document, "Second").await;
            if can_edit {
                appended.expect("an editor cannot append");
                named.expect("an editor cannot name a version");
            } else {
                assert!(matches!(appended, Err(AppError::NoPermission(_))));
                assert!(matches!(named, Err(AppError::NoPermission(_))));
            }
        }
        let guest = Request::builder()
            .uri(uri(&public, ""))
            .body(http_body_util::Empty::<bytes::Bytes>::new())
            .expect("failed to build request");
        open(&ctx, guest)
            .await
            .expect("a guest cannot open a public document of a public Space");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_archived_document_can_only_be_read(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        store_update(&pool, &document, NoteEditor::new().push("字")).await;
        sqlx::query("UPDATE documents SET archived_at = now() WHERE id = $1")
            .bind(document.id)
            .execute(&pool)
            .await
            .expect("failed to archive");
        let ctx = AppContext::new(pool, None);

        assert!(matches!(
            append_as(&ctx, creator, &document, &submission(0, vec![0, 0])).await,
            Err(AppError::Conflict(_))
        ));
        assert!(matches!(
            name_as(&ctx, creator, &document, "Name").await,
            Err(AppError::Conflict(_))
        ));
        assert_eq!(
            seqs(
                &updates_as(&ctx, creator, &document, 0)
                    .await
                    .expect("updates failed")
            ),
            [1]
        );
        versions(
            &ctx,
            request(&ctx, creator, uri(&document, ""), json!(null)).await,
        )
        .await
        .expect("versions failed");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_naming_versions(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let ctx = AppContext::new(pool.clone(), None);
        assert!(matches!(
            name_as(&ctx, creator, &document, "Empty").await,
            Err(AppError::BadRequest(_))
        ));

        let editor = NoteEditor::new();
        store_update(&pool, &document, editor.push("一")).await;
        let first = name_as(&ctx, creator, &document, " First ")
            .await
            .expect("naming failed");
        assert_eq!((first.seq, first.name.as_deref()), (1, Some("First")));
        assert_eq!(first.named_by, Some(creator));
        let renamed = name_as(&ctx, creator, &document, "Renamed")
            .await
            .expect("renaming failed");
        let outsider = create_user(&pool, "outsider").await;
        assert!(matches!(
            snapshots::name_current_version(&pool, document.kind, document.id, "Blocked", outsider)
                .await,
            Err(AppError::NoPermission(_))
        ));
        let other = create_user(&pool, "other").await;
        SpaceMember::add_user(&pool, &other, &space_id)
            .await
            .expect("failed to add editor");
        SpaceMember::set_game_master(&pool, &other, &space_id, true)
            .await
            .expect("failed to set GM");
        let taken =
            snapshots::name_current_version(&pool, document.kind, document.id, "Taken", other)
                .await;
        assert!(matches!(taken, Err(AppError::Conflict(_))));
        store_update(&pool, &document, editor.push("二")).await;
        let second = name_as(&ctx, creator, &document, "Second")
            .await
            .expect("naming the second version failed");
        for invalid in [" ".to_string(), "字".repeat(101)] {
            assert!(matches!(
                name_as(&ctx, creator, &document, &invalid).await,
                Err(AppError::Validation(_))
            ));
        }

        let listed = versions(
            &ctx,
            request(&ctx, creator, uri(&document, ""), json!(null)).await,
        )
        .await
        .expect("versions failed");
        assert_eq!(listed, [second, renamed]);
        let missing = version(
            &ctx,
            request(&ctx, creator, uri(&document, "&seq=3"), json!(null)).await,
        )
        .await;
        assert!(matches!(missing, Err(AppError::NotFound(_))));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_only_a_new_update_is_broadcast(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let ctx = AppContext::new(pool, None);
        let mut receiver = crate::events::get_mailbox_broadcast_rx(space_id);
        let sent = submission(0, vec![0, 0]);
        // The retry and the rejected one must not show up between the two others.
        for submission in [
            &sent,
            &sent,
            &submission(0, Vec::new()),
            &submission(0, vec![0, 0]),
        ] {
            append_as(&ctx, creator, &document, submission).await.ok();
        }
        for seq in [1, 2] {
            let encoded = tokio::time::timeout(Duration::from_secs(5), receiver.recv())
                .await
                .expect("the update timed out")
                .expect("the sender was dropped");
            let update: serde_json::Value =
                serde_json::from_str(encoded.as_str()).expect("the update is invalid JSON");
            assert_eq!(
                update["body"],
                json!({ "type": "DOCUMENT_UPDATED", "documentId": document.id, "seq": seq })
            );
        }
        let more = tokio::time::timeout(Duration::from_millis(200), receiver.recv()).await;
        assert!(more.is_err(), "an unexpected update was broadcast");
    }
}
