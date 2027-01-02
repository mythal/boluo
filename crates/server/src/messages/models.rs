use compact_str::CompactString;
use time::OffsetDateTime;

use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;
use uuid::Uuid;

use crate::error::{AppError, ModelError, ValidationFailed};
use crate::pos::{FailToFindIntermediate, check_pos, find_intermediate};
use crate::utils::{is_false, merge_blank};
use crate::validators::CHARACTER_NAME;

pub use shared_types::messages::Entities;

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type, sqlx::Type)]
#[sqlx(type_name = "messages")]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: Uuid,
    pub sender_id: Uuid,
    pub channel_id: Uuid,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_message_id: Option<Uuid>,
    #[specta(type = String)]
    pub name: CompactString,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub media_id: Option<Uuid>,
    pub seed: Vec<u8>,
    #[serde(skip_serializing_if = "is_false")]
    pub in_game: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub is_action: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub is_master: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub pinned: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    #[specta(type = Vec<String>)]
    pub tags: Vec<CompactString>,
    #[serde(skip_serializing_if = "is_false")]
    pub folded: bool,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub whisper_to_users: Option<Vec<Uuid>>,
    pub entities: Entities,
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub created: OffsetDateTime,
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub modified: OffsetDateTime,
    pub pos_p: i32,
    pub pos_q: i32,
    pub pos: f64,
    /// The color of the message
    ///
    /// The string is not always a hex color, it can be a preset color name like "preset:orange",
    /// or refer to a character's name like "char:DM".
    ///
    /// If the string contains a semicolon, the second part is for the dark mode.
    #[specta(type = String)]
    pub color: CompactString,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub rev: i32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub character_id: Option<Uuid>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub portrait_id: Option<Uuid>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub has_entry_effects: bool,
    /// Masters who are not among `whisper_to_users` cannot read the whisper.
    #[serde(default, skip_serializing_if = "is_false")]
    pub whisper_excludes_master: bool,
    #[serde(default, skip_serializing_if = "is_zero_i16")]
    pub indent: i16,
}

pub const MAX_MESSAGE_INDENT: i16 = 4;

fn is_zero(value: &i32) -> bool {
    *value == 0
}

fn is_zero_i16(value: &i16) -> bool {
    *value == 0
}

fn check_indent(indent: i16) -> Result<(), ValidationFailed> {
    if !(0..=MAX_MESSAGE_INDENT).contains(&indent) {
        return Err(ValidationFailed("Indent must be between 0 and 4"));
    }
    Ok(())
}

type MessagePositionRange = (Option<(i32, i32)>, Option<(i32, i32)>);

pub(super) struct MessageAttributionUpdate {
    pub(super) name: String,
    pub(super) character_id: Option<Uuid>,
    pub(super) portrait_id: Option<Uuid>,
    pub(super) in_game: bool,
    pub(super) color: String,
}

