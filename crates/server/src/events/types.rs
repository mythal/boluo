use crate::channels::Channel;
use crate::channels::api::MemberWithUser;

use crate::events::context::CachedUpdates;
use crate::events::models::{StatusKind, UserStatus};
use crate::events::preview::{Preview, PreviewDiff, PreviewDiffPost, PreviewPost};
use crate::info::BasicInfo;
use crate::messages::Message;
use crate::spaces::api::SpaceWithRelated;
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;
use std::sync::atomic::AtomicU32;
use thiserror::Error;
use time::OffsetDateTime;
use tokio::spawn;
use tokio_tungstenite::tungstenite::{self, Utf8Bytes};
use tracing::Instrument as _;
use uuid::Uuid;

use super::status::StatusMap;

const ENCODE_METRICS_SAMPLE_INTERVAL: u8 = 64;

thread_local! {
    // Keep sampling off a shared atomic on the serialization hot path.
    static ENCODE_METRICS_SAMPLE_COUNTER: std::cell::Cell<u8> = const {
        std::cell::Cell::new(0)
    };
}

fn should_sample_encode_metrics() -> bool {
    ENCODE_METRICS_SAMPLE_COUNTER.with(|counter| {
        let current = counter.get();
        counter.set(current.wrapping_add(1));
        current % ENCODE_METRICS_SAMPLE_INTERVAL == 0
    })
}

pub type Seq = u32;

#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq, Default, specta::Type)]
#[serde(rename_all = "lowercase")]
pub enum UpdateEncoding {
    #[default]
    Plain,
    Gzip,
    Brotli,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct UpdateQuery {
    pub mailbox: Uuid,
    #[serde(default)]
    pub token: Option<Uuid>,
    #[serde(default)]
    #[specta(type = Option<f64>)]
    pub after: Option<i64>,
    #[serde(default)]
    pub seq: Option<Seq>,
    #[serde(default)]
    pub node: Option<u16>,
    #[serde(default)]
    pub encoding: UpdateEncoding,
    /// Some clients may keep logged in state but actually failed to authenticate.
    /// On client connecting, we need to check if the user ID matches the authenticated user.
    ///
    /// The check is optional.
    #[serde(default)]
    pub user_id: Option<Uuid>,
}

#[derive(Deserialize, Serialize, Debug, Copy, Clone, PartialEq, Eq, specta::Type, Error)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ConnectionError {
    #[error("You are attempting to retrive updates that are too early")]
    CursorTooOld,
    #[error("No permission to access mailbox")]
    NoPermission,
    #[error("Unauthenticated")]
    Unauthenticated,
    #[error("Invalid authentication token")]
    InvalidToken,
    #[error("Unexpected server error")]
    Unexpected,
    #[error("Bad request")]
    BadRequest,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE", tag = "type")]
pub enum ClientEvent {
    #[serde(rename_all = "camelCase")]
    Preview { preview: PreviewPost },
    #[serde(rename_all = "camelCase")]
    Diff { preview: PreviewDiffPost },
    #[serde(rename_all = "camelCase")]
    Status { kind: StatusKind, focus: Vec<Uuid> },
    /// A null `state` clears it.
    #[serde(rename_all = "camelCase")]
    Awareness {
        target: Uuid,
        key: String,
        state: Option<serde_json::Value>,
    },
}

#[derive(Serialize, Debug, Clone, specta::Type)]
#[serde(tag = "type")]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum UpdateBody {
    // Workaround https://github.com/Aleph-Alpha/ts-rs/issues/72
    // #[serde(rename_all = "camelCase")]
    NewMessage {
        #[serde(rename = "channelId")]
        channel_id: Uuid,
        message: Box<Message>,
        #[serde(rename = "previewId")]
        preview_id: Option<Uuid>,
    },
    MessageDeleted {
        #[serde(rename = "messageId")]
        message_id: Uuid,
        #[serde(rename = "channelId")]
        channel_id: Uuid,
        pos: f64,
    },
    MessageEdited {
        #[serde(rename = "channelId")]
        channel_id: Uuid,
        message: Box<Message>,
        #[serde(rename = "oldPos")]
        old_pos: f64,
    },
    MessagePreview {
        #[serde(rename = "channelId")]
        channel_id: Uuid,
        preview: Box<Preview>,
    },
    Diff {
        #[serde(rename = "channelId")]
        channel_id: Uuid,
        diff: Box<PreviewDiff>,
    },
    Awareness {
        sender: Uuid,
        #[serde(rename = "connectionId")]
        connection_id: Uuid,
        target: Uuid,
        key: String,
        state: Option<serde_json::Value>,
    },
    AwarenessGone {
        #[serde(rename = "connectionId")]
        connection_id: Uuid,
    },
    ChannelDeleted {
        #[serde(rename = "channelId")]
        channel_id: Uuid,
    },
    ChannelInvalidated {
        #[serde(rename = "channelId")]
        channel_id: Uuid,
    },
    ChannelEdited {
        #[serde(rename = "channelId")]
        channel_id: Uuid,
        channel: Box<Channel>,
    },
    Members {
        #[serde(rename = "channelId")]
        channel_id: Uuid,
        members: Vec<MemberWithUser>,
    },
    Initialized,
    StatusMap {
        #[serde(rename = "statusMap")]
        status_map: StatusMap,
        #[serde(rename = "spaceId")]
        space_id: Uuid,
    },
    SpaceUpdated {
        #[serde(rename = "spaceWithRelated")]
        space_with_related: Box<SpaceWithRelated>,
    },
    SpaceInvalidated {
        #[serde(rename = "spaceId")]
        space_id: Uuid,
    },
    EntryChanged {
        #[serde(rename = "scopeId")]
        scope_id: Uuid,
        #[serde(rename = "entryId")]
        entry_id: Uuid,
    },
    CharacterChanged {
        #[serde(rename = "characterId")]
        character_id: Uuid,
    },
    /// The metadata of a document changed.
    DocumentChanged {
        #[serde(rename = "documentId")]
        document_id: Uuid,
    },
    /// The content of a document changed. `seq` is its latest update.
    DocumentUpdated {
        #[serde(rename = "documentId")]
        document_id: Uuid,
        #[specta(type = f64)]
        seq: i64,
    },
    Error {
        code: ConnectionError,
        reason: String,
        span: String,
    },
    AppUpdated {
        version: String,
    },
    AppInfo {
        info: BasicInfo,
    },
}

