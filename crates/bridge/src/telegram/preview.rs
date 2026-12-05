//! Mirrors Boluo compose previews into their Telegram topic: a preview is shown
//! as a Telegram message, edited as the author types, and deleted once they send
//! or stop. Nothing is persisted.

use std::collections::HashMap;
use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result};
use frankenstein::AsyncTelegramApi;
use frankenstein::methods::{EditMessageTextParams, SendMessageParams};
use shared_types::preview::{Preview, PreviewDiff, PreviewDiffOp, PreviewDiffPost};
use tokio::sync::Mutex;
use tokio::time::Instant;
use tracing::{debug, warn};
use uuid::Uuid;

use super::{PREVIEW_PREFIX, TELEGRAM_TEXT_LIMIT, delete_message, truncate_to};
use crate::Bridge;
use crate::store::{Binding, TopicRef};

// Leave headroom for actual messages in Telegram's per-group request budget.
const PREVIEW_INTERVAL: Duration = Duration::from_secs(4);
const RETRY_DELAY: Duration = Duration::from_secs(5);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);
const PREVIEW_IDLE_TIMEOUT: Duration = Duration::from_secs(60);

/// Live compose-preview state keyed by Boluo preview id, owning its own lock.
#[derive(Default)]
pub struct PreviewTracker {
    state: Mutex<PreviewState>,
}

#[derive(Default)]
struct PreviewState {
    sessions: HashMap<Uuid, PreviewSession>,
    next_request: HashMap<i64, Instant>,
    blocked_until: Option<Instant>,
}

impl PreviewTracker {
    async fn apply_keyframe(&self, topic: TopicRef, preview: Preview) {
        let mut state = self.state.lock().await;
        let session = state
            .sessions
            .entry(preview.id)
            .or_insert_with(|| PreviewSession::new(topic));
        if preview.version < session.current_version {
            return;
        }
        session.keyframe_version = preview.version;
        session.current_version = preview.version;
        session.keyframe_name = preview.name;
        session.keyframe_text = preview.text;
        session.is_whisper = preview.whisper_to_users.is_some();
        session.clear = preview.clear;
        session.updated_at = Instant::now();
        session.body = preview_body(
            &session.keyframe_name,
            session.keyframe_text.as_deref(),
            session.is_whisper,
            session.clear,
        );
    }

    /// `None` when the diff is unknown, stale, or invalid, and should be dropped.
    async fn apply_diff(&self, patch: &PreviewDiffPost) -> Option<()> {
        let mut state = self.state.lock().await;
        let session = state.sessions.get_mut(&patch.id)?;
        if patch.keyframe_version != session.keyframe_version
            || patch.version <= session.current_version
        {
            return None;
        }
        let (text, name) = apply_diff_ops(
            session.keyframe_text.as_deref(),
            &session.keyframe_name,
            &patch.op,
        )?;
        session.current_version = patch.version;
        session.updated_at = Instant::now();
        session.body = preview_body(&name, text.as_deref(), session.is_whisper, session.clear);
        Some(())
    }

    pub(crate) async fn clear(&self, preview_id: Uuid) {
        if let Some(session) = self.state.lock().await.sessions.get_mut(&preview_id) {
            session.clear();
        }
    }
}

struct PreviewSession {
    topic: TopicRef,
    updated_at: Instant,
    attempted_at: Instant,
    /// The keyframe version that diffs are applied on top of.
    keyframe_version: u16,
    keyframe_name: String,
    keyframe_text: Option<String>,
    /// Latest applied version; updates at or below this are dropped.
    current_version: u16,
    is_whisper: bool,
    clear: bool,
    tg_message_id: Option<i32>,
    /// Rendered only when the desired preview changes, not on every worker tick.
    body: Option<String>,
    /// Last body shown, so an unchanged keyframe skips a redundant edit.
    last_body: Option<String>,
}

impl PreviewSession {
    fn new(topic: TopicRef) -> Self {
        PreviewSession {
            topic,
            updated_at: Instant::now(),
            attempted_at: Instant::now(),
            keyframe_version: 0,
            keyframe_name: String::new(),
            keyframe_text: None,
            current_version: 0,
            is_whisper: false,
            clear: false,
            tg_message_id: None,
            body: None,
            last_body: None,
        }
    }