impl Message {
    pub async fn get<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        id: &Uuid,
        user_id: Option<&Uuid>,
    ) -> Result<Option<Message>, sqlx::Error> {
        let result = sqlx::query_file!("sql/messages/get.sql", id, user_id)
            .fetch_optional(db)
            .await?;
        if let Some(record) = result {
            let mut message: Message = record.message;
            message.hide_from(user_id, record.reader_is_master);
            Ok(Some(message))
        } else {
            Ok(None)
        }
    }

    pub async fn query_by_pos<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        channel_id: &Uuid,
        (p, q): (i32, i32),
    ) -> Result<Option<Message>, sqlx::Error> {
        sqlx::query_file_scalar!("sql/messages/by_pos.sql", channel_id, p, q)
            .fetch_optional(db)
            .await
    }

    pub async fn get_by_channel<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        channel_id: &Uuid,
        before: Option<f64>,
        limit: i64,
        current_user_id: Option<&Uuid>,
    ) -> Result<Vec<Message>, ModelError> {
        use futures::TryStreamExt as _;
        if !(1..=256).contains(&limit) {
            return Err(ValidationFailed("illegal limit range").into());
        }
        let mut stream =
            sqlx::query_file_scalar!("sql/messages/get_by_channel.sql", channel_id, before, limit)
                .fetch(db);
        let mut messages = Vec::new();
        while let Some(mut message) = stream.try_next().await? {
            message.hide(current_user_id);
            messages.push(message);
        }
        Ok(messages)
    }

    pub async fn get_after_pos<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        channel_id: &Uuid,
        after: Option<f64>,
        limit: i64,
        current_user_id: Option<&Uuid>,
    ) -> Result<Vec<Message>, ModelError> {
        use futures::TryStreamExt as _;
        if !(1..=256).contains(&limit) {
            return Err(ValidationFailed("illegal limit range").into());
        }
        let mut stream =
            sqlx::query_file_scalar!("sql/messages/get_after_pos.sql", channel_id, after, limit)
                .fetch(db);
        let mut messages = Vec::new();
        while let Some(mut message) = stream.try_next().await? {
            message.hide(current_user_id);
            messages.push(message);
        }
        Ok(messages)
    }

    pub async fn export<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        channel_id: &Uuid,
        _hide: bool,
        after: Option<OffsetDateTime>,
    ) -> Result<Vec<Message>, sqlx::Error> {
        use futures::TryStreamExt as _;

        let mut stream =
            sqlx::query_file_scalar!("sql/messages/export.sql", channel_id, after).fetch(db);

        static UP_TO: usize = 65535;

        let mut messages = Vec::new();

        while let Some(message) = stream.try_next().await? {
            if messages.len() >= UP_TO {
                break;
            }
            messages.push(message);
        }

        Ok(messages)
    }

    pub async fn create(
        pool: &sqlx::PgPool,
        preview_id: Option<Uuid>,
        channel_id: Uuid,
        _space_id: Uuid,
        sender_id: &Uuid,
        default_name: &str,
        name: &str,
        character_id: Option<Uuid>,
        portrait_id: Option<Uuid>,
        text: &str,
        entities: Entities,
        in_game: bool,
        is_action: bool,
        is_master: bool,
        whisper_to: Option<Vec<Uuid>>,
        media_id: Option<Uuid>,
        request_pos: Option<(i32, i32)>,
        color: String,
        whisper_excludes_master: bool,
        indent: i16,
    ) -> Result<Message, AppError> {
        check_indent(indent)?;
        let id = Uuid::now_v1(b"server");
        let mut name = merge_blank(name);
        if name.is_empty() {
            name = default_name.trim().to_string();
        }
        CHARACTER_NAME.run(&name)?;
        if text.trim().is_empty() || entities.0.is_empty() {
            return Err(ValidationFailed("Empty content").into());
        }
        let whisper_to = whisper_to.as_deref();
        if whisper_excludes_master && whisper_to.is_none_or(<[Uuid]>::is_empty) {
            return Err(
                ValidationFailed("A whisper that excludes masters needs a recipient").into(),
            );
        }
        let entities = serde_json::to_value(entities).unwrap_or(JsonValue::Array(vec![]));

        let pos = crate::messages::MESSAGE_POSITIONS
            .sending_new_message(pool, channel_id, id, request_pos, preview_id)
            .await?;
        let mut row: Result<Message, sqlx::Error> = sqlx::query_file_scalar!(
            "sql/messages/create.sql",
            id,
            sender_id,
            channel_id,
            &name,
            character_id,
            portrait_id,
            text,
            entities,
            in_game,
            is_action,
            is_master,
            whisper_to,
            media_id,
            pos.numer(),
            pos.denom(),
            &color,
            whisper_excludes_master,
            indent
        )
        .fetch_one(pool)
        .await;

        let is_unique_violation = if let Err(err) = &row {
            err.as_database_error()
                .map(|e| e.is_unique_violation())
                .unwrap_or(false)
        } else {
            false
        };

        if is_unique_violation {
            metrics::counter!("boluo_server_messages_pos_conflict_total").increment(1);
            let new_pos = crate::messages::MESSAGE_POSITIONS
                .on_conflict(pool, channel_id, id)
                .await?;
            tracing::warn!(
                event = "message.create.position_conflict",
                channel_id = channel_id.to_string(),
                allocated_pos = ?pos,
                request_pos = ?request_pos,
                new_pos = ?new_pos,
                preview_id = %preview_id.unwrap_or_default(),
                "A conflict occurred while creating a new message at channel",
            );
            row = sqlx::query_file_scalar!(
                "sql/messages/create.sql",
                id,
                sender_id,
                channel_id,
                &name,
                character_id,
                portrait_id,
                text,
                entities,
                in_game,
                is_action,
                is_master,
                whisper_to,
                media_id,
                new_pos.numer(),
                new_pos.denom(),
                &color,
                whisper_excludes_master,
                indent
            )
            .fetch_one(pool)
            .await;
            let is_unique_violation = if let Err(err) = &row {
                err.as_database_error()
                    .map(|e| e.is_unique_violation())
                    .unwrap_or(false)
            } else {
                false
            };
            if is_unique_violation {
                tracing::error!(
                    event = "message.create.position_conflict_repeated",
                    channel_id = %channel_id,
                    pos = ?(new_pos.numer(), new_pos.denom()),
                    "This should never happen, but a unique violation occurred again while creating a message at channel"
                );
                crate::messages::MESSAGE_POSITIONS.shutdown(channel_id);
                return Err(AppError::Unexpected(anyhow::anyhow!(
                    "Failed to send new message, conflict occurred",
                )));
            }
        }

        let mut message = match row {
            Ok(message) => message,
            Err(err) => {
                tracing::error!(
                    event = "message.create.failed",
                    channel_id = %channel_id,
                    err = %err,
                    "Failed to send message at channel"
                );
                crate::messages::MESSAGE_POSITIONS.cancel(channel_id, id);
                return Err(err.into());
            }
        };
        crate::messages::MESSAGE_POSITIONS.submitted(
            channel_id,
            message.id,
            message.pos_p,
            message.pos_q,
            None,
        );
        message.hide(None);

        Ok(message)
    }

    fn hide_from(&mut self, reader: Option<&Uuid>, reader_is_master: bool) {
        if reader_is_master && !self.whisper_excludes_master {
            return;
        }
        self.hide(reader);
    }

    pub fn hide(&mut self, current_user_id: Option<&Uuid>) {
        let Some(users) = self.whisper_to_users.as_ref() else {
            return;
        };
        if let Some(id) = current_user_id {
            if users.contains(id) {
                return;
            }
        }
        self.seed = vec![0; 4];
        self.text = String::new();
        self.entities = Default::default();
        self.media_id = None;
        self.character_id = None;
        self.portrait_id = None;
        self.has_entry_effects = false;
    }

    pub(crate) async fn attach_entry_effect(
        db: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        message_id: Uuid,
        user_id: Uuid,
        entry_effect_id: Uuid,
    ) -> Result<Option<Message>, sqlx::Error> {
        sqlx::query_file_scalar!(
            "sql/messages/attach_entry_effect.sql",
            message_id,
            user_id,
            entry_effect_id,
        )
        .fetch_optional(&mut **db)
        .await
    }

    pub(super) async fn move_between(
        db: &sqlx::PgPool,
        user_id: Uuid,
        id: &Uuid,
        channel_id: Uuid,
        range: MessagePositionRange,
        expect_pos: Option<(i32, i32)>,
        indent: Option<i16>,
    ) -> Result<MessageMoveOutcome, ModelError> {
        if let Some(indent) = indent {
            check_indent(indent)?;
        }
        let moved = match range {
            (Some(a), Some((0, _) | (1, 0)) | None) => {
                Self::move_bottom(db, user_id, channel_id, id, a, expect_pos, indent).await?
            }
            (Some((_, 0) | (0, 1)) | None, Some(b)) => {
                Self::move_above(db, user_id, channel_id, id, b, expect_pos, indent).await?
            }
            (Some(a), Some(b)) => {
                return Self::move_to_intermediate(
                    db, user_id, id, channel_id, a, b, expect_pos, indent,
                )
                .await;
            }
            (None, None) => {
                return Err(ValidationFailed("a and b cannot both be null").into());
            }
        };
        match moved {
            Some(moved) => Ok(finish_move(moved)),
            None => Self::diagnose_move(db, user_id, id, channel_id, expect_pos).await,
        }
    }

    pub(super) async fn set_indent(
        db: &sqlx::PgPool,
        user_id: Uuid,
        id: &Uuid,
        channel_id: Uuid,
        indent: i16,
    ) -> Result<MessageIndentOutcome, ModelError> {
        check_indent(indent)?;
        let updated = sqlx::query_file!(
            "sql/messages/set_indent.sql",
            id,
            channel_id,
            indent,
            user_id
        )
        .fetch_optional(db)
        .await?;
        if let Some(record) = updated {
            return Ok(MessageIndentOutcome::Updated {
                message: record.message,
                space_id: record.space_id,
            });
        }
        if let Some(failure) =
            Self::find_mutation_failure(db, user_id, id, channel_id, None).await?
        {
            return Ok(MessageIndentOutcome::Failed(failure));
        }
        tracing::warn!(
            event = "message.indent.row_missing",
            %id,
            %user_id,
            %channel_id,
            "Authorized message indent did not update a matching row"
        );
        Err(ModelError::Unexpected(anyhow::anyhow!(
            "Authorized message indent did not update a matching row"
        )))
    }

    async fn move_above(
        db: &sqlx::PgPool,
        user_id: Uuid,
        channel_id: Uuid,
        message_id: &Uuid,
        pos: (i32, i32),
        expect_pos: Option<(i32, i32)>,
        indent: Option<i16>,
    ) -> Result<Option<MoveRecord>, ModelError> {
        check_pos(pos)?;
        let (expect_p, expect_q) = optional_position_parts(expect_pos);
        sqlx::query_file_as!(
            MoveRecord,
            "sql/messages/move_above.sql",
            channel_id,
            message_id,
            pos.0,
            pos.1,
            user_id,
            expect_p,
            expect_q,
            indent
        )
        .fetch_optional(db)
        .await
        .map_err(Into::into)
    }

    async fn move_bottom(
        db: &sqlx::PgPool,
        user_id: Uuid,
        channel_id: Uuid,
        message_id: &Uuid,
        pos: (i32, i32),
        expect_pos: Option<(i32, i32)>,
        indent: Option<i16>,
    ) -> Result<Option<MoveRecord>, ModelError> {
        check_pos(pos)?;
        let (expect_p, expect_q) = optional_position_parts(expect_pos);
        sqlx::query_file_as!(
            MoveRecord,
            "sql/messages/move_bottom.sql",
            channel_id,
            message_id,
            pos.0,
            pos.1,
            user_id,
            expect_p,
            expect_q,
            indent
        )
        .fetch_optional(db)
        .await
        .map_err(Into::into)
    }

    #[allow(clippy::too_many_arguments)]
    async fn move_to_intermediate(
        db: &sqlx::PgPool,
        user_id: Uuid,
        id: &Uuid,
        channel_id: Uuid,
        a: (i32, i32),
        b: (i32, i32),
        expect_pos: Option<(i32, i32)>,
        indent: Option<i16>,
    ) -> Result<MessageMoveOutcome, ModelError> {
        check_pos(a)?;
        check_pos(b)?;
        let pos = match find_intermediate(a.0, a.1, b.0, b.1) {
            Ok(pos) => pos,
            Err(FailToFindIntermediate::EqualFractions) => {
                tracing::warn!(
                    event = "message.position.intermediate_equal",
                    "Failed to find intermediate position: EqualFractions"
                );
                a
            }
            Err(FailToFindIntermediate::OutOfRange) => {
                tracing::error!(
                    event = "message.position.intermediate_out_of_range",
                    "Failed to find intermediate position between ({}, {}) and ({}, {}): Out of range.",
                    a.0,
                    a.1,
                    b.0,
                    b.1
                );
                return Err(ValidationFailed("Out of range position").into());
            }
            Err(FailToFindIntermediate::SearchLimitReached) => {
                tracing::error!(
                    event = "message.position.search_limit_reached",
                    a = ?a,
                    b = ?b,
                    ?id,
                    ?channel_id,
                    "Position search reached the iteration limit"
                );
                return Err(ModelError::Unexpected(anyhow::anyhow!(
                    "Position search reached the iteration limit"
                )));
            }
        };

        let (expect_p, expect_q) = optional_position_parts(expect_pos);
        let result = sqlx::query_file_as!(
            MoveRecord,
            "sql/messages/set_position.sql",
            id,
            channel_id,
            pos.0,
            pos.1,
            user_id,
            expect_p,
            expect_q,
            indent
        )
        .fetch_optional(db)
        .await?;
        let Some(result) = result else {
            return Self::diagnose_move(db, user_id, id, channel_id, expect_pos).await;
        };
        if result.message.id == *id {
            return Ok(finish_move(result));
        }

        // Capture current Postgres transaction id to correlate conflicts across logs.
        let txid_current = sqlx::query_scalar::<sqlx::Postgres, i64>("select txid_current()")
            .fetch_one(db)
            .await
            .ok();
        let conflicting_message = result.message;
        crate::messages::MESSAGE_POSITIONS.submitted(
            channel_id,
            conflicting_message.id,
            conflicting_message.pos_p,
            conflicting_message.pos_q,
            Some(conflicting_message.id),
        );
        tracing::warn!(
            event = "message.move.position_conflict",
            conflict_txid = txid_current,
            attempted_pos_p = pos.0,
            attempted_pos_q = pos.1,
            lower_bound_pos_p = a.0,
            lower_bound_pos_q = a.1,
            upper_bound_pos_p = b.0,
            upper_bound_pos_q = b.1,
            conflicting_pos_p = conflicting_message.pos_p,
            conflicting_pos_q = conflicting_message.pos_q,
            conflicting_message_id = %conflicting_message.id,
            attempted_message_id = %id,
            channel_id = %channel_id,
            "Conflict occurred while moving message; falling back to move_bottom"
        );
        let moved = Self::move_bottom(
            db,
            user_id,
            channel_id,
            id,
            (conflicting_message.pos_p, conflicting_message.pos_q),
            expect_pos,
            indent,
        )
        .await?;
        match moved {
            Some(moved) => Ok(finish_move(moved)),
            None => Self::diagnose_move(db, user_id, id, channel_id, expect_pos).await,
        }
    }

    async fn diagnose_move(
        db: &sqlx::PgPool,
        user_id: Uuid,
        id: &Uuid,
        channel_id: Uuid,
        expect_pos: Option<(i32, i32)>,
    ) -> Result<MessageMoveOutcome, ModelError> {
        let failure = Self::find_mutation_failure(db, user_id, id, channel_id, expect_pos).await?;
        if failure.is_none() {
            tracing::warn!(
                event = "message.move.row_missing",
                %id,
                %user_id,
                %channel_id,
                "Authorized message move did not update a matching row"
            );
        }
        Ok(MessageMoveOutcome::Failed(
            failure.unwrap_or(MessageMutationFailure::PositionChanged),
        ))
    }

    async fn find_mutation_failure(
        db: &sqlx::PgPool,
        user_id: Uuid,
        id: &Uuid,
        channel_id: Uuid,
        expect_pos: Option<(i32, i32)>,
    ) -> Result<Option<MessageMutationFailure>, ModelError> {
        let (expect_p, expect_q) = optional_position_parts(expect_pos);
        // UPDATE ... RETURNING cannot explain why no row matched. Keep successful updates to one
        // query, and only diagnose the zero-row case to classify the failure.
        let status = sqlx::query_file!(
            "sql/messages/get_move_status.sql",
            id,
            channel_id,
            user_id,
            expect_p,
            expect_q
        )
        .fetch_one(db)
        .await?;
        if !status.message_exists {
            return Ok(Some(MessageMutationFailure::MessageNotFound));
        }
        if !status.channel_matches {
            return Ok(Some(MessageMutationFailure::ChannelMismatch));
        }
        if !status.position_matches {
            return Ok(Some(MessageMutationFailure::PositionChanged));
        }
        if !status.channel_exists {
            return Ok(Some(MessageMutationFailure::ChannelNotFound));
        }
        if !status.can_move {
            return Ok(Some(MessageMutationFailure::NoPermission));
        }
        Ok(None)
    }

    pub(super) async fn max_pos<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        channel_id: &Uuid,
    ) -> Result<MaxPos, sqlx::Error> {
        sqlx::query_file_as!(MaxPos, "sql/messages/max_pos.sql", channel_id)
            .fetch_one(db)
            .await
    }
    pub async fn set_folded<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        id: &Uuid,
        folded: bool,
        reader: &Uuid,
        reader_is_master: bool,
    ) -> Result<Option<Message>, ModelError> {
        let message: Option<Message> =
            sqlx::query_file_scalar!("sql/messages/set_folded.sql", id, &folded)
                .fetch_optional(db)
                .await?;
        Ok(message.map(|mut message| {
            message.hide_from(Some(reader), reader_is_master);
            message
        }))
    }
    pub(super) async fn edit(
        db: &sqlx::PgPool,
        user_id: Uuid,
        attribution: Option<MessageAttributionUpdate>,
        space_id: Uuid,
        id: &Uuid,
        text: &str,
        entities: Entities,
        is_action: bool,
        media_id: Option<Uuid>,
        expect_modified: Option<OffsetDateTime>,
    ) -> Result<MessageEditOutcome, ModelError> {
        let entities = serde_json::to_value(entities).unwrap_or(JsonValue::Array(vec![]));
        let update_attribution = attribution.is_some();
        let (name, character_id, portrait_id, in_game, color) = match attribution {
            Some(attribution) => {
                let name = merge_blank(&attribution.name);
                CHARACTER_NAME.run(&name)?;
                (
                    Some(name),
                    attribution.character_id,
                    attribution.portrait_id,
                    Some(attribution.in_game),
                    Some(attribution.color),
                )
            }
            None => (None, None, None, None, None),
        };
        let result = sqlx::query_file!(
            "sql/messages/edit.sql",
            id,
            update_attribution,
            name,
            character_id,
            portrait_id,
            text,
            entities,
            in_game,
            is_action,
            media_id,
            color,
            expect_modified,
            user_id,
            space_id
        )
        .fetch_optional(db)
        .await?;
        if let Some(record) = result {
            let mut message = record.message;
            message.hide(None);
            return Ok(MessageEditOutcome::Updated {
                message,
                space_id: record.space_id,
            });
        }

        // UPDATE ... RETURNING cannot explain why no row matched. Keep successful edits to one
        // query, and only diagnose the zero-row case to classify the failure.
        let status = sqlx::query_file!(
            "sql/messages/get_edit_status.sql",
            id,
            user_id,
            expect_modified
        )
        .fetch_one(db)
        .await?;
        if !status.message_exists {
            return Ok(MessageEditOutcome::MessageNotFound);
        }
        if !status.channel_exists {
            return Ok(MessageEditOutcome::ChannelNotFound);
        }
        if !status.can_edit {
            return Ok(MessageEditOutcome::NoPermission);
        }
        if !status.version_matches {
            return Ok(MessageEditOutcome::Conflict);
        }
        tracing::warn!(
            event = "message.edit.row_missing",
            %id,
            %user_id,
            "Authorized message edit did not update a matching row"
        );
        Ok(MessageEditOutcome::Conflict)
    }

    pub async fn delete<'c, T: sqlx::PgExecutor<'c>>(
        db: T,
        id: &Uuid,
        user_id: Option<&Uuid>,
    ) -> Result<Option<Message>, sqlx::Error> {
        let result = sqlx::query_file!("sql/messages/delete.sql", id, user_id)
            .fetch_optional(db)
            .await?;
        Ok(result.map(|record| {
            let mut message: Message = record.message;
            message.hide_from(user_id, record.reader_is_master);
            message
        }))
    }
}