#[derive(Debug, thiserror::Error)]
pub enum GetFromStateError {
    #[error("Failed to query updates")]
    FailedToQuery,
    /// Updates after the requested cursor were trimmed from the cache,
    /// so the client cannot resume and must reset.
    #[error("Requested updates are too early")]
    RequestedUpdatesAreTooEarly { start_at: i64 },
}

/// A cursor is provably unresumable only when updates newer than it were
/// trimmed from the cache. A cursor merely predating the mailbox instance
/// (restart or idle eviction) is ambiguous and resumes optimistically.
fn cursor_is_too_old(after: Option<i64>, cursor_floor: i64) -> bool {
    match after {
        Some(after) => after > 0 && after < cursor_floor,
        None => false,
    }
}

#[test]
fn cursor_is_too_old_only_when_trimmed_past_cursor() {
    // No trim has happened yet: every cursor can resume.
    assert!(!cursor_is_too_old(Some(100), i64::MIN));
    assert!(!cursor_is_too_old(None, 200));
    // A fresh cursor never resets.
    assert!(!cursor_is_too_old(Some(0), 200));
    assert!(!cursor_is_too_old(Some(200), 200));
    assert!(!cursor_is_too_old(Some(300), 200));
    // Updates after the cursor were trimmed.
    assert!(cursor_is_too_old(Some(199), 200));
}