    fn clear(&mut self) {
        self.clear = true;
        self.body = None;
    }

    fn needs_request(&self) -> bool {
        match &self.body {
            Some(body) => self.tg_message_id.is_none() || self.last_body.as_ref() != Some(body),
            None => self.tg_message_id.is_some(),
        }
    }

    fn action(&self) -> Option<PreviewAction> {
        match (&self.body, self.tg_message_id) {
            (Some(body), Some(id)) => Some(PreviewAction::Edit(id, body.clone())),
            (Some(body), None) => Some(PreviewAction::Create(body.clone())),
            (None, Some(id)) => Some(PreviewAction::Delete(id)),
            (None, None) => None,
        }
    }
}

/// What the Telegram side should do in response to a preview update.
#[derive(Debug, PartialEq, Eq)]
enum PreviewAction {
    Create(String),
    Edit(i32, String),
    Delete(i32),
}

struct PendingAction {
    preview_id: Uuid,
    topic: TopicRef,
    action: PreviewAction,
}

pub async fn sync_preview(
    bridge: &Bridge,
    binding: Binding,
    channel_id: Uuid,
    preview: Preview,
) -> Result<()> {
    if preview.sender_id == bridge.boluo.user_id() {
        return Ok(());
    }
    // A topic exists only while its channel is public, so its presence gates
    // visibility without a per-keystroke membership check against Boluo.
    let Some(topic) = bridge.store.get_topic(binding, channel_id).await? else {
        return Ok(());
    };
    bridge.previews.apply_keyframe(topic, preview).await;
    Ok(())
}

pub async fn sync_preview_diff(
    bridge: &Bridge,
    binding: Binding,
    channel_id: Uuid,
    diff: PreviewDiff,
) -> Result<()> {
    if diff.sender == bridge.boluo.user_id() {
        return Ok(());
    }
    let Some(_) = bridge.store.get_topic(binding, channel_id).await? else {
        return Ok(());
    };
    bridge.previews.apply_diff(&diff.payload).await;
    Ok(())
}

/// `None` means nothing should be shown: a whisper, or a cleared or blank preview.
fn preview_body(name: &str, text: Option<&str>, is_whisper: bool, clear: bool) -> Option<String> {
    if is_whisper || clear {
        return None;
    }
    let text = text?;
    if text.trim().is_empty() {
        return None;
    }
    Some(truncate_to(
        format!("{PREVIEW_PREFIX}{name}: {text}"),
        TELEGRAM_TEXT_LIMIT,
    ))
}

/// Replays diff ops on the keyframe to rebuild text and name. Splice indices are
/// UTF-16 code-unit offsets, matching the web client's edits.
fn apply_diff_ops(
    base_text: Option<&str>,
    base_name: &str,
    ops: &[PreviewDiffOp],
) -> Option<(Option<String>, String)> {
    let mut units: Vec<u16> = base_text
        .map(|t| t.encode_utf16().collect())
        .unwrap_or_default();
    let mut text_changed = false;
    let mut name = base_name.to_string();
    for op in ops {
        match op {
            PreviewDiffOp::Splice { i, len, text } => {
                let start = *i as usize;
                let end = start.checked_add(*len as usize)?;
                if end > units.len() {
                    return None;
                }
                units.splice(start..end, text.encode_utf16());
                text_changed = true;
            }
            PreviewDiffOp::Append { text } => {
                units.extend(text.encode_utf16());
                text_changed = true;
            }
            PreviewDiffOp::ChangeName { name: new_name } => {
                name = new_name.clone();
            }
        }
    }
    if text_changed && base_text.is_none() {
        return None;
    }
    let text = if text_changed {
        Some(String::from_utf16(&units).ok()?)
    } else {
        base_text.map(str::to_string)
    };
    Some((text, name))
}

