use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::Result;
use frankenstein::AsyncTelegramApi;
use frankenstein::methods::SendChatActionParams;
use frankenstein::types::ChatAction;
use shared_types::preview::{Preview, PreviewDiff, PreviewDiffPost};
use tokio::time::Instant;
use tracing::debug;
use uuid::Uuid;

use super::telegram_retry_after;
use crate::Bridge;
use crate::store::{Binding, TopicRef};

// Telegram clears typing status after 5s; refresh at most every 4s.
const TYPING_INTERVAL: Duration = Duration::from_secs(4);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const STALE_ENTRY_TTL: Duration = Duration::from_secs(60);

#[derive(Default)]
pub struct TypingTracker {
    state: Mutex<TypingState>,
}

#[derive(Default)]
struct TypingState {
    last_sent: HashMap<TopicRef, Instant>,
    blocked_until: Option<Instant>,
    suppressed_whisper_preview_ids: HashMap<Uuid, Instant>,
}

impl TypingTracker {
    fn should_trigger_for_preview(&self, preview: &Preview, now: Instant) -> bool {
        let Ok(mut state) = self.state.lock() else {
            return false;
        };
        if preview.whisper_to_users.is_some() {
            state.suppressed_whisper_preview_ids.insert(preview.id, now);
            return false;
        }
        state.suppressed_whisper_preview_ids.remove(&preview.id);
        if preview.clear {
            return false;
        }
        preview
            .text
            .as_deref()
            .is_some_and(|text| !text.trim().is_empty())
    }

    fn should_trigger_for_diff(&self, diff: &PreviewDiffPost, now: Instant) -> bool {
        if diff.op.is_empty() {
            return false;
        }
        let Ok(mut state) = self.state.lock() else {
            return false;
        };
        state
            .suppressed_whisper_preview_ids
            .retain(|_, seen| now.duration_since(*seen) < STALE_ENTRY_TTL);
        !state.suppressed_whisper_preview_ids.contains_key(&diff.id)
    }

    fn try_acquire(&self, topic: TopicRef, now: Instant) -> bool {
        let Ok(mut state) = self.state.lock() else {
            return false;
        };
        state
            .last_sent
            .retain(|_, sent| now.duration_since(*sent) < STALE_ENTRY_TTL);
        if state.blocked_until.is_some_and(|deadline| deadline > now) {
            return false;
        }
        if state
            .last_sent
            .get(&topic)
            .is_some_and(|sent| now.duration_since(*sent) < TYPING_INTERVAL)
        {
            return false;
        }
        state.last_sent.insert(topic, now);
        true
    }

    fn note_rate_limited(&self, delay: Duration, now: Instant) {
        let Ok(mut state) = self.state.lock() else {
            return;
        };
        let deadline = now + delay;
        state.blocked_until = Some(
            state
                .blocked_until
                .map_or(deadline, |existing| existing.max(deadline)),
        );
    }

    // Telegram clears typing status when a message arrives, so drop the cooldown.
    pub fn clear_topic(&self, topic: TopicRef) {
        if let Ok(mut state) = self.state.lock() {
            state.last_sent.remove(&topic);
        }
    }
}

pub async fn notify_preview_typing(
    bridge: &Arc<Bridge>,
    binding: Binding,
    channel_id: Uuid,
    preview: &Preview,
) -> Result<()> {
    if preview.sender_id == bridge.boluo.user_id() {
        return Ok(());
    }
    if !bridge
        .typing
        .should_trigger_for_preview(preview, Instant::now())
    {
        return Ok(());
    }
    // Topics exist only for public channels, avoiding per-keystroke visibility RPCs.
    let Some(topic) = bridge.store.get_topic(binding, channel_id).await? else {
        return Ok(());
    };
    spawn_typing(bridge, topic);
    Ok(())
}

pub async fn notify_diff_typing(
    bridge: &Arc<Bridge>,
    binding: Binding,
    channel_id: Uuid,
    diff: &PreviewDiff,
) -> Result<()> {
    if diff.sender == bridge.boluo.user_id() {
        return Ok(());
    }
    if !bridge
        .typing
        .should_trigger_for_diff(&diff.payload, Instant::now())
    {
        return Ok(());
    }
    let Some(topic) = bridge.store.get_topic(binding, channel_id).await? else {
        return Ok(());
    };
    spawn_typing(bridge, topic);
    Ok(())
}