#[allow(clippy::large_enum_variant)]
#[derive(Debug)]
pub(super) enum MessageEditOutcome {
    Updated { message: Message, space_id: Uuid },
    MessageNotFound,
    ChannelNotFound,
    NoPermission,
    Conflict,
}

#[allow(clippy::large_enum_variant)]
#[derive(Debug)]
pub(super) enum MessageMoveOutcome {
    Moved {
        message: Message,
        space_id: Uuid,
        old_pos: f64,
    },
    Failed(MessageMutationFailure),
}

#[allow(clippy::large_enum_variant)]
#[derive(Debug)]
pub(super) enum MessageIndentOutcome {
    Updated { message: Message, space_id: Uuid },
    Failed(MessageMutationFailure),
}

#[derive(Debug)]
pub(super) enum MessageMutationFailure {
    MessageNotFound,
    ChannelMismatch,
    ChannelNotFound,
    NoPermission,
    PositionChanged,
}

#[derive(Debug)]
struct MoveRecord {
    message: Message,
    space_id: Uuid,
    old_pos: f64,
}

fn optional_position_parts(pos: Option<(i32, i32)>) -> (Option<i32>, Option<i32>) {
    pos.map_or((None, None), |(p, q)| (Some(p), Some(q)))
}

fn finish_move(record: MoveRecord) -> MessageMoveOutcome {
    crate::messages::MESSAGE_POSITIONS.submitted(
        record.message.channel_id,
        record.message.id,
        record.message.pos_p,
        record.message.pos_q,
        Some(record.message.id),
    );
    MessageMoveOutcome::Moved {
        message: record.message,
        space_id: record.space_id,
        old_pos: record.old_pos,
    }
}

#[derive(Debug, Clone, Copy)]
pub(super) struct MaxPos {
    pub(super) pos_p: i32,
    pub(super) pos_q: i32,
    pub(super) id: Uuid,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::assets::Asset;
    use crate::channels::{Channel, ChannelMember, ChannelType};
    use crate::characters::Character;
    use crate::entries::models::EntryEffect;
    use crate::media::models::Media;
    use crate::spaces::{AccessPolicy, Space, SpaceMember};
    use crate::users::User;
    use shared_types::entities::{Entity as RichEntity, Span};
    use std::time::Duration;

    fn unique_name(prefix: &str) -> String {
        let raw = Uuid::new_v4().simple().to_string();
        format!("{prefix}_{}", &raw[..6])
    }

    async fn create_test_user(pool: &sqlx::PgPool, prefix: &str) -> User {
        let raw = Uuid::new_v4().simple().to_string();
        let username = format!("{prefix}_usr_{}", &raw[..6]);
        let email = format!("{prefix}_{raw}@example.com");
        User::register(pool, &email, &username, "Message Tester", "MessagePass123!")
            .await
            .expect("failed to create test user")
    }

    async fn create_test_space(pool: &sqlx::PgPool, owner: &User, prefix: &str) -> Space {
        let name = unique_name(prefix);
        let description = format!("Description for {name}");
        let space = Space::create(pool, name, &owner.id, description, None, Some("d20"))
            .await
            .expect("failed to create space");
        SpaceMember::add_admin(pool, &owner.id, &space.id)
            .await
            .expect("failed to grant owner admin");
        space
    }

    async fn create_test_channel(
        pool: &sqlx::PgPool,
        space: &Space,
        owner: &User,
        name: &str,
    ) -> Channel {
        let channel = Channel::create(
            pool,
            &space.id,
            name,
            true,
            Some("d20"),
            ChannelType::InGame,
        )
        .await
        .expect("failed to create channel");
        ChannelMember::add_user(pool, owner.id, channel.id, "GM", true)
            .await
            .expect("failed to add owner to channel");
        channel
    }

    fn sample_entities(text: &str) -> Entities {
        let span = Span {
            start: 0,
            len: text.chars().count() as i32,
        };
        Entities(vec![RichEntity::Text(span)])
    }

    fn attribution(
        name: &str,
        character_id: Option<Uuid>,
        portrait_id: Option<Uuid>,
        in_game: bool,
        color: &str,
    ) -> MessageAttributionUpdate {
        MessageAttributionUpdate {
            name: name.to_string(),
            character_id,
            portrait_id,
            in_game,
            color: color.to_string(),
        }
    }