impl PreviewState {
    fn next_action(&mut self, now: Instant) -> Option<PendingAction> {
        for session in self.sessions.values_mut() {
            if now.duration_since(session.updated_at) >= PREVIEW_IDLE_TIMEOUT {
                session.clear();
            }
        }
        self.sessions
            .retain(|_, session| !session.clear || session.tg_message_id.is_some());
        self.next_request.retain(|_, deadline| *deadline > now);
        if self.blocked_until.is_some_and(|deadline| deadline > now) {
            return None;
        }
        // Cleanup takes precedence; rotate other sessions by their last attempt
        // so a continuously typing author cannot monopolize a group.
        let preview_id = self
            .sessions
            .iter()
            .filter(|(_, session)| !self.next_request.contains_key(&session.topic.tg_chat_id))
            .filter(|(_, session)| session.needs_request())
            .min_by_key(|(_, session)| (session.body.is_some(), session.attempted_at))
            .map(|(id, _)| *id)?;
        let session = self.sessions.get_mut(&preview_id).unwrap();
        session.attempted_at = now;
        self.next_request
            .insert(session.topic.tg_chat_id, now + PREVIEW_INTERVAL);
        Some(PendingAction {
            preview_id,
            topic: session.topic,
            action: session.action()?,
        })
    }

    fn complete(&mut self, pending: &PendingAction, result: Result<i32>, now: Instant) {
        let error = match result {
            Ok(id) => {
                self.confirm(pending, id);
                return;
            }
            Err(error) => error,
        };
        match classify_error(&pending.action, &error) {
            PreviewError::AlreadyApplied(id) => {
                self.confirm(pending, id);
                return;
            }
            PreviewError::Permanent => {
                self.sessions.remove(&pending.preview_id);
                warn!(error = ?error, "preview request permanently rejected; dropping session");
                return;
            }
            PreviewError::RateLimited(delay) => self.blocked_until = Some(now + delay),
            failure @ (PreviewError::MessageMissing | PreviewError::Retry) => {
                if matches!(failure, PreviewError::MessageMissing)
                    && let Some(session) = self.sessions.get_mut(&pending.preview_id)
                {
                    session.tg_message_id = None;
                    session.last_body = None;
                }
                self.next_request
                    .insert(pending.topic.tg_chat_id, now + RETRY_DELAY);
            }
        }
        debug!(error = ?error, "preview request failed; retaining pending state for retry");
    }

    fn confirm(&mut self, pending: &PendingAction, message_id: i32) {
        let Some(session) = self.sessions.get_mut(&pending.preview_id) else {
            return;
        };
        match &pending.action {
            PreviewAction::Create(body) | PreviewAction::Edit(_, body) => {
                session.tg_message_id = Some(message_id);
                session.last_body = Some(body.clone());
            }
            PreviewAction::Delete(_) => {
                session.tg_message_id = None;
                session.last_body = None;
            }
        }
    }
}

enum PreviewError {
    Retry,
    RateLimited(Duration),
    AlreadyApplied(i32),
    MessageMissing,
    Permanent,
}

fn classify_error(action: &PreviewAction, error: &anyhow::Error) -> PreviewError {
    let Some(frankenstein::Error::Api(response)) = error.downcast_ref::<frankenstein::Error>()
    else {
        return PreviewError::Retry;
    };
    if response.error_code == 429 {
        let seconds = response
            .parameters
            .and_then(|params| params.retry_after)
            .map(u64::from)
            .unwrap_or(RETRY_DELAY.as_secs());
        return PreviewError::RateLimited(Duration::from_secs(seconds.max(1)));
    }
    if response.error_code == 400 {
        match action {
            PreviewAction::Edit(id, _)
                if response.description.contains("message is not modified") =>
            {
                return PreviewError::AlreadyApplied(*id);
            }
            PreviewAction::Delete(id)
                if response.description.contains("message to delete not found") =>
            {
                return PreviewError::AlreadyApplied(*id);
            }
            PreviewAction::Edit(..)
                if response.description.contains("message to edit not found") =>
            {
                return PreviewError::MessageMissing;
            }
            _ => {}
        }
    }
    if (400..500).contains(&response.error_code) && response.error_code != 408 {
        PreviewError::Permanent
    } else {
        PreviewError::Retry
    }
}

