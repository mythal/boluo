use super::api::{
    ArchiveDocument, CreateDocument, DocumentEdit, EditDocument, ListDocuments, QueryDocument,
    RestoreDocument,
};
use super::computation;
use super::content_handlers;
use super::grid_map;
use super::models::{DocumentKind, DocumentListItem, DocumentMetadata};
use super::snapshots;
use crate::committed_changes::CommittedChanges;
use crate::csrf::{authenticate, authenticate_optional};
use crate::error::{AppError, Find, ModelError};
use crate::interface::{Response, missing, parse_body, parse_body_limited, parse_query, response};
use crate::space_runtime::SpaceMutationGuard;
use crate::spaces::{
    ResourceAccess, ensure_editable_with_access, resolve_resource_access_context,
    resolve_space_access, validate_access_channel,
};
use hyper::Request;
use hyper::body::Body;
use time::OffsetDateTime;
use uuid::Uuid;

async fn can_view_document(
    ctx: &crate::context::AppContext,
    document: &DocumentMetadata,
    user_id: Option<Uuid>,
) -> Result<bool, AppError> {
    let context = resolve_resource_access_context(
        ctx,
        document.space_id,
        document.access_channel_id,
        user_id,
    )
    .await?;
    Ok(document.can_view(user_id, context))
}

pub(crate) async fn resolve_viewable_document(
    ctx: &crate::context::AppContext,
    space_id: Uuid,
    document_id: Uuid,
    user_id: Option<Uuid>,
) -> Result<DocumentMetadata, AppError> {
    let document = ctx
        .space_store
        .resolve_document(space_id, document_id)
        .await?
        .or_not_found()?;
    if !can_view_document(ctx, &document, user_id).await? {
        return Err(AppError::NoPermission(
            "You don't have permission to view this document".to_string(),
        ));
    }
    Ok(document)
}

pub(super) async fn resolve_editable_document(
    ctx: &crate::context::AppContext,
    space_id: Uuid,
    document_id: Uuid,
    user_id: Uuid,
) -> Result<DocumentMetadata, AppError> {
    let document = ctx
        .space_store
        .resolve_document(space_id, document_id)
        .await?
        .or_not_found()?;
    let context =
        resolve_resource_access_context(ctx, space_id, document.access_channel_id, Some(user_id))
            .await?;
    if !document.can_edit(user_id, context) {
        return Err(AppError::NoPermission(
            "You don't have permission to edit this document".to_string(),
        ));
    }
    Ok(document)
}

async fn commit_document(
    ctx: &crate::context::AppContext,
    mutation: SpaceMutationGuard,
    transaction: sqlx::Transaction<'_, sqlx::Postgres>,
    document: DocumentMetadata,
) -> Result<DocumentMetadata, AppError> {
    let mutation = mutation.commit(transaction).await?;
    let mut changes = CommittedChanges::default();
    changes.document_updated(&document);
    changes.apply_with_mutation(ctx, &mutation).await;
    Ok(document)
}

async fn ensure_can_create_document(
    ctx: &crate::context::AppContext,
    space_id: Uuid,
    user_id: Uuid,
    access: ResourceAccess,
) -> Result<(), AppError> {
    let space_access = resolve_space_access(ctx, space_id, Some(user_id)).await?;
    if !space_access.is_member {
        return Err(AppError::NoPermission(
            "Only space members can create documents".to_string(),
        ));
    }
    ensure_editable_with_access(ctx, space_id, Some(user_id), user_id, access, "documents").await
}

