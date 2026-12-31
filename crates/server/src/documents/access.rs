use std::collections::HashMap;

use sqlx::{Postgres, Transaction};
use uuid::Uuid;

use crate::spaces::{AccessPolicy, ChannelAccessInput, ResourceAccessContext, SpaceAccess};

/// What decides the access of one user to one document.
pub struct LockedAccess {
    pub creator_id: Option<Uuid>,
    pub policy: AccessPolicy,
    pub is_archived: bool,
    pub is_space_member: bool,
    /// About the Channel when the document is bound to one, or else the Space.
    pub context: ResourceAccessContext,
}

/// Takes pairs of a document and a user, with each document at most once.
/// Documents which do not exist or are sealed are absent from the result.
///
/// Reads the rows themselves instead of the Space snapshot, and keeps them from
/// changing until the transaction ends.
pub async fn lock_access(
    transaction: &mut Transaction<'_, Postgres>,
    asked: impl IntoIterator<Item = (Uuid, Uuid)>,
) -> Result<HashMap<Uuid, LockedAccess>, sqlx::Error> {
    let (document_ids, user_ids): (Vec<Uuid>, Vec<Uuid>) = asked.into_iter().unzip();
    let rows = sqlx::query_file!("sql/documents/lock_access.sql", &document_ids, &user_ids)
        .fetch_all(&mut **transaction)
        .await?;
    Ok(rows
        .into_iter()
        .map(|row| {
            let space_access = SpaceAccess::from_space_membership(
                row.space_is_public,
                row.space_allow_spectator,
                row.is_space_owner,
                row.is_space_member,
                row.is_space_admin,
                row.is_space_game_master,
            );
            let channel = row.channel_is_public.map(|is_public| ChannelAccessInput {
                is_public,
                is_member: row.is_channel_member,
                is_master: row.is_channel_master,
            });
            let access = LockedAccess {
                creator_id: row.creator_id,
                policy: row.policy,
                is_archived: row.archived,
                is_space_member: row.is_space_member,
                context: space_access.resource_context(channel),
            };
            (row.document_id, access)
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::super::test_support::{create_document, create_space, create_user};
    use super::*;
    use crate::channels::{Channel, ChannelMember, ChannelType};
    use crate::spaces::SpaceMember;

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_lock_access_omits_deleted_channel_and_computes_public_can_view(
        pool: sqlx::PgPool,
    ) {
        let (space_id, creator) = create_space(&pool).await;
        let viewer = create_user(&pool, "viewer").await;
        SpaceMember::add_user(&pool, &viewer, &space_id)
            .await
            .expect("add viewer");
        let channel = Channel::create(
            &pool,
            &space_id,
            "Public",
            true,
            Some("d20"),
            ChannelType::InGame,
        )
        .await
        .expect("create channel");
        ChannelMember::add_user(&pool, creator, channel.id, "", false)
            .await
            .expect("add creator");
        let doc = create_document(
            &pool,
            space_id,
            creator,
            AccessPolicy::Public,
            Some(channel.id),
        )
        .await;

        let mut tx = pool.begin().await.expect("begin");
        let locked = lock_access(&mut tx, [(doc.id, viewer)])
            .await
            .expect("lock_access");
        assert!(locked[&doc.id].context.can_view);
        assert!(!locked[&doc.id].context.is_member);
        tx.rollback().await.expect("rollback");

        sqlx::query("UPDATE channels SET deleted = TRUE WHERE id = $1")
            .bind(channel.id)
            .execute(&pool)
            .await
            .expect("soft delete channel");
        let mut tx = pool.begin().await.expect("begin");
        let locked = lock_access(&mut tx, [(doc.id, creator)])
            .await
            .expect("lock_access after delete");
        assert!(!locked.contains_key(&doc.id));
    }
}