async fn request_with_timeout(
    request: impl Future<Output = Result<i32>>,
    timeout: Duration,
) -> Result<i32> {
    tokio::time::timeout(timeout, request)
        .await
        .context("preview request timed out")?
}

/// One worker owns Telegram delivery. Incoming keyframes/diffs only update the
/// desired state, so backoff never stalls the Boluo WebSocket or its heartbeat.
pub async fn run(bridge: Arc<Bridge>) {
    let mut tick = tokio::time::interval(Duration::from_millis(250));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    loop {
        tick.tick().await;
        let pending = bridge
            .previews
            .state
            .lock()
            .await
            .next_action(Instant::now());
        let Some(pending) = pending else { continue };
        // A channel/topic may have been removed or unbound while this update
        // waited for its turn. Only cleanup may outlive the mapping.
        if !matches!(pending.action, PreviewAction::Delete(_)) {
            match bridge
                .store
                .channel_for_topic(pending.topic.tg_chat_id, pending.topic.message_thread_id)
                .await
            {
                Ok(Some(_)) => {}
                Ok(None) => {
                    bridge.previews.clear(pending.preview_id).await;
                    continue;
                }
                Err(error) => {
                    bridge.previews.state.lock().await.complete(
                        &pending,
                        Err(error),
                        Instant::now(),
                    );
                    continue;
                }
            }
        }
        let result = request_with_timeout(
            async {
                match &pending.action {
                    PreviewAction::Create(body) => {
                        send_preview_message(&bridge, pending.topic, body).await
                    }
                    PreviewAction::Edit(id, body) => {
                        edit_preview_message(&bridge, pending.topic.tg_chat_id, *id, body)
                            .await
                            .map(|()| *id)
                    }
                    PreviewAction::Delete(id) => {
                        delete_message(&bridge, pending.topic.tg_chat_id, *id)
                            .await
                            .map(|()| *id)
                    }
                }
            },
            REQUEST_TIMEOUT,
        )
        .await;
        bridge
            .previews
            .state
            .lock()
            .await
            .complete(&pending, result, Instant::now());
    }
}

/// Posted silently so a per-keystroke edit does not buzz the group.
async fn send_preview_message(bridge: &Bridge, topic: TopicRef, body: &str) -> Result<i32> {
    let params = SendMessageParams::builder()
        .chat_id(topic.tg_chat_id)
        .message_thread_id(topic.message_thread_id)
        .text(body)
        .disable_notification(true)
        .build();
    let sent = bridge
        .tg
        .send_message(&params)
        .await
        .context("preview sendMessage failed")?;
    Ok(sent.result.message_id)
}