pub(super) async fn create(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<DocumentMetadata, AppError> {
    let session = authenticate(ctx, &req).await?;
    let CreateDocument {
        space_id,
        kind,
        title,
        tags,
        keywords,
        access,
        initial_state,
    } = parse_body_limited(req, content_handlers::APPEND_BODY_LIMIT).await?;
    if kind == DocumentKind::Note && initial_state.is_some() {
        return Err(AppError::BadRequest(
            "Initial state is not supported for notes".to_string(),
        ));
    }
    // Validating a large map is costly, so refuse first.
    ensure_can_create_document(ctx, space_id, session.user_id, access).await?;
    let initial_compacted = match (kind, initial_state) {
        (DocumentKind::Note, _) => None,
        (DocumentKind::GridMap, Some(raw)) => Some(
            computation::run_blocking(DocumentKind::GridMap, move || {
                grid_map::validate_initial_state(&raw)
            })
            .await??,
        ),
        (DocumentKind::GridMap, None) => Some(grid_map::default_initial_compacted()),
    };
    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    // Membership or access may have changed meanwhile.
    ensure_can_create_document(ctx, space_id, session.user_id, access).await?;
    let mut transaction = ctx.db.begin().await?;
    let document = DocumentMetadata::create(
        &mut transaction,
        space_id,
        kind,
        title,
        tags,
        keywords,
        session.user_id,
        access,
    )
    .await?;
    if let Some(compacted) = initial_compacted {
        snapshots::insert_initial_snapshot(&mut transaction, document.id, &compacted).await?;
    }
    commit_document(ctx, mutation, transaction, document).await
}

/// Nothing is stored or announced when `change` returns an equal document.
async fn change_document(
    ctx: &crate::context::AppContext,
    mutation: SpaceMutationGuard,
    document: &DocumentMetadata,
    change: impl FnOnce(&DocumentMetadata) -> Result<DocumentMetadata, ModelError>,
) -> Result<DocumentMetadata, AppError> {
    let mut transaction = ctx.db.begin().await?;
    // The mutation guard does not cover the other server while a deploy rolls over.
    let current =
        DocumentMetadata::get_for_update(&mut transaction, document.space_id, document.id)
            .await?
            .or_not_found()?;
    let changed = change(&current)?;
    if changed == current {
        return Ok(current);
    }
    if changed.access_channel_id != current.access_channel_id {
        validate_access_channel(
            &mut transaction,
            current.space_id,
            changed.access_channel_id,
        )
        .await?;
    }
    let saved = changed.save(&mut transaction).await?;
    commit_document(ctx, mutation, transaction, saved).await
}

async fn edit(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<DocumentMetadata, AppError> {
    let session = authenticate(ctx, &req).await?;
    let EditDocument {
        space_id,
        document_id,
        edit,
    } = parse_body(req).await?;
    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    let document = resolve_editable_document(ctx, space_id, document_id, session.user_id).await?;
    if let DocumentEdit::SetAccess { access, .. } = &edit {
        ensure_editable_with_access(
            ctx,
            space_id,
            document.creator_id,
            session.user_id,
            *access,
            "documents",
        )
        .await?;
    }
    change_document(ctx, mutation, &document, |current| current.with_edit(edit)).await
}

async fn archive(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<DocumentMetadata, AppError> {
    let session = authenticate(ctx, &req).await?;
    let ArchiveDocument {
        space_id,
        document_id,
    } = parse_body(req).await?;
    let now = OffsetDateTime::now_utc();
    set_archived(ctx, space_id, document_id, session.user_id, Some(now)).await
}

async fn restore(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<DocumentMetadata, AppError> {
    let session = authenticate(ctx, &req).await?;
    let RestoreDocument {
        space_id,
        document_id,
    } = parse_body(req).await?;
    set_archived(ctx, space_id, document_id, session.user_id, None).await
}

async fn set_archived(
    ctx: &crate::context::AppContext,
    space_id: Uuid,
    document_id: Uuid,
    user_id: Uuid,
    archived_at: Option<OffsetDateTime>,
) -> Result<DocumentMetadata, AppError> {
    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    let document = resolve_editable_document(ctx, space_id, document_id, user_id).await?;
    change_document(ctx, mutation, &document, |current| {
        Ok(DocumentMetadata {
            archived_at: archived_at.map(|now| current.archived_at.unwrap_or(now)),
            ..current.clone()
        })
    })
    .await
}

async fn query(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<DocumentMetadata, AppError> {
    let session = authenticate_optional(ctx, &req).await?;
    let QueryDocument {
        space_id,
        document_id,
    } = parse_query(req.uri())?;
    resolve_viewable_document(
        ctx,
        space_id,
        document_id,
        session.map(|session| session.user_id),
    )
    .await
}

async fn by_space(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Vec<DocumentListItem>, AppError> {
    let session = authenticate_optional(ctx, &req).await?;
    let ListDocuments {
        space_id,
        include_archived,
    } = parse_query(req.uri())?;
    let user_id = session.map(|session| session.user_id);
    let access = resolve_space_access(ctx, space_id, user_id).await?;
    if !access.can_access {
        return Err(AppError::NoPermission(
            "You don't have permission to view this space".to_string(),
        ));
    }
    // This also loads the Space runtime, which the access checks below read from.
    let documents = ctx
        .space_store
        .list_documents(space_id, include_archived)
        .await?;
    let mut visible = Vec::with_capacity(documents.len());
    for document in documents {
        match can_view_document(ctx, &document, user_id).await {
            Ok(true) => visible.push(document),
            Ok(false) => {}
            // One such document must not hide all others. A server from before
            // documents existed does not detach them when it deletes a channel.
            Err(AppError::NotFound(resource)) => tracing::warn!(
                event = "document.access_unresolved",
                document_id = %document.id,
                resource,
                "Left a document out of the list"
            ),
            Err(error) => return Err(error),
        }
    }
    DocumentListItem::load(&ctx.db, visible)
        .await
        .map_err(Into::into)
}

pub async fn router(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
    path: &str,
) -> Result<Response, AppError> {
    use hyper::Method;

    match (path, req.method().clone()) {
        ("/query", Method::GET) => response(query(ctx, req).await).await,
        ("/by_space", Method::GET) => response(by_space(ctx, req).await).await,
        ("/create", Method::POST) => response(create(ctx, req).await).await,
        ("/edit", Method::PUT) => response(edit(ctx, req).await).await,
        ("/archive", Method::POST) => response(archive(ctx, req).await).await,
        ("/restore", Method::POST) => response(restore(ctx, req).await).await,
        ("/open", Method::GET) => response(content_handlers::open(ctx, req).await).await,
        ("/updates", Method::GET) => response(content_handlers::updates(ctx, req).await).await,
        ("/append", Method::POST) => response(content_handlers::append(ctx, req).await).await,
        ("/preview", Method::GET) => response(content_handlers::preview(ctx, req).await).await,
        ("/versions", Method::GET) => response(content_handlers::versions(ctx, req).await).await,
        ("/version", Method::GET) => response(content_handlers::version(ctx, req).await).await,
        ("/name_version", Method::POST) => {
            response(content_handlers::name_version(ctx, req).await).await
        }
        ("/restore_version", Method::POST) => {
            response(content_handlers::restore_version(ctx, req).await).await
        }
        ("/timeline", Method::GET) => response(content_handlers::timeline(ctx, req).await).await,
        ("/replay_snapshot", Method::GET) => {
            response(content_handlers::replay_snapshot(ctx, req).await).await
        }
        ("/replay_updates", Method::GET) => {
            response(content_handlers::replay_updates(ctx, req).await).await
        }
        _ => missing(),
    }
}

#[cfg(test)]
mod tests {
    use super::super::test_support::{create_document, create_space, create_user, request};
    use super::*;
    use crate::channels::{Channel, ChannelMember, ChannelType};
    use crate::context::AppContext;
    use crate::spaces::{AccessPolicy, SpaceMember};
    use serde_json::json;

    const POLICIES: [AccessPolicy; 5] = [
        AccessPolicy::Public,
        AccessPolicy::Collaborative,
        AccessPolicy::Personal,
        AccessPolicy::Secret,
        AccessPolicy::GameMaster,
    ];

    async fn edit_as(
        ctx: &AppContext,
        user_id: Uuid,
        document: &DocumentMetadata,
        edit_body: serde_json::Value,
    ) -> Result<DocumentMetadata, AppError> {
        let body = json!({
            "spaceId": document.space_id,
            "documentId": document.id,
            "edit": edit_body,
        });
        edit(ctx, request(ctx, user_id, "/edit".to_string(), body).await).await
    }

    fn set_title(title: &str, base: &str) -> serde_json::Value {
        json!({ "type": "SetTitle", "title": title, "base": base })
    }

    async fn visible_ids(
        ctx: &AppContext,
        user_id: Uuid,
        space_id: Uuid,
        include_archived: bool,
    ) -> Vec<Uuid> {
        let uri = format!("/by_space?spaceId={space_id}&includeArchived={include_archived}");
        by_space(ctx, request(ctx, user_id, uri, json!(null)).await)
            .await
            .expect("failed to list Documents")
            .into_iter()
            .map(|item| item.document.id)
            .collect()
    }

    /// Asserts which policies allow the user to view and to edit, through the endpoints.
    async fn assert_access(
        ctx: &AppContext,
        user_id: Uuid,
        documents: &[DocumentMetadata],
        viewable: &[AccessPolicy],
        editable: &[AccessPolicy],
    ) {
        let listed = visible_ids(ctx, user_id, documents[0].space_id, true).await;
        for document in documents {
            let policy = document.access_policy;
            let uri = format!(
                "/query?spaceId={}&documentId={}",
                document.space_id, document.id
            );
            let queried = query(ctx, request(ctx, user_id, uri, json!(null)).await).await;
            if viewable.contains(&policy) {
                queried.unwrap_or_else(|error| panic!("cannot view {policy:?}: {error}"));
            } else {
                assert!(
                    matches!(queried, Err(AppError::NoPermission(_))),
                    "{policy:?}"
                );
            }
            assert_eq!(
                listed.contains(&document.id),
                viewable.contains(&policy),
                "{policy:?} in the list"
            );

            let edited = edit_as(ctx, user_id, document, set_title("New", "Overtaken")).await;
            if editable.contains(&policy) {
                assert!(matches!(edited, Err(AppError::Conflict(_))), "{policy:?}");
            } else {
                assert!(
                    matches!(edited, Err(AppError::NoPermission(_))),
                    "{policy:?}"
                );
            }
        }
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_each_policy_applies_to_every_role(pool: sqlx::PgPool) {
        use AccessPolicy::*;

        let (space_id, creator) = create_space(&pool).await;
        let member = create_user(&pool, "member").await;
        let admin = create_user(&pool, "admin").await;
        let game_master = create_user(&pool, "gm").await;
        let outsider = create_user(&pool, "outsider").await;
        SpaceMember::add_user(&pool, &member, &space_id)
            .await
            .expect("failed to add member");
        SpaceMember::add_admin(&pool, &admin, &space_id)
            .await
            .expect("failed to add admin");
        SpaceMember::add_user(&pool, &game_master, &space_id)
            .await
            .expect("failed to add GM");
        SpaceMember::set_game_master(&pool, &game_master, &space_id, true)
            .await
            .expect("failed to set GM");
        let mut documents = Vec::new();
        for policy in POLICIES {
            documents.push(create_document(&pool, space_id, creator, policy, None).await);
        }

        let ctx = AppContext::new(pool.clone(), None);
        let open = [Public, Collaborative];
        let own = [Public, Collaborative, Personal, Secret];
        let mastered = [Public, Collaborative, Secret, GameMaster];
        assert_access(&ctx, creator, &documents, &own, &own).await;
        assert_access(&ctx, member, &documents, &open, &[Collaborative]).await;
        assert_access(&ctx, admin, &documents, &open, &open).await;
        assert_access(&ctx, game_master, &documents, &mastered, &mastered).await;
        assert_access(&ctx, outsider, &documents, &open, &[]).await;

        let mut connection = pool.acquire().await.expect("failed to acquire connection");
        SpaceMember::remove_user(&mut connection, creator, space_id)
            .await
            .expect("failed to remove creator");
        drop(connection);
        let ctx = AppContext::new(pool, None);
        assert_access(&ctx, creator, &documents, &open, &[]).await;
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_bound_channel_decides_membership_and_masters(pool: sqlx::PgPool) {
        use AccessPolicy::*;

        let (space_id, creator) = create_space(&pool).await;
        let master = create_user(&pool, "master").await;
        let absent = create_user(&pool, "absent").await;
        for user_id in [master, absent] {
            SpaceMember::add_user(&pool, &user_id, &space_id)
                .await
                .expect("failed to add member");
        }
        SpaceMember::set_game_master(&pool, &absent, &space_id, true)
            .await
            .expect("failed to set Space GM");
        let channel = Channel::create(
            &pool,
            &space_id,
            "Private",
            false,
            Some("d20"),
            ChannelType::InGame,
        )
        .await
        .expect("failed to create Channel");
        for (user_id, is_master) in [(creator, false), (master, true)] {
            ChannelMember::add_user(&pool, user_id, channel.id, "", is_master)
                .await
                .expect("failed to add Channel member");
        }
        let mut documents = Vec::new();
        for policy in POLICIES {
            documents
                .push(create_document(&pool, space_id, creator, policy, Some(channel.id)).await);
        }

        let ctx = AppContext::new(pool, None);
        let own = [Public, Collaborative, Personal, Secret];
        let mastered = [Public, Collaborative, Secret, GameMaster];
        assert_access(&ctx, creator, &documents, &own, &own).await;
        assert_access(&ctx, master, &documents, &mastered, &mastered).await;
        assert_access(&ctx, absent, &documents, &[], &[]).await;
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_edit_changes_only_the_given_fields(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let channel = Channel::create(
            &pool,
            &space_id,
            "Public",
            true,
            Some("d20"),
            ChannelType::InGame,
        )
        .await
        .expect("failed to create Channel");
        ChannelMember::add_user(&pool, creator, channel.id, "", false)
            .await
            .expect("failed to add Channel member");
        let original = create_document(
            &pool,
            space_id,
            creator,
            AccessPolicy::Secret,
            Some(channel.id),
        )
        .await;
        let ctx = AppContext::new(pool, None);

        let renamed = edit_as(&ctx, creator, &original, set_title("Renamed", "Title"))
            .await
            .expect("failed to rename");
        assert_ne!(renamed.version, original.version);
        assert_eq!(
            renamed,
            DocumentMetadata {
                title: "Renamed".into(),
                version: renamed.version,
                modified: renamed.modified,
                ..original.clone()
            }
        );
        assert!(matches!(
            edit_as(&ctx, creator, &original, set_title("Overtaken", "Title")).await,
            Err(AppError::Conflict(_))
        ));

        let relabeled = edit_as(
            &ctx,
            creator,
            &original,
            json!({ "type": "ChangeKeywords", "add": ["Dragon"], "remove": ["keyword"] }),
        )
        .await
        .expect("failed to change keywords after someone else renamed");
        assert_eq!(relabeled.title, "Renamed");
        assert_eq!(relabeled.tags, ["tag"]);
        assert_eq!(relabeled.keywords, ["dragon"]);

        let set_access = |policy: &str, base_channel: Option<Uuid>, base_policy: &str| {
            json!({
                "type": "SetAccess",
                "access": { "accessPolicy": policy, "accessChannelId": null },
                "base": { "accessPolicy": base_policy, "accessChannelId": base_channel },
            })
        };
        let unbound = edit_as(
            &ctx,
            creator,
            &original,
            set_access("PUBLIC", Some(channel.id), "SECRET"),
        )
        .await
        .expect("failed to edit access");
        assert_eq!(unbound.access_policy, AccessPolicy::Public);
        assert_eq!(unbound.access_channel_id, None);
        assert_eq!(unbound.keywords, ["dragon"]);
        assert!(matches!(
            edit_as(
                &ctx,
                creator,
                &original,
                set_access("GAME_MASTER", None, "PUBLIC"),
            )
            .await,
            Err(AppError::NoPermission(_))
        ));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_concurrent_label_changes_both_survive(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let member = create_user(&pool, "member").await;
        SpaceMember::add_user(&pool, &member, &space_id)
            .await
            .expect("failed to add member");
        let policy = AccessPolicy::Collaborative;
        let document = create_document(&pool, space_id, creator, policy, None).await;
        // Two contexts do not share a mutation guard, like two servers during a deploy.
        let ctx = AppContext::new(pool.clone(), None);
        let other_ctx = AppContext::new(pool.clone(), None);
        let add = |tag: &str| json!({ "type": "ChangeTags", "add": [tag], "remove": [] });
        let (a, b, c) = tokio::join!(
            edit_as(&ctx, creator, &document, add("a")),
            edit_as(&ctx, member, &document, add("b")),
            edit_as(&other_ctx, member, &document, add("c")),
        );
        for result in [a, b, c] {
            result.expect("a label change failed");
        }
        let mut tags: Vec<String> = sqlx::query_scalar("SELECT unnest(tags) FROM documents")
            .fetch_all(&pool)
            .await
            .expect("failed to read tags");
        tags.sort_unstable();
        assert_eq!(tags, ["a", "b", "c", "tag"]);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_edit_without_effect_is_not_announced(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let ctx = AppContext::new(pool, None);
        let access = json!({ "accessPolicy": "PUBLIC", "accessChannelId": null });
        let mut receiver = crate::events::get_mailbox_broadcast_rx(space_id);

        for edit in [
            set_title(" Title ", "Overtaken"),
            json!({ "type": "ChangeTags", "add": ["tag"], "remove": ["missing"] }),
            json!({ "type": "ChangeKeywords", "add": ["KEYWORD"], "remove": [] }),
            json!({ "type": "SetAccess", "access": access, "base": access }),
        ] {
            let unchanged = edit_as(&ctx, creator, &document, edit)
                .await
                .expect("an edit without effect failed");
            assert_eq!(unchanged, document);
        }
        let quiet = std::time::Duration::from_millis(200);
        assert!(
            tokio::time::timeout(quiet, receiver.recv()).await.is_err(),
            "an edit without effect was announced"
        );
        edit_as(&ctx, creator, &document, set_title("Renamed", "Title"))
            .await
            .expect("failed to rename");
        tokio::time::timeout(std::time::Duration::from_secs(5), receiver.recv())
            .await
            .expect("the edit was not announced")
            .expect("the sender was dropped");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_create_requires_membership_and_archive_blocks_editing(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let outsider = create_user(&pool, "outsider").await;
        let ctx = AppContext::new(pool, None);
        let body = |policy: &str| {
            json!({
                "spaceId": space_id,
                "kind": "NOTE",
                "title": "Rules",
                "access": { "accessPolicy": policy, "accessChannelId": null },
            })
        };
        let create_as = async |user_id: Uuid, policy: &str| {
            let request = request(&ctx, user_id, "/create".to_string(), body(policy)).await;
            create(&ctx, request).await
        };

        assert!(matches!(
            create_as(outsider, "PUBLIC").await,
            Err(AppError::NoPermission(_))
        ));
        assert!(matches!(
            create_as(creator, "GAME_MASTER").await,
            Err(AppError::NoPermission(_))
        ));
        let document = create_as(creator, "PUBLIC")
            .await
            .expect("failed to create Document");

        let body = json!({ "spaceId": space_id, "documentId": document.id });
        let new_request = || request(&ctx, creator, "/".to_string(), body.clone());
        let archived = archive(&ctx, new_request().await)
            .await
            .expect("failed to archive");
        assert!(archived.archived_at.is_some());
        assert_eq!(
            archive(&ctx, new_request().await)
                .await
                .expect("failed to archive again"),
            archived
        );
        assert!(matches!(
            edit_as(&ctx, creator, &document, set_title("Late", "Rules")).await,
            Err(AppError::Conflict(_))
        ));
        assert!(visible_ids(&ctx, creator, space_id, false).await.is_empty());
        assert_eq!(
            visible_ids(&ctx, creator, space_id, true).await,
            [document.id]
        );
        let restored = restore(&ctx, new_request().await)
            .await
            .expect("failed to restore");
        assert_eq!(restored.archived_at, None);
        assert_eq!(
            restore(&ctx, new_request().await)
                .await
                .expect("failed to restore again"),
            restored
        );
        edit_as(&ctx, creator, &document, set_title("Late", "Rules"))
            .await
            .expect("failed to edit after restoring");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_list_survives_a_document_of_a_deleted_channel(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let channel = Channel::create(
            &pool,
            &space_id,
            "Deleted",
            true,
            Some("d20"),
            ChannelType::InGame,
        )
        .await
        .expect("failed to create Channel");
        create_document(
            &pool,
            space_id,
            creator,
            AccessPolicy::Public,
            Some(channel.id),
        )
        .await;
        let other = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        sqlx::query("UPDATE channels SET deleted = TRUE WHERE id = $1")
            .bind(channel.id)
            .execute(&pool)
            .await
            .expect("failed to delete Channel");
        let ctx = AppContext::new(pool, None);
        assert_eq!(
            visible_ids(&ctx, creator, space_id, false).await,
            [other.id]
        );
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_list_is_ordered_by_content_changes(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let older = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let newer = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let ctx = AppContext::new(pool.clone(), None);
        assert_eq!(
            visible_ids(&ctx, creator, space_id, false).await,
            [newer.id, older.id]
        );

        sqlx::query(
            "UPDATE document_heads SET modified = now() + interval '1 minute' WHERE document_id = $1",
        )
        .bind(older.id)
        .execute(&pool)
        .await
        .expect("failed to update Document head");
        assert_eq!(
            visible_ids(&ctx, creator, space_id, false).await,
            [older.id, newer.id]
        );
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_database_refuses_legacy_grid_map_entries(pool: sqlx::PgPool) {
        let (space_id, _) = create_space(&pool).await;
        let scope_id: Uuid = sqlx::query_scalar("SELECT scope_id FROM spaces WHERE id = $1")
            .bind(space_id)
            .fetch_one(&pool)
            .await
            .expect("scope_id");
        let entry_id = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO entries (id, scope_id, display_name, pos_p, pos_q) VALUES ($1, $2, 'Legacy', 1, 1)",
        )
        .bind(entry_id)
        .bind(scope_id)
        .execute(&pool)
        .await
        .expect("insert entry");
        let refusal = sqlx::query(
            "INSERT INTO entry_components (entry_id, component_type, payload_type) VALUES ($1, 'experimental/grid-map', 'Json')",
        )
        .bind(entry_id)
        .execute(&pool)
        .await
        .expect_err("legacy maps are frozen");
        assert!(
            refusal
                .as_database_error()
                .is_some_and(|error| error.is_check_violation()),
            "unexpected error: {refusal}"
        );
    }

    async fn allow_legacy_grid_map_entries(pool: &sqlx::PgPool) {
        sqlx::raw_sql(
            "ALTER TABLE entry_components DROP CONSTRAINT entry_component_not_grid_map;
             ALTER TABLE entry_components_json DROP CONSTRAINT entry_component_json_not_grid_map;",
        )
        .execute(pool)
        .await
        .expect("drop constraints");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_legacy_grid_map_migration_handles_corrupt_dimensions(pool: sqlx::PgPool) {
        use super::super::grid_map::{GridKind, GridMapSummary};
        use super::super::models::{DocumentListItem, DocumentSummary};

        let (space_id, _) = create_space(&pool).await;
        let (scope_id, space_owner): (Uuid, Uuid) =
            sqlx::query_as("SELECT scope_id, owner_id FROM spaces WHERE id = $1")
                .bind(space_id)
                .fetch_one(&pool)
                .await
                .expect("space scope and owner");

        allow_legacy_grid_map_entries(&pool).await;

        let valid_v1_id = Uuid::now_v7();
        let corrupt_id = Uuid::now_v7();
        for (idx, (id, name, schema_version, data)) in [
            (
                valid_v1_id,
                "Old Dungeon",
                1i32,
                json!({
                    "schemaVersion": 1,
                    "grid": "hex",
                    "width": 12,
                    "height": 8,
                    "layers": [{
                        "id": "terrain",
                        "name": { "kind": "preset", "preset": "terrain" },
                        "kind": "normal",
                        "icon": "mountain",
                        "cells": [],
                    }],
                }),
            ),
            (
                corrupt_id,
                "Broken Map",
                2i32,
                json!({
                    "schemaVersion": 2,
                    "grid": "square",
                    "width": 99999999999i64,
                    "height": 99999999999i64,
                }),
            ),
        ]
        .into_iter()
        .enumerate()
        {
            sqlx::query(
                "INSERT INTO entries (id, scope_id, display_name, pos_p, pos_q)
                 VALUES ($1, $2, $3, $4, 1)",
            )
            .bind(id)
            .bind(scope_id)
            .bind(name)
            .bind((idx + 1) as i32)
            .execute(&pool)
            .await
            .expect("insert entry");
            sqlx::query(
                "INSERT INTO entry_components (entry_id, component_type, payload_type)
                 VALUES ($1, 'experimental/grid-map', 'Json')",
            )
            .bind(id)
            .execute(&pool)
            .await
            .expect("insert component");
            sqlx::query(
                "INSERT INTO entry_components_json (entry_id, component_type, schema_version, data)
                 VALUES ($1, 'experimental/grid-map', $2, $3)",
            )
            .bind(id)
            .bind(schema_version)
            .bind(data)
            .execute(&pool)
            .await
            .expect("insert component json");
        }

        sqlx::raw_sql(include_str!(
            "../../migrations/20261231000002_migrate_grid_maps.sql"
        ))
        .execute(&pool)
        .await
        .expect("migration must not fail on corrupt dimensions");

        let docs = DocumentMetadata::list_by_space(&pool, space_id)
            .await
            .expect("list docs");
        let items = DocumentListItem::load(&pool, docs)
            .await
            .expect("load list items");
        let valid_item = items
            .iter()
            .find(|item| item.document.id == valid_v1_id)
            .expect("valid migrated map");
        assert_eq!(valid_item.document.creator_id, Some(space_owner));
        assert_eq!(
            valid_item.summary,
            DocumentSummary::GridMap {
                map: Some(GridMapSummary {
                    grid: GridKind::Hex,
                    width: 12,
                    height: 8,
                }),
            }
        );

        let corrupt_item = items
            .iter()
            .find(|item| item.document.id == corrupt_id)
            .expect("corrupt migrated map");
        assert_eq!(corrupt_item.summary, DocumentSummary::GridMap { map: None });
    }
}
