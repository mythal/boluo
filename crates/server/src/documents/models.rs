use std::cmp::Reverse;
use std::collections::HashMap;

use compact_str::CompactString;
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use unicode_normalization::UnicodeNormalization;
use uuid::Uuid;

use super::access::{LockedAccess, lock_access};
use super::api::DocumentEdit;
use super::grid_map::GridMapSummary;
use crate::error::{ModelError, ValidationFailed};
use crate::spaces::{AccessPolicy, ResourceAccess, ResourceAccessContext, validate_access_channel};
use crate::validators::{DOCUMENT_TITLE, normalize_tag, normalize_tags};

const KEYWORD_MAX_LEN: usize = 60;
const KEYWORD_MAX_COUNT: usize = 64;

fn normalize_title(title: String) -> Result<String, ValidationFailed> {
    let title = title.trim().to_string();
    DOCUMENT_TITLE.run(&title)?;
    Ok(title)
}

fn normalize_keyword(keyword: &str) -> String {
    keyword.trim().to_lowercase().nfc().collect()
}

fn normalize_keywords(keywords: Vec<String>) -> Result<Vec<String>, ValidationFailed> {
    let mut normalized = Vec::new();
    for keyword in keywords {
        let keyword = normalize_keyword(&keyword);
        if keyword.is_empty() || normalized.contains(&keyword) {
            continue;
        }
        if keyword.chars().count() > KEYWORD_MAX_LEN {
            return Err(ValidationFailed("Keyword is too long (max 60)."));
        }
        normalized.push(keyword);
    }
    if normalized.len() > KEYWORD_MAX_COUNT {
        return Err(ValidationFailed("Too many keywords (max 64)."));
    }
    Ok(normalized)
}

/// The labels after a change, not normalized yet.
fn change_labels(
    current: &[CompactString],
    add: Vec<String>,
    remove: &[String],
    normalize: fn(&str) -> String,
) -> Vec<String> {
    let removed: Vec<String> = remove.iter().map(|label| normalize(label)).collect();
    current
        .iter()
        .filter(|label| !removed.iter().any(|removed| removed == label.as_str()))
        .map(ToString::to_string)
        .chain(add)
        .collect()
}

fn into_labels(labels: Vec<String>) -> Vec<CompactString> {
    labels.into_iter().map(CompactString::from).collect()
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, specta::Type, sqlx::Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
#[sqlx(type_name = "document_kind", rename_all = "PascalCase")]
pub enum DocumentKind {
    Note,
    GridMap,
}

impl DocumentKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Note => "Note",
            Self::GridMap => "GridMap",
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentMetadata {
    pub id: Uuid,
    pub space_id: Uuid,
    pub kind: DocumentKind,
    #[specta(type = String)]
    pub title: CompactString,
    #[specta(type = Vec<String>)]
    pub tags: Vec<CompactString>,
    #[specta(type = Vec<String>)]
    pub keywords: Vec<CompactString>,
    pub creator_id: Option<Uuid>,
    pub access_policy: AccessPolicy,
    pub access_channel_id: Option<Uuid>,
    pub version: Uuid,
    #[specta(type = Option<String>)]
    #[serde(with = "time::serde::rfc3339::option")]
    pub archived_at: Option<OffsetDateTime>,
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub created: OffsetDateTime,
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub modified: OffsetDateTime,
}

#[derive(Debug, Serialize, Clone, PartialEq, Eq, specta::Type)]
#[serde(tag = "kind", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DocumentSummary {
    #[serde(rename_all = "camelCase")]
    Note { cover_media_id: Option<Uuid> },
    #[serde(rename_all = "camelCase")]
    GridMap { map: Option<GridMapSummary> },
}

#[derive(Debug, Serialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentListItem {
    #[serde(flatten)]
    pub document: DocumentMetadata,
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub content_modified: OffsetDateTime,
    pub summary: DocumentSummary,
}

