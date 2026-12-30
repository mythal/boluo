use crate::events::models::UserStatus;
use crate::events::status::StatusAction;
use crate::events::types::{ChannelUserId, Seq, UpdateBody, UpdateLifetime};
use crate::events::{StatusMap, Update};
use crate::utils::timestamp;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock as OnceCell;
use std::time::Instant;
use tokio::sync::mpsc::error::TrySendError;
use tokio_tungstenite::tungstenite::Utf8Bytes;
use tracing::Instrument;
use uuid::Uuid;

use super::types::EventId;

const ACTION_DURATION_SAMPLE_INTERVAL: u8 = 64;

#[derive(Debug, Clone)]
pub struct EncodedUpdate {
    pub update: Update,
    pub encoded: Utf8Bytes,
}

impl EncodedUpdate {
    pub fn new(update: Update) -> EncodedUpdate {
        let encoded = update.encode();
        EncodedUpdate { encoded, update }
    }
}

#[derive(Debug, Clone)]
enum StoredUpdateMeta {
    MessageEdited {
        channel_id: Uuid,
        message_id: Uuid,
        modified_us: i64,
        position_changed: bool,
        rev: i32,
    },
    MessageWithPreview {
        key: ChannelUserId,
        preview_id: Option<Uuid>,
        message_id: Uuid,
    },
    ChannelDeleted {
        channel_id: Uuid,
    },
    ChannelAndMessage {
        channel_id: Uuid,
        message_id: Uuid,
    },
    Other {
        channel_id: Option<Uuid>,
        message_id: Option<Uuid>,
    },
}

#[derive(Debug, Clone)]
struct StoredUpdate {
    encoded: Result<Utf8Bytes, Offloaded>,
    meta: StoredUpdateMeta,
}

#[derive(Debug, Clone, Copy)]
struct Offloaded;

#[derive(Debug, Clone)]
struct StoredPreview {
    id: EventId,
    encoded: Utf8Bytes,
    preview_id: Uuid,
    preview_version: u16,
}

#[derive(Debug, Clone)]
struct StoredDiff {
    id: EventId,
    encoded: Utf8Bytes,
    diff_version: u16,
}

#[derive(Debug, Clone)]
struct StoredPreviewState {
    preview: StoredPreview,
    diff: Option<StoredDiff>,
}

impl StoredUpdateMeta {
    fn from_persistent_body(body: &UpdateBody) -> StoredUpdateMeta {
        use UpdateBody::*;
        match body {
            NewMessage {
                channel_id,
                message,
                preview_id,
            } => StoredUpdateMeta::MessageWithPreview {
                key: ChannelUserId::new(*channel_id, message.sender_id),
                preview_id: *preview_id,
                message_id: message.id,
            },
            MessageDeleted {
                message_id,
                channel_id,
                ..
            } => StoredUpdateMeta::ChannelAndMessage {
                channel_id: *channel_id,
                message_id: *message_id,
            },
            MessageEdited {
                channel_id,
                message,
                old_pos,
            } => StoredUpdateMeta::MessageEdited {
                channel_id: *channel_id,
                message_id: message.id,
                modified_us: message.modified.unix_timestamp_nanos() as i64 / 1_000,
                position_changed: *old_pos != message.pos,
                rev: message.rev,
            },
            ChannelDeleted { channel_id } => StoredUpdateMeta::ChannelDeleted {
                channel_id: *channel_id,
            },
            _ => StoredUpdateMeta::Other {
                channel_id: body.channel_id(),
                message_id: body.message_id(),
            },
        }
    }
}

impl StoredUpdate {
    fn from_encoded_update(encoded_update: EncodedUpdate) -> Self {
        let meta = StoredUpdateMeta::from_persistent_body(&encoded_update.update.body);
        StoredUpdate {
            encoded: Ok(encoded_update.encoded),
            meta,
        }
    }

    fn channel_id(&self) -> Option<Uuid> {
        match &self.meta {
            StoredUpdateMeta::MessageEdited { channel_id, .. } => Some(*channel_id),
            StoredUpdateMeta::MessageWithPreview { key, .. } => Some(key.channel_id),
            StoredUpdateMeta::ChannelDeleted { channel_id } => Some(*channel_id),
            StoredUpdateMeta::ChannelAndMessage { channel_id, .. } => Some(*channel_id),
            StoredUpdateMeta::Other { channel_id, .. } => *channel_id,
        }
    }

    fn message_id(&self) -> Option<Uuid> {
        match &self.meta {
            StoredUpdateMeta::MessageEdited { message_id, .. } => Some(*message_id),
            StoredUpdateMeta::MessageWithPreview { message_id, .. } => Some(*message_id),
            StoredUpdateMeta::ChannelAndMessage { message_id, .. } => Some(*message_id),
            StoredUpdateMeta::Other { message_id, .. } => *message_id,
            StoredUpdateMeta::ChannelDeleted { .. } => None,
        }
    }
}

fn has_message_deleted_update(
    persistent_updates: &BTreeMap<EventId, StoredUpdate>,
    message_id: Uuid,
) -> bool {
    persistent_updates.values().any(|stored_update| {
        matches!(
            &stored_update.meta,
            StoredUpdateMeta::ChannelAndMessage {
                message_id: deleted_message_id,
                ..
            } if *deleted_message_id == message_id
        )
    })
}

pub enum Action {
    Query {
        after: Option<i64>,
        seq: Option<Seq>,
        node: Option<u16>,
        respond_to:
            tokio::sync::oneshot::Sender<Result<CachedUpdates, crate::disk_cache::CacheError>>,
    },
    Update {
        body: UpdateBody,
        live: UpdateLifetime,
    },
    Status(super::status::StatusAction),
}

impl Action {
    fn name(&self) -> &'static str {
        match self {
            Self::Query { .. } => "query",
            Self::Update { .. } => "update",
            Self::Status(super::status::StatusAction::Query(_)) => "status_query",
            Self::Status(super::status::StatusAction::Update { .. }) => "status_update",
            Self::Status(super::status::StatusAction::Disconnect { .. }) => "status_disconnect",
            Self::Status(super::status::StatusAction::Broadcast) => "status_broadcast",
        }
    }
}

const MAILBOX_STATE_WRITE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(16);
const MAILBOX_STATE_READ_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(2);

#[derive(Clone)]
pub struct MailboxManager {
    pub id: Uuid,
    sender: tokio::sync::mpsc::Sender<Action>,
}

impl MailboxManager {
    fn new(id: Uuid, sender: tokio::sync::mpsc::Sender<Action>) -> Self {
        MailboxManager { id, sender }
    }

    async fn send_read_action(&self, action: Action) -> Result<(), MailboxManageError> {
        let action_name = action.name();
        let action = match self.sender.try_send(action) {
            Ok(_) => {
                metrics::counter!(
                    "boluo_server_events_mailbox_actions_total",
                    "action" => action_name,
                    "result" => "immediate"
                )
                .increment(1);
                return Ok(());
            }
            Err(TrySendError::Closed(_)) => {
                metrics::counter!(
                    "boluo_server_events_mailbox_actions_total",
                    "action" => action_name,
                    "result" => "closed"
                )
                .increment(1);
                return Err(MailboxManageError::Closed);
            }
            Err(TrySendError::Full(action)) => action,
        };
        tokio::time::timeout(MAILBOX_STATE_READ_TIMEOUT, self.sender.send(action))
            .await
            .map_err(|_| {
                metrics::counter!(
                    "boluo_server_events_mailbox_actions_total",
                    "action" => action_name,
                    "result" => "timeout"
                )
                .increment(1);
                MailboxManageError::TimeOut
            })?
            .map_err(|_| {
                metrics::counter!(
                    "boluo_server_events_mailbox_actions_total",
                    "action" => action_name,
                    "result" => "closed"
                )
                .increment(1);
                MailboxManageError::Closed
            })?;
        metrics::counter!(
            "boluo_server_events_mailbox_actions_total",
            "action" => action_name,
            "result" => "waited"
        )
        .increment(1);
        Ok(())
    }

