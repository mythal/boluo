use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::spaces::AccessPolicy;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, specta::Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Scope {
    pub id: Uuid,
    pub space_id: Uuid,
    pub kind: ScopeKind,
    pub owner_id: Option<Uuid>,
    pub access_policy: AccessPolicy,
    pub access_channel_id: Option<Uuid>,
    pub version: Uuid,
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub created: OffsetDateTime,
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub modified: OffsetDateTime,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, specta::Type, sqlx::Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
#[sqlx(type_name = "scope_kind", rename_all = "PascalCase")]
pub enum ScopeKind {
    Space,
    Character,
}

impl Scope {
    pub async fn get_by_id<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        id: Uuid,
    ) -> Result<Option<Self>, sqlx::Error> {
        sqlx::query_file_as!(Scope, "sql/scopes/get.sql", id)
            .fetch_optional(db)
            .await
    }

    pub(crate) async fn list_by_space(
        db: &mut sqlx::PgConnection,
        space_id: Uuid,
    ) -> Result<Vec<Self>, sqlx::Error> {
        sqlx::query_file_as!(Scope, "sql/scopes/list_by_space.sql", space_id)
            .fetch_all(db)
            .await
    }

    pub fn can_view(
        &self,
        user_id: Option<Uuid>,
        context: crate::spaces::ResourceAccessContext,
    ) -> bool {
        self.access_policy.can_view(self.owner_id, user_id, context)
    }

    pub fn can_edit(&self, user_id: Uuid, context: crate::spaces::ResourceAccessContext) -> bool {
        self.access_policy.can_edit(self.owner_id, user_id, context)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, specta::Type)]
#[serde(rename_all = "kebab-case")]
pub enum SpaceScopePurpose {
    Shared,
    Gm,
}

impl SpaceScopePurpose {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Shared => "shared",
            Self::Gm => "gm",
        }
    }

    pub fn default_access_policy(self) -> AccessPolicy {
        match self {
            Self::Shared => AccessPolicy::Collaborative,
            Self::Gm => AccessPolicy::GameMaster,
        }
    }

    pub fn parse(purpose: &str) -> Option<Self> {
        match purpose {
            "shared" => Some(Self::Shared),
            "gm" => Some(Self::Gm),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct SpaceScope {
    pub purpose: SpaceScopePurpose,
    pub scope: Scope,
}

struct SpaceScopeRow {
    purpose: String,
    id: Uuid,
    space_id: Uuid,
    kind: ScopeKind,
    owner_id: Option<Uuid>,
    access_policy: AccessPolicy,
    access_channel_id: Option<Uuid>,
    version: Uuid,
    created: OffsetDateTime,
    modified: OffsetDateTime,
}

impl SpaceScopeRow {
    /// Rows with purposes this server does not know are skipped.
    fn into_space_scope(self) -> Option<SpaceScope> {
        Some(SpaceScope {
            purpose: SpaceScopePurpose::parse(&self.purpose)?,
            scope: Scope {
                id: self.id,
                space_id: self.space_id,
                kind: self.kind,
                owner_id: self.owner_id,
                access_policy: self.access_policy,
                access_channel_id: self.access_channel_id,
                version: self.version,
                created: self.created,
                modified: self.modified,
            },
        })
    }
}

impl SpaceScope {
    pub async fn create(
        db: &mut sqlx::PgConnection,
        space_id: Uuid,
        purpose: SpaceScopePurpose,
        access_policy: AccessPolicy,
    ) -> Result<Self, sqlx::Error> {
        let scope = sqlx::query_file_as!(
            Scope,
            "sql/space_scopes/create.sql",
            Uuid::now_v7(),
            space_id,
            purpose.as_str(),
            access_policy.as_str(),
        )
        .fetch_one(db)
        .await?;
        Ok(SpaceScope { purpose, scope })
    }

    pub async fn get_by_purpose<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        space_id: Uuid,
        purpose: SpaceScopePurpose,
    ) -> Result<Option<Self>, sqlx::Error> {
        let row = sqlx::query_file_as!(
            SpaceScopeRow,
            "sql/space_scopes/get_by_purpose.sql",
            space_id,
            purpose.as_str()
        )
        .fetch_optional(db)
        .await?;
        Ok(row.and_then(SpaceScopeRow::into_space_scope))
    }

    pub async fn get<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        space_id: Uuid,
        scope_id: Uuid,
    ) -> Result<Option<Self>, sqlx::Error> {
        let row = sqlx::query_file_as!(
            SpaceScopeRow,
            "sql/space_scopes/get.sql",
            space_id,
            scope_id
        )
        .fetch_optional(db)
        .await?;
        Ok(row.and_then(SpaceScopeRow::into_space_scope))
    }

    pub async fn list<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        space_id: Uuid,
    ) -> Result<Vec<Self>, sqlx::Error> {
        let rows = sqlx::query_file_as!(SpaceScopeRow, "sql/space_scopes/list.sql", space_id)
            .fetch_all(db)
            .await?;
        Ok(rows
            .into_iter()
            .filter_map(SpaceScopeRow::into_space_scope)
            .collect())
    }

    /// Returns `None` when the Scope version is stale.
    pub async fn update_access_policy(
        db: &mut sqlx::PgConnection,
        space_id: Uuid,
        scope_id: Uuid,
        expected_version: Uuid,
        access_policy: AccessPolicy,
    ) -> Result<Option<Self>, sqlx::Error> {
        let row = sqlx::query_file_as!(
            SpaceScopeRow,
            "sql/space_scopes/update.sql",
            space_id,
            scope_id,
            expected_version,
            access_policy.as_str(),
        )
        .fetch_optional(db)
        .await?;
        Ok(row.and_then(SpaceScopeRow::into_space_scope))
    }
}