impl DocumentMetadata {
    #[allow(clippy::too_many_arguments)]
    pub async fn create(
        db: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        space_id: Uuid,
        kind: DocumentKind,
        title: String,
        tags: Vec<String>,
        keywords: Vec<String>,
        creator_id: Uuid,
        access: ResourceAccess,
    ) -> Result<DocumentMetadata, ModelError> {
        let title = normalize_title(title)?;
        let tags = normalize_tags(tags)?;
        let keywords = normalize_keywords(keywords)?;
        validate_access_channel(db, space_id, access.access_channel_id).await?;
        let document_id = Uuid::now_v7();
        sqlx::query_file!(
            "sql/documents/create.sql",
            document_id,
            space_id,
            kind.as_str(),
            title,
            &tags,
            &keywords,
            creator_id,
            access.access_policy.as_str(),
            access.access_channel_id,
        )
        .execute(&mut **db)
        .await?;
        Self::get_by_id(&mut **db, space_id, document_id)
            .await?
            .ok_or(ModelError::NotFound("Document"))
    }

    pub async fn get_by_id<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        space_id: Uuid,
        document_id: Uuid,
    ) -> Result<Option<DocumentMetadata>, sqlx::Error> {
        sqlx::query_file_as!(
            DocumentMetadata,
            "sql/documents/get.sql",
            space_id,
            document_id
        )
        .fetch_optional(db)
        .await
    }

    /// Includes archived documents.
    pub async fn list_by_space<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        space_id: Uuid,
    ) -> Result<Vec<DocumentMetadata>, sqlx::Error> {
        sqlx::query_file_as!(
            DocumentMetadata,
            "sql/documents/list_by_space.sql",
            space_id
        )
        .fetch_all(db)
        .await
    }

    pub async fn get_for_update(
        db: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        space_id: Uuid,
        document_id: Uuid,
    ) -> Result<Option<DocumentMetadata>, sqlx::Error> {
        sqlx::query_file_as!(
            DocumentMetadata,
            "sql/documents/get_for_update.sql",
            space_id,
            document_id
        )
        .fetch_optional(&mut **db)
        .await
    }

    /// Stores the fields which can change, as a new version. A new access Channel
    /// has to be validated before.
    pub async fn save(
        &self,
        db: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    ) -> Result<DocumentMetadata, ModelError> {
        sqlx::query_file!(
            "sql/documents/update.sql",
            self.id,
            self.title.as_str(),
            &self.tags as &[CompactString],
            &self.keywords as &[CompactString],
            self.access_policy.as_str(),
            self.access_channel_id,
            self.archived_at,
        )
        .execute(&mut **db)
        .await?;
        Self::get_by_id(&mut **db, self.space_id, self.id)
            .await?
            .ok_or(ModelError::NotFound("Document"))
    }

    /// The result equals `self` when there is nothing to change.
    pub fn with_edit(&self, edit: DocumentEdit) -> Result<DocumentMetadata, ModelError> {
        if self.archived_at.is_some() {
            return Err(ModelError::Conflict("Document is archived".to_string()));
        }
        let mut edited = self.clone();
        match edit {
            DocumentEdit::SetTitle { title, base } => {
                edited.title = normalize_title(title)?.into();
                if edited.title != self.title && self.title != base.trim() {
                    return Err(ModelError::Conflict(
                        "Document title was changed by someone else".to_string(),
                    ));
                }
            }
            DocumentEdit::ChangeTags { add, remove } => {
                let tags = change_labels(&self.tags, add, &remove, normalize_tag);
                edited.tags = into_labels(normalize_tags(tags)?);
            }
            DocumentEdit::ChangeKeywords { add, remove } => {
                let keywords = change_labels(&self.keywords, add, &remove, normalize_keyword);
                edited.keywords = into_labels(normalize_keywords(keywords)?);
            }
            DocumentEdit::SetAccess { access, base } => {
                let current = ResourceAccess {
                    access_policy: self.access_policy,
                    access_channel_id: self.access_channel_id,
                };
                if access != current && base != current {
                    return Err(ModelError::Conflict(
                        "Document access was changed by someone else".to_string(),
                    ));
                }
                edited.access_policy = access.access_policy;
                edited.access_channel_id = access.access_channel_id;
            }
        }
        Ok(edited)
    }

    pub fn can_view(&self, user_id: Option<Uuid>, context: ResourceAccessContext) -> bool {
        self.access_policy
            .can_view(self.creator_id, user_id, context)
    }

    pub fn can_edit(&self, user_id: Uuid, context: ResourceAccessContext) -> bool {
        self.access_policy
            .can_edit(self.creator_id, user_id, context)
    }

    /// Moves the documents out of a Channel which is about to be deleted, or seals
    /// them. Returns the ids of the sealed ones and the others as they are now.
    ///
    /// The caller has locked the Channel.
    pub async fn detach_from_channel(
        db: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        space_id: Uuid,
        channel_id: Uuid,
        channel_is_public: bool,
    ) -> Result<(Vec<Uuid>, Vec<DocumentMetadata>), sqlx::Error> {
        let documents = sqlx::query_file_as!(
            DocumentMetadata,
            "sql/documents/lock_by_channel.sql",
            space_id,
            channel_id,
        )
        .fetch_all(&mut **db)
        .await?;
        let creators = documents
            .iter()
            .filter_map(|document| Some((document.id, document.creator_id?)));
        let creator_access = lock_access(db, creators).await?;

        let mut sealed_ids = Vec::new();
        let mut detached_ids = Vec::new();
        let mut detached_policies = Vec::new();
        for document in &documents {
            let policy = policy_without_channel(
                document.access_policy,
                channel_is_public,
                creator_access.get(&document.id),
            );
            match policy {
                Some(policy) => {
                    detached_ids.push(document.id);
                    detached_policies.push(policy.as_str().to_string());
                }
                None => sealed_ids.push(document.id),
            }
        }
        let detached = sqlx::query_file_as!(
            DocumentMetadata,
            "sql/documents/detach_from_channel.sql",
            &detached_ids,
            &detached_policies,
        )
        .fetch_all(&mut **db)
        .await?;
        sqlx::query_file!("sql/documents/seal.sql", &sealed_ids)
            .execute(&mut **db)
            .await?;
        Ok((sealed_ids, detached))
    }
}