async fn edit_preview_message(
    bridge: &Bridge,
    tg_chat_id: i64,
    tg_message_id: i32,
    body: &str,
) -> Result<()> {
    let params = EditMessageTextParams::builder()
        .chat_id(tg_chat_id)
        .message_id(tg_message_id)
        .text(body)
        .build();
    bridge
        .tg
        .edit_message_text(&params)
        .await
        .context("preview editMessageText failed")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn insert_preview(state: &mut PreviewState, id: Uuid, chat: i64, thread: i32) {
        let mut session = PreviewSession::new(TopicRef {
            tg_chat_id: chat,
            message_thread_id: thread,
        });
        session.keyframe_name = "Alice".into();
        session.keyframe_text = Some("hello".into());
        session.body = preview_body("Alice", Some("hello"), false, false);
        state.sessions.insert(id, session);
    }

    fn pending_preview() -> (PreviewState, Uuid, Instant) {
        let id = Uuid::from_u128(1);
        let mut state = PreviewState::default();
        insert_preview(&mut state, id, -1, 1);
        let now = state.sessions[&id].updated_at;
        (state, id, now)
    }

    fn set_text(state: &mut PreviewState, id: Uuid, text: &str) {
        let session = state.sessions.get_mut(&id).unwrap();
        session.body = preview_body("Alice", Some(text), session.is_whisper, session.clear);
    }

    fn rate_limited(seconds: u16) -> anyhow::Error {
        frankenstein::Error::Api(frankenstein::response::ErrorResponse {
            ok: false,
            error_code: 429,
            description: "Too Many Requests".into(),
            parameters: Some(frankenstein::response::ResponseParameters {
                migrate_to_chat_id: None,
                retry_after: Some(seconds),
            }),
        })
        .into()
    }

    #[test]
    fn permanent_delete_failure_does_not_block_other_previews_in_the_group() {
        let (mut state, id, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        state.complete(&create, Ok(7), now);
        state.sessions.get_mut(&id).unwrap().clear();
        let other_id = Uuid::from_u128(2);
        insert_preview(&mut state, other_id, -1, 2);

        let delete = state.next_action(now + PREVIEW_INTERVAL).unwrap();
        let error = frankenstein::Error::Api(frankenstein::response::ErrorResponse {
            ok: false,
            error_code: 403,
            description: "Forbidden".into(),
            parameters: None,
        });
        state.complete(&delete, Err(error.into()), now + PREVIEW_INTERVAL);
        assert!(!state.sessions.contains_key(&id));
        let next = state.next_action(now + PREVIEW_INTERVAL * 2).unwrap();
        assert_eq!(next.preview_id, other_id);
    }

    #[tokio::test]
    async fn stalled_request_times_out_and_another_group_can_proceed() {
        let (mut state, _, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        let result = request_with_timeout(std::future::pending(), Duration::from_millis(1)).await;
        assert!(result.is_err());
        state.complete(&create, result, now);

        let other_id = Uuid::from_u128(2);
        insert_preview(&mut state, other_id, -2, 1);
        assert_eq!(
            state
                .next_action(now + Duration::from_secs(1))
                .unwrap()
                .preview_id,
            other_id
        );
    }

    #[tokio::test]
    async fn cumulative_diffs_use_the_keyframe_and_empty_ops_restore_it() {
        let (mut state, id, _) = pending_preview();
        let session = state.sessions.get_mut(&id).unwrap();
        session.keyframe_version = 1;
        session.current_version = 1;
        let tracker = PreviewTracker {
            state: Mutex::new(state),
        };
        let mut patch = PreviewDiffPost {
            channel_id: Uuid::from_u128(2),
            id,
            keyframe_version: 1,
            version: 2,
            op: vec![PreviewDiffOp::Append {
                text: " world".into(),
            }],
            entities: vec![],
        };
        tracker.apply_diff(&patch).await.unwrap();
        patch.version = 3;
        patch.op = vec![
            PreviewDiffOp::Append {
                text: " world!".into(),
            },
            PreviewDiffOp::ChangeName { name: "Bob".into() },
        ];
        tracker.apply_diff(&patch).await.unwrap();
        {
            let state = tracker.state.lock().await;
            assert_eq!(
                state.sessions[&id].body.as_deref(),
                Some("[Preview] Bob: hello world!")
            );
        }
        patch.version = 4;
        patch.op.clear();
        tracker.apply_diff(&patch).await.unwrap();
        let state = tracker.state.lock().await;
        assert_eq!(
            state.sessions[&id].body.as_deref(),
            Some("[Preview] Alice: hello")
        );
    }

    #[test]
    fn failed_create_retries_latest_body_and_never_sends_after_clear() {
        let (mut state, id, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        state.complete(&create, Err(rate_limited(10)), now);
        set_text(&mut state, id, "latest");
        assert!(state.next_action(now + Duration::from_secs(9)).is_none());
        let retry = state.next_action(now + Duration::from_secs(10)).unwrap();
        assert_eq!(
            retry.action,
            PreviewAction::Create("[Preview] Alice: latest".into())
        );
        state.complete(&retry, Err(rate_limited(10)), now + Duration::from_secs(10));
        state.sessions.get_mut(&id).unwrap().clear();
        assert!(state.next_action(now + Duration::from_secs(20)).is_none());
        assert!(!state.sessions.contains_key(&id));
    }

    #[test]
    fn rate_limit_pauses_other_groups_and_cleanup_precedes_pending_edits() {
        let (mut state, id, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        state.complete(&create, Ok(7), now);
        state.sessions.get_mut(&id).unwrap().clear();
        let delete = state.next_action(now + PREVIEW_INTERVAL).unwrap();
        state.complete(&delete, Err(rate_limited(10)), now + PREVIEW_INTERVAL);
        insert_preview(&mut state, Uuid::from_u128(2), -2, 1);
        assert!(
            state
                .next_action(now + PREVIEW_INTERVAL + Duration::from_secs(9))
                .is_none()
        );
        let retry = state
            .next_action(now + PREVIEW_INTERVAL + Duration::from_secs(10))
            .unwrap();
        assert_eq!(retry.action, PreviewAction::Delete(7));
    }

    #[test]
    fn typing_updates_are_coalesced_and_paced_per_group() {
        let (mut state, id, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        state.complete(&create, Ok(7), now);
        set_text(&mut state, id, "first edit");
        assert!(state.next_action(now + Duration::from_secs(1)).is_none());
        set_text(&mut state, id, "latest edit");
        let edit = state.next_action(now + PREVIEW_INTERVAL).unwrap();
        assert_eq!(
            edit.action,
            PreviewAction::Edit(7, "[Preview] Alice: latest edit".into())
        );
    }

    #[test]
    fn failed_edit_retries_latest_text_after_retry_after_without_a_new_event() {
        let (mut state, id, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        state.complete(&create, Ok(7), now);
        set_text(&mut state, id, "first edit");
        let attempt_at = now + PREVIEW_INTERVAL;
        let edit = state.next_action(attempt_at).unwrap();
        state.complete(
            &edit,
            Err(rate_limited(37).context("preview editMessageText failed")),
            attempt_at,
        );
        set_text(&mut state, id, "latest edit");
        assert!(
            state
                .next_action(attempt_at + Duration::from_secs(36))
                .is_none()
        );
        let retry = state
            .next_action(attempt_at + Duration::from_secs(37))
            .unwrap();
        assert_eq!(
            retry.action,
            PreviewAction::Edit(7, "[Preview] Alice: latest edit".into())
        );
        state.complete(&retry, Ok(7), attempt_at + Duration::from_secs(37));
        assert!(
            state
                .next_action(attempt_at + Duration::from_secs(42))
                .is_none()
        );
    }

    #[test]
    fn failed_delete_retains_message_id_and_retries_after_cooldown() {
        let (mut state, id, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        state.complete(&create, Ok(7), now);
        state.sessions.get_mut(&id).unwrap().clear();
        let attempt_at = now + PREVIEW_INTERVAL;
        let delete = state.next_action(attempt_at).unwrap();
        assert_eq!(delete.action, PreviewAction::Delete(7));
        state.complete(&delete, Err(rate_limited(37)), attempt_at);
        assert_eq!(state.sessions[&id].tg_message_id, Some(7));
        assert!(
            state
                .next_action(attempt_at + Duration::from_secs(36))
                .is_none()
        );
        let retry = state
            .next_action(attempt_at + Duration::from_secs(37))
            .unwrap();
        assert_eq!(retry.action, PreviewAction::Delete(7));
        state.complete(&retry, Ok(7), attempt_at + Duration::from_secs(37));
        assert!(
            state
                .next_action(attempt_at + Duration::from_secs(38))
                .is_none()
        );
        assert!(!state.sessions.contains_key(&id));
    }

    #[test]
    fn clearing_during_an_in_flight_create_still_deletes_the_created_message() {
        let (mut state, id, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        state.sessions.get_mut(&id).unwrap().clear();
        state.complete(&create, Ok(7), now);
        assert_eq!(
            state.next_action(now + PREVIEW_INTERVAL).unwrap().action,
            PreviewAction::Delete(7)
        );
    }

    #[test]
    fn a_group_cooldown_applies_across_previews_but_not_other_groups() {
        let (mut state, _, now) = pending_preview();
        let first = state.next_action(now).unwrap();
        state.complete(&first, Ok(7), now);
        for (id, chat) in [(2, -1), (3, -2)] {
            insert_preview(&mut state, Uuid::from_u128(id), chat, 2);
        }
        let other_group = state.next_action(now + Duration::from_secs(1)).unwrap();
        assert_eq!(other_group.topic.tg_chat_id, -2);
        assert!(state.next_action(now + Duration::from_secs(2)).is_none());
    }

    #[test]
    fn idle_previews_are_deleted_even_without_a_clear_event() {
        let (mut state, _, now) = pending_preview();
        let create = state.next_action(now).unwrap();
        state.complete(&create, Ok(7), now);
        assert_eq!(
            state
                .next_action(now + PREVIEW_IDLE_TIMEOUT)
                .unwrap()
                .action,
            PreviewAction::Delete(7)
        );
    }

    #[test]
    fn blank_keyframes_are_retained_for_subsequent_diffs() {
        let (mut state, id, now) = pending_preview();
        set_text(&mut state, id, "");
        assert!(state.next_action(now).is_none());
        assert!(state.sessions.contains_key(&id));
        set_text(&mut state, id, "hello");
        assert!(matches!(
            state.next_action(now).unwrap().action,
            PreviewAction::Create(_)
        ));
    }

    #[test]
    fn preview_body_hides_whisper_cleared_and_blank_previews() {
        assert!(preview_body("Alice", Some("hi"), true, false).is_none());
        assert!(preview_body("Alice", Some("hi"), false, true).is_none());
        assert!(preview_body("Alice", Some("   "), false, false).is_none());
        assert!(preview_body("Alice", None, false, false).is_none());
        assert_eq!(
            preview_body("Alice", Some("hi"), false, false).as_deref(),
            Some("[Preview] Alice: hi")
        );
    }

    #[test]
    fn diff_ops_splice_append_and_rename() {
        let ops = vec![
            PreviewDiffOp::Splice {
                i: 0,
                len: 5,
                text: "hi".to_string(),
            },
            PreviewDiffOp::Append {
                text: " there".to_string(),
            },
            PreviewDiffOp::ChangeName {
                name: "Bob".to_string(),
            },
        ];
        let (text, name) = apply_diff_ops(Some("hello"), "Alice", &ops).unwrap();
        assert_eq!(text.as_deref(), Some("hi there"));
        assert_eq!(name, "Bob");
    }

    #[test]
    fn diff_ops_use_utf16_offsets_across_a_surrogate_pair() {
        // "😀" is two UTF-16 code units, so offset 2 lands right after it.
        let ops = vec![PreviewDiffOp::Splice {
            i: 2,
            len: 0,
            text: "!".to_string(),
        }];
        let (text, _) = apply_diff_ops(Some("😀"), "Alice", &ops).unwrap();
        assert_eq!(text.as_deref(), Some("😀!"));
    }

    #[test]
    fn diff_ops_reject_an_out_of_range_splice() {
        let ops = vec![PreviewDiffOp::Splice {
            i: 99,
            len: 1,
            text: "x".to_string(),
        }];
        assert!(apply_diff_ops(Some("hi"), "Alice", &ops).is_none());
    }

    #[test]
    fn diff_ops_reject_splitting_a_surrogate_pair() {
        // Offset 1 falls inside "😀", so the result would be invalid UTF-16.
        let ops = vec![PreviewDiffOp::Splice {
            i: 1,
            len: 1,
            text: "x".to_string(),
        }];
        assert!(apply_diff_ops(Some("😀"), "Alice", &ops).is_none());
    }

    #[test]
    fn diff_ops_rename_without_a_text_base() {
        let ops = vec![PreviewDiffOp::ChangeName {
            name: "Bob".to_string(),
        }];
        let (text, name) = apply_diff_ops(None, "Alice", &ops).unwrap();
        assert!(text.is_none());
        assert_eq!(name, "Bob");
    }

    #[test]
    fn diff_ops_reject_a_text_edit_without_a_base() {
        let ops = vec![PreviewDiffOp::Append {
            text: "x".to_string(),
        }];
        assert!(apply_diff_ops(None, "Alice", &ops).is_none());
    }
}
