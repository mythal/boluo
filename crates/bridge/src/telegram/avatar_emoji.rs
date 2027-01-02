use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use frankenstein::AsyncTelegramApi;
use frankenstein::methods::{
    AddStickerToSetParams, CreateNewStickerSetParams, GetStickerSetParams,
};
use frankenstein::stickers::{InputSticker, StickerFormat, StickerType};
use tokio::sync::{Mutex, Semaphore, watch};
use tokio::time::Instant;
use tracing::{debug, info, warn};
use uuid::Uuid;

use super::retry_on_rate_limit;
use crate::Bridge;
use crate::avatar::{AvatarShape, CropMode, png_content_hash, render_custom_emoji_png};
use crate::store::Binding;

// Shown by Telegram in notifications and contexts that cannot render custom emojis.
pub const AVATAR_FALLBACK_EMOJI: &str = "👤";

const TELEGRAM_MAX_CUSTOM_EMOJI_PER_SET: u32 = 200;
const TELEGRAM_MAX_STICKER_SET_NAME_LEN: usize = 64;
const TELEGRAM_MAX_STICKER_SET_TITLE_LEN: usize = 64;
const MAX_SET_PART_RETRIES: u32 = 32;

const NEW_AVATAR_WAIT_TIMEOUT: Duration = Duration::from_secs(10);
const NEGATIVE_CACHE_TTL: Duration = Duration::from_secs(10 * 60);