/// The policy for the whole Space once the Channel is gone, or `None` when the
/// document has to be sealed: nobody may gain access by the deletion.
fn policy_without_channel(
    policy: AccessPolicy,
    channel_is_public: bool,
    creator: Option<&LockedAccess>,
) -> Option<AccessPolicy> {
    match policy {
        // Follows the membership of its creator, even if they rejoin later.
        AccessPolicy::Personal => Some(AccessPolicy::Personal),
        AccessPolicy::Public | AccessPolicy::Collaborative if channel_is_public => Some(policy),
        AccessPolicy::Public
        | AccessPolicy::Collaborative
        | AccessPolicy::Secret
        | AccessPolicy::GameMaster => {
            let creator = creator?;
            // The owner of a Space can manage it without being a member.
            let can_keep = creator.is_space_member
                && policy.can_view(creator.creator_id, creator.creator_id, creator.context);
            can_keep.then_some(AccessPolicy::Personal)
        }
    }
}

impl DocumentListItem {
    /// The most recently modified content comes first.
    pub async fn load<'c>(
        db: impl sqlx::Acquire<'c, Database = sqlx::Postgres>,
        documents: Vec<DocumentMetadata>,
    ) -> Result<Vec<DocumentListItem>, sqlx::Error> {
        if documents.is_empty() {
            return Ok(Vec::new());
        }
        let mut conn = db.acquire().await?;
        let ids: Vec<_> = documents.iter().map(|document| document.id).collect();
        let mut heads: HashMap<_, _> =
            sqlx::query_file!("sql/documents/list_head_summaries.sql", &ids)
                .fetch_all(&mut *conn)
                .await?
                .into_iter()
                .map(|head| {
                    (
                        head.document_id,
                        (head.modified, head.preview_text, head.summary),
                    )
                })
                .collect();
        let mut cover_assets: HashMap<Uuid, Uuid> = HashMap::new();
        let mut asset_ids: Vec<Uuid> = Vec::new();
        for document in &documents {
            let Some((_, preview_text, _)) = heads.get(&document.id) else {
                continue;
            };
            let asset_id = document.kind.cover_asset(preview_text);
            if let Some(asset_id) = asset_id {
                cover_assets.insert(document.id, asset_id);
                asset_ids.push(asset_id);
            }
        }
        let media_by_asset: HashMap<(Uuid, Uuid), Uuid> = if asset_ids.is_empty() {
            HashMap::new()
        } else {
            asset_ids.sort_unstable();
            asset_ids.dedup();
            sqlx::query_file!("sql/documents/list_cover_media.sql", &asset_ids)
                .fetch_all(&mut *conn)
                .await?
                .into_iter()
                .map(|row| ((row.space_id, row.id), row.media_id))
                .collect()
        };
        // A document without a head was deleted after its metadata was read.
        let mut items: Vec<_> = documents
            .into_iter()
            .filter_map(|document| {
                let (content_modified, _, raw_summary) = heads.remove(&document.id)?;
                let summary = match document.kind {
                    DocumentKind::Note => {
                        let cover_media_id = cover_assets
                            .get(&document.id)
                            .and_then(|asset_id| {
                                media_by_asset.get(&(document.space_id, *asset_id))
                            })
                            .copied();
                        DocumentSummary::Note { cover_media_id }
                    }
                    DocumentKind::GridMap => {
                        let map = raw_summary
                            .and_then(|value| serde_json::from_value::<GridMapSummary>(value).ok());
                        DocumentSummary::GridMap { map }
                    }
                };
                Some(DocumentListItem {
                    document,
                    content_modified,
                    summary,
                })
            })
            .collect();
        items.sort_unstable_by_key(|item| Reverse((item.content_modified, item.document.id)));
        Ok(items)
    }
}

