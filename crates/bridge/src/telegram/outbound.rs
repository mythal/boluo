use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result};
use frankenstein::AsyncTelegramApi;
use frankenstein::methods::{
    AnswerCallbackQueryParams, DeleteEphemeralMessageParams, EditEphemeralMessageTextParams,
    SendMessageParams,
};
use frankenstein::types::{
    CallbackQuery, EphemeralMessageParameters, InlineKeyboardButton, InlineKeyboardMarkup, Message,
    ReplyMarkup, ReplyParameters,
};
use tokio::sync::Mutex;
use tracing::{debug, warn};
use uuid::Uuid;

use super::inbound::{ParsedBoluoMessage, parse_telegram_message};
use super::{
    PREVIEW_PREFIX, delete_message, send_outbound_dice_reply, sender_name, truncate_telegram_text,
};
use crate::Bridge;
use crate::boluo::{preview_frame, rich_message};
use crate::store::{Binding, TgMessageFormat, TopicRef};

const PENDING_INACTIVITY_TIMEOUT: Duration = Duration::from_secs(5 * 60);
const SEND_BUTTON_LABEL: &str = "Send";
const CANCEL_BUTTON_LABEL: &str = "Cancel";

#[derive(Default)]
pub struct OutboundTracker {
    inner: Mutex<OutboundState>,
}

#[derive(Default)]
struct OutboundState {
    by_preview: HashMap<Uuid, PendingOutbound>,
    by_tg_message: HashMap<(i64, i32), Uuid>,
}

struct PendingOutbound {
    binding: Binding,
    channel_id: Uuid,
    topic: TopicRef,
    author_tg_user_id: u64,
    default_name: String,
    parsed: ParsedBoluoMessage,
    version: u16,
    generation: u64,
    user_tg_message_id: i32,
    preview_ephemeral_message_id: i32,
}

// Returned by stage_edit so network calls run outside the tracker lock.
struct EditStaged {
    binding_id: i64,
    channel_id: Uuid,
    topic: TopicRef,
    author_tg_user_id: u64,
    parsed: ParsedBoluoMessage,
    preview_ephemeral_message_id: i32,
    version: u16,
    generation: u64,
}

impl OutboundTracker {
    async fn insert(&self, preview_id: Uuid, pending: PendingOutbound) {
        let mut state = self.inner.lock().await;
        let key = (pending.topic.tg_chat_id, pending.user_tg_message_id);
        state.by_preview.insert(preview_id, pending);
        state.by_tg_message.insert(key, preview_id);
    }

    pub(super) async fn preview_id_for_message(
        &self,
        tg_chat_id: i64,
        tg_message_id: i32,
    ) -> Option<Uuid> {
        self.inner
            .lock()
            .await
            .by_tg_message
            .get(&(tg_chat_id, tg_message_id))
            .copied()
    }

    async fn stage_edit(
        &self,
        preview_id: Uuid,
        parse_with: impl FnOnce(Uuid, &str) -> ParsedBoluoMessage,
    ) -> Option<EditStaged> {
        let mut state = self.inner.lock().await;
        let pending = state.by_preview.get_mut(&preview_id)?;
        let parsed = parse_with(pending.channel_id, &pending.default_name);
        pending.parsed = parsed.clone();
        pending.version = pending.version.wrapping_add(1);
        pending.generation = pending.generation.wrapping_add(1);
        Some(EditStaged {
            binding_id: pending.binding.id,
            channel_id: pending.channel_id,
            topic: pending.topic,
            author_tg_user_id: pending.author_tg_user_id,
            parsed,
            preview_ephemeral_message_id: pending.preview_ephemeral_message_id,
            version: pending.version,
            generation: pending.generation,
        })
    }

    async fn author(&self, preview_id: Uuid) -> Option<u64> {
        self.inner
            .lock()
            .await
            .by_preview
            .get(&preview_id)
            .map(|pending| pending.author_tg_user_id)
    }

    async fn take(&self, preview_id: Uuid) -> Option<PendingOutbound> {
        let mut state = self.inner.lock().await;
        take_pending(&mut state, preview_id)
    }

    async fn take_if_generation(
        &self,
        preview_id: Uuid,
        generation: u64,
    ) -> Option<PendingOutbound> {
        let mut state = self.inner.lock().await;
        match state.by_preview.get(&preview_id) {
            Some(pending) if pending.generation == generation => {
                take_pending(&mut state, preview_id)
            }
            _ => None,
        }
    }
}