impl UpdateBody {
    pub fn channel_id(&self) -> Option<Uuid> {
        use UpdateBody::*;
        match self {
            | NewMessage { channel_id, .. } => Some(*channel_id),
            | MessageDeleted { channel_id, .. } => Some(*channel_id),
            | MessageEdited { channel_id, .. } => Some(*channel_id),
            | MessagePreview { channel_id, .. } => Some(*channel_id),
            | ChannelEdited { channel_id, .. } => Some(*channel_id),
            | Members { channel_id, .. } => Some(*channel_id),
            | ChannelDeleted { channel_id } => Some(*channel_id),
            | ChannelInvalidated { channel_id } => Some(*channel_id),
            | Diff { channel_id, .. } => Some(*channel_id),

            | Initialized
            | StatusMap { .. }
            | SpaceUpdated { .. }
            | SpaceInvalidated { .. }
            | EntryChanged { .. }
            | CharacterChanged { .. }
            | DocumentChanged { .. }
            | DocumentUpdated { .. }
            | Awareness { .. }
            | AwarenessGone { .. }
            | Error { .. }
            | AppUpdated { .. }
            | AppInfo { .. } => None,
        }
    }

    pub fn message_id(&self) -> Option<Uuid> {
        use UpdateBody::*;
        match self {
            | NewMessage { message, .. } => Some(message.id),
            | MessageDeleted { message_id, .. } => Some(*message_id),
            | MessageEdited { message, .. } => Some(message.id),

            | MessagePreview { .. }
            | Diff { .. }
            | ChannelEdited { .. }
            | ChannelDeleted { .. }
            | ChannelInvalidated { .. }
            | Members { .. }
            | Initialized
            | StatusMap { .. }
            | SpaceUpdated { .. }
            | SpaceInvalidated { .. }
            | EntryChanged { .. }
            | CharacterChanged { .. }
            | DocumentChanged { .. }
            | DocumentUpdated { .. }
            | Awareness { .. }
            | AwarenessGone { .. }
            | Error { .. }
            | AppUpdated { .. }
            | AppInfo { .. } => None,
        }
    }
}

#[derive(Serialize, Debug, Clone, Copy, specta::Type)]
pub enum UpdateLifetime {
    /// Transient updates are not stored in mailbox state and cannot be resumed.
    #[serde(rename = "T")]
    Transient,
    /// Volatile updates are stored in mailbox state but are best-effort and may be replaced/pruned.
    ///
    /// Clients should treat them as non-resumable for cursor advancing (same as `Transient`),
    /// while the server may still include the latest ones in `Update::get_from_state`.
    ///
    /// Clients should can safely replay them if they receive them again.
    #[serde(rename = "V")]
    Volatile,
    /// Persistent updates are stored in mailbox state and can be resumed.
    #[serde(rename = "P")]
    Persistent,
}

impl UpdateLifetime {
    pub fn is_persistent(&self) -> bool {
        matches!(self, UpdateLifetime::Persistent)
    }
    pub fn is_transient(&self) -> bool {
        matches!(self, UpdateLifetime::Transient)
    }
    pub fn is_volatile(&self) -> bool {
        matches!(self, UpdateLifetime::Volatile)
    }
}

#[derive(Serialize, Clone, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    pub mailbox: Uuid,
    pub id: EventId,
    pub body: UpdateBody,
    /// How clients should treat this update for reconnect/cursor purposes.
    #[serde(default, skip_serializing_if = "UpdateLifetime::is_persistent")]
    pub live: UpdateLifetime,
}

impl Update {
    pub fn initialized(mailbox: Uuid) -> Update {
        Update {
            mailbox,
            id: EventId::new(),
            body: UpdateBody::Initialized,
            live: UpdateLifetime::Transient,
        }
    }

    pub fn encode(&self) -> tungstenite::Utf8Bytes {
        let started_at = should_sample_encode_metrics().then(std::time::Instant::now);
        let encoded: tungstenite::Utf8Bytes = sonic_rs::to_string(self)
            .expect("Failed to encode update")
            .into();
        if let Some(started_at) = started_at {
            let update_name = self.name();
            metrics::histogram!(
                "boluo_server_events_encode_duration_ms",
                "update" => update_name
            )
            .record(started_at.elapsed().as_secs_f64() * 1000.0);
            metrics::histogram!(
                "boluo_server_events_encoded_bytes",
                "update" => update_name
            )
            .record(encoded.len() as f64);
        }
        encoded
    }