#[cfg(test)]
mod tests {
    use super::super::test_support::{create_asset, create_document, create_space};
    use super::*;

    #[test]
    fn keywords_use_lowercase_nfc_for_deduplication() {
        assert_eq!(
            normalize_keywords(vec![
                " E\u{301} ".to_string(),
                "é".to_string(),
                "MAGIC".to_string(),
            ]),
            Ok(vec!["é".to_string(), "magic".to_string()])
        );
    }

    fn note() -> DocumentMetadata {
        DocumentMetadata {
            id: Uuid::nil(),
            space_id: Uuid::nil(),
            kind: DocumentKind::Note,
            title: "Rules".into(),
            tags: vec!["b".into(), "a".into()],
            keywords: vec!["dragon".into(), "é".into()],
            creator_id: None,
            access_policy: AccessPolicy::Public,
            access_channel_id: None,
            version: Uuid::nil(),
            archived_at: None,
            created: OffsetDateTime::UNIX_EPOCH,
            modified: OffsetDateTime::UNIX_EPOCH,
        }
    }

    fn labels(labels: &[&str]) -> Vec<String> {
        labels.iter().map(ToString::to_string).collect()
    }

    fn set_title(title: &str, base: &str) -> DocumentEdit {
        DocumentEdit::SetTitle {
            title: title.to_string(),
            base: base.to_string(),
        }
    }

    #[test]
    fn title_can_only_replace_the_one_it_began_from() {
        let edited = note()
            .with_edit(set_title(" Magic ", " Rules "))
            .expect("the base is current");
        assert_eq!(edited.title, "Magic");
        assert_eq!(
            note()
                .with_edit(set_title("Rules ", "Overtaken"))
                .expect("the title is already as wanted"),
            note()
        );
        assert!(matches!(
            note().with_edit(set_title("Magic", "Overtaken")),
            Err(ModelError::Conflict(_))
        ));
        assert!(matches!(
            note().with_edit(set_title(&"字".repeat(201), "Rules")),
            Err(ModelError::Validation(_))
        ));
    }

    #[test]
    fn access_can_only_replace_the_one_it_began_from() {
        let access = |access_policy| ResourceAccess {
            access_policy,
            access_channel_id: None,
        };
        let set_access = |to, base| {
            note().with_edit(DocumentEdit::SetAccess {
                access: access(to),
                base: access(base),
            })
        };
        let edited =
            set_access(AccessPolicy::Secret, AccessPolicy::Public).expect("the base is current");
        assert_eq!(edited.access_policy, AccessPolicy::Secret);
        assert_eq!(
            set_access(AccessPolicy::Public, AccessPolicy::Secret)
                .expect("the access is already as wanted"),
            note()
        );
        assert!(matches!(
            set_access(AccessPolicy::Secret, AccessPolicy::Personal),
            Err(ModelError::Conflict(_))
        ));
    }