#[derive(Debug, Clone)]
pub struct AvatarEmojiConfig {
    pub owner_user_id: u64,
    pub bot_username: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct AvatarKey {
    binding_id: i64,
    media_id: Uuid,
    shape: AvatarShape,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AvatarSource {
    PortraitAsset(Uuid),
    UserAvatarMedia(Uuid),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct AvatarPlan {
    source: AvatarSource,
    shape: AvatarShape,
    crop_mode: CropMode,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct AvatarRequest {
    media_id: Uuid,
    shape: AvatarShape,
    crop_mode: CropMode,
}

#[derive(Debug, Clone)]
enum UploadState {
    Pending,
    Ready(String),
    Failed,
}

#[derive(Debug, Clone)]
struct SpaceAvatarMeta {
    space_name: String,
    member_avatars: HashMap<Uuid, Option<Uuid>>,
}

pub struct AvatarEmojiManager {
    config: Option<AvatarEmojiConfig>,
    space_meta: Mutex<HashMap<Uuid, SpaceAvatarMeta>>,
    asset_media_ids: Mutex<HashMap<(Uuid, Uuid), Uuid>>,
    in_flight: Mutex<HashMap<AvatarKey, watch::Receiver<UploadState>>>,
    failed: Mutex<HashMap<AvatarKey, Instant>>,
    // `addStickerToSet` returns only a bool, so mutations per binding are serialized
    // to let the follow-up `getStickerSet` read the sticker we just added.
    binding_locks: Mutex<HashMap<i64, Arc<Mutex<()>>>>,
}

impl AvatarEmojiManager {
    pub fn new(config: Option<AvatarEmojiConfig>) -> Self {
        Self {
            config,
            space_meta: Mutex::new(HashMap::new()),
            asset_media_ids: Mutex::new(HashMap::new()),
            in_flight: Mutex::new(HashMap::new()),
            failed: Mutex::new(HashMap::new()),
            binding_locks: Mutex::new(HashMap::new()),
        }
    }

    pub async fn update_space(&self, space: &generated::SpaceWithRelated) {
        if self.config.is_none() {
            return;
        }
        let meta = space_meta_from_related(space);
        self.space_meta
            .lock()
            .await
            .insert(space.space.record.id, meta);
    }

    async fn binding_lock(&self, binding_id: i64) -> Arc<Mutex<()>> {
        self.binding_locks
            .lock()
            .await
            .entry(binding_id)
            .or_insert_with(|| Arc::new(Mutex::new(())))
            .clone()
    }

    async fn is_recently_failed(&self, key: AvatarKey) -> bool {
        let now = Instant::now();
        let mut failed = self.failed.lock().await;
        failed.retain(|_, at| now.duration_since(*at) < NEGATIVE_CACHE_TTL);
        failed.contains_key(&key)
    }

    async fn mark_failed(&self, key: AvatarKey) {
        self.failed.lock().await.insert(key, Instant::now());
    }
}

pub async fn resolve_for_message(
    bridge: &Arc<Bridge>,
    binding: Binding,
    message: &generated::Message,
) -> Option<String> {
    let config = bridge.avatar_emojis.config.as_ref()?.clone();
    if message.whisper_to_users.is_some() {
        return None;
    }

    let user_avatar_id = if needs_user_avatar(message) {
        match ensure_space_meta(bridge, binding.space_id).await {
            Ok(meta) => meta
                .member_avatars
                .get(&message.sender_id)
                .copied()
                .flatten(),
            Err(error) => {
                warn!(
                    error = %format_args!("{error:#}"),
                    space_id = %binding.space_id,
                    "failed to load space members for user avatar"
                );
                None
            }
        }
    } else {
        None
    };

    let Some(plan) = avatar_plan_for_message(message, user_avatar_id) else {
        debug!(
            message_id = %message.id,
            in_game = message.in_game,
            has_portrait = message.portrait_id.is_some(),
            has_user_avatar = user_avatar_id.is_some(),
            "no avatar emoji applicable for message"
        );
        return None;
    };
    let media_id = match resolve_media_id(bridge, binding.space_id, plan.source).await {
        Ok(media_id) => media_id,
        Err(error) => {
            warn!(
                error = %format_args!("{error:#}"),
                space_id = %binding.space_id,
                source = ?plan.source,
                "failed to resolve Boluo media id for avatar"
            );
            return None;
        }
    };
    let request = AvatarRequest {
        media_id,
        shape: plan.shape,
        crop_mode: plan.crop_mode,
    };
    let key = AvatarKey {
        binding_id: binding.id,
        media_id: request.media_id,
        shape: request.shape,
    };

    match bridge
        .store
        .avatar_emoji(binding.id, request.media_id, request.shape)
        .await
    {
        Ok(Some(custom_emoji_id)) => return Some(custom_emoji_id),
        Ok(None) => {}
        Err(error) => {
            warn!(error = %error, media_id = %request.media_id, "failed to query cached avatar emoji");
            return None;
        }
    }

    if bridge.avatar_emojis.is_recently_failed(key).await {
        return None;
    }

    let mut rx = {
        let mut in_flight = bridge.avatar_emojis.in_flight.lock().await;
        if let Some(existing) = in_flight.get(&key) {
            existing.clone()
        } else {
            let (tx, rx) = watch::channel(UploadState::Pending);
            in_flight.insert(key, rx.clone());
            let task_bridge = bridge.clone();
            let task_config = config.clone();
            tokio::spawn(async move {
                let state =
                    match upload_avatar_emoji(&task_bridge, binding, &task_config, request).await {
                        Ok(custom_emoji_id) => UploadState::Ready(custom_emoji_id),
                        Err(error) => {
                            warn!(
                                error = %format_args!("{error:#}"),
                                media_id = %request.media_id,
                                shape = request.shape.as_str(),
                                "failed to prepare avatar custom emoji"
                            );
                            task_bridge.avatar_emojis.mark_failed(key).await;
                            UploadState::Failed
                        }
                    };
                let _ = tx.send(state);
                task_bridge
                    .avatar_emojis
                    .in_flight
                    .lock()
                    .await
                    .remove(&key);
            });
            rx
        }
    };

    match tokio::time::timeout(
        NEW_AVATAR_WAIT_TIMEOUT,
        rx.wait_for(|state| !matches!(state, UploadState::Pending)),
    )
    .await
    {
        Ok(Ok(state)) => match &*state {
            UploadState::Ready(custom_emoji_id) => Some(custom_emoji_id.clone()),
            UploadState::Failed | UploadState::Pending => None,
        },
        Ok(Err(_)) => None,
        Err(_) => {
            warn!(
                media_id = %request.media_id,
                shape = request.shape.as_str(),
                "timed out waiting for new avatar custom emoji; sending message without avatar"
            );
            None
        }
    }
}

fn needs_user_avatar(message: &generated::Message) -> bool {
    !message.in_game && message.portrait_id.is_none()
}

fn avatar_plan_for_message(
    message: &generated::Message,
    user_avatar_id: Option<Uuid>,
) -> Option<AvatarPlan> {
    if message.whisper_to_users.is_some() {
        return None;
    }
    if message.in_game {
        let asset_id = message.portrait_id?;
        Some(AvatarPlan {
            source: AvatarSource::PortraitAsset(asset_id),
            shape: AvatarShape::Circle,
            crop_mode: CropMode::FocalPortrait,
        })
    } else if let Some(asset_id) = message.portrait_id {
        Some(AvatarPlan {
            source: AvatarSource::PortraitAsset(asset_id),
            shape: AvatarShape::RoundedSquare,
            crop_mode: CropMode::FocalPortrait,
        })
    } else {
        let media_id = user_avatar_id?;
        Some(AvatarPlan {
            source: AvatarSource::UserAvatarMedia(media_id),
            shape: AvatarShape::RoundedSquare,
            crop_mode: CropMode::CenterSquare,
        })
    }
}

async fn resolve_media_id(bridge: &Bridge, space_id: Uuid, source: AvatarSource) -> Result<Uuid> {
    let AvatarSource::PortraitAsset(asset_id) = source else {
        let AvatarSource::UserAvatarMedia(media_id) = source else {
            unreachable!()
        };
        return Ok(media_id);
    };
    let key = (space_id, asset_id);
    if let Some(&media_id) = bridge.avatar_emojis.asset_media_ids.lock().await.get(&key) {
        return Ok(media_id);
    }
    let media_id = bridge.boluo.asset_media_id(space_id, asset_id).await?;
    bridge
        .avatar_emojis
        .asset_media_ids
        .lock()
        .await
        .insert(key, media_id);
    Ok(media_id)
}

async fn ensure_space_meta(bridge: &Bridge, space_id: Uuid) -> Result<SpaceAvatarMeta> {
    if let Some(meta) = bridge.avatar_emojis.space_meta.lock().await.get(&space_id) {
        return Ok(meta.clone());
    }
    let related = bridge.boluo.space_with_related(space_id).await?;
    let meta = space_meta_from_related(&related);
    bridge
        .avatar_emojis
        .space_meta
        .lock()
        .await
        .insert(space_id, meta.clone());
    Ok(meta)
}

fn space_meta_from_related(related: &generated::SpaceWithRelated) -> SpaceAvatarMeta {
    let member_avatars = related
        .members
        .values()
        .map(|member| (member.user.id, member.user.avatar_id))
        .collect();
    SpaceAvatarMeta {
        space_name: related.space.record.name.clone(),
        member_avatars,
    }
}

async fn upload_avatar_emoji(
    bridge: &Bridge,
    binding: Binding,
    config: &AvatarEmojiConfig,
    request: AvatarRequest,
) -> Result<String> {
    let media = bridge.boluo.download_media(request.media_id).await?;
    let png_bytes =
        render_emoji_bytes(media.bytes, media.mime, request.shape, request.crop_mode).await?;
    let png_hash = png_content_hash(&png_bytes);

    let space_name = ensure_space_meta(bridge, binding.space_id)
        .await
        .map(|meta| meta.space_name)
        .unwrap_or_else(|_| "Boluo".to_string());

    let binding_lock = bridge.avatar_emojis.binding_lock(binding.id).await;
    let _guard = binding_lock.lock().await;

    if let Some(existing) = bridge
        .store
        .avatar_emoji(binding.id, request.media_id, request.shape)
        .await?
    {
        return Ok(existing);
    }

    // Telegram silently deduplicates identical PNGs in `addStickerToSet`, so reuse
    // an already-uploaded sticker with the same rendered bytes.
    if let Some(cached) = bridge
        .store
        .avatar_emoji_by_hash(binding.id, &png_hash)
        .await?
    {
        bridge
            .store
            .record_avatar_emoji(
                binding.id,
                request.media_id,
                request.shape,
                &png_hash,
                &cached.set_name,
                &cached.tg_file_id,
                &cached.custom_emoji_id,
            )
            .await?;
        return Ok(cached.custom_emoji_id);
    }

    let dir = std::env::temp_dir().join(format!("boluo-bridge-emoji-{}", Uuid::new_v4()));
    tokio::fs::create_dir_all(&dir)
        .await
        .context("failed to create temporary emoji directory")?;
    let path = dir.join(format!(
        "{}-{}.png",
        request.media_id,
        request.shape.as_str()
    ));
    tokio::fs::write(&path, &png_bytes)
        .await
        .context("failed to stage custom emoji PNG")?;

    let result = add_to_space_sticker_set(
        bridge,
        binding,
        config,
        &space_name,
        &path,
        request,
        &png_hash,
    )
    .await;

    if let Err(error) = tokio::fs::remove_dir_all(&dir).await {
        warn!(error = %error, "failed to remove temporary emoji directory");
    }
    result
}

async fn render_emoji_bytes(
    bytes: Vec<u8>,
    mime: Option<String>,
    shape: AvatarShape,
    crop_mode: CropMode,
) -> Result<Vec<u8>> {
    static AVATAR_RENDER_CONCURRENCY_LIMIT: Semaphore = Semaphore::const_new(1);
    let _permit = AVATAR_RENDER_CONCURRENCY_LIMIT
        .acquire()
        .await
        .context("avatar emoji conversion semaphore closed")?;
    tokio::task::spawn_blocking(move || {
        render_custom_emoji_png(&bytes, mime.as_deref(), shape, crop_mode)
    })
    .await
    .context("avatar emoji conversion task panicked")?
}

async fn add_to_space_sticker_set(
    bridge: &Bridge,
    binding: Binding,
    config: &AvatarEmojiConfig,
    space_name: &str,
    path: &std::path::Path,
    request: AvatarRequest,
    png_hash: &str,
) -> Result<String> {
    let latest = bridge.store.latest_avatar_emoji_set(binding.id).await?;
    let mut next_part = match latest {
        Some(ref set) if set.sticker_count < TELEGRAM_MAX_CUSTOM_EMOJI_PER_SET => {
            match try_add_to_existing_set(bridge, config.owner_user_id, &set.set_name, path).await?
            {
                AddOutcome::Added {
                    file_id,
                    custom_emoji_id,
                    sticker_count,
                } => {
                    persist_uploaded_emoji(
                        bridge,
                        binding.id,
                        request,
                        png_hash,
                        set.part,
                        &set.set_name,
                        sticker_count,
                        &file_id,
                        &custom_emoji_id,
                    )
                    .await?;
                    return Ok(custom_emoji_id);
                }
                AddOutcome::NeedsNewSet => set.part + 1,
            }
        }
        Some(ref set) => set.part + 1,
        None => 1,
    };

    for _ in 0..MAX_SET_PART_RETRIES {
        let set_name = sticker_set_name(binding.space_id, next_part, &config.bot_username)?;
        let title = sticker_set_title(space_name, next_part);
        let sticker = input_sticker(path);
        let params = CreateNewStickerSetParams::builder()
            .user_id(config.owner_user_id)
            .name(set_name.clone())
            .title(title)
            .stickers(vec![sticker])
            .sticker_type(StickerType::CustomEmoji)
            .needs_repainting(false)
            .build();

        match retry_on_rate_limit(|| bridge.tg.create_new_sticker_set(&params)).await {
            Ok(_) => {
                let (file_id, custom_emoji_id, sticker_count) =
                    fetch_last_sticker(bridge, &set_name).await?;
                persist_uploaded_emoji(
                    bridge,
                    binding.id,
                    request,
                    png_hash,
                    next_part,
                    &set_name,
                    sticker_count,
                    &file_id,
                    &custom_emoji_id,
                )
                .await?;
                info!(
                    space_id = %binding.space_id,
                    set_name,
                    part = next_part,
                    "created custom emoji sticker set for space"
                );
                return Ok(custom_emoji_id);
            }
            Err(frankenstein::Error::Api(response))
                if response.error_code == 400
                    && response
                        .description
                        .to_ascii_lowercase()
                        .contains("occupied") =>
            {
                // Skip sets left over from a wiped DB so we never collide with
                // untracked stickers inside them.
                next_part += 1;
            }
            Err(error) => {
                return Err(error)
                    .with_context(|| format!("createNewStickerSet failed for {set_name}"));
            }
        }
    }

    bail!(
        "exhausted retries creating custom emoji sticker set for space {}",
        binding.space_id
    )
}

enum AddOutcome {
    Added {
        file_id: String,
        custom_emoji_id: String,
        sticker_count: u32,
    },
    NeedsNewSet,
}

async fn try_add_to_existing_set(
    bridge: &Bridge,
    owner_user_id: u64,
    set_name: &str,
    path: &std::path::Path,
) -> Result<AddOutcome> {
    let params = AddStickerToSetParams::builder()
        .user_id(owner_user_id)
        .name(set_name)
        .sticker(input_sticker(path))
        .build();
    match retry_on_rate_limit(|| bridge.tg.add_sticker_to_set(&params)).await {
        Ok(_) => {
            let (file_id, custom_emoji_id, sticker_count) =
                fetch_last_sticker(bridge, set_name).await?;
            Ok(AddOutcome::Added {
                file_id,
                custom_emoji_id,
                sticker_count,
            })
        }
        Err(frankenstein::Error::Api(response))
            if response.error_code == 400 && is_set_rollover_error(&response.description) =>
        {
            debug!(
                set_name,
                description = %response.description,
                "custom emoji set full or missing; rolling over to next part"
            );
            Ok(AddOutcome::NeedsNewSet)
        }
        Err(error) => Err(error).with_context(|| format!("addStickerToSet failed for {set_name}")),
    }
}

fn is_set_rollover_error(description: &str) -> bool {
    let lower = description.to_ascii_lowercase();
    lower.contains("stickers_too_much")
        || lower.contains("stickerset_invalid")
        || lower.contains("too many stickers")
}

async fn fetch_last_sticker(bridge: &Bridge, set_name: &str) -> Result<(String, String, u32)> {
    let params = GetStickerSetParams::builder().name(set_name).build();
    let set = retry_on_rate_limit(|| bridge.tg.get_sticker_set(&params))
        .await
        .with_context(|| format!("getStickerSet failed for {set_name}"))?
        .result;
    let count = u32::try_from(set.stickers.len()).unwrap_or(u32::MAX);
    let last = set
        .stickers
        .last()
        .ok_or_else(|| anyhow!("sticker set {set_name} returned no stickers"))?;
    let custom_emoji_id = last
        .custom_emoji_id
        .clone()
        .ok_or_else(|| anyhow!("sticker in {set_name} has no custom_emoji_id"))?;
    Ok((last.file_id.clone(), custom_emoji_id, count))
}

#[allow(clippy::too_many_arguments)]
async fn persist_uploaded_emoji(
    bridge: &Bridge,
    binding_id: i64,
    request: AvatarRequest,
    png_hash: &str,
    part: u32,
    set_name: &str,
    sticker_count: u32,
    file_id: &str,
    custom_emoji_id: &str,
) -> Result<()> {
    bridge
        .store
        .record_avatar_emoji_set(binding_id, part, set_name, sticker_count)
        .await?;
    bridge
        .store
        .record_avatar_emoji(
            binding_id,
            request.media_id,
            request.shape,
            png_hash,
            set_name,
            file_id,
            custom_emoji_id,
        )
        .await?;
    Ok(())
}

fn input_sticker(path: &std::path::Path) -> InputSticker {
    InputSticker::builder()
        .sticker(path.to_path_buf())
        .format(StickerFormat::Static)
        .emoji_list(vec![AVATAR_FALLBACK_EMOJI.to_string()])
        .build()
}

fn sticker_set_name(space_id: Uuid, part: u32, bot_username: &str) -> Result<String> {
    let bot_username = bot_username.trim().trim_start_matches('@');
    let suffix = format!("_{part}_by_{bot_username}");
    let prefix = "b_";
    let available = TELEGRAM_MAX_STICKER_SET_NAME_LEN
        .checked_sub(prefix.len() + suffix.len())
        .filter(|&n| n >= 4)
        .ok_or_else(|| {
            anyhow!("bot username `{bot_username}` is too long for a sticker set name")
        })?;
    let hex = space_id.simple().to_string();
    let short_hex = &hex[..available.min(16)];
    Ok(format!("{prefix}{short_hex}{suffix}"))
}

fn sticker_set_title(space_name: &str, part: u32) -> String {
    let base = space_name.trim();
    let base = if base.is_empty() { "Boluo" } else { base };
    let suffix = if part > 1 {
        format!(" Avatars #{part}")
    } else {
        " Avatars".to_string()
    };
    let max_base_chars = TELEGRAM_MAX_STICKER_SET_TITLE_LEN.saturating_sub(suffix.chars().count());
    let truncated: String = base.chars().take(max_base_chars).collect();
    format!("{truncated}{suffix}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_message(
        in_game: bool,
        portrait_id: Option<Uuid>,
        whisper: bool,
    ) -> generated::Message {
        serde_json::from_value(serde_json::json!({
            "id": Uuid::from_u128(1),
            "senderId": Uuid::from_u128(2),
            "channelId": Uuid::from_u128(3),
            "name": "Alice",
            "seed": [],
            "inGame": in_game,
            "text": "hi",
            "whisperToUsers": whisper.then(|| vec![Uuid::from_u128(4)]),
            "entities": [],
            "created": "2026-01-01T00:00:00Z",
            "modified": "2026-01-01T00:00:00Z",
            "posP": 1,
            "posQ": 1,
            "pos": 1.0,
            "color": "",
            "portraitId": portrait_id,
        }))
        .unwrap()
    }

    #[test]
    fn in_game_portrait_uses_circular_focal_crop() {
        let portrait = Uuid::from_u128(10);
        let user_avatar = Uuid::from_u128(20);

        assert_eq!(
            avatar_plan_for_message(
                &sample_message(true, Some(portrait), false),
                Some(user_avatar)
            ),
            Some(AvatarPlan {
                source: AvatarSource::PortraitAsset(portrait),
                shape: AvatarShape::Circle,
                crop_mode: CropMode::FocalPortrait,
            })
        );
    }

    #[test]
    fn in_game_message_without_portrait_shows_no_avatar() {
        let user_avatar = Uuid::from_u128(20);

        assert_eq!(
            avatar_plan_for_message(&sample_message(true, None, false), Some(user_avatar)),
            None
        );
    }

    #[test]
    fn out_of_game_portrait_uses_rounded_square_focal_crop() {
        let portrait = Uuid::from_u128(10);
        let user_avatar = Uuid::from_u128(20);

        assert_eq!(
            avatar_plan_for_message(
                &sample_message(false, Some(portrait), false),
                Some(user_avatar)
            ),
            Some(AvatarPlan {
                source: AvatarSource::PortraitAsset(portrait),
                shape: AvatarShape::RoundedSquare,
                crop_mode: CropMode::FocalPortrait,
            })
        );
    }

    #[test]
    fn out_of_game_message_without_portrait_falls_back_to_user_avatar() {
        let user_avatar = Uuid::from_u128(20);

        assert_eq!(
            avatar_plan_for_message(&sample_message(false, None, false), Some(user_avatar)),
            Some(AvatarPlan {
                source: AvatarSource::UserAvatarMedia(user_avatar),
                shape: AvatarShape::RoundedSquare,
                crop_mode: CropMode::CenterSquare,
            })
        );
    }

    #[test]
    fn whisper_message_never_shows_avatar() {
        let portrait = Uuid::from_u128(10);
        let user_avatar = Uuid::from_u128(20);

        assert_eq!(
            avatar_plan_for_message(
                &sample_message(true, Some(portrait), true),
                Some(user_avatar)
            ),
            None
        );
    }

    #[test]
    fn sticker_set_name_follows_telegram_rules() {
        let space_id = Uuid::parse_str("a1b2c3d4-e5f6-4789-abcd-0123456789ab").unwrap();
        let name = sticker_set_name(space_id, 1, "boluo_bridge_bot").unwrap();

        assert_eq!(name, "b_a1b2c3d4e5f64789_1_by_boluo_bridge_bot");
        assert!(name.len() <= TELEGRAM_MAX_STICKER_SET_NAME_LEN);
        assert!(name.starts_with(|c: char| c.is_ascii_alphabetic()));
        assert!(!name.contains("__"));
        assert!(name.ends_with("_by_boluo_bridge_bot"));
    }

    #[test]
    fn sticker_set_title_truncates_to_64_chars() {
        let long_name = "跑团空间".repeat(30);
        let title = sticker_set_title(&long_name, 2);

        assert!(title.chars().count() <= TELEGRAM_MAX_STICKER_SET_TITLE_LEN);
        assert!(title.ends_with(" Avatars #2"));
        assert_eq!(sticker_set_title("   ", 1), "Boluo Avatars");
    }
}