    pub fn error(mailbox: Uuid, error: ConnectionError) -> Update {
        let span = tracing::Span::current();
        Update {
            mailbox,
            id: EventId::new(),
            body: UpdateBody::Error {
                code: error,
                reason: error.to_string(),
                span: span.id().map(|id| id.into_u64()).unwrap_or(0).to_string(),
            },
            live: UpdateLifetime::Transient,
        }
    }

    pub async fn new_message(mailbox: Uuid, mut message: Message, preview_id: Option<Uuid>) {
        message.hide(None);
        let channel_id = message.channel_id;
        let message = Box::new(message);
        Update::persistent_ordered(
            UpdateBody::NewMessage {
                message,
                channel_id,
                preview_id,
            },
            mailbox,
        )
        .await
    }

    pub async fn message_deleted(mailbox: Uuid, channel_id: Uuid, message_id: Uuid, pos: f64) {
        Update::persistent_ordered(
            UpdateBody::MessageDeleted {
                message_id,
                channel_id,
                pos,
            },
            mailbox,
        )
        .await
    }

    pub async fn message_edited(mailbox: Uuid, mut message: Message, old_pos: f64) {
        message.hide(None);
        let channel_id = message.channel_id;
        let message = Box::new(message);
        Update::persistent_ordered(
            UpdateBody::MessageEdited {
                message,
                channel_id,
                old_pos,
            },
            mailbox,
        )
        .await
    }

    pub fn channel_deleted(mailbox: Uuid, channel_id: Uuid) {
        Update::persistent(UpdateBody::ChannelDeleted { channel_id }, mailbox)
    }

    pub async fn message_preview(mailbox: Uuid, preview: Box<Preview>) {
        let channel_id = preview.channel_id;
        Update::enqueue_volatile_update(
            UpdateBody::MessagePreview {
                preview,
                channel_id,
            },
            mailbox,
        )
        .await;
    }

    pub async fn preview_diff(mailbox: Uuid, diff: PreviewDiff) {
        Update::enqueue_volatile_update(
            UpdateBody::Diff {
                channel_id: diff.payload.channel_id,
                diff: Box::new(diff),
            },
            mailbox,
        )
        .await
    }

    pub async fn status(
        space_id: Uuid,
        connection_id: Uuid,
        user_id: Uuid,
        kind: StatusKind,
        timestamp: i64,
        focus: Vec<Uuid>,
    ) -> Result<(), anyhow::Error> {
        let heartbeat = UserStatus {
            timestamp,
            kind,
            focus,
        };

        let Some(mailbox_manager) = super::context::store().get_manager(&space_id) else {
            // It's ok if the mailbox is not be created yet
            return Ok(());
        };
        mailbox_manager.update_status(connection_id, user_id, heartbeat)?;
        Ok(())
    }

    pub async fn remove_connection_presence(
        space_id: Uuid,
        connection_id: Uuid,
        user_id: Uuid,
        timestamp: i64,
    ) -> Result<(), anyhow::Error> {
        let Some(mailbox_manager) = super::context::store().get_manager(&space_id) else {
            return Ok(());
        };
        mailbox_manager
            .remove_connection_presence(connection_id, user_id, timestamp)
            .await?;
        Ok(())
    }

    pub fn push_members(space_id: Uuid, channel_id: Uuid, members: Vec<MemberWithUser>) {
        let span =
            tracing::info_span!("push_members", space_id = %space_id, channel_id = %channel_id);
        spawn(
            async move {
                Update::fire_members(space_id, channel_id, members).await;
            }
            .instrument(span),
        );
    }

    pub fn channel_edited(channel: Channel) {
        let space_id = channel.space_id;
        let channel_id = channel.id;
        Update::transient(
            space_id,
            UpdateBody::ChannelEdited {
                channel: Box::new(channel),
                channel_id,
            },
        )
    }

    // Resource IDs are intentionally broadcast to every connection in the Space. These events are
    // only invalidation hints; the REST APIs still enforce resource permissions when fetching data.
    pub fn entry_changed(space_id: Uuid, scope_id: Uuid, entry_id: Uuid) {
        Update::transient(space_id, UpdateBody::EntryChanged { scope_id, entry_id })
    }