fn take_pending(state: &mut OutboundState, preview_id: Uuid) -> Option<PendingOutbound> {
    let pending = state.by_preview.remove(&preview_id)?;
    state
        .by_tg_message
        .remove(&(pending.topic.tg_chat_id, pending.user_tg_message_id));
    Some(pending)
}

pub(super) async fn begin_pending_outbound(
    bridge: &Arc<Bridge>,
    binding: Binding,
    channel_id: Uuid,
    topic: TopicRef,
    msg: &Message,
) -> Result<()> {
    let Some(raw_text) = msg.text.as_deref() else {
        return Ok(());
    };
    let Some(author_tg_user_id) = msg.from.as_ref().map(|user| user.id) else {
        return Ok(());
    };
    let default_name = sender_name(msg);
    let parsed = parse_telegram_message(
        &bridge.interpreter,
        raw_text,
        msg.entities.as_deref().unwrap_or(&[]),
        &default_name,
        bridge.channel_dice_face(channel_id),
    );
    let preview_id = Uuid::new_v4();
    let version = 1;

    // Best effort: the confirm flow still works if the socket is momentarily down.
    send_ws_frame(
        bridge,
        binding.id,
        preview_frame(
            channel_id,
            preview_id,
            version,
            &parsed.name,
            parsed.in_game,
            parsed.is_action,
            Some(&parsed.text),
            Some(&parsed.entities),
            false,
        ),
    );

    let body = format_pending_preview(&parsed);
    let preview_ephemeral_message_id = match send_ephemeral_pending_message(
        bridge,
        topic,
        author_tg_user_id,
        msg.message_id,
        &body,
        preview_id,
    )
    .await
    {
        Ok(id) => id,
        Err(error) => {
            send_ws_frame(
                bridge,
                binding.id,
                preview_frame(
                    channel_id,
                    preview_id,
                    version.wrapping_add(1),
                    &parsed.name,
                    parsed.in_game,
                    parsed.is_action,
                    None,
                    None,
                    true,
                ),
            );
            return Err(error);
        }
    };

    bridge
        .outbound
        .insert(
            preview_id,
            PendingOutbound {
                binding,
                channel_id,
                topic,
                author_tg_user_id,
                default_name,
                parsed,
                version,
                generation: 0,
                user_tg_message_id: msg.message_id,
                preview_ephemeral_message_id,
            },
        )
        .await;
    schedule_pending_timeout(bridge.clone(), preview_id, 0);
    Ok(())
}

pub(super) async fn update_pending_outbound(
    bridge: &Arc<Bridge>,
    preview_id: Uuid,
    msg: &Message,
) -> Result<()> {
    let Some(raw_text) = msg.text.as_deref() else {
        return Ok(());
    };
    let tg_entities = msg.entities.as_deref().unwrap_or(&[]);
    let Some(staged) = bridge
        .outbound
        .stage_edit(preview_id, |channel_id, default_name| {
            parse_telegram_message(
                &bridge.interpreter,
                raw_text,
                tg_entities,
                default_name,
                bridge.channel_dice_face(channel_id),
            )
        })
        .await
    else {
        return Ok(());
    };

    send_ws_frame(
        bridge,
        staged.binding_id,
        preview_frame(
            staged.channel_id,
            preview_id,
            staged.version,
            &staged.parsed.name,
            staged.parsed.in_game,
            staged.parsed.is_action,
            Some(&staged.parsed.text),
            Some(&staged.parsed.entities),
            false,
        ),
    );
    let body = format_pending_preview(&staged.parsed);
    let params = build_pending_edit_params(
        staged.topic.tg_chat_id,
        staged.author_tg_user_id,
        staged.preview_ephemeral_message_id,
        body,
        preview_id,
    );
    bridge
        .tg
        .edit_ephemeral_message_text(&params)
        .await
        .context("failed to update pending ephemeral preview message")?;
    schedule_pending_timeout(bridge.clone(), preview_id, staged.generation);
    Ok(())
}

fn format_pending_preview(parsed: &ParsedBoluoMessage) -> String {
    let mut prefix = String::from(PREVIEW_PREFIX);
    if parsed.has_expr() {
        prefix.push_str("🎲 ");
    }
    let body = if parsed.is_action {
        format!("{prefix}*{} {}*", parsed.name, parsed.text)
    } else {
        format!("{prefix}{}: {}", parsed.name, parsed.text)
    };
    truncate_telegram_text(body)
}