    async fn send_write_action(&self, action: Action) -> Result<(), MailboxManageError> {
        let action_name = action.name();
        let action = match self.sender.try_send(action) {
            Ok(_) => {
                metrics::counter!(
                    "boluo_server_events_mailbox_actions_total",
                    "action" => action_name,
                    "result" => "immediate"
                )
                .increment(1);
                return Ok(());
            }
            Err(TrySendError::Closed(_)) => {
                metrics::counter!(
                    "boluo_server_events_mailbox_actions_total",
                    "action" => action_name,
                    "result" => "closed"
                )
                .increment(1);
                return Err(MailboxManageError::Closed);
            }
            Err(TrySendError::Full(action)) => action,
        };
        tokio::time::timeout(MAILBOX_STATE_WRITE_TIMEOUT, self.sender.send(action))
            .await
            .map_err(|_| {
                metrics::counter!(
                    "boluo_server_events_mailbox_actions_total",
                    "action" => action_name,
                    "result" => "timeout"
                )
                .increment(1);
                MailboxManageError::TimeOut
            })?
            .map_err(|_| {
                metrics::counter!(
                    "boluo_server_events_mailbox_actions_total",
                    "action" => action_name,
                    "result" => "closed"
                )
                .increment(1);
                MailboxManageError::Closed
            })?;
        metrics::counter!(
            "boluo_server_events_mailbox_actions_total",
            "action" => action_name,
            "result" => "waited"
        )
        .increment(1);
        Ok(())
    }

    pub async fn query_encoded_updates(
        &self,
        after: Option<i64>,
        seq: Option<Seq>,
        node: Option<u16>,
    ) -> Result<
        tokio::sync::oneshot::Receiver<Result<CachedUpdates, crate::disk_cache::CacheError>>,
        MailboxManageError,
    > {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let action = Action::Query {
            after,
            seq,
            node,
            respond_to: tx,
        };
        self.send_read_action(action).await?;
        Ok(rx)
    }

    pub async fn fire_update(
        &self,
        body: UpdateBody,
        live: UpdateLifetime,
    ) -> Result<(), MailboxManageError> {
        let action = Action::Update { body, live };
        self.send_write_action(action).await
    }

    pub async fn query_status(&self) -> Result<StatusMap, MailboxManageError> {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let action = Action::Status(StatusAction::Query(tx));
        self.send_read_action(action).await?;
        rx.await.map_err(|_| MailboxManageError::Closed)
    }

    pub fn update_status(
        &self,
        connection_id: Uuid,
        user_id: Uuid,
        status: UserStatus,
    ) -> Result<(), MailboxManageError> {
        let action = Action::Status(StatusAction::Update {
            connection_id,
            user_id,
            status,
        });
        match self.sender.try_send(action) {
            Ok(()) => {
                metrics::counter!(
                    "boluo_server_events_status_updates_total",
                    "result" => "accepted"
                )
                .increment(1);
                Ok(())
            }
            Err(TrySendError::Full(_)) => {
                metrics::counter!(
                    "boluo_server_events_status_updates_total",
                    "result" => "dropped_queue_full"
                )
                .increment(1);
                Ok(())
            }
            Err(TrySendError::Closed(_)) => {
                metrics::counter!(
                    "boluo_server_events_status_updates_total",
                    "result" => "closed"
                )
                .increment(1);
                Err(MailboxManageError::Closed)
            }
        }
    }

    pub async fn remove_connection_presence(
        &self,
        connection_id: Uuid,
        user_id: Uuid,
        timestamp: i64,
    ) -> Result<(), MailboxManageError> {
        let action = Action::Status(StatusAction::Disconnect {
            connection_id,
            user_id,
            timestamp,
        });
        self.send_write_action(action).await
    }
}

pub struct CachedUpdates {
    pub updates: Vec<Utf8Bytes>,
    pub start_at: i64,
    /// Updates at or before this timestamp may have been trimmed from the
    /// cache since this mailbox started; cursors older than this cannot
    /// resume safely. Unlike `start_at`, this stays at `i64::MIN` until a
    /// trim actually happens.
    pub cursor_floor: i64,
}

#[derive(Debug, thiserror::Error)]
pub enum MailboxManageError {
    #[error("Channel closed")]
    Closed,
    #[error("Timeout")]
    TimeOut,
}

impl From<tokio::sync::mpsc::error::SendError<Action>> for MailboxManageError {
    fn from(_: tokio::sync::mpsc::error::SendError<Action>) -> Self {
        MailboxManageError::Closed
    }
}

pub struct MailBoxState {
    pub id: Uuid,
    manager: MailboxManager,
}

type PreviewMap = std::collections::HashMap<ChannelUserId, StoredPreviewState, ahash::RandomState>;

fn volatile_update_count(preview_map: &PreviewMap) -> usize {
    preview_map.len()
        + preview_map
            .values()
            .filter(|state| state.diff.is_some())
            .count()
}