    async fn create_position_test_message(
        pool: &sqlx::PgPool,
        channel_id: Uuid,
        space_id: Uuid,
        owner_id: &Uuid,
        text: &str,
        request_pos: Option<(i32, i32)>,
    ) -> Message {
        Message::create(
            pool,
            None,
            channel_id,
            space_id,
            owner_id,
            "GM",
            "GM",
            None,
            None,
            text,
            sample_entities(text),
            false,
            false,
            true,
            None,
            None,
            request_pos,
            "#123456".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create position test message")
    }

    fn expect_moved(outcome: MessageMoveOutcome, context: &str) -> Message {
        match outcome {
            MessageMoveOutcome::Moved { message, .. } => message,
            outcome => panic!("{context}: {outcome:?}"),
        }
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_accepts_multiple_entry_effects(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "effect_owner").await;
        let space = create_test_space(&pool, &owner, "effect_space").await;
        let channel = create_test_channel(&pool, &space, &owner, "Effects").await;
        let message = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Multiple effects",
            None,
        )
        .await;

        let mut transaction = pool.begin().await.expect("failed to begin transaction");
        let first_effect =
            EntryEffect::create(&mut transaction, space.id, space.scope_id, owner.id)
                .await
                .expect("failed to create first Entry Effect");
        let second_effect =
            EntryEffect::create(&mut transaction, space.id, space.scope_id, owner.id)
                .await
                .expect("failed to create second Entry Effect");

        let first_attachment =
            Message::attach_entry_effect(&mut transaction, message.id, owner.id, first_effect.id)
                .await
                .expect("failed to attach first Entry Effect")
                .expect("message should accept first Entry Effect");
        assert!(first_attachment.has_entry_effects);
        assert_eq!(first_attachment.rev, 1);

        let second_attachment =
            Message::attach_entry_effect(&mut transaction, message.id, owner.id, second_effect.id)
                .await
                .expect("failed to attach second Entry Effect")
                .expect("message should accept second Entry Effect");
        assert!(second_attachment.has_entry_effects);
        assert_eq!(second_attachment.rev, 2);

        assert!(
            Message::attach_entry_effect(&mut transaction, message.id, owner.id, first_effect.id,)
                .await
                .expect("failed to check duplicate attachment")
                .is_none()
        );

        let effects = EntryEffect::list_by_message_ids(&mut *transaction, space.id, &[message.id])
            .await
            .expect("failed to list Entry Effects by Message");
        assert_eq!(effects.len(), 2);
        assert!(
            effects
                .iter()
                .all(|effect| effect.message_id == Some(message.id))
        );
        transaction.commit().await.expect("failed to commit");

        let fetched = Message::get(&pool, &message.id, Some(&owner.id))
            .await
            .expect("failed to fetch Message")
            .expect("Message is missing");
        assert!(fetched.has_entry_effects);
        assert_eq!(fetched.rev, 2);

        Message::delete(&pool, &message.id, Some(&owner.id))
            .await
            .expect("delete failed")
            .expect("message should be deleted");

        // `entry_effects.message_id` carries no foreign key so that it survives here.
        let effect_message_ids: Vec<Option<Uuid>> =
            sqlx::query_scalar("SELECT message_id FROM entry_effects WHERE space_id = $1")
                .bind(space.id)
                .fetch_all(&pool)
                .await
                .expect("failed to read Entry Effects after delete");
        assert_eq!(effect_message_ids, vec![Some(message.id), Some(message.id)]);
        let archived: Uuid = sqlx::query_scalar("SELECT id FROM deleted_messages WHERE id = $1")
            .bind(message.id)
            .fetch_one(&pool)
            .await
            .expect("the effect's message is not recoverable from the archive");
        assert_eq!(archived, message.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_create_and_fetch_flow(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "owner").await;
        let other = create_test_user(&pool, "member").await;
        let bystander = create_test_user(&pool, "bystander").await;
        let space = create_test_space(&pool, &owner, "message_space").await;
        SpaceMember::add_user(&pool, &other.id, &space.id)
            .await
            .expect("failed to add member to space");
        SpaceMember::add_user(&pool, &bystander.id, &space.id)
            .await
            .expect("failed to add bystander to space");
        let channel = create_test_channel(&pool, &space, &owner, "Story Time").await;
        ChannelMember::add_user(&pool, other.id, channel.id, "Player", false)
            .await
            .expect("failed to add member to channel");
        ChannelMember::add_user(&pool, bystander.id, channel.id, "Watcher", false)
            .await
            .expect("failed to add bystander to channel");

        let mut character_transaction = pool.begin().await.expect("failed to begin Character");
        let character = Character::create(
            &mut character_transaction,
            space.id,
            owner.id,
            "Game Master",
            "game_master",
            Vec::new(),
            "",
            "#abcdef",
            AccessPolicy::Personal,
            None,
            Vec::new(),
        )
        .await
        .expect("failed to create Character");
        character_transaction
            .commit()
            .await
            .expect("failed to commit Character");

        let asset_media = Media::create(
            &pool,
            &Uuid::now_v7(),
            "image/webp",
            owner.id,
            "game_master.webp",
            "game_master.webp",
            Uuid::new_v4().simple().to_string(),
            1024,
            "test",
        )
        .await
        .expect("failed to create Asset Media");
        let mut asset_transaction = pool.begin().await.expect("failed to begin Asset");
        let asset = Asset::create(
            &mut asset_transaction,
            space.id,
            asset_media.id,
            owner.id,
            "Game Master portrait",
            crate::assets::AssetPolicy::Unlisted,
        )
        .await
        .expect("failed to create Asset");
        asset_transaction
            .commit()
            .await
            .expect("failed to commit Asset");

        let audio_media = Media::create(
            &pool,
            &Uuid::now_v7(),
            "audio/ogg",
            owner.id,
            "theme.ogg",
            "theme.ogg",
            Uuid::new_v4().simple().to_string(),
            1024,
            "test",
        )
        .await
        .expect("failed to create audio Media");
        let mut audio_asset_transaction = pool.begin().await.expect("failed to begin audio Asset");
        let audio_asset = Asset::create(
            &mut audio_asset_transaction,
            space.id,
            audio_media.id,
            owner.id,
            "Theme music",
            crate::assets::AssetPolicy::Unlisted,
        )
        .await
        .expect("failed to create audio Asset");
        audio_asset_transaction
            .commit()
            .await
            .expect("failed to commit audio Asset");
        assert!(
            Message::create(
                &pool,
                None,
                channel.id,
                space.id,
                &owner.id,
                "GM",
                "GM",
                Some(character.id),
                Some(audio_asset.id),
                "Invalid portrait",
                sample_entities("Invalid portrait"),
                true,
                false,
                true,
                None,
                None,
                None,
                "#abcdef".to_string(),
                false,
                0,
            )
            .await
            .is_err(),
            "an audio Asset must not be accepted as a Message portrait",
        );

        let text = "Hello world";
        let entities = sample_entities(text);
        let message = Message::create(
            &pool,
            None,
            channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            Some(character.id),
            Some(asset.id),
            text,
            entities.clone(),
            true,
            false,
            true,
            None,
            None,
            None,
            "#abcdef".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create message");
        assert_eq!(message.channel_id, channel.id);
        assert_eq!(message.sender_id, owner.id);
        assert_eq!(message.character_id, Some(character.id));
        assert_eq!(message.portrait_id, Some(asset.id));
        assert_eq!(message.text, text);
        assert_eq!(message.rev, 0);
        let pos_one = (message.pos_p, message.pos_q);

        let whisper_text = "Secret";
        let whisper_message = Message::create(
            &pool,
            None,
            channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            Some(character.id),
            Some(asset.id),
            whisper_text,
            sample_entities(whisper_text),
            false,
            false,
            true,
            Some(vec![other.id]),
            Some(audio_media.id),
            None,
            "preset:orange".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create whisper message");
        assert!(whisper_message.text.is_empty());
        assert_eq!(whisper_message.media_id, None);

        let fetched = Message::get(&pool, &message.id, Some(&owner.id))
            .await
            .expect("get failed")
            .expect("message not found");
        assert_eq!(fetched.text, text);

        let fetched_master = Message::get(&pool, &whisper_message.id, Some(&owner.id))
            .await
            .expect("get whisper failed")
            .expect("whisper message missing for master");
        assert_eq!(fetched_master.text, whisper_text);
        assert_eq!(fetched_master.media_id, Some(audio_media.id));
        assert_eq!(fetched_master.character_id, Some(character.id));
        assert_eq!(fetched_master.portrait_id, Some(asset.id));

        let fetched_hidden = Message::get(&pool, &whisper_message.id, Some(&bystander.id))
            .await
            .expect("get whisper for bystander failed")
            .expect("whisper message missing for bystander");
        assert!(fetched_hidden.text.is_empty());
        assert_eq!(fetched_hidden.media_id, None);
        assert_eq!(fetched_hidden.character_id, None);
        assert_eq!(fetched_hidden.portrait_id, None);

        let fetched_visible = Message::get(&pool, &whisper_message.id, Some(&other.id))
            .await
            .expect("get whisper for member failed")
            .expect("whisper message missing for member");
        assert_eq!(fetched_visible.text, whisper_text);
        assert_eq!(fetched_visible.media_id, Some(audio_media.id));
        assert_eq!(fetched_visible.character_id, Some(character.id));
        assert_eq!(fetched_visible.portrait_id, Some(asset.id));

        let mut receiver = crate::events::get_mailbox_broadcast_rx(space.id);
        crate::events::Update::message_edited(
            space.id,
            fetched_visible.clone(),
            fetched_visible.pos,
        )
        .await;
        let encoded = tokio::time::timeout(Duration::from_secs(1), receiver.recv())
            .await
            .expect("Whisper update timed out")
            .expect("Whisper update sender was dropped");
        let update: serde_json::Value =
            serde_json::from_str(encoded.as_str()).expect("Whisper update is invalid JSON");
        assert_eq!(update["body"]["message"]["text"], "");
        assert!(update["body"]["message"].get("mediaId").is_none());

        let channel_messages_for_owner =
            Message::get_by_channel(&pool, &channel.id, None, 10, Some(&owner.id))
                .await
                .expect("get_by_channel for owner failed");
        assert_eq!(channel_messages_for_owner.len(), 2);
        assert!(
            channel_messages_for_owner
                .iter()
                .any(|msg| msg.id == message.id && msg.text == text)
        );
        assert!(
            channel_messages_for_owner
                .iter()
                .any(|msg| msg.id == whisper_message.id && msg.text.is_empty())
        );

        let channel_messages_for_member =
            Message::get_by_channel(&pool, &channel.id, None, 10, Some(&other.id))
                .await
                .expect("get_by_channel for member failed");
        assert!(
            channel_messages_for_member
                .iter()
                .any(|msg| msg.id == whisper_message.id && msg.text == whisper_text)
        );

        let channel_messages_for_bystander =
            Message::get_by_channel(&pool, &channel.id, None, 10, Some(&bystander.id))
                .await
                .expect("get_by_channel for bystander failed");
        assert!(
            channel_messages_for_bystander
                .iter()
                .any(|msg| msg.id == whisper_message.id && msg.text.is_empty())
        );

        let pos_lookup = Message::query_by_pos(&pool, &channel.id, pos_one)
            .await
            .expect("query_by_pos failed")
            .expect("message not found by position");
        assert_eq!(pos_lookup.id, message.id);

        let exported = Message::export(&pool, &channel.id, false, None)
            .await
            .expect("export failed");
        assert_eq!(exported.len(), 2);

        let folded = Message::set_folded(&pool, &message.id, true, &owner.id, true)
            .await
            .expect("set_folded failed")
            .expect("message should exist");
        assert!(folded.folded);
        assert_eq!(folded.modified, message.modified);
        assert_eq!(folded.rev, message.rev + 1);

        let edited_entities = sample_entities("Updated text");
        let edited = Message::edit(
            &pool,
            owner.id,
            None,
            space.id,
            &message.id,
            "Updated text",
            edited_entities,
            true,
            None,
            None,
        )
        .await
        .expect("edit failed");
        let MessageEditOutcome::Updated {
            message: edited,
            space_id,
        } = edited
        else {
            panic!("edited message missing");
        };
        assert_eq!(space_id, space.id);
        assert_eq!(edited.text, "Updated text");
        assert_eq!(edited.character_id, Some(character.id));
        assert_eq!(edited.portrait_id, Some(asset.id));
        assert!(edited.is_action);
        assert_eq!(edited.rev, folded.rev + 1);
        assert!(edited.modified > folded.modified);

        let cleared_attribution = Message::edit(
            &pool,
            owner.id,
            Some(attribution("GM Updated", None, None, false, "char:GM")),
            space.id,
            &message.id,
            "Updated text",
            sample_entities("Updated text"),
            true,
            None,
            Some(edited.modified),
        )
        .await
        .expect("clearing message attribution failed");
        let MessageEditOutcome::Updated {
            message: cleared_attribution,
            ..
        } = cleared_attribution
        else {
            panic!("cleared message missing");
        };
        assert_eq!(cleared_attribution.character_id, None);
        assert_eq!(cleared_attribution.portrait_id, None);

        // Keep an older snapshot to model a delete request racing with a move. The
        // delete result must reflect the row at the instant the update succeeds.
        let stale_pos = cleared_attribution.pos;
        let moved = Message::move_between(
            &pool,
            owner.id,
            &message.id,
            channel.id,
            (Some((whisper_message.pos_p, whisper_message.pos_q)), None),
            Some((cleared_attribution.pos_p, cleared_attribution.pos_q)),
            None,
        )
        .await
        .expect("move before delete failed");
        let MessageMoveOutcome::Moved { message: moved, .. } = moved else {
            panic!("message should be moved before delete");
        };
        assert_ne!(moved.pos, stale_pos);

        let deleted = Message::delete(&pool, &message.id, Some(&owner.id))
            .await
            .expect("delete failed")
            .expect("message should be deleted");
        assert_eq!(deleted.id, message.id);
        assert_eq!(deleted.pos, moved.pos);

        let archived: (Uuid, Option<Uuid>, JsonValue) = sqlx::query_as(
            "SELECT channel_id, deleted_by, message FROM deleted_messages WHERE id = $1",
        )
        .bind(message.id)
        .fetch_one(&pool)
        .await
        .expect("deleted message was not archived");
        assert_eq!(archived.0, channel.id);
        assert_eq!(archived.1, Some(owner.id));
        assert_eq!(archived.2["id"], serde_json::json!(message.id));
        let pos_free: bool = sqlx::query_scalar(
            "SELECT NOT EXISTS (SELECT 1 FROM messages WHERE channel_id = $1 AND pos_p = $2 AND pos_q = $3)",
        )
        .bind(channel.id)
        .bind(deleted.pos_p)
        .bind(deleted.pos_q)
        .fetch_one(&pool)
        .await
        .expect("failed to check the archived position");
        assert!(pos_free);

        let duplicate_delete = Message::delete(&pool, &message.id, Some(&owner.id))
            .await
            .expect("duplicate delete failed");
        assert!(duplicate_delete.is_none());

        // Space administration grants deletion permission, not whisper visibility.
        SpaceMember::add_admin(&pool, &bystander.id, &space.id)
            .await
            .expect("failed to grant bystander admin");
        for (user_id, visible) in [
            (Some(&owner.id), true),      // Channel master, not a recipient.
            (Some(&other.id), true),      // Recipient, not a master.
            (Some(&bystander.id), false), // Space admin, neither master nor recipient.
            (None, false),
        ] {
            let mut transaction = pool.begin().await.expect("failed to begin delete");
            let deleted = Message::delete(&mut *transaction, &whisper_message.id, user_id)
                .await
                .expect("whisper delete failed")
                .expect("whisper should be deleted");
            assert_eq!(deleted.pos, fetched_visible.pos);
            if visible {
                assert_eq!(deleted.text, whisper_text);
                assert_eq!(deleted.media_id, fetched_visible.media_id);
                assert_eq!(
                    serde_json::to_value(&deleted.entities).unwrap(),
                    serde_json::to_value(&fetched_visible.entities).unwrap(),
                );
            } else {
                let mut expected = fetched_visible.clone();
                expected.hide(None);
                assert_eq!(
                    serde_json::to_value(&deleted).unwrap(),
                    serde_json::to_value(&expected).unwrap(),
                );
            }
            transaction
                .rollback()
                .await
                .expect("failed to roll back delete");
        }

        let excluding_masters = |recipients: Vec<Uuid>| {
            Message::create(
                &pool,
                None,
                channel.id,
                space.id,
                &bystander.id,
                "Bystander",
                "Bystander",
                None,
                None,
                whisper_text,
                sample_entities(whisper_text),
                false,
                false,
                false,
                Some(recipients),
                None,
                None,
                String::new(),
                true,
                0,
            )
        };
        assert!(excluding_masters(vec![]).await.is_err());
        for (recipients, master_can_read) in
            [(vec![other.id], false), (vec![other.id, owner.id], true)]
        {
            let whisper = excluding_masters(recipients)
                .await
                .expect("failed to create a whisper that excludes masters");
            assert!(whisper.whisper_excludes_master);
            for (user_id, visible) in [(&owner.id, master_can_read), (&other.id, true)] {
                let fetched = Message::get(&pool, &whisper.id, Some(user_id))
                    .await
                    .expect("get failed")
                    .expect("whisper missing");
                assert_eq!(!fetched.text.is_empty(), visible);
                let is_master = *user_id == owner.id;
                let folded = Message::set_folded(&pool, &whisper.id, true, user_id, is_master)
                    .await
                    .expect("fold failed")
                    .expect("whisper missing");
                assert_eq!(!folded.text.is_empty(), visible);
                let mut transaction = pool.begin().await.expect("failed to begin delete");
                let deleted = Message::delete(&mut *transaction, &whisper.id, Some(user_id))
                    .await
                    .expect("delete failed")
                    .expect("whisper should be deleted");
                assert_eq!(!deleted.text.is_empty(), visible);
                transaction
                    .rollback()
                    .await
                    .expect("failed to roll back delete");
            }
        }

        let after_delete = Message::get(&pool, &message.id, Some(&owner.id))
            .await
            .expect("get after delete failed");
        assert!(after_delete.is_none());

        let folded_after_delete = Message::set_folded(&pool, &message.id, false, &owner.id, true)
            .await
            .expect("set_folded after delete failed");
        assert!(folded_after_delete.is_none());

        let edited_after_delete = Message::edit(
            &pool,
            owner.id,
            Some(attribution("Deleted", None, None, false, "")),
            space.id,
            &message.id,
            "Deleted text",
            sample_entities("Deleted text"),
            false,
            None,
            None,
        )
        .await
        .expect("edit after delete failed");
        assert!(matches!(
            edited_after_delete,
            MessageEditOutcome::MessageNotFound
        ));

        let moved_after_delete = Message::move_between(
            &pool,
            owner.id,
            &message.id,
            channel.id,
            (Some((whisper_message.pos_p, whisper_message.pos_q)), None),
            None,
            None,
        )
        .await
        .expect("move after delete failed");
        assert!(matches!(
            moved_after_delete,
            MessageMoveOutcome::Failed(MessageMutationFailure::MessageNotFound)
        ));

        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_create_with_cold_pos_state_and_single_connection(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "single_conn_owner").await;
        let space = create_test_space(&pool, &owner, "single_conn_space").await;
        let channel = create_test_channel(&pool, &space, &owner, "Single Connection").await;
        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);

        let single_connection_pool = sqlx::postgres::PgPoolOptions::new()
            .max_connections(1)
            .acquire_timeout(Duration::from_secs(2))
            .connect_with(pool.connect_options().as_ref().clone())
            .await
            .expect("failed to create single-connection pool");

        let message = tokio::time::timeout(
            Duration::from_secs(5),
            Message::create(
                &single_connection_pool,
                None,
                channel.id,
                space.id,
                &owner.id,
                "GM",
                "GM",
                None,
                None,
                "Cold position message",
                sample_entities("Cold position message"),
                false,
                false,
                true,
                None,
                None,
                None,
                "#123456".to_string(),
                false,
                0,
            ),
        )
        .await
        .expect("message creation deadlocked with a single database connection")
        .expect("failed to create message through cold position state");

        assert_eq!(message.channel_id, channel.id);
        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_moves_accept_server_allocated_position_bounds(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "high_pos_owner").await;
        let space = create_test_space(&pool, &owner, "high_pos_space").await;
        let channel = create_test_channel(&pool, &space, &owner, "High Positions").await;
        let request_limit = crate::pos::MAX_REQUEST_POSITION;

        let at_limit = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "At request limit",
            Some((request_limit, 1)),
        )
        .await;
        let above_limit = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Server allocated above limit",
            None,
        )
        .await;
        let movable = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Movable",
            Some((request_limit - 1, 1)),
        )
        .await;