    #[test]
    fn label_changes_are_merged_in_order() {
        let change_tags = |add: &[&str], remove: &[&str]| {
            note()
                .with_edit(DocumentEdit::ChangeTags {
                    add: labels(add),
                    remove: labels(remove),
                })
                .map(|edited| edited.tags)
        };
        assert_eq!(
            change_tags(&[" c ", "c", "b"], &[]).unwrap(),
            ["b", "a", "c"]
        );
        assert_eq!(change_tags(&["b"], &[" b "]).unwrap(), ["a", "b"]);
        let long = "x".repeat(61);
        assert_eq!(
            change_tags(&["a"], &["missing", &long]).unwrap(),
            ["b", "a"]
        );
        assert!(change_tags(&[&long], &[]).is_err());

        let many: Vec<String> = (0..63).map(|i| i.to_string()).collect();
        let many: Vec<&str> = many.iter().map(String::as_str).collect();
        assert!(change_tags(&many, &[]).is_err());
        assert_eq!(change_tags(&many, &["a"]).unwrap().len(), 64);

        let edited = note()
            .with_edit(DocumentEdit::ChangeKeywords {
                add: labels(&["Magic"]),
                remove: labels(&["DRAGON", "E\u{301}"]),
            })
            .expect("failed to change keywords");
        assert_eq!(edited.keywords, ["magic"]);
    }

    #[test]
    fn archived_document_cannot_be_edited() {
        let archived = DocumentMetadata {
            archived_at: Some(OffsetDateTime::UNIX_EPOCH),
            ..note()
        };
        assert!(matches!(
            archived.with_edit(set_title("Rules", "Rules")),
            Err(ModelError::Conflict(_))
        ));
    }