fn coalesce_content_only_message_edit(
    persistent_updates: &mut BTreeMap<EventId, StoredUpdate>,
    persistent_mutation: &mut PersistentMutation,
    body: &UpdateBody,
) -> Option<EventId> {
    let UpdateBody::MessageEdited {
        channel_id,
        message,
        old_pos,
    } = body
    else {
        return None;
    };
    if *old_pos != message.pos {
        return None;
    }
    let modified_us = message.modified.unix_timestamp_nanos() as i64 / 1_000;

    let event_id = persistent_updates
        .iter()
        .rev()
        .find_map(|(event_id, stored_update)| match &stored_update.meta {
            StoredUpdateMeta::MessageEdited {
                channel_id: old_channel_id,
                message_id,
                modified_us: old_modified_us,
                position_changed: false,
                rev: old_rev,
            } if old_channel_id == channel_id
                && *message_id == message.id
                && (*old_rev < message.rev
                    || (*old_rev == message.rev && *old_modified_us < modified_us)) =>
            {
                Some(*event_id)
            }
            _ => None,
        })?;
    persistent_mutation.remove(persistent_updates, event_id);
    Some(event_id)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum OnUpdateResult {
    Broadcast,
    SkipBroadcast,
}

impl OnUpdateResult {
    fn should_broadcast(self) -> bool {
        matches!(self, OnUpdateResult::Broadcast)
    }
}

#[derive(Debug, Default)]
struct PersistentMutation {
    put: Option<EventId>,
    deletes: Vec<EventId>,
}

impl PersistentMutation {
    fn insert(
        &mut self,
        updates: &mut BTreeMap<EventId, StoredUpdate>,
        event_id: EventId,
        update: StoredUpdate,
    ) {
        debug_assert!(
            self.put.is_none(),
            "only one update may be inserted per action"
        );
        updates.insert(event_id, update);
        self.put = Some(event_id);
    }

    fn remove(&mut self, updates: &mut BTreeMap<EventId, StoredUpdate>, event_id: EventId) {
        if updates.remove(&event_id).is_some() {
            self.record_removed(event_id);
        }
    }

    fn retain(
        &mut self,
        updates: &mut BTreeMap<EventId, StoredUpdate>,
        mut keep: impl FnMut(EventId, &StoredUpdate) -> bool,
    ) {
        let put = &mut self.put;
        let deletes = &mut self.deletes;
        updates.retain(|event_id, update| {
            if keep(*event_id, update) {
                return true;
            }
            if *put == Some(*event_id) {
                *put = None;
            } else {
                deletes.push(*event_id);
            }
            false
        });
    }

    fn record_removed(&mut self, event_id: EventId) {
        if self.put == Some(event_id) {
            self.put = None;
        } else {
            self.deletes.push(event_id);
        }
    }
}

fn on_update(
    persistent_updates: &mut BTreeMap<EventId, StoredUpdate>,
    preview_map: &mut PreviewMap,
    persistent_mutation: &mut PersistentMutation,
    encoded_update: EncodedUpdate,
) -> OnUpdateResult {
    let EncodedUpdate { update, encoded } = encoded_update;
    let update_id = update.id;
    match update.body {
        UpdateBody::MessagePreview { preview, .. } => {
            let key = ChannelUserId::new(preview.channel_id, preview.sender_id);
            if let Some(state) = preview_map.get_mut(&key) {
                if state.preview.id >= update_id {
                    return OnUpdateResult::SkipBroadcast;
                }
                if state.preview.preview_id != preview.id
                    || state.preview.preview_version != preview.version
                {
                    state.diff = None;
                }
                state.preview = StoredPreview {
                    id: update_id,
                    encoded,
                    preview_id: preview.id,
                    preview_version: preview.version,
                };
            } else {
                preview_map.insert(
                    key,
                    StoredPreviewState {
                        preview: StoredPreview {
                            id: update_id,
                            encoded,
                            preview_id: preview.id,
                            preview_version: preview.version,
                        },
                        diff: None,
                    },
                );
            }
            OnUpdateResult::Broadcast
        }
        UpdateBody::Diff {
            channel_id, diff, ..
        } => {
            let key = ChannelUserId::new(channel_id, diff.sender);
            let Some(state) = preview_map.get_mut(&key) else {
                return OnUpdateResult::SkipBroadcast;
            };
            if state.preview.id >= update_id {
                return OnUpdateResult::SkipBroadcast;
            }
            if state.preview.preview_id != diff.payload.id
                || state.preview.preview_version != diff.payload.keyframe_version
            {
                return OnUpdateResult::SkipBroadcast;
            }
            if let Some(existing_diff) = &state.diff {
                if existing_diff.diff_version >= diff.payload.version {
                    return OnUpdateResult::SkipBroadcast;
                }
            }
            state.diff = Some(StoredDiff {
                id: update_id,
                encoded,
                diff_version: diff.payload.version,
            });
            OnUpdateResult::Broadcast
        }
        body => {
            let stored = StoredUpdate {
                encoded: Ok(encoded),
                meta: StoredUpdateMeta::from_persistent_body(&body),
            };
            match &stored.meta {
                StoredUpdateMeta::MessageWithPreview {
                    key,
                    preview_id,
                    message_id,
                    ..
                } => {
                    let key = *key;
                    let preview_id = *preview_id;
                    let message_id = *message_id;
                    let deleted = has_message_deleted_update(persistent_updates, message_id);
                    persistent_mutation.insert(persistent_updates, update_id, stored);
                    let preview_id = preview_id.unwrap_or_default();
                    if !preview_id.is_nil() {
                        if let std::collections::hash_map::Entry::Occupied(entry) =
                            preview_map.entry(key)
                            && entry.get().preview.preview_id == preview_id
                        {
                            entry.remove();
                        }
                    }
                    if deleted {
                        persistent_mutation.remove(persistent_updates, update_id);
                        return OnUpdateResult::SkipBroadcast;
                    }
                }
                StoredUpdateMeta::ChannelAndMessage { message_id, .. } => {
                    let message_id = *message_id;
                    persistent_mutation.retain(persistent_updates, |_, cached| {
                        cached.message_id() != Some(message_id)
                    });
                    persistent_mutation.insert(persistent_updates, update_id, stored);
                }
                StoredUpdateMeta::MessageEdited { message_id, .. } => {
                    if has_message_deleted_update(persistent_updates, *message_id) {
                        return OnUpdateResult::SkipBroadcast;
                    }
                    // Position-changing edits must remain in their original event order. An earlier
                    // content-only edit may already have been replaced before reaching this branch.
                    persistent_mutation.insert(persistent_updates, update_id, stored);
                }
                StoredUpdateMeta::ChannelDeleted { channel_id } => {
                    let channel_id = *channel_id;
                    persistent_mutation.retain(persistent_updates, |_, cached| {
                        cached.channel_id() != Some(channel_id)
                    });
                    preview_map.retain(|key, _| key.channel_id != channel_id);
                    // Keep the deletion itself replayable for reconnecting clients.
                    persistent_mutation.insert(persistent_updates, update_id, stored);
                }
                StoredUpdateMeta::Other { .. } => {
                    // Do nothing
                }
            }
            OnUpdateResult::Broadcast
        }
    }
}

fn cleanup(
    persistent_updates: &mut BTreeMap<EventId, StoredUpdate>,
    preview_map: &mut PreviewMap,
) -> Option<i64> {
    let now = timestamp();
    let mut has_been_cleaned = false;
    let mut last_removed_timestamp: Option<i64> = None;
    while persistent_updates.len() > 512 {
        if let Some((event_id, _)) = persistent_updates.pop_first() {
            last_removed_timestamp = Some(event_id.timestamp);
        }
        has_been_cleaned = true;
    }
    // Drop all persistent updates with the same timestamp as the last removed one, to avoid partial cleanup
    if let Some(removed_timestamp) = last_removed_timestamp {
        persistent_updates.retain(|event_id, _| event_id.timestamp != removed_timestamp);
    }
    let start_at = if has_been_cleaned {
        oldest_persistent_event_id(persistent_updates)
    } else {
        None
    };
    if has_been_cleaned {
        if let Some(start_at) = start_at {
            let age = now - start_at.timestamp;
            if age < 1000 * 60 * 30 {
                tracing::warn!(
                    event = "mailbox.updates.trimmed_near_head",
                    start_at = start_at.timestamp,
                    age_s = age / 1000,
                    "Mailbox updates trimmed close to current time"
                );
            }
        }
    }
    preview_map.retain(|_, state| {
        let preview = &state.preview;
        if let Some(start_at) = start_at
            && preview.id < start_at
        {
            return false;
        }
        let elapsed = now - preview.id.timestamp;
        elapsed < 1000 * 60 * 15 // 15 minutes
    });
    if preview_map.capacity() > preview_map.len().saturating_mul(2).max(64) {
        let old_capacity = preview_map.capacity();
        preview_map.shrink_to(preview_map.len().max(64));
        tracing::info!(
            "Shrinking preview map from {} to {}",
            old_capacity,
            preview_map.capacity()
        );
    }

    last_removed_timestamp.map(|removed_timestamp| removed_timestamp.saturating_add(1))
}

fn oldest_persistent_event_id(
    persistent_updates: &BTreeMap<EventId, StoredUpdate>,
) -> Option<EventId> {
    persistent_updates
        .first_key_value()
        .map(|(event_id, _)| *event_id)
}

fn cached_updates_start_at(
    persistent_updates: &BTreeMap<EventId, StoredUpdate>,
    floor: i64,
) -> i64 {
    oldest_persistent_event_id(persistent_updates)
        .map(|event_id| event_id.timestamp)
        .unwrap_or(floor)
        .max(floor)
}

fn should_include_update(
    event_id: EventId,
    after: Option<i64>,
    seq: Option<Seq>,
    node: u16,
) -> bool {
    use std::cmp::Ordering::*;

    let after = after.unwrap_or(i64::MIN);
    match event_id.timestamp.cmp(&after) {
        Less => false,
        Equal if node == event_id.node => seq.is_none_or(|seq| event_id.seq > seq),
        _ => true,
    }
}

fn collect_memory_cached_updates(
    persistent_updates: &BTreeMap<EventId, StoredUpdate>,
    preview_map: &PreviewMap,
    after: Option<i64>,
    seq: Option<Seq>,
    node: Option<u16>,
) -> Vec<(EventId, Utf8Bytes)> {
    let node = node.unwrap_or(0);
    let mut response_updates: Vec<(EventId, Utf8Bytes)> =
        Vec::with_capacity(persistent_updates.len() + volatile_update_count(preview_map));
    response_updates.extend(
        persistent_updates
            .iter()
            .filter(|&(event_id, _)| should_include_update(*event_id, after, seq, node))
            .filter_map(|(event_id, update)| {
                update
                    .encoded
                    .as_ref()
                    .ok()
                    .map(|encoded| (*event_id, encoded.clone()))
            }),
    );
    response_updates.extend(
        preview_map
            .values()
            .map(|state| &state.preview)
            .filter(|preview| should_include_update(preview.id, after, seq, node))
            .map(|preview| (preview.id, preview.encoded.clone())),
    );
    response_updates.extend(
        preview_map
            .values()
            .filter_map(|state| state.diff.as_ref())
            .filter(|diff| should_include_update(diff.id, after, seq, node))
            .map(|diff| (diff.id, diff.encoded.clone())),
    );
    response_updates.sort_unstable_by_key(|(event_id, _)| *event_id);
    response_updates
}

async fn collect_cached_updates_with_storage(
    mailbox_id: Uuid,
    persistent_updates: &BTreeMap<EventId, StoredUpdate>,
    preview_map: &PreviewMap,
    after: Option<i64>,
    seq: Option<Seq>,
    node: Option<u16>,
) -> Result<Vec<Utf8Bytes>, crate::disk_cache::CacheError> {
    let node_id = node.unwrap_or(0);
    let disk_event_ids = persistent_updates
        .iter()
        .filter(|(event_id, update)| {
            update.encoded.is_err() && should_include_update(**event_id, after, seq, node_id)
        })
        .map(|(event_id, _)| *event_id)
        .collect::<Vec<_>>();
    let mut response_updates =
        collect_memory_cached_updates(persistent_updates, preview_map, after, seq, node);
    if !disk_event_ids.is_empty() {
        response_updates.extend(crate::disk_cache::read_mailbox(mailbox_id, disk_event_ids).await?);
    }
    response_updates.sort_unstable_by_key(|(event_id, _)| *event_id);
    Ok(response_updates
        .into_iter()
        .map(|(_, encoded)| encoded)
        .collect())
}

fn offload_persistent_mutation(
    mailbox_id: Uuid,
    mutation: PersistentMutation,
    persistent_updates: &mut BTreeMap<EventId, StoredUpdate>,
) {
    let PersistentMutation { put, deletes } = mutation;
    let puts = put
        .and_then(|event_id| {
            persistent_updates
                .get(&event_id)
                .and_then(|update| update.encoded.as_ref().ok().cloned())
                .map(|encoded| (event_id, encoded))
        })
        .into_iter()
        .collect::<Vec<_>>();
    if puts.is_empty() && deletes.is_empty() {
        return;
    }
    let has_put = !puts.is_empty();
    let mutation = crate::disk_cache::MailboxMutationBatch {
        mailbox_id,
        puts,
        deletes,
    };
    match crate::disk_cache::try_mutate_mailbox(mutation) {
        Ok(()) if has_put => {
            if let Some(update) = put.and_then(|event_id| persistent_updates.get_mut(&event_id)) {
                update.encoded = Err(Offloaded);
            }
        }
        Ok(()) => {}
        Err(_) => {
            metrics::counter!("boluo_server_mailbox_cache_memory_fallback_total").increment(1);
        }
    }
}

fn delete_persistent_payloads(mailbox_id: Uuid, event_ids: impl IntoIterator<Item = EventId>) {
    let deletes = event_ids.into_iter().collect::<Vec<_>>();
    if deletes.is_empty() {
        return;
    }
    let _ = crate::disk_cache::try_mutate_mailbox(crate::disk_cache::MailboxMutationBatch {
        mailbox_id,
        puts: Vec::new(),
        deletes,
    });
}

impl MailBoxState {
    pub fn new(id: Uuid) -> Self {
        let (tx, mut rx) = tokio::sync::mpsc::channel::<Action>(1024);
        let manager = MailboxManager::new(id, tx);
        let span = tracing::info_span!("MailboxState", mailbox_id = %id);
        tokio::spawn(async move {
            let mut persistent_updates: BTreeMap<EventId, StoredUpdate> = BTreeMap::new();
            let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
            let created_at = Instant::now();
            let mut last_event_at: Option<Instant> = None;
            let mut status_state = super::status::StatusState::new(id);
            let mut broadcast_status_interval = crate::utils::cleaner_interval(12);
            let mut cleanup_interval = crate::utils::cleaner_interval(120);
            let mut cursor_floor = i64::MIN;
            let mut last_pending_actions_warned = 0;
            let action_duration_histogram = metrics::histogram!("boluo_server_events_update_duration_ms");
            let mut action_duration_sample_sequence = id.as_u128() as u8;
            loop {
                tokio::select! {
                    Some(action) = rx.recv() => {
                        let pending = rx.len();
                        if pending > 256 && (pending - last_pending_actions_warned) > 8 {
                            tracing::info!(pending, mailbox_id = %id, "Too many pending actions");
                            last_pending_actions_warned = pending;
                        }
                        let start = std::time::Instant::now();
                        match action {
                            Action::Query { after, seq, node, respond_to } => {
                                let response_updates = collect_cached_updates_with_storage(
                                    id,
                                    &persistent_updates,
                                    &preview_map,
                                    after,
                                    seq,
                                    node,
                                ).await;
                                match response_updates {
                                    Ok(response_updates) => {
                                        let _ = respond_to.send(Ok(CachedUpdates {
                                            updates: response_updates,
                                            start_at: cached_updates_start_at(
                                                &persistent_updates,
                                                cursor_floor,
                                            ),
                                            cursor_floor,
                                        }));
                                    }
                                    Err(err) => {
                                        metrics::counter!("boluo_server_mailbox_cache_query_failures_total")
                                            .increment(1);
                                        tracing::error!(
                                            event = "mailbox.disk_cache.load_failed",
                                            error = %err,
                                            mailbox_id = %id,
                                            "Failed to load mailbox updates from disk cache"
                                        );
                                        let _ = respond_to.send(Err(err));
                                    }
                                }
                            }
                            Action::Update { body, live } => {
                                last_event_at = Some(Instant::now());
                                let should_offload = matches!(live, UpdateLifetime::Persistent);
                                let mut persistent_mutation = PersistentMutation::default();
                                if matches!(live, UpdateLifetime::Persistent) {
                                    coalesce_content_only_message_edit(
                                        &mut persistent_updates,
                                        &mut persistent_mutation,
                                        &body,
                                    );
                                }
                                let mailbox_id = id;
                                let encoded_update = EncodedUpdate::new(Update {
                                    mailbox: mailbox_id,
                                    body,
                                    id: EventId::new(),
                                    live,
                                });
                                let update_name = encoded_update.update.name();
                                let encoded_for_broadcast = encoded_update.encoded.clone();
                                let should_broadcast = on_update(
                                    &mut persistent_updates,
                                    &mut preview_map,
                                    &mut persistent_mutation,
                                    encoded_update,
                                );
                                if should_offload {
                                    offload_persistent_mutation(
                                        id,
                                        persistent_mutation,
                                        &mut persistent_updates,
                                    );
                                }
                                let elapsed = start.elapsed();
                                if action_duration_sample_sequence % ACTION_DURATION_SAMPLE_INTERVAL == 0 {
                                    action_duration_histogram.record(elapsed.as_millis() as f64);
                                }
                                action_duration_sample_sequence =
                                    action_duration_sample_sequence.wrapping_add(1);
                                if elapsed > std::time::Duration::from_millis(25) {
                                    tracing::warn!(
                                        event = "mailbox.update.slow",
                                        mailbox_id = %id,
                                        update_name,
                                        "Update took too long to process: {:?}",
                                        elapsed
                                    );
                                }
                                if should_broadcast.should_broadcast() {
                                    Update::send(id, encoded_for_broadcast).await;
                                }
                            }
                            Action::Status(action) => {
                                status_state.update(action);
                            }
                        }
                    }
                    _ = broadcast_status_interval.tick() => {
                        status_state.update(StatusAction::Broadcast);
                    }
                    _ = cleanup_interval.tick() => {
                        // If there are still actions to process, skip cleanup
                        if !rx.is_empty() {
                            continue;
                        }
                        let last_activity_at = last_event_at.unwrap_or(created_at);
                        if last_activity_at.elapsed() > std::time::Duration::from_secs(60 * 60 * 2) {
                            delete_persistent_payloads(id, persistent_updates.keys().copied());
                            store().remove(id);
                            tracing::info!(mailbox_id = %id, "Mailbox state is idle, shutting down");
                            break;
                        } else {
                            let before_size =
                                persistent_updates.len() + volatile_update_count(&preview_map);
                            let before_event_ids =
                                persistent_updates.keys().copied().collect::<BTreeSet<_>>();
                            if let Some(new_floor) =
                                cleanup(&mut persistent_updates, &mut preview_map)
                            {
                                cursor_floor = cursor_floor.max(new_floor);
                            }
                            let after_event_ids =
                                persistent_updates.keys().copied().collect::<BTreeSet<_>>();
                            delete_persistent_payloads(
                                id,
                                before_event_ids.difference(&after_event_ids).copied(),
                            );
                            let after_size =
                                persistent_updates.len() + volatile_update_count(&preview_map);
                            if after_size != before_size {
                                tracing::info!(mailbox_id = %id, "Cleaned up {} updates", before_size - after_size);
                            }
                        }
                    }
                    _ = crate::shutdown::SHUTDOWN.notified() => {
                        break;
                    }
                    else => {
                        tracing::info!(mailbox_id = %id, "The channel is closed, shutting down");
                        break;
                    }
                }
            }
        }.instrument(span));

        MailBoxState { id, manager }
    }
}

pub struct Store {
    pub mailboxes: papaya::HashMap<Uuid, MailBoxState, ahash::RandomState>,
}

impl Store {
    fn new() -> Store {
        Store {
            mailboxes: papaya::HashMap::builder()
                .capacity(256)
                .hasher(ahash::RandomState::new())
                .resize_mode(papaya::ResizeMode::Blocking)
                .build(),
        }
    }

    pub fn get_manager(&self, id: &Uuid) -> Option<MailboxManager> {
        self.mailboxes
            .pin()
            .get(id)
            .map(|state| state.manager.clone())
    }

    pub fn get_or_create_manager(&self, id: Uuid) -> MailboxManager {
        self.mailboxes
            .pin()
            .get_or_insert_with(id, || {
                tracing::info!("Creating mailbox state for {}", id);
                MailBoxState::new(id)
            })
            .manager
            .clone()
    }

    pub fn mailbox_count(&self) -> usize {
        self.mailboxes.pin().len()
    }

    fn remove(&self, id: Uuid) {
        self.mailboxes.pin().remove(&id);
    }
}

static STORE: OnceCell<Store> = OnceCell::new();

pub fn store() -> &'static Store {
    STORE.get_or_init(Store::new)
}