        assert_eq!((at_limit.pos_p, at_limit.pos_q), (request_limit, 1));
        assert_eq!(
            (above_limit.pos_p, above_limit.pos_q),
            (request_limit + 1, 1)
        );

        let moved_above = expect_moved(
            Message::move_between(
                &pool,
                owner.id,
                &movable.id,
                channel.id,
                (None, Some((above_limit.pos_p, above_limit.pos_q))),
                None,
                None,
            )
            .await
            .expect("move_above rejected a server-allocated position bound"),
            "move_above returned no message",
        );
        assert!(moved_above.pos > at_limit.pos && moved_above.pos < above_limit.pos);

        let moved_bottom = expect_moved(
            Message::move_between(
                &pool,
                owner.id,
                &at_limit.id,
                channel.id,
                (Some((above_limit.pos_p, above_limit.pos_q)), None),
                None,
                None,
            )
            .await
            .expect("move_bottom rejected a server-allocated position bound"),
            "move_bottom returned no message",
        );
        assert!(moved_bottom.pos > above_limit.pos);

        let moved_between = expect_moved(
            Message::move_between(
                &pool,
                owner.id,
                &moved_above.id,
                channel.id,
                (
                    Some((above_limit.pos_p, above_limit.pos_q)),
                    Some((moved_bottom.pos_p, moved_bottom.pos_q)),
                ),
                None,
                None,
            )
            .await
            .expect("move_between rejected server-allocated position bounds"),
            "move_between returned no message",
        );
        assert!(
            moved_between.pos > above_limit.pos && moved_between.pos < moved_bottom.pos,
            "moved message was not placed between its server-allocated bounds"
        );

        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_position_flow(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "owner").await;
        let space = create_test_space(&pool, &owner, "message_pos").await;
        let channel = create_test_channel(&pool, &space, &owner, "Moves").await;