enum CallbackAction {
    Send,
    Cancel,
}

fn parse_callback_data(data: &str) -> Option<(CallbackAction, Uuid)> {
    let (tag, id) = data.split_once(':')?;
    let action = match tag {
        "s" => CallbackAction::Send,
        "c" => CallbackAction::Cancel,
        _ => return None,
    };
    Some((action, Uuid::parse_str(id).ok()?))
}

pub(super) async fn handle_callback_query(
    bridge: &Arc<Bridge>,
    query: CallbackQuery,
) -> Result<()> {
    let Some((action, preview_id)) = query.data.as_deref().and_then(parse_callback_data) else {
        answer_callback(bridge, &query.id, None).await;
        return Ok(());
    };

    // Check authorship before taking, so a non-author's tap leaves it pending.
    if matches!(bridge.outbound.author(preview_id).await, Some(author) if author != query.from.id) {
        answer_callback(bridge, &query.id, Some("Only the sender can do this.")).await;
        return Ok(());
    }

    let Some(pending) = bridge.outbound.take(preview_id).await else {
        answer_callback(
            bridge,
            &query.id,
            Some("This message is no longer pending."),
        )
        .await;
        return Ok(());
    };

    match action {
        CallbackAction::Send => match send_pending_to_boluo(bridge, preview_id, &pending).await {
            Ok(()) => answer_callback(bridge, &query.id, None).await,
            Err(error) => {
                warn!(error = %error, "failed to send confirmed message to Boluo");
                cancel_pending(bridge, preview_id, pending).await;
                answer_callback(bridge, &query.id, Some("Sending failed. Please resend.")).await;
            }
        },
        CallbackAction::Cancel => {
            cancel_pending(bridge, preview_id, pending).await;
            answer_callback(bridge, &query.id, None).await;
        }
    }
    Ok(())
}

async fn send_pending_to_boluo(
    bridge: &Bridge,
    preview_id: Uuid,
    pending: &PendingOutbound,
) -> Result<()> {
    let sent = bridge
        .boluo
        .send_message(&rich_message(
            pending.channel_id,
            pending.parsed.name.clone(),
            pending.parsed.text.clone(),
            pending.parsed.entities.clone(),
            pending.parsed.in_game,
            pending.parsed.is_action,
            None,
            Some(preview_id),
        ))
        .await
        .context("failed to post confirmed message to Boluo")?;

    if let Err(error) = delete_ephemeral_message(
        bridge,
        pending.topic.tg_chat_id,
        pending.author_tg_user_id,
        pending.preview_ephemeral_message_id,
    )
    .await
    {
        debug!(error = ?error, "failed to dismiss ephemeral preview message after send");
    }
    let tg_reply =
        send_outbound_dice_reply(bridge, pending.topic, pending.user_tg_message_id, &sent).await;
    bridge
        .store
        .record_message(
            pending.binding.id,
            sent.id,
            pending.user_tg_message_id,
            TgMessageFormat::Text,
            None,
            None,
            None,
            tg_reply,
        )
        .await?;
    Ok(())
}

async fn cancel_pending(bridge: &Bridge, preview_id: Uuid, pending: PendingOutbound) {
    send_ws_frame(
        bridge,
        pending.binding.id,
        preview_frame(
            pending.channel_id,
            preview_id,
            pending.version.wrapping_add(1),
            &pending.parsed.name,
            pending.parsed.in_game,
            pending.parsed.is_action,
            None,
            None,
            true,
        ),
    );
    if let Err(error) = delete_ephemeral_message(
        bridge,
        pending.topic.tg_chat_id,
        pending.author_tg_user_id,
        pending.preview_ephemeral_message_id,
    )
    .await
    {
        debug!(error = ?error, "failed to delete ephemeral preview message on cancel");
    }
    if let Err(error) =
        delete_message(bridge, pending.topic.tg_chat_id, pending.user_tg_message_id).await
    {
        debug!(error = ?error, "failed to delete staged user message on cancel");
    }
}

fn schedule_pending_timeout(bridge: Arc<Bridge>, preview_id: Uuid, generation: u64) {
    tokio::spawn(async move {
        tokio::time::sleep(PENDING_INACTIVITY_TIMEOUT).await;
        if let Some(pending) = bridge
            .outbound
            .take_if_generation(preview_id, generation)
            .await
        {
            cancel_pending(&bridge, preview_id, pending).await;
        }
    });
}