pub fn mailbox_count() -> usize {
    store().mailbox_count()
}

pub fn mailbox_action_queue_depth() -> usize {
    store()
        .mailboxes
        .pin()
        .iter()
        .map(|(_, state)| state.manager.sender.max_capacity() - state.manager.sender.capacity())
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::preview::{Preview, PreviewDiff, PreviewDiffPost};
    use crate::messages::{Entities, Message};
    use time::OffsetDateTime;

    fn event_id(timestamp: i64, node: u16, seq: Seq) -> EventId {
        EventId {
            timestamp,
            node,
            seq,
        }
    }

    fn encoded_update(id: EventId) -> EncodedUpdate {
        EncodedUpdate::new(Update {
            mailbox: Uuid::nil(),
            id,
            body: UpdateBody::Initialized,
            live: UpdateLifetime::Persistent,
        })
    }

    fn persistent_update(id: EventId) -> StoredUpdate {
        StoredUpdate::from_encoded_update(encoded_update(id))
    }

    fn preview_state(preview: StoredPreview) -> StoredPreviewState {
        StoredPreviewState {
            preview,
            diff: None,
        }
    }

    fn preview_state_with_diff(preview: StoredPreview, diff: StoredDiff) -> StoredPreviewState {
        StoredPreviewState {
            preview,
            diff: Some(diff),
        }
    }

    fn apply_update(
        persistent_updates: &mut BTreeMap<EventId, StoredUpdate>,
        preview_map: &mut PreviewMap,
        encoded_update: EncodedUpdate,
    ) -> OnUpdateResult {
        on_update(
            persistent_updates,
            preview_map,
            &mut PersistentMutation::default(),
            encoded_update,
        )
    }

    fn message(id: Uuid, channel_id: Uuid, pos: f64, rev: i32) -> Message {
        let time = OffsetDateTime::from_unix_timestamp(1).unwrap();
        Message {
            id,
            sender_id: Uuid::from_u128(101),
            channel_id,
            parent_message_id: None,
            name: "Alice".into(),
            media_id: None,
            seed: Vec::new(),
            in_game: true,
            is_action: false,
            is_master: false,
            pinned: false,
            tags: Vec::new(),
            folded: false,
            text: "hello".to_string(),
            whisper_to_users: None,
            entities: Entities::default(),
            created: time,
            modified: time,
            pos_p: pos as i32,
            pos_q: 1,
            pos,
            color: "#000000".into(),
            rev,
            character_id: None,
            portrait_id: None,
            has_entry_effects: false,
            whisper_excludes_master: false,
        }
    }

    #[tokio::test]
    async fn ordered_preview_updates_are_cached_in_keyframe_diff_order() {
        let mailbox_id = Uuid::new_v4();
        let channel_id = Uuid::new_v4();
        let sender_id = Uuid::new_v4();
        let preview_id = Uuid::new_v4();
        let preview = Box::new(Preview {
            id: preview_id,
            version: 1,
            sender_id,
            channel_id,
            parent_message_id: None,
            name: "Alice".to_string(),
            media_id: None,
            in_game: true,
            is_action: false,
            is_master: false,
            clear: false,
            text: Some("hello".to_string()),
            whisper_to_users: None,
            entities: Entities::default(),
            pos: 1.0,
            edit_for: None,
            edit: None,
        });
        let diff = PreviewDiff {
            sender: sender_id,
            payload: PreviewDiffPost {
                channel_id,
                id: preview_id,
                keyframe_version: 1,
                version: 2,
                op: vec![],
                entities: vec![],
            },
        };

        Update::message_preview(mailbox_id, preview).await;
        Update::preview_diff(mailbox_id, diff).await;

        let manager = store().get_or_create_manager(mailbox_id);
        let cached = manager
            .query_encoded_updates(None, None, None)
            .await
            .expect("query should be enqueued")
            .await
            .expect("mailbox should answer the query")
            .expect("disk cache query should succeed");
        let update_types = cached
            .updates
            .iter()
            .map(|update| {
                let json: serde_json::Value =
                    serde_json::from_str(update.as_str()).expect("cached update should be JSON");
                json["body"]["type"]
                    .as_str()
                    .expect("cached update should have a body type")
                    .to_string()
            })
            .collect::<Vec<_>>();

        assert_eq!(update_types, ["MESSAGE_PREVIEW", "DIFF"]);
        store().remove(mailbox_id);
    }

    #[test]
    fn cached_update_filter_matches_cursor_semantics() {
        let after = Some(10);
        let node = 1;
        let seq = Some(20);

        assert!(!should_include_update(event_id(9, 1, 99), after, seq, node));
        assert!(!should_include_update(
            event_id(10, 1, 20),
            after,
            seq,
            node
        ));
        assert!(should_include_update(event_id(10, 1, 21), after, seq, node));
        assert!(should_include_update(event_id(10, 0, 1), after, seq, node));
        assert!(should_include_update(event_id(11, 1, 0), after, seq, node));
    }

    #[test]
    fn collect_cached_updates_sorts_and_filters_all_sources() {
        let older = event_id(9, 1, 99);
        let from_updates = event_id(10, 1, 21);
        let from_preview = event_id(10, 0, 1);
        let from_diff = event_id(11, 1, 0);

        let older_update = persistent_update(older);
        let update = persistent_update(from_updates);
        let preview = StoredPreview {
            id: from_preview,
            encoded: encoded_update(from_preview).encoded,
            preview_id: Uuid::from_u128(100),
            preview_version: 1,
        };
        let diff = StoredDiff {
            id: from_diff,
            encoded: encoded_update(from_diff).encoded,
            diff_version: 1,
        };

        let expected = vec![
            preview.encoded.clone(),
            update.encoded.clone().expect("test update is in memory"),
            diff.encoded.clone(),
        ];

        let mut persistent_updates = BTreeMap::new();
        persistent_updates.insert(older, older_update);
        persistent_updates.insert(from_updates, update);

        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        preview_map.insert(
            ChannelUserId::new(Uuid::nil(), Uuid::nil()),
            preview_state_with_diff(preview, diff),
        );

        let actual = collect_memory_cached_updates(
            &persistent_updates,
            &preview_map,
            Some(10),
            Some(20),
            Some(1),
        )
        .into_iter()
        .map(|(_, encoded)| encoded)
        .collect::<Vec<_>>();
        assert_eq!(actual, expected);
    }

    #[test]
    fn message_edited_cache_preserves_cross_message_order() {
        let channel_id = Uuid::from_u128(201);
        let first_message_id = Uuid::from_u128(202);
        let second_message_id = Uuid::from_u128(203);
        let event_ids = [
            event_id(100, 1, 1),
            event_id(101, 1, 1),
            event_id(102, 1, 1),
        ];
        let edits = [
            (first_message_id, 10.0, 20.0, 1),
            (second_message_id, 30.0, 10.0, 1),
            (first_message_id, 20.0, 20.0, 2),
        ];
        let mut persistent_updates = BTreeMap::new();
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());

        for (event_id, (message_id, old_pos, new_pos, rev)) in event_ids.into_iter().zip(edits) {
            let body = UpdateBody::MessageEdited {
                channel_id,
                message: Box::new(message(message_id, channel_id, new_pos, rev)),
                old_pos,
            };
            let mut persistent_mutation = PersistentMutation::default();
            assert_eq!(
                coalesce_content_only_message_edit(
                    &mut persistent_updates,
                    &mut persistent_mutation,
                    &body,
                ),
                None
            );
            let result = on_update(
                &mut persistent_updates,
                &mut preview_map,
                &mut persistent_mutation,
                EncodedUpdate::new(Update {
                    mailbox: Uuid::nil(),
                    id: event_id,
                    body,
                    live: UpdateLifetime::Persistent,
                }),
            );
            assert_eq!(result, OnUpdateResult::Broadcast);
        }

        let cached_message_ids = persistent_updates
            .values()
            .filter_map(StoredUpdate::message_id)
            .collect::<Vec<_>>();
        assert_eq!(
            cached_message_ids,
            [first_message_id, second_message_id, first_message_id]
        );
    }

    #[test]
    fn message_edited_cache_coalesces_content_only_edits() {
        let channel_id = Uuid::from_u128(204);
        let message_id = Uuid::from_u128(205);
        let first_event_id = event_id(100, 1, 1);
        let second_event_id = event_id(101, 1, 1);
        let mut persistent_updates = BTreeMap::new();
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());

        for (event_id, rev, expected_coalesced_id) in [
            (first_event_id, 1, None),
            (second_event_id, 2, Some(first_event_id)),
        ] {
            let body = UpdateBody::MessageEdited {
                channel_id,
                message: Box::new(message(message_id, channel_id, 10.0, rev)),
                old_pos: 10.0,
            };
            let mut persistent_mutation = PersistentMutation::default();
            assert_eq!(
                coalesce_content_only_message_edit(
                    &mut persistent_updates,
                    &mut persistent_mutation,
                    &body,
                ),
                expected_coalesced_id
            );
            let result = on_update(
                &mut persistent_updates,
                &mut preview_map,
                &mut persistent_mutation,
                EncodedUpdate::new(Update {
                    mailbox: Uuid::nil(),
                    id: event_id,
                    body,
                    live: UpdateLifetime::Persistent,
                }),
            );
            assert_eq!(result, OnUpdateResult::Broadcast);
        }

        assert_eq!(persistent_updates.len(), 1);
        assert!(!persistent_updates.contains_key(&first_event_id));
        assert!(persistent_updates.contains_key(&second_event_id));
    }

    #[test]
    fn on_update_skips_late_message_edited_after_delete() {
        let channel_id = Uuid::from_u128(203);
        let message_id = Uuid::from_u128(204);
        let delete_event_id = event_id(100, 1, 1);
        let edit_event_id = event_id(101, 1, 1);
        let delete_update = StoredUpdate::from_encoded_update(EncodedUpdate::new(Update {
            mailbox: Uuid::nil(),
            id: delete_event_id,
            body: UpdateBody::MessageDeleted {
                channel_id,
                message_id,
                pos: 10.0,
            },
            live: UpdateLifetime::Persistent,
        }));
        let mut persistent_updates = BTreeMap::new();
        persistent_updates.insert(delete_event_id, delete_update);
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());

        let result = apply_update(
            &mut persistent_updates,
            &mut preview_map,
            EncodedUpdate::new(Update {
                mailbox: Uuid::nil(),
                id: edit_event_id,
                body: UpdateBody::MessageEdited {
                    channel_id,
                    message: Box::new(message(message_id, channel_id, 20.0, 2)),
                    old_pos: 10.0,
                },
                live: UpdateLifetime::Persistent,
            }),
        );

        assert_eq!(result, OnUpdateResult::SkipBroadcast);
        assert_eq!(persistent_updates.len(), 1);
        assert!(persistent_updates.contains_key(&delete_event_id));
    }

    #[test]
    fn on_update_skips_late_new_message_after_delete_and_clears_preview() {
        let channel_id = Uuid::from_u128(205);
        let message_id = Uuid::from_u128(206);
        let preview_id = Uuid::from_u128(207);
        let sender_id = Uuid::from_u128(101);
        let key = ChannelUserId::new(channel_id, sender_id);
        let delete_event_id = event_id(100, 1, 1);
        let preview_event_id = event_id(100, 1, 2);
        let diff_event_id = event_id(100, 1, 3);
        let new_event_id = event_id(101, 1, 1);
        let delete_update = StoredUpdate::from_encoded_update(EncodedUpdate::new(Update {
            mailbox: Uuid::nil(),
            id: delete_event_id,
            body: UpdateBody::MessageDeleted {
                channel_id,
                message_id,
                pos: 10.0,
            },
            live: UpdateLifetime::Persistent,
        }));
        let mut persistent_updates = BTreeMap::new();
        persistent_updates.insert(delete_event_id, delete_update);
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        preview_map.insert(
            key,
            preview_state_with_diff(
                StoredPreview {
                    id: preview_event_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"MESSAGE_PREVIEW\"}"),
                    preview_id,
                    preview_version: 1,
                },
                StoredDiff {
                    id: diff_event_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"DIFF\"}"),
                    diff_version: 2,
                },
            ),
        );

        let mut persistent_mutation = PersistentMutation::default();
        let result = on_update(
            &mut persistent_updates,
            &mut preview_map,
            &mut persistent_mutation,
            EncodedUpdate::new(Update {
                mailbox: Uuid::nil(),
                id: new_event_id,
                body: UpdateBody::NewMessage {
                    channel_id,
                    message: Box::new(message(message_id, channel_id, 10.0, 0)),
                    preview_id: Some(preview_id),
                },
                live: UpdateLifetime::Persistent,
            }),
        );

        assert_eq!(result, OnUpdateResult::SkipBroadcast);
        assert_eq!(persistent_updates.len(), 1);
        assert!(persistent_updates.contains_key(&delete_event_id));
        assert!(!preview_map.contains_key(&key));
        assert_eq!(persistent_mutation.put, None);
        assert!(persistent_mutation.deletes.is_empty());
    }

    #[test]
    fn on_update_keeps_higher_diff_version_for_same_keyframe() {
        let channel_id = Uuid::from_u128(200);
        let sender_id = Uuid::from_u128(201);
        let key = ChannelUserId::new(channel_id, sender_id);
        let preview_id = Uuid::from_u128(202);
        let preview_version = 1;
        let preview_event_id = event_id(100, 1, 1);
        let newer_diff_event_id = event_id(101, 1, 1);
        let older_diff_late_event_id = event_id(102, 1, 1);

        let mut persistent_updates = BTreeMap::new();
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        preview_map.insert(
            key,
            preview_state(StoredPreview {
                id: preview_event_id,
                encoded: Utf8Bytes::from_static("{\"type\":\"MESSAGE_PREVIEW\"}"),
                preview_id,
                preview_version,
            }),
        );

        let newer_diff_update = EncodedUpdate::new(Update {
            mailbox: Uuid::nil(),
            id: newer_diff_event_id,
            body: UpdateBody::Diff {
                channel_id,
                diff: Box::new(crate::events::preview::PreviewDiff {
                    sender: sender_id,
                    payload: crate::events::preview::PreviewDiffPost {
                        channel_id,
                        id: preview_id,
                        keyframe_version: preview_version,
                        version: 3,
                        op: vec![],
                        entities: vec![],
                    },
                }),
            },
            live: UpdateLifetime::Volatile,
        });
        let first_should_broadcast =
            apply_update(&mut persistent_updates, &mut preview_map, newer_diff_update);
        assert_eq!(first_should_broadcast, OnUpdateResult::Broadcast);

        let older_diff_late_update = EncodedUpdate::new(Update {
            mailbox: Uuid::nil(),
            id: older_diff_late_event_id,
            body: UpdateBody::Diff {
                channel_id,
                diff: Box::new(crate::events::preview::PreviewDiff {
                    sender: sender_id,
                    payload: crate::events::preview::PreviewDiffPost {
                        channel_id,
                        id: preview_id,
                        keyframe_version: preview_version,
                        version: 2,
                        op: vec![],
                        entities: vec![],
                    },
                }),
            },
            live: UpdateLifetime::Volatile,
        });
        let second_should_broadcast = apply_update(
            &mut persistent_updates,
            &mut preview_map,
            older_diff_late_update,
        );
        assert_eq!(second_should_broadcast, OnUpdateResult::SkipBroadcast);

        let Some(diff) = preview_map.get(&key).and_then(|state| state.diff.as_ref()) else {
            panic!("diff should be kept for the preview keyframe");
        };
        assert_eq!(diff.id, newer_diff_event_id);
        assert_eq!(diff.diff_version, 3);
    }

    #[test]
    fn on_update_rejects_diff_without_reference_preview_for_broadcast() {
        let channel_id = Uuid::from_u128(210);
        let sender_id = Uuid::from_u128(211);
        let preview_id = Uuid::from_u128(212);

        let mut persistent_updates = BTreeMap::new();
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());

        let diff_update = EncodedUpdate::new(Update {
            mailbox: Uuid::nil(),
            id: event_id(100, 1, 1),
            body: UpdateBody::Diff {
                channel_id,
                diff: Box::new(crate::events::preview::PreviewDiff {
                    sender: sender_id,
                    payload: crate::events::preview::PreviewDiffPost {
                        channel_id,
                        id: preview_id,
                        keyframe_version: 1,
                        version: 1,
                        op: vec![],
                        entities: vec![],
                    },
                }),
            },
            live: UpdateLifetime::Volatile,
        });
        let should_broadcast = apply_update(&mut persistent_updates, &mut preview_map, diff_update);

        assert_eq!(should_broadcast, OnUpdateResult::SkipBroadcast);
        assert!(persistent_updates.is_empty());
        assert!(preview_map.is_empty());
    }

    #[test]
    fn cached_updates_start_at_honors_cursor_floor() {
        let mut persistent_updates = BTreeMap::new();
        assert_eq!(
            cached_updates_start_at(&persistent_updates, i64::MIN),
            i64::MIN
        );
        assert_eq!(cached_updates_start_at(&persistent_updates, 123), 123);

        let oldest = event_id(100, 1, 1);
        persistent_updates.insert(oldest, persistent_update(oldest));
        persistent_updates.insert(event_id(101, 1, 2), persistent_update(event_id(101, 1, 2)));
        assert_eq!(cached_updates_start_at(&persistent_updates, i64::MIN), 100);
        assert_eq!(cached_updates_start_at(&persistent_updates, 150), 150);
    }

    #[test]
    fn cleanup_removes_expired_preview_and_diff() {
        let stale_preview_id = event_id(timestamp() - (1000 * 60 * 16), 1, 1);
        let diff_event_id = event_id(timestamp(), 1, 2);
        let preview_key = ChannelUserId::new(Uuid::nil(), Uuid::from_u128(10));
        let preview_id = Uuid::from_u128(11);

        let mut persistent_updates = BTreeMap::new();
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        preview_map.insert(
            preview_key,
            preview_state_with_diff(
                StoredPreview {
                    id: stale_preview_id,
                    encoded: Utf8Bytes::from_static("{}"),
                    preview_id,
                    preview_version: 1,
                },
                StoredDiff {
                    id: diff_event_id,
                    encoded: Utf8Bytes::from_static("{}"),
                    diff_version: 1,
                },
            ),
        );

        let floor = cleanup(&mut persistent_updates, &mut preview_map);

        assert_eq!(floor, None);
        assert!(preview_map.is_empty());
        assert!(persistent_updates.is_empty());
    }

    #[test]
    fn members_event_does_not_purge_channel_cache() {
        let channel_id = Uuid::from_u128(30);
        let sender_id = Uuid::from_u128(31);
        let message_id = Uuid::from_u128(32);
        let preview_id = Uuid::from_u128(33);
        let key = ChannelUserId::new(channel_id, sender_id);

        let message_event_id = event_id(timestamp(), 1, 3);
        let preview_event_id = event_id(timestamp(), 1, 4);
        let diff_event_id = event_id(timestamp(), 1, 5);
        let members_event_id = event_id(timestamp(), 1, 6);

        let mut persistent_updates = BTreeMap::new();
        persistent_updates.insert(
            message_event_id,
            StoredUpdate {
                encoded: Ok(Utf8Bytes::from_static("{\"type\":\"NEW_MESSAGE\"}")),
                meta: StoredUpdateMeta::MessageWithPreview {
                    key,
                    preview_id: Some(preview_id),
                    message_id,
                },
            },
        );
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        preview_map.insert(
            key,
            preview_state_with_diff(
                StoredPreview {
                    id: preview_event_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"MESSAGE_PREVIEW\"}"),
                    preview_id,
                    preview_version: 1,
                },
                StoredDiff {
                    id: diff_event_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"DIFF\"}"),
                    diff_version: 1,
                },
            ),
        );

        let members_update = EncodedUpdate::new(Update {
            mailbox: Uuid::nil(),
            id: members_event_id,
            body: UpdateBody::Members {
                channel_id,
                members: vec![],
            },
            live: UpdateLifetime::Persistent,
        });
        apply_update(&mut persistent_updates, &mut preview_map, members_update);

        assert!(persistent_updates.contains_key(&message_event_id));
        assert!(!persistent_updates.contains_key(&members_event_id));
        let state = preview_map.get(&key).expect("preview state should remain");
        assert_eq!(state.preview.id, preview_event_id);
        assert_eq!(state.diff.as_ref().map(|diff| diff.id), Some(diff_event_id));
    }

    #[test]
    fn cleanup_keeps_persistent_history_when_volatile_overflows_total_cap() {
        let now = timestamp();
        let first_persistent_id = event_id(now - 20_000, 1, 1);

        let mut persistent_updates = BTreeMap::new();
        persistent_updates.insert(
            first_persistent_id,
            StoredUpdate {
                encoded: Ok(Utf8Bytes::from_static("{\"type\":\"PERSISTENT\"}")),
                meta: StoredUpdateMeta::Other {
                    channel_id: Some(Uuid::nil()),
                    message_id: None,
                },
            },
        );

        for i in 0..511u32 {
            let id = event_id(now - 19_000 + i as i64, 1, i + 2);
            persistent_updates.insert(
                id,
                StoredUpdate {
                    encoded: Ok(Utf8Bytes::from_static("{\"type\":\"PERSISTENT\"}")),
                    meta: StoredUpdateMeta::Other {
                        channel_id: Some(Uuid::nil()),
                        message_id: None,
                    },
                },
            );
        }

        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        for i in 0..40u32 {
            let event_id = event_id(now + i as i64, 1, i + 600);
            let key = ChannelUserId::new(Uuid::nil(), Uuid::from_u128(10_000 + i as u128));
            preview_map.insert(
                key,
                preview_state(StoredPreview {
                    id: event_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"MESSAGE_PREVIEW\"}"),
                    preview_id: Uuid::from_u128(20_000 + i as u128),
                    preview_version: 1,
                }),
            );
        }

        let floor = cleanup(&mut persistent_updates, &mut preview_map);

        assert_eq!(floor, None);
        let persistent_count = persistent_updates.len();
        assert_eq!(persistent_count, 512);
        assert!(persistent_updates.contains_key(&first_persistent_id));
    }

    #[test]
    fn cleanup_removes_volatile_entries_older_than_trimmed_persistent_start() {
        let now = timestamp();
        let removed_persistent_id = event_id(now - 10_000, 1, 1);
        let oldest_kept_persistent_id = event_id(now - 9_999, 1, 2);
        let volatile_key = ChannelUserId::new(Uuid::from_u128(41), Uuid::from_u128(42));
        let preview_id = Uuid::from_u128(43);

        let mut persistent_updates = BTreeMap::new();
        persistent_updates.insert(
            removed_persistent_id,
            StoredUpdate {
                encoded: Ok(Utf8Bytes::from_static("{\"type\":\"PERSISTENT_OLD\"}")),
                meta: StoredUpdateMeta::Other {
                    channel_id: Some(Uuid::nil()),
                    message_id: None,
                },
            },
        );

        for i in 0..512u32 {
            let id = event_id(now - 9_999 + i as i64, 1, i + 2);
            persistent_updates.insert(
                id,
                StoredUpdate {
                    encoded: Ok(Utf8Bytes::from_static("{\"type\":\"PERSISTENT\"}")),
                    meta: StoredUpdateMeta::Other {
                        channel_id: Some(Uuid::nil()),
                        message_id: None,
                    },
                },
            );
        }

        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        preview_map.insert(
            volatile_key,
            preview_state_with_diff(
                StoredPreview {
                    id: removed_persistent_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"MESSAGE_PREVIEW\"}"),
                    preview_id,
                    preview_version: 1,
                },
                StoredDiff {
                    id: removed_persistent_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"DIFF\"}"),
                    diff_version: 1,
                },
            ),
        );

        let floor = cleanup(&mut persistent_updates, &mut preview_map);

        assert_eq!(
            floor,
            Some(removed_persistent_id.timestamp.saturating_add(1))
        );
        assert_eq!(persistent_updates.len(), 512);
        assert!(!persistent_updates.contains_key(&removed_persistent_id));
        assert!(persistent_updates.contains_key(&oldest_kept_persistent_id));
        assert!(preview_map.is_empty());
    }

    #[test]
    fn cleanup_keeps_matching_diff_when_preview_is_valid() {
        let now = timestamp();
        let key = ChannelUserId::new(Uuid::from_u128(51), Uuid::from_u128(52));
        let preview_id = Uuid::from_u128(53);
        let preview_event_id = event_id(now - 1_000, 1, 1);
        let diff_event_id = event_id(now - 500, 1, 2);

        let mut persistent_updates = BTreeMap::new();
        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        preview_map.insert(
            key,
            preview_state_with_diff(
                StoredPreview {
                    id: preview_event_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"MESSAGE_PREVIEW\"}"),
                    preview_id,
                    preview_version: 2,
                },
                StoredDiff {
                    id: diff_event_id,
                    encoded: Utf8Bytes::from_static("{\"type\":\"DIFF\"}"),
                    diff_version: 2,
                },
            ),
        );

        let floor = cleanup(&mut persistent_updates, &mut preview_map);

        assert_eq!(floor, None);
        let state = preview_map.get(&key).expect("preview state should remain");
        assert_eq!(state.preview.id, preview_event_id);
        assert_eq!(state.diff.as_ref().map(|diff| diff.id), Some(diff_event_id));
    }

    #[test]
    fn channel_deleted_purges_only_target_channel_across_stores() {
        let channel_a = Uuid::from_u128(61);
        let channel_b = Uuid::from_u128(62);
        let sender_a = Uuid::from_u128(63);
        let sender_b = Uuid::from_u128(64);
        let key_a = ChannelUserId::new(channel_a, sender_a);
        let key_b = ChannelUserId::new(channel_b, sender_b);
        let preview_id_a = Uuid::from_u128(65);
        let preview_id_b = Uuid::from_u128(66);

        let persistent_a = event_id(timestamp(), 1, 1);
        let persistent_b = event_id(timestamp(), 1, 2);
        let deleted_event_id = event_id(timestamp(), 1, 3);

        let mut persistent_updates = BTreeMap::new();
        persistent_updates.insert(
            persistent_a,
            StoredUpdate {
                encoded: Ok(Utf8Bytes::from_static("{\"type\":\"PERSISTENT_A\"}")),
                meta: StoredUpdateMeta::Other {
                    channel_id: Some(channel_a),
                    message_id: Some(Uuid::from_u128(67)),
                },
            },
        );
        persistent_updates.insert(
            persistent_b,
            StoredUpdate {
                encoded: Ok(Utf8Bytes::from_static("{\"type\":\"PERSISTENT_B\"}")),
                meta: StoredUpdateMeta::Other {
                    channel_id: Some(channel_b),
                    message_id: Some(Uuid::from_u128(68)),
                },
            },
        );

        let mut preview_map = PreviewMap::with_hasher(ahash::RandomState::new());
        preview_map.insert(
            key_a,
            preview_state_with_diff(
                StoredPreview {
                    id: event_id(timestamp(), 1, 4),
                    encoded: Utf8Bytes::from_static("{\"type\":\"MESSAGE_PREVIEW_A\"}"),
                    preview_id: preview_id_a,
                    preview_version: 1,
                },
                StoredDiff {
                    id: event_id(timestamp(), 1, 6),
                    encoded: Utf8Bytes::from_static("{\"type\":\"DIFF_A\"}"),
                    diff_version: 1,
                },
            ),
        );
        preview_map.insert(
            key_b,
            preview_state_with_diff(
                StoredPreview {
                    id: event_id(timestamp(), 1, 5),
                    encoded: Utf8Bytes::from_static("{\"type\":\"MESSAGE_PREVIEW_B\"}"),
                    preview_id: preview_id_b,
                    preview_version: 1,
                },
                StoredDiff {
                    id: event_id(timestamp(), 1, 7),
                    encoded: Utf8Bytes::from_static("{\"type\":\"DIFF_B\"}"),
                    diff_version: 1,
                },
            ),
        );

        let channel_deleted_update = EncodedUpdate::new(Update {
            mailbox: Uuid::nil(),
            id: deleted_event_id,
            body: UpdateBody::ChannelDeleted {
                channel_id: channel_a,
            },
            live: UpdateLifetime::Persistent,
        });

        let mut persistent_mutation = PersistentMutation::default();
        on_update(
            &mut persistent_updates,
            &mut preview_map,
            &mut persistent_mutation,
            channel_deleted_update,
        );

        assert!(!persistent_updates.contains_key(&persistent_a));
        assert!(persistent_updates.contains_key(&persistent_b));
        assert!(persistent_updates.contains_key(&deleted_event_id));
        assert!(!preview_map.contains_key(&key_a));
        assert!(preview_map.contains_key(&key_b));
        assert!(preview_map[&key_b].diff.is_some());
        assert_eq!(persistent_mutation.put, Some(deleted_event_id));
        assert_eq!(persistent_mutation.deletes, [persistent_a]);
    }
}