// Run off the WS loop so Telegram latency cannot stall the Boluo heartbeat.
fn spawn_typing(bridge: &Arc<Bridge>, topic: TopicRef) {
    if !bridge.typing.try_acquire(topic, Instant::now()) {
        return;
    }
    let bridge = bridge.clone();
    tokio::spawn(async move {
        let params = SendChatActionParams::builder()
            .chat_id(topic.tg_chat_id)
            .message_thread_id(topic.message_thread_id)
            .action(ChatAction::Typing)
            .build();
        match tokio::time::timeout(REQUEST_TIMEOUT, bridge.tg.send_chat_action(&params)).await {
            Ok(Ok(_)) => {}
            Ok(Err(error)) => {
                if let Some(delay) = telegram_retry_after(&error) {
                    bridge.typing.note_rate_limited(delay, Instant::now());
                }
                debug!(error = ?error, group = topic.tg_chat_id, thread = topic.message_thread_id, "sendChatAction(typing) failed");
            }
            Err(_) => {
                debug!(
                    group = topic.tg_chat_id,
                    thread = topic.message_thread_id,
                    "sendChatAction(typing) timed out"
                );
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use shared_types::messages::Entities;
    use shared_types::preview::PreviewDiffOp;

    use super::*;

    fn topic(chat: i64, thread: i32) -> TopicRef {
        TopicRef {
            tg_chat_id: chat,
            message_thread_id: thread,
        }
    }

    fn sample_preview(id: Uuid, text: Option<&str>, whisper: bool, clear: bool) -> Preview {
        Preview {
            id,
            version: 1,
            sender_id: Uuid::from_u128(10),
            channel_id: Uuid::from_u128(20),
            parent_message_id: None,
            name: "Alice".to_string(),
            media_id: None,
            in_game: false,
            is_action: false,
            is_master: false,
            clear,
            text: text.map(str::to_string),
            whisper_to_users: whisper.then(|| vec![Uuid::from_u128(30)]),
            entities: Entities::default(),
            pos: 0.0,
            edit_for: None,
            edit: None,
            indent: 0,
        }
    }

    fn sample_diff(id: Uuid, ops: Vec<PreviewDiffOp>) -> PreviewDiffPost {
        PreviewDiffPost {
            channel_id: Uuid::from_u128(20),
            id,
            keyframe_version: 1,
            version: 2,
            op: ops,
            entities: Vec::new(),
        }
    }

    #[test]
    fn throttles_per_topic_and_allows_independent_topics() {
        let tracker = TypingTracker::default();
        let now = Instant::now();
        let t1 = topic(-1, 1);
        let t2 = topic(-1, 2);

        assert!(tracker.try_acquire(t1, now));
        assert!(!tracker.try_acquire(t1, now + Duration::from_secs(2)));
        assert!(tracker.try_acquire(t2, now + Duration::from_secs(2)));
        assert!(tracker.try_acquire(t1, now + TYPING_INTERVAL));
    }

    #[test]
    fn clear_topic_allows_immediate_retrigger() {
        let tracker = TypingTracker::default();
        let now = Instant::now();
        let t = topic(-1, 1);

        assert!(tracker.try_acquire(t, now));
        assert!(!tracker.try_acquire(t, now + Duration::from_secs(1)));
        tracker.clear_topic(t);
        assert!(tracker.try_acquire(t, now + Duration::from_secs(1)));
    }

    #[test]
    fn rate_limit_blocks_all_topics_until_deadline() {
        let tracker = TypingTracker::default();
        let now = Instant::now();
        tracker.note_rate_limited(Duration::from_secs(10), now);

        assert!(!tracker.try_acquire(topic(-1, 1), now + Duration::from_secs(5)));
        assert!(!tracker.try_acquire(topic(-2, 1), now + Duration::from_secs(9)));
        assert!(tracker.try_acquire(topic(-2, 1), now + Duration::from_secs(10)));
    }

    #[test]
    fn ignores_blank_cleared_and_whisper_previews_and_whisper_diffs() {
        let tracker = TypingTracker::default();
        let now = Instant::now();
        let id = Uuid::from_u128(1);

        assert!(
            !tracker
                .should_trigger_for_preview(&sample_preview(id, Some("   "), false, false), now)
        );
        assert!(!tracker.should_trigger_for_preview(&sample_preview(id, None, false, false), now));
        assert!(
            !tracker.should_trigger_for_preview(&sample_preview(id, Some("hi"), false, true), now)
        );
        assert!(
            tracker.should_trigger_for_preview(&sample_preview(id, Some("hi"), false, false), now)
        );

        let whisper_id = Uuid::from_u128(2);
        assert!(!tracker.should_trigger_for_preview(
            &sample_preview(whisper_id, Some("secret"), true, false),
            now
        ));
        let append = vec![PreviewDiffOp::Append {
            text: "!".to_string(),
        }];
        assert!(!tracker.should_trigger_for_diff(&sample_diff(whisper_id, append.clone()), now));
        assert!(tracker.should_trigger_for_diff(&sample_diff(id, append), now));
        assert!(!tracker.should_trigger_for_diff(&sample_diff(id, vec![]), now));
    }
}