fn pending_keyboard(preview_id: Uuid) -> InlineKeyboardMarkup {
    let send = InlineKeyboardButton::builder()
        .text(SEND_BUTTON_LABEL)
        .callback_data(format!("s:{preview_id}"))
        .build();
    let cancel = InlineKeyboardButton::builder()
        .text(CANCEL_BUTTON_LABEL)
        .callback_data(format!("c:{preview_id}"))
        .build();
    InlineKeyboardMarkup::builder()
        .inline_keyboard(vec![vec![send, cancel]])
        .build()
}

fn build_pending_send_params(
    topic: TopicRef,
    receiver_user_id: u64,
    reply_to_message_id: i32,
    body: &str,
    preview_id: Uuid,
) -> SendMessageParams {
    let ephemeral = EphemeralMessageParameters::builder()
        .receiver_user_id(receiver_user_id)
        .build();
    let reply = ReplyParameters::builder()
        .message_id(reply_to_message_id)
        .build();
    SendMessageParams::builder()
        .chat_id(topic.tg_chat_id)
        .message_thread_id(topic.message_thread_id)
        .ephemeral_message_parameters(ephemeral)
        .reply_parameters(reply)
        .text(body)
        .disable_notification(true)
        .reply_markup(ReplyMarkup::InlineKeyboardMarkup(pending_keyboard(
            preview_id,
        )))
        .build()
}

fn build_pending_edit_params(
    tg_chat_id: i64,
    receiver_user_id: u64,
    ephemeral_message_id: i32,
    body: String,
    preview_id: Uuid,
) -> EditEphemeralMessageTextParams {
    EditEphemeralMessageTextParams::builder()
        .chat_id(tg_chat_id)
        .receiver_user_id(receiver_user_id)
        .ephemeral_message_id(ephemeral_message_id)
        .text(body)
        // Telegram drops the inline keyboard when editing message text.
        .reply_markup(pending_keyboard(preview_id))
        .build()
}

fn build_pending_delete_params(
    tg_chat_id: i64,
    receiver_user_id: u64,
    ephemeral_message_id: i32,
) -> DeleteEphemeralMessageParams {
    DeleteEphemeralMessageParams::builder()
        .chat_id(tg_chat_id)
        .receiver_user_id(receiver_user_id)
        .ephemeral_message_id(ephemeral_message_id)
        .build()
}

async fn send_ephemeral_pending_message(
    bridge: &Bridge,
    topic: TopicRef,
    receiver_user_id: u64,
    reply_to_message_id: i32,
    body: &str,
    preview_id: Uuid,
) -> Result<i32> {
    let params = build_pending_send_params(
        topic,
        receiver_user_id,
        reply_to_message_id,
        body,
        preview_id,
    );
    let sent = bridge
        .tg
        .send_message(&params)
        .await
        .context("pending ephemeral sendMessage failed")?;
    sent.result
        .ephemeral_message_id
        .context("Telegram returned no ephemeral_message_id for pending preview")
}

async fn delete_ephemeral_message(
    bridge: &Bridge,
    tg_chat_id: i64,
    receiver_user_id: u64,
    ephemeral_message_id: i32,
) -> Result<()> {
    let params = build_pending_delete_params(tg_chat_id, receiver_user_id, ephemeral_message_id);
    bridge
        .tg
        .delete_ephemeral_message(&params)
        .await
        .context("deleteEphemeralMessage failed")?;
    Ok(())
}

async fn answer_callback(bridge: &Bridge, callback_query_id: &str, text: Option<&str>) {
    let builder = AnswerCallbackQueryParams::builder().callback_query_id(callback_query_id);
    let params = match text {
        Some(text) => builder.text(text).show_alert(true).build(),
        None => builder.build(),
    };
    if let Err(error) = bridge.tg.answer_callback_query(&params).await {
        debug!(error = ?error, "failed to answer callback query");
    }
}