        let msg1 = Message::create(
            &pool,
            None,
            channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            "Message A",
            sample_entities("Message A"),
            false,
            false,
            true,
            None,
            None,
            None,
            "#123456".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create message 1");
        let msg2 = Message::create(
            &pool,
            None,
            channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            "Message B",
            sample_entities("Message B"),
            false,
            false,
            true,
            None,
            None,
            None,
            "#123456".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create message 2");
        let msg3 = Message::create(
            &pool,
            None,
            channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            "Message C",
            sample_entities("Message C"),
            false,
            false,
            true,
            None,
            None,
            None,
            "#123456".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create message 3");

        let max_pos = Message::max_pos(&pool, &channel.id)
            .await
            .expect("max_pos failed");
        assert_eq!(max_pos.id, msg3.id);

        let moved_above = expect_moved(
            Message::move_between(
                &pool,
                owner.id,
                &msg3.id,
                channel.id,
                (None, Some((msg2.pos_p, msg2.pos_q))),
                None,
                None,
            )
            .await
            .expect("move_above errored"),
            "move_above returned none",
        );
        assert!(moved_above.pos < msg2.pos);
        assert_eq!(moved_above.rev, msg3.rev + 1);

        let moved_bottom = expect_moved(
            Message::move_between(
                &pool,
                owner.id,
                &msg1.id,
                channel.id,
                (Some((moved_above.pos_p, moved_above.pos_q)), None),
                None,
                None,
            )
            .await
            .expect("move_bottom errored"),
            "move_bottom returned none",
        );
        assert!(moved_bottom.pos > moved_above.pos);
        assert_eq!(moved_bottom.rev, msg1.rev + 1);

        let between = expect_moved(
            Message::move_between(
                &pool,
                owner.id,
                &msg2.id,
                channel.id,
                (
                    Some((moved_above.pos_p, moved_above.pos_q)),
                    Some((moved_bottom.pos_p, moved_bottom.pos_q)),
                ),
                None,
                None,
            )
            .await
            .expect("move_between errored"),
            "move_between returned none",
        );
        assert!(between.pos > moved_above.pos && between.pos < moved_bottom.pos);
        assert_eq!(between.rev, msg2.rev + 1);

        let ordered = Message::get_by_channel(&pool, &channel.id, None, 10, Some(&owner.id))
            .await
            .expect("get_by_channel after moves failed");
        assert_eq!(ordered.len(), 3);
        assert_eq!(ordered[0].id, moved_bottom.id);
        assert_eq!(ordered[1].id, between.id);
        assert_eq!(ordered[2].id, moved_above.id);

        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_move_between_requires_message_channel(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "owner").await;
        let space = create_test_space(&pool, &owner, "wrong_channel_move").await;
        let source_channel = create_test_channel(&pool, &space, &owner, "Source").await;
        let other_channel = create_test_channel(&pool, &space, &owner, "Other").await;

        let source_message = Message::create(
            &pool,
            None,
            source_channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            "Source message",
            sample_entities("Source message"),
            false,
            false,
            true,
            None,
            None,
            None,
            "#123456".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create source message");
        let other_a = Message::create(
            &pool,
            None,
            other_channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            "Other A",
            sample_entities("Other A"),
            false,
            false,
            true,
            None,
            None,
            None,
            "#123456".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create other message A");
        let other_b = Message::create(
            &pool,
            None,
            other_channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            "Other B",
            sample_entities("Other B"),
            false,
            false,
            true,
            None,
            None,
            None,
            "#123456".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create other message B");

        let moved = Message::move_between(
            &pool,
            owner.id,
            &source_message.id,
            other_channel.id,
            (
                Some((other_a.pos_p, other_a.pos_q)),
                Some((other_b.pos_p, other_b.pos_q)),
            ),
            None,
            None,
        )
        .await
        .expect("move_between errored");
        assert!(matches!(
            moved,
            MessageMoveOutcome::Failed(MessageMutationFailure::ChannelMismatch)
        ));

        let unchanged = Message::get(&pool, &source_message.id, Some(&owner.id))
            .await
            .expect("get source message failed")
            .expect("source message missing");
        assert_eq!(unchanged.channel_id, source_channel.id);
        assert_eq!(unchanged.pos_p, source_message.pos_p);
        assert_eq!(unchanged.pos_q, source_message.pos_q);
        assert_eq!(unchanged.rev, source_message.rev);

        crate::messages::MESSAGE_POSITIONS.shutdown(source_channel.id);
        crate::messages::MESSAGE_POSITIONS.shutdown(other_channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_move_authorization(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "move_owner").await;
        let member = create_test_user(&pool, "move_member").await;
        let outsider = create_test_user(&pool, "move_outsider").await;
        let space = create_test_space(&pool, &owner, "move_auth").await;
        SpaceMember::add_user(&pool, &member.id, &space.id)
            .await
            .expect("failed to add member to space");
        let channel = create_test_channel(&pool, &space, &owner, "Restricted Moves").await;
        ChannelMember::add_user(&pool, member.id, channel.id, "Player", false)
            .await
            .expect("failed to add member to channel");

        let bound = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Move bound",
            None,
        )
        .await;
        let owner_message = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Owner message",
            None,
        )
        .await;
        let original_owner_pos = (owner_message.pos_p, owner_message.pos_q);
        let move_above_range = (None, Some((bound.pos_p, bound.pos_q)));

        let member_outcome = Message::move_between(
            &pool,
            member.id,
            &owner_message.id,
            channel.id,
            move_above_range,
            Some(original_owner_pos),
            None,
        )
        .await
        .expect("member move attempt errored");
        assert!(matches!(
            member_outcome,
            MessageMoveOutcome::Failed(MessageMutationFailure::NoPermission)
        ));
        let outsider_outcome = Message::move_between(
            &pool,
            outsider.id,
            &owner_message.id,
            channel.id,
            move_above_range,
            Some(original_owner_pos),
            None,
        )
        .await
        .expect("outsider move attempt errored");
        assert!(matches!(
            outsider_outcome,
            MessageMoveOutcome::Failed(MessageMutationFailure::NoPermission)
        ));

        let owner_outcome = Message::move_between(
            &pool,
            owner.id,
            &owner_message.id,
            channel.id,
            move_above_range,
            Some(original_owner_pos),
            None,
        )
        .await
        .expect("sender move errored");
        let MessageMoveOutcome::Moved {
            message: moved_owner_message,
            space_id,
            old_pos,
        } = owner_outcome
        else {
            panic!("sender should be allowed to move their message");
        };
        assert_eq!(space_id, space.id);
        assert_eq!(old_pos, owner_message.pos);
        assert!(moved_owner_message.pos < bound.pos);

        let stale_outcome = Message::move_between(
            &pool,
            owner.id,
            &owner_message.id,
            channel.id,
            (Some((bound.pos_p, bound.pos_q)), None),
            Some(original_owner_pos),
            None,
        )
        .await
        .expect("stale move attempt errored");
        assert!(matches!(
            stale_outcome,
            MessageMoveOutcome::Failed(MessageMutationFailure::PositionChanged)
        ));

        let other_channel = create_test_channel(&pool, &space, &owner, "Other Moves").await;
        let mismatch_outcome = Message::move_between(
            &pool,
            owner.id,
            &owner_message.id,
            other_channel.id,
            move_above_range,
            None,
            None,
        )
        .await
        .expect("wrong-channel move attempt errored");
        assert!(matches!(
            mismatch_outcome,
            MessageMoveOutcome::Failed(MessageMutationFailure::ChannelMismatch)
        ));

        let member_message = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &member.id,
            "Member message",
            None,
        )
        .await;
        let master_outcome = Message::move_between(
            &pool,
            owner.id,
            &member_message.id,
            channel.id,
            (Some((bound.pos_p, bound.pos_q)), None),
            Some((member_message.pos_p, member_message.pos_q)),
            None,
        )
        .await
        .expect("master move errored");
        assert!(matches!(master_outcome, MessageMoveOutcome::Moved { .. }));

        let document_channel = Channel::create(
            &pool,
            &space.id,
            "Document Moves",
            true,
            Some("d20"),
            ChannelType::Document,
        )
        .await
        .expect("failed to create document channel");
        let document_channel = Channel::edit(
            &pool,
            &document_channel.id,
            None,
            None,
            None,
            None,
            None,
            Some(true),
            None,
            None,
        )
        .await
        .expect("failed to enable document editing");
        ChannelMember::add_user(&pool, owner.id, document_channel.id, "GM", true)
            .await
            .expect("failed to add owner to document channel");
        ChannelMember::add_user(&pool, member.id, document_channel.id, "Player", false)
            .await
            .expect("failed to add member to document channel");
        let document_a = create_position_test_message(
            &pool,
            document_channel.id,
            space.id,
            &owner.id,
            "Document A",
            None,
        )
        .await;
        let document_b = create_position_test_message(
            &pool,
            document_channel.id,
            space.id,
            &owner.id,
            "Document B",
            None,
        )
        .await;
        let document_target = create_position_test_message(
            &pool,
            document_channel.id,
            space.id,
            &owner.id,
            "Document target",
            None,
        )
        .await;
        let document_outcome = Message::move_between(
            &pool,
            member.id,
            &document_target.id,
            document_channel.id,
            (
                Some((document_a.pos_p, document_a.pos_q)),
                Some((document_b.pos_p, document_b.pos_q)),
            ),
            Some((document_target.pos_p, document_target.pos_q)),
            None,
        )
        .await
        .expect("document member move errored");
        assert!(matches!(document_outcome, MessageMoveOutcome::Moved { .. }));

        let missing_outcome = Message::move_between(
            &pool,
            owner.id,
            &Uuid::new_v4(),
            channel.id,
            move_above_range,
            None,
            None,
        )
        .await
        .expect("missing message move attempt errored");
        assert!(matches!(
            missing_outcome,
            MessageMoveOutcome::Failed(MessageMutationFailure::MessageNotFound)
        ));

        let unchanged = Message::get(&pool, &owner_message.id, Some(&owner.id))
            .await
            .expect("failed to reload owner message")
            .expect("owner message disappeared");
        assert_eq!(unchanged.pos, moved_owner_message.pos);

        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
        crate::messages::MESSAGE_POSITIONS.shutdown(other_channel.id);
        crate::messages::MESSAGE_POSITIONS.shutdown(document_channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_concurrent_message_moves_recheck_expected_position(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "move_race_owner").await;
        let space = create_test_space(&pool, &owner, "move_race").await;
        let channel = create_test_channel(&pool, &space, &owner, "Concurrent Moves").await;
        let lower_a = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Lower bound A",
            None,
        )
        .await;
        let lower_b = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Lower bound B",
            None,
        )
        .await;
        let target = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Move target",
            None,
        )
        .await;
        let upper = create_position_test_message(
            &pool,
            channel.id,
            space.id,
            &owner.id,
            "Upper bound",
            None,
        )
        .await;
        let expect_pos = Some((target.pos_p, target.pos_q));
        let race_pool = sqlx::postgres::PgPoolOptions::new()
            .max_connections(6)
            .acquire_timeout(Duration::from_secs(5))
            .connect_with(pool.connect_options().as_ref().clone())
            .await
            .expect("failed to create concurrency test pool");

        // Hold the target row so both move statements overlap while acquiring it.
        let mut blocker = race_pool.begin().await.expect("failed to begin blocker");
        let blocker_pid = sqlx::query_scalar::<_, i32>("SELECT pg_backend_pid()")
            .fetch_one(&mut *blocker)
            .await
            .expect("failed to read blocker pid");
        sqlx::query("SELECT id FROM messages WHERE id = $1 FOR UPDATE")
            .bind(target.id)
            .fetch_one(&mut *blocker)
            .await
            .expect("failed to lock target message");

        let first_pool = race_pool.clone();
        let first = tokio::spawn(async move {
            Message::move_between(
                &first_pool,
                owner.id,
                &target.id,
                channel.id,
                (None, Some((lower_a.pos_p, lower_a.pos_q))),
                expect_pos,
                None,
            )
            .await
        });
        let second_pool = race_pool.clone();
        let second = tokio::spawn(async move {
            Message::move_between(
                &second_pool,
                owner.id,
                &target.id,
                channel.id,
                (Some((upper.pos_p, upper.pos_q)), None),
                expect_pos,
                None,
            )
            .await
        });
        let third_pool = race_pool.clone();
        let third = tokio::spawn(async move {
            Message::move_between(
                &third_pool,
                owner.id,
                &target.id,
                channel.id,
                (
                    Some((lower_a.pos_p, lower_a.pos_q)),
                    Some((lower_b.pos_p, lower_b.pos_q)),
                ),
                expect_pos,
                None,
            )
            .await
        });

        let mut blocked_moves = 0;
        for _ in 0..500 {
            blocked_moves = sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM pg_stat_activity \
                 WHERE datname = current_database() \
                 AND pid <> $1 \
                 AND cardinality(pg_blocking_pids(pid)) > 0 \
                 AND query LIKE 'WITH %UPDATE%messages msg%'",
            )
            .bind(blocker_pid)
            .fetch_one(&race_pool)
            .await
            .expect("failed to inspect blocked moves");
            if blocked_moves >= 2 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        blocker
            .commit()
            .await
            .expect("failed to release target message");
        assert!(
            blocked_moves >= 2,
            "at least two moves should reach the locked target row"
        );

        let first_outcome = tokio::time::timeout(Duration::from_secs(5), first)
            .await
            .expect("first move timed out")
            .expect("first move task panicked")
            .expect("first move errored");
        let second_outcome = tokio::time::timeout(Duration::from_secs(5), second)
            .await
            .expect("second move timed out")
            .expect("second move task panicked")
            .expect("second move errored");
        let third_outcome = tokio::time::timeout(Duration::from_secs(5), third)
            .await
            .expect("third move timed out")
            .expect("third move task panicked")
            .expect("third move errored");
        let outcomes = [first_outcome, second_outcome, third_outcome];
        let moved_count = outcomes
            .iter()
            .filter(|outcome| matches!(outcome, MessageMoveOutcome::Moved { .. }))
            .count();
        let stale_count = outcomes
            .iter()
            .filter(|outcome| {
                matches!(
                    outcome,
                    MessageMoveOutcome::Failed(MessageMutationFailure::PositionChanged)
                )
            })
            .count();
        assert_eq!(
            (moved_count, stale_count),
            (1, 2),
            "only one move may consume the expected position: {outcomes:?}"
        );

        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
        race_pool.close().await;
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_edit_conflict(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "owner").await;
        let space = create_test_space(&pool, &owner, "message_edit_conflict").await;
        let channel = create_test_channel(&pool, &space, &owner, "Two Tabs").await;

        let text = "Original text";
        let message = Message::create(
            &pool,
            None,
            channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            text,
            sample_entities(text),
            false,
            false,
            true,
            None,
            None,
            None,
            "#abcdef".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create message");
        let stale_modified = message.modified;

        // Tab A submits first, using the `modified` it observed when it started editing.
        let edited_by_a = Message::edit(
            &pool,
            owner.id,
            Some(attribution("GM", None, None, false, "#abcdef")),
            space.id,
            &message.id,
            "Tab A's text",
            sample_entities("Tab A's text"),
            false,
            None,
            Some(stale_modified),
        )
        .await
        .expect("tab A's edit errored");
        let MessageEditOutcome::Updated {
            message: edited_by_a,
            space_id,
        } = edited_by_a
        else {
            panic!("tab A's edit should apply since expect_modified matched");
        };
        assert_eq!(space_id, space.id);
        assert_eq!(edited_by_a.text, "Tab A's text");
        assert!(edited_by_a.modified > stale_modified);

        // Tab B submits with the same now-stale `modified` it observed before A's edit landed.
        let edited_by_b = Message::edit(
            &pool,
            owner.id,
            Some(attribution("GM", None, None, false, "#abcdef")),
            space.id,
            &message.id,
            "Tab B's text",
            sample_entities("Tab B's text"),
            false,
            None,
            Some(stale_modified),
        )
        .await
        .expect("tab B's edit errored");
        assert!(
            matches!(edited_by_b, MessageEditOutcome::Conflict),
            "tab B's edit must be rejected instead of overwriting tab A's edit"
        );

        let current = Message::get(&pool, &message.id, Some(&owner.id))
            .await
            .expect("get failed")
            .expect("message should still exist");
        assert_eq!(
            current.text, "Tab A's text",
            "tab A's edit must survive tab B's stale, rejected submission"
        );

        // A client that doesn't send `expect_modified` (e.g. an older build) keeps working.
        let edited_without_precondition = Message::edit(
            &pool,
            owner.id,
            Some(attribution("GM", None, None, false, "#abcdef")),
            space.id,
            &message.id,
            "Tab C's text",
            sample_entities("Tab C's text"),
            false,
            None,
            None,
        )
        .await
        .expect("unconditional edit errored");
        let MessageEditOutcome::Updated {
            message: edited_without_precondition,
            space_id,
        } = edited_without_precondition
        else {
            panic!("unconditional edit should always apply");
        };
        assert_eq!(space_id, space.id);
        assert_eq!(edited_without_precondition.text, "Tab C's text");

        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_message_edit_authorization(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool, "edit_owner").await;
        let member = create_test_user(&pool, "edit_member").await;
        let outsider = create_test_user(&pool, "edit_outsider").await;
        let space = create_test_space(&pool, &owner, "edit_auth").await;
        SpaceMember::add_user(&pool, &member.id, &space.id)
            .await
            .expect("failed to add member to space");
        let channel = create_test_channel(&pool, &space, &owner, "Owner Only Editing").await;
        ChannelMember::add_user(&pool, member.id, channel.id, "Player", false)
            .await
            .expect("failed to add member to channel");
        let message = Message::create(
            &pool,
            None,
            channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            "Owner's text",
            sample_entities("Owner's text"),
            false,
            false,
            true,
            None,
            None,
            None,
            "#abcdef".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create message");

        let edit_as = |user_id| {
            Message::edit(
                &pool,
                user_id,
                Some(attribution("Player", None, None, false, "#abcdef")),
                space.id,
                &message.id,
                "Unauthorized edit",
                sample_entities("Unauthorized edit"),
                false,
                None,
                None,
            )
        };
        let member_outcome = edit_as(member.id)
            .await
            .expect("member edit attempt errored");
        assert!(matches!(member_outcome, MessageEditOutcome::NoPermission));
        let outsider_outcome = edit_as(outsider.id)
            .await
            .expect("outsider edit attempt errored");
        assert!(matches!(outsider_outcome, MessageEditOutcome::NoPermission));

        let document_channel = Channel::create(
            &pool,
            &space.id,
            "Shared Document",
            true,
            Some("d20"),
            ChannelType::Document,
        )
        .await
        .expect("failed to create document channel");
        let document_channel = Channel::edit(
            &pool,
            &document_channel.id,
            None,
            None,
            None,
            None,
            None,
            Some(true),
            None,
            None,
        )
        .await
        .expect("failed to enable document editing");
        ChannelMember::add_user(&pool, owner.id, document_channel.id, "GM", true)
            .await
            .expect("failed to add owner to document channel");
        ChannelMember::add_user(&pool, member.id, document_channel.id, "Player", false)
            .await
            .expect("failed to add member to document channel");
        let document_message = Message::create(
            &pool,
            None,
            document_channel.id,
            space.id,
            &owner.id,
            "GM",
            "GM",
            None,
            None,
            "Shared text",
            sample_entities("Shared text"),
            false,
            false,
            true,
            None,
            None,
            None,
            "#abcdef".to_string(),
            false,
            0,
        )
        .await
        .expect("failed to create document message");
        let document_outcome = Message::edit(
            &pool,
            member.id,
            Some(attribution("Player", None, None, false, "#abcdef")),
            space.id,
            &document_message.id,
            "Member edit",
            sample_entities("Member edit"),
            false,
            None,
            None,
        )
        .await
        .expect("document member edit errored");
        assert!(matches!(
            document_outcome,
            MessageEditOutcome::Updated { .. }
        ));

        let missing_outcome = Message::edit(
            &pool,
            owner.id,
            Some(attribution("GM", None, None, false, "#abcdef")),
            space.id,
            &Uuid::new_v4(),
            "Missing",
            sample_entities("Missing"),
            false,
            None,
            None,
        )
        .await
        .expect("missing message edit attempt errored");
        assert!(matches!(
            missing_outcome,
            MessageEditOutcome::MessageNotFound
        ));

        let current = Message::get(&pool, &message.id, Some(&owner.id))
            .await
            .expect("failed to reload message")
            .expect("message disappeared");
        assert_eq!(current.text, "Owner's text");

        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
        crate::messages::MESSAGE_POSITIONS.shutdown(document_channel.id);
    }

    struct IndentFixture {
        space: Space,
        channel: Channel,
        owner: User,
        member: User,
        first: Message,
        second: Message,
        third: Message,
        member_message: Message,
    }

    async fn try_create_with_indent(
        pool: &sqlx::PgPool,
        channel: &Channel,
        sender: &User,
        pos: (i32, i32),
        indent: i16,
    ) -> Result<Message, AppError> {
        Message::create(
            pool,
            None,
            channel.id,
            channel.space_id,
            &sender.id,
            "Sender",
            "Sender",
            None,
            None,
            "Hello",
            sample_entities("Hello"),
            true,
            false,
            false,
            None,
            None,
            Some(pos),
            "#123456".to_string(),
            false,
            indent,
        )
        .await
    }

    impl IndentFixture {
        async fn new(pool: &sqlx::PgPool) -> Self {
            let owner = create_test_user(pool, "indent_owner").await;
            let member = create_test_user(pool, "indent_member").await;
            let space = create_test_space(pool, &owner, "indent_space").await;
            SpaceMember::add_user(pool, &member.id, &space.id)
                .await
                .expect("failed to add member to space");
            let channel = create_test_channel(pool, &space, &owner, "Indent").await;
            ChannelMember::add_user(pool, member.id, channel.id, "Player", false)
                .await
                .expect("failed to add member to channel");
            let message = async |sender: &User, pos: (i32, i32), indent: i16| {
                try_create_with_indent(pool, &channel, sender, pos, indent)
                    .await
                    .expect("failed to create message")
            };
            Self {
                first: message(&owner, (1, 1), 0).await,
                second: message(&owner, (2, 1), 0).await,
                third: message(&owner, (4, 1), 0).await,
                member_message: message(&member, (5, 1), 3).await,
                space,
                channel,
                owner,
                member,
            }
        }

        async fn set_indent(
            &self,
            pool: &sqlx::PgPool,
            user: &User,
            message: &Message,
            indent: i16,
        ) -> Message {
            let outcome =
                Message::set_indent(pool, user.id, &message.id, self.channel.id, indent).await;
            let Ok(MessageIndentOutcome::Updated { message, space_id }) = outcome else {
                panic!("expected the indent to be updated: {outcome:?}");
            };
            assert_eq!(space_id, self.space.id);
            message
        }

        async fn move_between(
            &self,
            pool: &sqlx::PgPool,
            message: &Message,
            (before, after): (Option<&Message>, Option<&Message>),
            indent: Option<i16>,
        ) -> Message {
            let position = |message: &Message| (message.pos_p, message.pos_q);
            let outcome = Message::move_between(
                pool,
                self.owner.id,
                &message.id,
                self.channel.id,
                (before.map(position), after.map(position)),
                Some(position(message)),
                indent,
            )
            .await
            .expect("move errored");
            expect_moved(outcome, "move with indent")
        }
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_out_of_range_indent_is_rejected(pool: sqlx::PgPool) {
        let fixture = IndentFixture::new(&pool).await;
        let IndentFixture {
            channel,
            owner,
            first,
            third,
            ..
        } = &fixture;
        for indent in [-1, MAX_MESSAGE_INDENT + 1] {
            assert!(matches!(
                try_create_with_indent(&pool, channel, owner, (6, 1), indent).await,
                Err(AppError::Validation(_))
            ));
            assert!(matches!(
                Message::set_indent(&pool, owner.id, &first.id, channel.id, indent).await,
                Err(ModelError::Validation(_))
            ));
            assert!(matches!(
                Message::move_between(
                    &pool,
                    owner.id,
                    &first.id,
                    channel.id,
                    (Some((third.pos_p, third.pos_q)), None),
                    None,
                    Some(indent),
                )
                .await,
                Err(ModelError::Validation(_))
            ));
        }
        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_set_indent_classifies_failures(pool: sqlx::PgPool) {
        let fixture = IndentFixture::new(&pool).await;
        let IndentFixture {
            space,
            channel,
            owner,
            member,
            first,
            ..
        } = &fixture;
        let outsider = create_test_user(&pool, "indent_outsider").await;
        let other_channel = create_test_channel(&pool, space, owner, "OtherIndent").await;
        let set_indent = async |user: &User, message_id: Uuid, channel: &Channel| {
            Message::set_indent(&pool, user.id, &message_id, channel.id, 1)
                .await
                .expect("set_indent errored")
        };

        assert!(matches!(
            set_indent(member, first.id, channel).await,
            MessageIndentOutcome::Failed(MessageMutationFailure::NoPermission)
        ));
        assert!(matches!(
            set_indent(&outsider, first.id, channel).await,
            MessageIndentOutcome::Failed(MessageMutationFailure::NoPermission)
        ));
        assert!(matches!(
            set_indent(owner, first.id, &other_channel).await,
            MessageIndentOutcome::Failed(MessageMutationFailure::ChannelMismatch)
        ));
        assert!(matches!(
            set_indent(owner, Uuid::new_v4(), channel).await,
            MessageIndentOutcome::Failed(MessageMutationFailure::MessageNotFound)
        ));
        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_sender_and_master_can_indent_without_marking_as_modified(pool: sqlx::PgPool) {
        let fixture = IndentFixture::new(&pool).await;
        let original = &fixture.member_message;

        let by_sender = fixture
            .set_indent(&pool, &fixture.member, original, 2)
            .await;
        assert_eq!(by_sender.indent, 2);
        assert_eq!(by_sender.rev, original.rev + 1);
        assert_eq!(by_sender.modified, original.modified);

        let by_master = fixture.set_indent(&pool, &fixture.owner, original, 4).await;
        assert_eq!(by_master.indent, 4);
        assert_eq!(by_master.rev, by_sender.rev + 1);
        crate::messages::MESSAGE_POSITIONS.shutdown(fixture.channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_document_channel_members_can_indent_messages_of_others(pool: sqlx::PgPool) {
        let IndentFixture {
            space,
            channel,
            owner,
            member,
            ..
        } = IndentFixture::new(&pool).await;
        let document = Channel::create(
            &pool,
            &space.id,
            "IndentDoc",
            true,
            Some("d20"),
            ChannelType::Document,
        )
        .await
        .expect("failed to create document channel");
        let document = Channel::edit(
            &pool,
            &document.id,
            None,
            None,
            None,
            None,
            None,
            Some(true),
            None,
            None,
        )
        .await
        .expect("failed to enable document editing");
        for (user, is_master) in [(&owner, true), (&member, false)] {
            ChannelMember::add_user(&pool, user.id, document.id, "Writer", is_master)
                .await
                .expect("failed to add member to document channel");
        }
        let message = try_create_with_indent(&pool, &document, &owner, (1, 1), 0)
            .await
            .expect("failed to create document message");

        assert!(matches!(
            Message::set_indent(&pool, member.id, &message.id, document.id, 1)
                .await
                .expect("document indent errored"),
            MessageIndentOutcome::Updated { message, .. } if message.indent == 1
        ));
        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
        crate::messages::MESSAGE_POSITIONS.shutdown(document.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_move_changes_indent_only_when_given(pool: sqlx::PgPool) {
        let fixture = IndentFixture::new(&pool).await;
        let IndentFixture {
            first,
            third,
            member_message,
            ..
        } = &fixture;

        let preserved = fixture
            .move_between(&pool, member_message, (None, Some(first)), None)
            .await;
        assert_eq!(preserved.indent, 3);

        let cleared = fixture
            .move_between(&pool, &preserved, (Some(third), None), Some(0))
            .await;
        assert_eq!(cleared.indent, 0);
        crate::messages::MESSAGE_POSITIONS.shutdown(fixture.channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_move_from_stale_position_keeps_position_and_indent(pool: sqlx::PgPool) {
        let fixture = IndentFixture::new(&pool).await;
        let IndentFixture {
            channel,
            owner,
            first,
            third,
            member_message,
            ..
        } = &fixture;
        let moved = fixture
            .move_between(&pool, member_message, (None, Some(first)), None)
            .await;

        let stale_position = Some((member_message.pos_p, member_message.pos_q));
        let outcome = Message::move_between(
            &pool,
            owner.id,
            &member_message.id,
            channel.id,
            (Some((third.pos_p, third.pos_q)), None),
            stale_position,
            Some(0),
        )
        .await
        .expect("stale move errored");
        assert!(matches!(
            outcome,
            MessageMoveOutcome::Failed(MessageMutationFailure::PositionChanged)
        ));

        let reloaded = Message::get(&pool, &member_message.id, Some(&owner.id))
            .await
            .expect("reload failed")
            .expect("missing message");
        assert_eq!(reloaded.indent, moved.indent);
        assert_eq!((reloaded.pos_p, reloaded.pos_q), (moved.pos_p, moved.pos_q));
        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_move_onto_occupied_position_falls_back_with_requested_indent(
        pool: sqlx::PgPool,
    ) {
        let fixture = IndentFixture::new(&pool).await;
        let IndentFixture {
            first,
            second: occupant,
            third,
            member_message,
            ..
        } = &fixture;
        assert_eq!(
            find_intermediate(first.pos_p, first.pos_q, third.pos_p, third.pos_q).ok(),
            Some((occupant.pos_p, occupant.pos_q))
        );

        let moved = fixture
            .move_between(&pool, member_message, (Some(first), Some(third)), Some(4))
            .await;
        assert_eq!(moved.indent, 4);
        assert!(moved.pos > occupant.pos);
        crate::messages::MESSAGE_POSITIONS.shutdown(fixture.channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_move_resolving_to_own_position_still_updates_indent(pool: sqlx::PgPool) {
        let fixture = IndentFixture::new(&pool).await;
        let IndentFixture {
            first,
            second,
            third,
            ..
        } = &fixture;

        let moved = fixture
            .move_between(&pool, second, (Some(first), Some(third)), Some(2))
            .await;
        assert_eq!(moved.indent, 2);
        assert_eq!((moved.pos_p, moved.pos_q), (second.pos_p, second.pos_q));
        crate::messages::MESSAGE_POSITIONS.shutdown(fixture.channel.id);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_folding_and_editing_preserve_indent(pool: sqlx::PgPool) {
        let IndentFixture {
            space,
            channel,
            member,
            member_message,
            ..
        } = IndentFixture::new(&pool).await;

        let folded = Message::set_folded(&pool, &member_message.id, true, &member.id, true)
            .await
            .expect("fold failed")
            .expect("folded message missing");
        assert_eq!(folded.indent, member_message.indent);

        let outcome = Message::edit(
            &pool,
            member.id,
            None,
            space.id,
            &member_message.id,
            "Edited",
            sample_entities("Edited"),
            false,
            None,
            None,
        )
        .await
        .expect("edit errored");
        let MessageEditOutcome::Updated {
            message: edited, ..
        } = outcome
        else {
            panic!("expected the message to be edited: {outcome:?}");
        };
        assert_eq!(edited.indent, member_message.indent);
        crate::messages::MESSAGE_POSITIONS.shutdown(channel.id);
    }
}