    #[test]
    fn restricted_document_needs_a_creator_who_is_a_member_and_can_view_it() {
        use AccessPolicy::*;

        let creator = |is_space_member, is_member, is_game_master, can_manage| LockedAccess {
            creator_id: Some(Uuid::from_u128(1)),
            policy: Public,
            is_archived: false,
            is_space_member,
            context: ResourceAccessContext {
                can_view: is_member || can_manage,
                is_member,
                is_game_master,
                can_manage,
            },
        };
        let player = creator(true, true, false, false);
        let master = creator(true, true, true, false);
        let absent_admin = creator(true, false, false, true);
        let owner_without_membership = creator(false, false, false, true);
        for (creator, kept) in [
            (Some(&player), &[Public, Collaborative, Secret][..]),
            (
                Some(&master),
                &[Public, Collaborative, Secret, GameMaster][..],
            ),
            (Some(&absent_admin), &[Public, Collaborative][..]),
            (Some(&owner_without_membership), &[][..]),
            (None, &[][..]),
        ] {
            for policy in [Public, Collaborative, Secret, GameMaster] {
                let expected = kept.contains(&policy).then_some(Personal);
                assert_eq!(policy_without_channel(policy, false, creator), expected);
            }
        }
        for policy in [Public, Collaborative, Personal] {
            assert_eq!(policy_without_channel(policy, true, None), Some(policy));
        }
        assert_eq!(policy_without_channel(Secret, true, None), None);
        assert_eq!(
            policy_without_channel(Personal, false, None),
            Some(Personal)
        );
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_create_normalizes_metadata_and_adds_an_empty_head(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let mut tx = pool.begin().await.expect("begin failed");
        let document = DocumentMetadata::create(
            &mut tx,
            space_id,
            DocumentKind::Note,
            " Magic ".to_string(),
            vec![" Rules ".to_string(), "rules".to_string()],
            vec![" Spell ".to_string(), "spell".to_string()],
            creator,
            ResourceAccess {
                access_policy: AccessPolicy::Public,
                access_channel_id: None,
            },
        )
        .await
        .expect("create failed");
        tx.commit().await.expect("commit failed");
        assert_eq!(document.title, "Magic");
        assert_eq!(document.tags, ["Rules", "rules"]);
        assert_eq!(document.keywords, ["spell"]);

        let head: (i64, i64, String) = sqlx::query_as(
            "SELECT head_seq, snapshot_seq, text FROM document_heads WHERE document_id = $1",
        )
        .bind(document.id)
        .fetch_one(&pool)
        .await
        .expect("document head is missing");
        assert_eq!(head, (0, 0, String::new()));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_used_asset_cannot_be_deleted_but_its_space_can(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let document = create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let asset_id = create_asset(&pool, &document).await;
        sqlx::query(
            "INSERT INTO document_assets (space_id, document_id, asset_id) VALUES ($1, $2, $3)",
        )
        .bind(document.space_id)
        .bind(document.id)
        .bind(asset_id)
        .execute(&pool)
        .await
        .expect("reference asset failed");

        let error = sqlx::query("DELETE FROM assets WHERE id = $1")
            .bind(asset_id)
            .execute(&pool)
            .await
            .expect_err("a used asset was deleted");
        assert!(
            error
                .as_database_error()
                .is_some_and(|error| error.is_foreign_key_violation())
        );
        let snapshot_space = create_space(&pool).await;
        let snapshot_document = create_document(
            &pool,
            snapshot_space.0,
            snapshot_space.1,
            AccessPolicy::Public,
            None,
        )
        .await;
        let snapshot_asset_id = create_asset(&pool, &snapshot_document).await;
        sqlx::query(
            "INSERT INTO document_snapshots (document_id, seq, format, state, name)
             VALUES ($1, 1, 1, '\\x0000', 'Saved')",
        )
        .bind(snapshot_document.id)
        .execute(&pool)
        .await
        .expect("insert snapshot failed");
        sqlx::query(
            "INSERT INTO document_snapshot_assets (space_id, document_id, seq, asset_id)
             VALUES ($1, $2, 1, $3)",
        )
        .bind(snapshot_document.space_id)
        .bind(snapshot_document.id)
        .bind(snapshot_asset_id)
        .execute(&pool)
        .await
        .expect("reference snapshot asset failed");

        let error = sqlx::query("DELETE FROM assets WHERE id = $1")
            .bind(snapshot_asset_id)
            .execute(&pool)
            .await
            .expect_err("a snapshot-referenced asset was deleted");
        assert!(
            error
                .as_database_error()
                .is_some_and(|error| error.is_foreign_key_violation())
        );

        sqlx::query("DELETE FROM spaces WHERE id = $1")
            .bind(document.space_id)
            .execute(&pool)
            .await
            .expect("delete space failed");
        sqlx::query("DELETE FROM spaces WHERE id = $1")
            .bind(snapshot_document.space_id)
            .execute(&pool)
            .await
            .expect("delete snapshot space failed");
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_list_items_resolve_cover_media_within_space(pool: sqlx::PgPool) {
        let (space_id, creator) = create_space(&pool).await;
        let (other_space_id, other_creator) = create_space(&pool).await;
        let with_cover =
            create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let with_foreign =
            create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let with_non_image =
            create_document(&pool, space_id, creator, AccessPolicy::Public, None).await;
        let other_doc = create_document(
            &pool,
            other_space_id,
            other_creator,
            AccessPolicy::Public,
            None,
        )
        .await;

        let local_asset = create_asset(&pool, &with_cover).await;
        let expected_media: Uuid = sqlx::query_scalar("SELECT media_id FROM assets WHERE id = $1")
            .bind(local_asset)
            .fetch_one(&pool)
            .await
            .expect("fetch media_id failed");
        let foreign_asset = create_asset(&pool, &other_doc).await;
        let script_asset: Uuid = sqlx::query_scalar(
            "WITH new_media AS (
                 INSERT INTO media (mime_type, uploader_id, filename, original_filename, hash, size)
                 VALUES ('text/javascript', $2, 'a.js', 'a.js', 'hash-js', 1)
                 RETURNING id
             )
             INSERT INTO assets (space_id, media_id, name)
             SELECT $1, id, 'Script' FROM new_media
             RETURNING id",
        )
        .bind(space_id)
        .bind(creator)
        .fetch_one(&pool)
        .await
        .expect("create script asset failed");

        for (doc_id, text) in [
            (
                with_cover.id,
                format!("![Cover](asset:{local_asset})\nHello"),
            ),
            (with_foreign.id, format!("![](asset:{foreign_asset})")),
            (with_non_image.id, format!("![](asset:{script_asset})")),
        ] {
            sqlx::query("UPDATE document_heads SET text = $2 WHERE document_id = $1")
                .bind(doc_id)
                .bind(text)
                .execute(&pool)
                .await
                .expect("update head text failed");
        }

        let items = DocumentListItem::load(
            &pool,
            vec![
                with_cover.clone(),
                with_foreign.clone(),
                with_non_image.clone(),
            ],
        )
        .await
        .expect("load list items failed");
        let covers: HashMap<Uuid, Option<Uuid>> = items
            .into_iter()
            .map(|item| {
                let cover = match item.summary {
                    DocumentSummary::Note { cover_media_id } => cover_media_id,
                    DocumentSummary::GridMap { .. } => None,
                };
                (item.document.id, cover)
            })
            .collect();
        assert_eq!(covers.get(&with_cover.id), Some(&Some(expected_media)));
        assert_eq!(covers.get(&with_foreign.id), Some(&None));
        assert_eq!(covers.get(&with_non_image.id), Some(&None));
    }
}