fn send_ws_frame(bridge: &Bridge, binding_id: i64, frame: String) {
    let Ok(senders) = bridge.ws_senders.lock() else {
        return;
    };
    match senders.get(&binding_id) {
        Some(sender) if sender.send(frame).is_ok() => {}
        _ => debug!(binding_id, "no live WebSocket for preview frame; skipping"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pending_keyboard_carries_send_and_cancel_actions() {
        let preview_id = Uuid::new_v4();
        let markup = pending_keyboard(preview_id);

        let row = &markup.inline_keyboard[0];
        assert_eq!(row[0].text, SEND_BUTTON_LABEL);
        assert_eq!(row[1].text, CANCEL_BUTTON_LABEL);

        let (send_action, send_id) =
            parse_callback_data(row[0].callback_data.as_deref().unwrap()).unwrap();
        assert!(matches!(send_action, CallbackAction::Send));
        assert_eq!(send_id, preview_id);
        let (cancel_action, cancel_id) =
            parse_callback_data(row[1].callback_data.as_deref().unwrap()).unwrap();
        assert!(matches!(cancel_action, CallbackAction::Cancel));
        assert_eq!(cancel_id, preview_id);
    }

    #[test]
    fn parse_callback_data_rejects_unknown_tags() {
        assert!(parse_callback_data(&Uuid::new_v4().to_string()).is_none());
        assert!(parse_callback_data(&format!("x:{}", Uuid::new_v4())).is_none());
        assert!(parse_callback_data("s:not-a-uuid").is_none());
    }

    #[test]
    fn ephemeral_send_params_target_author_and_reply_to_staged_message() {
        let preview_id = Uuid::new_v4();
        let topic = TopicRef {
            tg_chat_id: -100123,
            message_thread_id: 7,
        };
        let params = build_pending_send_params(topic, 42, 99, "[Preview] Alice: hi", preview_id);
        let json = serde_json::to_value(&params).unwrap();

        assert_eq!(json["chat_id"], -100123);
        assert_eq!(json["message_thread_id"], 7);
        assert_eq!(json["ephemeral_message_parameters"]["receiver_user_id"], 42);
        assert_eq!(json["reply_parameters"]["message_id"], 99);
        assert_eq!(json["disable_notification"], true);
        assert_eq!(json["text"], "[Preview] Alice: hi");
        assert!(json["reply_markup"]["inline_keyboard"].is_array());
    }

    #[test]
    fn ephemeral_edit_and_delete_params_carry_receiver_and_ephemeral_id() {
        let preview_id = Uuid::new_v4();
        let edit = build_pending_edit_params(
            -100123,
            42,
            55,
            "[Preview] Alice: edited".into(),
            preview_id,
        );
        let edit_json = serde_json::to_value(&edit).unwrap();
        assert_eq!(edit_json["chat_id"], -100123);
        assert_eq!(edit_json["receiver_user_id"], 42);
        assert_eq!(edit_json["ephemeral_message_id"], 55);
        assert_eq!(edit_json["text"], "[Preview] Alice: edited");
        assert!(edit_json["reply_markup"]["inline_keyboard"].is_array());

        let delete = build_pending_delete_params(-100123, 42, 55);
        let delete_json = serde_json::to_value(&delete).unwrap();
        assert_eq!(delete_json["chat_id"], -100123);
        assert_eq!(delete_json["receiver_user_id"], 42);
        assert_eq!(delete_json["ephemeral_message_id"], 55);
    }

    #[tokio::test]
    async fn take_if_generation_ignores_stale_timeout_after_edit() {
        let tracker = OutboundTracker::default();
        let preview_id = Uuid::new_v4();
        let channel_id = Uuid::new_v4();
        let parsed = ParsedBoluoMessage {
            name: "Alice".into(),
            text: "draft".into(),
            entities: shared_types::messages::Entities::default(),
            in_game: false,
            in_game_explicit: None,
            is_action: false,
        };
        tracker
            .insert(
                preview_id,
                PendingOutbound {
                    binding: Binding {
                        id: 1,
                        tg_chat_id: -100123,
                        space_id: Uuid::new_v4(),
                    },
                    channel_id,
                    topic: TopicRef {
                        tg_chat_id: -100123,
                        message_thread_id: 7,
                    },
                    author_tg_user_id: 42,
                    default_name: "Alice".into(),
                    parsed: parsed.clone(),
                    version: 1,
                    generation: 0,
                    user_tg_message_id: 99,
                    preview_ephemeral_message_id: 55,
                },
            )
            .await;

        let staged = tracker
            .stage_edit(preview_id, |_, _| parsed.clone())
            .await
            .unwrap();
        assert_eq!(staged.generation, 1);
        assert!(tracker.take_if_generation(preview_id, 0).await.is_none());
        assert!(tracker.take_if_generation(preview_id, 1).await.is_some());
    }
}