    pub fn character_changed(space_id: Uuid, character_id: Uuid) {
        Update::transient(space_id, UpdateBody::CharacterChanged { character_id })
    }

    pub fn document_changed(space_id: Uuid, document_id: Uuid) {
        Update::transient(space_id, UpdateBody::DocumentChanged { document_id })
    }

    pub fn document_updated(space_id: Uuid, document_id: Uuid, seq: i64) {
        Update::transient(space_id, UpdateBody::DocumentUpdated { document_id, seq })
    }

    pub async fn get_from_state(
        mailbox_id: &Uuid,
        after: Option<i64>,
        seq: Option<Seq>,
        node: Option<u16>,
    ) -> Result<Vec<tungstenite::Utf8Bytes>, GetFromStateError> {
        let Some(manager) = super::context::store().get_manager(mailbox_id) else {
            // Mailboxes are created lazily by the first update, so a missing
            // mailbox (restart or idle eviction) does not prove the cursor
            // missed anything.
            return Ok(vec![]);
        };
        let updates_receiver = match manager.query_encoded_updates(after, seq, node).await {
            Ok(receiver) => receiver,
            Err(err) => {
                tracing::error!(
                    event = "event.replay.query_failed",
                    error = ?err,
                    mailbox_id = %mailbox_id,
                    "Failed to query updates for mailbox"
                );
                return Err(GetFromStateError::FailedToQuery);
            }
        };
        let CachedUpdates {
            updates,
            start_at,
            cursor_floor,
        } = match updates_receiver.await {
            Ok(Ok(updates)) => updates,
            Ok(Err(err)) => {
                tracing::error!(
                    event = "event.replay.cache_load_failed",
                    error = %err,
                    mailbox_id = %mailbox_id,
                    "Failed to load cached updates for mailbox"
                );
                return Err(GetFromStateError::FailedToQuery);
            }
            Err(err) => {
                tracing::error!(
                    event = "event.replay.receive_failed",
                    error = ?err,
                    mailbox_id = %mailbox_id,
                    "Failed to receive updates for mailbox"
                );
                return Err(GetFromStateError::FailedToQuery);
            }
        };

        let span = tracing::Span::current();
        span.record("start_at", start_at);

        if cursor_is_too_old(after, cursor_floor) {
            return Err(GetFromStateError::RequestedUpdatesAreTooEarly { start_at });
        }
        if let Some(after) = after
            && after > 0
            && after < start_at
        {
            // The cursor predates this mailbox instance; resume optimistically.
            let elapsed = crate::utils::timestamp() - after;
            metrics::histogram!("boluo_server_events_optimistic_resume_elapsed_ms")
                .record(elapsed as f64);
            if elapsed < 1000 * 60 * 20 {
                tracing::warn!(
                    event = "event.replay.cursor_before_cache",
                    mailbox_id = %mailbox_id,
                    after,
                    seq,
                    node,
                    start_at,
                    elapsed,
                    "The cursor predates the cached updates shortly after the mailbox was created"
                );
            }
        }
        if updates.is_empty() {
            return Ok(vec![]);
        }
        Ok(updates)
    }

    pub fn space_updated(ctx: &crate::context::AppContext, space_id: Uuid) {
        let span = tracing::info_span!("space_updated", space_id = %space_id);
        let ctx = ctx.clone();
        spawn(
            async move {
                match crate::spaces::handlers::space_related(&ctx, &space_id).await {
                    Ok(space_with_related) => {
                        let body = UpdateBody::SpaceUpdated {
                            space_with_related: Box::new(space_with_related),
                        };
                        Update::transient(space_id, body);
                    }
                    Err(e) => tracing::error!(
                        event = "event.space_updated.prepare_failed",
                        "There an error occurred while preparing the `space_updated` update: {}",
                        e
                    ),
                }
            }
            .instrument(span),
        );
    }

    pub fn app_info() -> Update {
        let info = BasicInfo::new();
        let body = UpdateBody::AppInfo { info };
        let mailbox = Uuid::nil();
        Update {
            mailbox,
            id: EventId::zero(),
            body,
            live: UpdateLifetime::Transient,
        }
    }

    pub(super) async fn send(mailbox: Uuid, update_encoded: Utf8Bytes) {
        let table = crate::events::get_broadcast_table().pin();
        let delivered = if let Some(tx) = table.get(&mailbox) {
            if tx.send(update_encoded).is_ok() {
                true
            } else {
                false
            }
        } else {
            false
        };
        if delivered {
            metrics::counter!(
                "boluo_server_events_broadcast_total",
                "result" => "delivered"
            )
            .increment(1);
        } else {
            metrics::counter!(
                "boluo_server_events_broadcast_total",
                "result" => "no_receivers"
            )
            .increment(1);
        }
    }

    async fn fire_members(space_id: Uuid, channel_id: Uuid, members: Vec<MemberWithUser>) {
        let payload = Update {
            mailbox: space_id,
            body: UpdateBody::Members {
                members,
                channel_id,
            },
            id: EventId::new(),
            live: UpdateLifetime::Transient,
        }
        .encode();
        Update::send(space_id, payload).await;
    }

    pub async fn transient_in_order(mailbox: Uuid, body: UpdateBody) {
        let encoded = Update {
            mailbox,
            body,
            id: EventId::new(),
            live: UpdateLifetime::Transient,
        }
        .encode();
        Update::send(mailbox, encoded).await;
    }

    /// Directly send the update to the mailbox.
    ///
    /// This is used for transient updates that are not required to be persisted.
    pub fn transient(mailbox: Uuid, body: UpdateBody) {
        let span = tracing::info_span!("Fire Transient Update", mailbox = %mailbox);
        spawn(
            async move {
                let encoded = Update {
                    mailbox,
                    body,
                    id: EventId::new(),
                    live: UpdateLifetime::Transient,
                }
                .encode();
                Update::send(mailbox, encoded).await;
            }
            .instrument(span),
        );
    }

    pub fn persistent(body: UpdateBody, mailbox: Uuid) {
        let span = tracing::info_span!("Fire Persistent Update", mailbox = %mailbox);
        spawn(
            async move {
                let mailbox_manager = super::context::store().get_or_create_manager(mailbox);
                if let Err(e) = mailbox_manager
                    .fire_update(body, UpdateLifetime::Persistent)
                    .await
                {
                    tracing::error!(
                        event = "event.mailbox.send_failed",
                        "Failed to send update to mailbox {}: {}",
                        mailbox,
                        e
                    );
                }
            }
            .instrument(span),
        );
    }

    async fn persistent_ordered(body: UpdateBody, mailbox: Uuid) {
        let mailbox_manager = super::context::store().get_or_create_manager(mailbox);
        if let Err(e) = mailbox_manager
            .fire_update(body, UpdateLifetime::Persistent)
            .await
        {
            tracing::error!(
                event = "event.mailbox.send_failed",
                "Failed to send update to mailbox {}: {}",
                mailbox,
                e
            );
        }
    }

    async fn enqueue_volatile_update(body: UpdateBody, mailbox: Uuid) {
        // WebSocket client events are sequential, so awaiting preserves keyframe/diff order.
        let mailbox_manager = super::context::store().get_or_create_manager(mailbox);
        if let Err(e) = mailbox_manager
            .fire_update(body, UpdateLifetime::Volatile)
            .await
        {
            tracing::error!(
                event = "event.mailbox.send_failed",
                mailbox_id = %mailbox,
                error = %e,
                "Failed to send volatile update to mailbox"
            );
        }
    }

    pub fn name(&self) -> &'static str {
        match &self.body {
            UpdateBody::NewMessage { .. } => "NewMessage",
            UpdateBody::MessageDeleted { .. } => "MessageDeleted",
            UpdateBody::MessageEdited { .. } => "MessageEdited",
            UpdateBody::MessagePreview { .. } => "MessagePreview",
            UpdateBody::Diff { .. } => "Diff",
            UpdateBody::ChannelDeleted { .. } => "ChannelDeleted",
            UpdateBody::ChannelInvalidated { .. } => "ChannelInvalidated",
            UpdateBody::ChannelEdited { .. } => "ChannelEdited",
            UpdateBody::Members { .. } => "Members",
            UpdateBody::Initialized => "Initialized",
            UpdateBody::StatusMap { .. } => "StatusMap",
            UpdateBody::SpaceUpdated { .. } => "SpaceUpdated",
            UpdateBody::SpaceInvalidated { .. } => "SpaceInvalidated",
            UpdateBody::EntryChanged { .. } => "EntryChanged",
            UpdateBody::CharacterChanged { .. } => "CharacterChanged",
            UpdateBody::DocumentChanged { .. } => "DocumentChanged",
            UpdateBody::DocumentUpdated { .. } => "DocumentUpdated",
            UpdateBody::Awareness { .. } => "Awareness",
            UpdateBody::AwarenessGone { .. } => "AwarenessGone",
            UpdateBody::Error { .. } => "Error",
            UpdateBody::AppUpdated { .. } => "AppUpdated",
            UpdateBody::AppInfo { .. } => "AppInfo",
        }
    }
}

static STARTUP_ID: OnceLock<u16> = OnceLock::new();

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[tokio::test]
    async fn changed_updates_broadcast_resource_ids() {
        let space_id = Uuid::new_v4();
        let character_id = Uuid::new_v4();
        let document_id = Uuid::new_v4();
        let mut receiver = crate::events::get_mailbox_broadcast_rx(space_id);

        Update::character_changed(space_id, character_id);
        let encoded = tokio::time::timeout(Duration::from_secs(1), receiver.recv())
            .await
            .expect("Character update timed out")
            .expect("Character update sender was dropped");
        let update: serde_json::Value =
            serde_json::from_str(encoded.as_str()).expect("Character update is invalid JSON");
        assert_eq!(
            update["body"],
            serde_json::json!({
                "type": "CHARACTER_CHANGED",
                "characterId": character_id,
            })
        );

        Update::document_changed(space_id, document_id);
        let encoded = tokio::time::timeout(Duration::from_secs(1), receiver.recv())
            .await
            .expect("Document update timed out")
            .expect("Document update sender was dropped");
        let update: serde_json::Value =
            serde_json::from_str(encoded.as_str()).expect("Document update is invalid JSON");
        assert_eq!(
            update["body"],
            serde_json::json!({
                "type": "DOCUMENT_CHANGED",
                "documentId": document_id,
            })
        );
    }
}

#[derive(Serialize, Debug)]
struct StartupInfo {
    startup: u16,
    version: String,
    timestamp: i64,
    machine_id: String,
    private_ip: String,
}

async fn allocate_startup_id(
    redis: &mut redis::aio::ConnectionManager,
    platform: &crate::platform::Runtime,
) -> u16 {
    use redis::AsyncCommands;

    const NODE_ID_KEY: &str = "node:startup";
    let node_id_string: String = redis
        .incr(NODE_ID_KEY, 1)
        .await
        .expect("Failed to allocate startup id");
    let parsed = node_id_string.parse::<u16>();
    if let Ok(startup_id) = parsed {
        if startup_id > 0 {
            return startup_id;
        }
        tracing::warn!(event = "event.startup_id.zero", "Startup id is 0");
    } else {
        tracing::warn!(
            event = "event.startup_id.redis_parse_failed",
            "Failed to parse startup id from redis, reset to 0. Redis value: {}",
            node_id_string
        );
    }
    let _: () = redis
        .set(NODE_ID_KEY, 0)
        .await
        .expect("Failed to reset startup id");
    let startup_id_string: String = redis
        .incr(NODE_ID_KEY, 1)
        .await
        .expect("Failed to allocate startup id");

    let startup_id = startup_id_string
        .parse::<u16>()
        .expect("Failed to parse startup id after reset");

    let node_info = StartupInfo {
        startup: startup_id,
        version: std::env::var("VERSION").unwrap_or_default(),
        timestamp: OffsetDateTime::now_utc().unix_timestamp_nanos() as i64 / 1_000_000,
        machine_id: platform.node_id().to_owned(),
        private_ip: platform.private_ip().to_owned(),
    };
    let _: () = redis
        .set(
            format!("startup:{startup_id}:info"),
            sonic_rs::to_string(&node_info).expect("Failed to serialize startup info"),
        )
        .await
        .expect("Failed to save startup information");
    startup_id
}

pub async fn initialize_startup_id(
    redis: Option<&mut redis::aio::ConnectionManager>,
    platform: &crate::platform::Runtime,
) -> u16 {
    let startup_id = match redis {
        Some(redis) => allocate_startup_id(redis, platform).await,
        None => {
            tracing::info!("Redis is not available, assuming single node environment");
            0
        }
    };
    assert!(
        STARTUP_ID.set(startup_id).is_ok(),
        "Startup ID must only be initialized once"
    );
    startup_id
}

pub fn startup_id() -> u16 {
    if cfg!(test) {
        return 0;
    }
    *STARTUP_ID
        .get()
        .expect("Startup ID must be initialized before creating events")
}

#[derive(
    Debug, Clone, Copy, Deserialize, specta::Type, Ord, PartialOrd, Eq, PartialEq, Hash, Serialize,
)]
pub struct EventId {
    /// The timestamp in milliseconds
    /// The value will not exceed 2^53 - 1, which is safe for JavaScript
    #[specta(type = f64)]
    pub timestamp: i64,
    /// Every start up will allocate a new node id. 0 is reserved for single node
    /// environment or client.
    pub node: u16,
    pub seq: Seq,
}

impl EventId {
    pub fn zero() -> EventId {
        EventId {
            timestamp: 0,
            node: 0,
            seq: 0,
        }
    }
    pub fn new() -> EventId {
        use std::sync::atomic::{AtomicI64, Ordering};
        static SEQUENCE: AtomicU32 = AtomicU32::new(Seq::MAX / 2);
        static PREV_TIMESTAMP: AtomicI64 = AtomicI64::new(0);

        let now = OffsetDateTime::now_utc();
        let mut timestamp = now.unix_timestamp_nanos() as i64 / 1_000_000;
        let seq = SEQUENCE.fetch_add(1, Ordering::Relaxed);

        if seq < Seq::MAX / 2 {
            // A wrap-around occurred
            timestamp += 1;
        }
        let prev_timestamp = PREV_TIMESTAMP.fetch_max(timestamp, Ordering::SeqCst);
        timestamp = prev_timestamp.max(timestamp);
        EventId {
            timestamp,
            node: startup_id(),
            seq,
        }
    }
}

#[test]
fn test_event_id_concurrent() {
    use std::sync::{Arc, Barrier};

    let thread_count = 8;
    let ids_per_thread = 10_000;

    let barrier = Arc::new(Barrier::new(thread_count));

    let mut handles = Vec::with_capacity(thread_count);

    for _ in 0..thread_count {
        let barrier_clone = Arc::clone(&barrier);
        let handle = std::thread::spawn(move || {
            let mut thread_ids = Vec::with_capacity(ids_per_thread);

            barrier_clone.wait();

            for _ in 0..ids_per_thread {
                thread_ids.push(EventId::new());
            }

            for i in 1..thread_ids.len() {
                assert!(thread_ids[i] > thread_ids[i - 1]);
            }

            thread_ids
        });

        handles.push(handle);
    }

    let mut all_ids = Vec::with_capacity(thread_count * ids_per_thread);
    for handle in handles {
        all_ids.extend(handle.join().unwrap());
    }

    all_ids.sort();
    for i in 1..all_ids.len() {
        assert!(all_ids[i] > all_ids[i - 1], "Event IDs are not unique");
    }
}

#[derive(Debug, Clone, Copy, Eq, PartialEq, Hash)]
pub struct ChannelUserId {
    pub channel_id: Uuid,
    pub user_id: Uuid,
}

impl ChannelUserId {
    pub fn new(channel_id: Uuid, user_id: Uuid) -> Self {
        ChannelUserId {
            channel_id,
            user_id,
        }
    }
}
