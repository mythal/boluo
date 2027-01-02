//! Boluo HTTP + WebSocket client. Auth is a bearer token for a real Boluo user;
//! the server has no bot-token concept.

use anyhow::{Context, Result, anyhow};
use generated::{
    Channel, ChannelWithMaybeMember, LoginReturn, Message, Space, SpaceMember, SpaceWithMember,
    SpaceWithRelated, User,
};
use reqwest::header::CONTENT_TYPE;
use serde::{Deserialize, Serialize};
use serde_json::json;
use shared_types::components::ComponentPayload;
use shared_types::entities::{Entity, Span};
use shared_types::events::Token;
use shared_types::messages::{Entities, NewMessage};
use uuid::Uuid;

use crate::interpreter::EntryComponentEffectInput;
use crate::store::EventCursor;

pub use generated::{Update, UpdateBody};

/// Every REST response is wrapped as `{ isOk, ok, err }`.
#[derive(Deserialize)]
struct WebResult<T> {
    #[serde(rename = "isOk")]
    is_ok: bool,
    ok: Option<T>,
    err: Option<WebError>,
}

#[derive(Debug, Deserialize)]
struct WebError {
    code: String,
    message: String,
}

pub enum SpaceLookup {
    Found(Space),
    NotFound,
    NoPermission,
}

#[derive(Deserialize)]
struct UploadedMedia {
    id: Uuid,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AssetRecord {
    media_id: Uuid,
}

/// Body for `POST /api/messages/edit`; omitted fields default on the server.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EditMessage<'a> {
    message_id: Uuid,
    name: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    in_game: Option<bool>,
    is_action: bool,
    text: &'a str,
    entities: &'a Entities,
    media_id: Option<Uuid>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MessageEntryEffectsResponse {
    effects: Vec<EntryEffectHistoryResponse>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EntryEffectHistoryResponse {
    #[serde(default)]
    component_history: Vec<EntryComponentHistoryResponse>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EntryComponentHistoryResponse {
    scope_id: Uuid,
    entry_id: Uuid,
    key: String,
    component_type: String,
    payload: Option<ComponentPayload>,
    before_payload: Option<ComponentPayload>,
}

pub struct MediaFile {
    pub bytes: Vec<u8>,
    pub mime: Option<String>,
}

impl<T> WebResult<T> {
    fn into_result(self) -> Result<T> {
        if self.is_ok {
            self.ok
                .ok_or_else(|| anyhow!("response marked ok but had no payload"))
        } else {
            match self.err {
                Some(error) => Err(anyhow!("boluo error {}: {}", error.code, error.message)),
                None => Err(anyhow!("Boluo response marked as failed without an error")),
            }
        }
    }
}

pub struct Boluo {
    http: reqwest::Client,
    base_url: String,
    token: String,
    user_id: Uuid,
}

impl Boluo {
    pub async fn with_token(base_url: String, token: String) -> Result<Self> {
        let mut boluo = Boluo {
            http: reqwest::Client::new(),
            base_url,
            token,
            user_id: Uuid::nil(),
        };
        boluo.user_id = boluo
            .query_self()
            .await?
            .ok_or_else(|| anyhow!("Boluo session token is not authenticated"))?
            .id;
        Ok(boluo)
    }

    pub async fn login(base_url: String, username: &str, password: &str) -> Result<Self> {
        let http = reqwest::Client::new();
        let url = format!("{base_url}/api/users/login");
        let resp: WebResult<LoginReturn> = http
            .post(&url)
            .json(&json!({
                "username": username,
                "password": password,
                "withToken": true,
            }))
            .send()
            .await
            .context("login request failed")?
            .json()
            .await
            .context("failed to decode login response")?;
        let login = resp.into_result()?;
        let user_id = login.me.user.id;
        let token = login
            .token
            .ok_or_else(|| anyhow!("login succeeded but returned no token"))?;
        Ok(Boluo {
            http,
            base_url,
            token,
            user_id,
        })
    }

    pub fn user_id(&self) -> Uuid {
        self.user_id
    }

    fn auth(&self, req: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        req.header("Authorization", format!("Bearer {}", self.token))
    }

    pub async fn channels_by_space(&self, space_id: Uuid) -> Result<Vec<Channel>> {
        let url = format!("{}/api/channels/by_space?id={space_id}", self.base_url);
        let resp: WebResult<Vec<ChannelWithMaybeMember>> = self
            .auth(self.http.get(&url))
            .send()
            .await
            .context("channels_by_space request failed")?
            .json()
            .await
            .context("failed to decode channels_by_space response")?;
        Ok(resp.into_result()?.into_iter().map(|c| c.channel).collect())
    }

    pub async fn space_with_related(&self, space_id: Uuid) -> Result<SpaceWithRelated> {
        let url = format!(
            "{}/api/spaces/query_with_related?id={space_id}",
            self.base_url
        );
        let resp: WebResult<SpaceWithRelated> = self
            .auth(self.http.get(&url))
            .send()
            .await
            .context("space query_with_related request failed")?
            .json()
            .await
            .context("failed to decode space query_with_related response")?;
        resp.into_result()
    }

    pub async fn lookup_space(&self, space_id: Uuid) -> Result<SpaceLookup> {
        let url = format!("{}/api/spaces/query?id={space_id}", self.base_url);
        let resp: WebResult<Space> = self
            .auth(self.http.get(&url))
            .send()
            .await
            .context("space query request failed")?
            .json()
            .await
            .context("failed to decode space query response")?;
        if resp.is_ok {
            return resp
                .ok
                .map(SpaceLookup::Found)
                .ok_or_else(|| anyhow!("space response marked ok but had no payload"));
        }
        match resp.err.as_ref().map(|error| error.code.as_str()) {
            Some("NOT_FOUND") => Ok(SpaceLookup::NotFound),
            Some("NO_PERMISSION") => Ok(SpaceLookup::NoPermission),
            _ => match resp.into_result() {
                Err(error) => Err(error),
                Ok(_) => unreachable!("failed response cannot contain a successful space"),
            },
        }
    }

    /// Reports whether the authenticated account is a member of the space.
    pub async fn is_member(&self, space_id: Uuid) -> Result<bool> {
        let url = format!("{}/api/spaces/my_space_member?id={space_id}", self.base_url);
        let resp: WebResult<Option<SpaceMember>> = self
            .auth(self.http.get(&url))
            .send()
            .await
            .context("my_space_member request failed")?
            .json()
            .await
            .context("failed to decode my_space_member response")?;
        Ok(resp.into_result()?.is_some())
    }

    /// Joins a space so the account becomes a member. Public spaces need no
    /// `token`; private ones require the invite token carried by an invite link.
    pub async fn join_space(&self, space_id: Uuid, token: Option<Uuid>) -> Result<Space> {
        let mut url = format!("{}/api/spaces/join?spaceId={space_id}", self.base_url);
        if let Some(token) = token {
            use std::fmt::Write as _;
            write!(url, "&token={token}").expect("writing to a String cannot fail");
        }
        let resp: WebResult<SpaceWithMember> = self
            .auth(self.http.post(&url))
            .send()
            .await
            .context("join_space request failed")?
            .json()
            .await
            .context("failed to decode join_space response")?;
        Ok(resp.into_result()?.space)
    }

    /// Uploads a file (raw bytes as the body, metadata as query params) and
    /// returns the new media id.
    pub async fn upload_media(&self, filename: &str, mime: &str, bytes: Vec<u8>) -> Result<Uuid> {
        let size = bytes.len().to_string();
        let url = reqwest::Url::parse_with_params(
            &format!("{}/api/media/upload", self.base_url),
            &[("filename", filename), ("mimeType", mime), ("size", &size)],
        )
        .context("failed to build media upload URL")?;
        let resp: WebResult<UploadedMedia> = self
            .auth(self.http.post(url))
            .body(bytes)
            .send()
            .await
            .context("media upload request failed")?
            .json()
            .await
            .context("failed to decode media upload response")?;
        Ok(resp.into_result()?.id)
    }

    pub async fn asset_media_id(&self, space_id: Uuid, asset_id: Uuid) -> Result<Uuid> {
        let url = format!(
            "{}/api/assets/query?spaceId={space_id}&assetId={asset_id}",
            self.base_url
        );
        let resp: WebResult<AssetRecord> = self
            .auth(self.http.get(&url))
            .send()
            .await
            .context("asset query request failed")?
            .json()
            .await
            .context("failed to decode asset query response")?;
        Ok(resp.into_result()?.media_id)
    }

    /// Downloads a media file by id. Unauthenticated: media URLs are public,
    /// and this follows the redirect to public storage.
    pub async fn download_media(&self, media_id: Uuid) -> Result<MediaFile> {
        let url = format!("{}/api/media/get?id={media_id}", self.base_url);
        let resp = self
            .http
            .get(&url)
            .send()
            .await
            .context("media download request failed")?
            .error_for_status()
            .context("media download returned an error status")?;
        let mime = resp
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            // Drop parameters such as `; charset=binary` so callers match bare types.
            .and_then(|value| value.split(';').next())
            .map(|value| value.trim().to_string());
        let bytes = resp
            .bytes()
            .await
            .context("failed to read media bytes")?
            .to_vec();
        Ok(MediaFile { bytes, mime })
    }

    async fn query_self(&self) -> Result<Option<User>> {
        let url = format!("{}/api/users/query_self", self.base_url);
        let resp: WebResult<Option<User>> = self
            .auth(self.http.get(&url))
            .send()
            .await
            .context("query_self request failed")?
            .json()
            .await
            .context("failed to decode query_self response")?;
        resp.into_result()
    }

    pub async fn events_token(&self) -> Result<Uuid> {
        let url = format!("{}/api/events/token", self.base_url);
        let resp: WebResult<Token> = self
            .auth(self.http.get(&url))
            .send()
            .await
            .context("events_token request failed")?
            .json()
            .await
            .context("failed to decode events_token response")?;
        Ok(resp.into_result()?.token)
    }

    pub async fn entry_effects_by_message(
        &self,
        space_id: Uuid,
        message_id: Uuid,
    ) -> Result<Vec<EntryComponentEffectInput>> {
        let url = format!("{}/api/entries/effects_by_messages", self.base_url);
        let resp: WebResult<Vec<MessageEntryEffectsResponse>> = self
            .auth(self.http.post(&url))
            .json(&json!({
                "spaceId": space_id,
                "messageIds": [message_id],
            }))
            .send()
            .await
            .context("effects_by_messages request failed")?
            .json()
            .await
            .context("failed to decode effects_by_messages response")?;
        let messages = resp.into_result()?;
        Ok(messages
            .into_iter()
            .flat_map(|message| message.effects)
            .flat_map(|effect| effect.component_history)
            .map(|item| EntryComponentEffectInput {
                scope_id: Some(item.scope_id),
                entry_id: Some(item.entry_id),
                component_type: item.component_type,
                key: item.key,
                display_name: None,
                before: item.before_payload,
                after: item.payload,
            })
            .collect())
    }

    pub async fn send_message(&self, msg: &NewMessage) -> Result<Message> {
        let url = format!("{}/api/messages/send", self.base_url);
        let resp: WebResult<Message> = self
            .auth(self.http.post(&url))
            .json(msg)
            .send()
            .await
            .context("send_message request failed")?
            .json()
            .await
            .context("failed to decode send_message response")?;
        resp.into_result()
    }

    /// The bridge only edits messages it sent, so the server's sender check passes.
    #[allow(clippy::too_many_arguments)]
    pub async fn edit_message(
        &self,
        message_id: Uuid,
        name: &str,
        in_game: Option<bool>,
        is_action: bool,
        text: &str,
        entities: &Entities,
        media_id: Option<Uuid>,
    ) -> Result<Message> {
        let url = format!("{}/api/messages/edit", self.base_url);
        let payload = EditMessage {
            message_id,
            name,
            in_game,
            is_action,
            text,
            entities,
            media_id,
        };
        let resp: WebResult<Message> = self
            .auth(self.http.post(&url))
            .json(&payload)
            .send()
            .await
            .context("edit_message request failed")?
            .json()
            .await
            .context("failed to decode edit_message response")?;
        resp.into_result()
    }

    pub fn connect_url(&self, space_id: Uuid, token: Uuid, cursor: Option<EventCursor>) -> String {
        let ws_base = self
            .base_url
            .replacen("https://", "wss://", 1)
            .replacen("http://", "ws://", 1);
        let mut url = format!("{ws_base}/api/events/connect?mailbox={space_id}&token={token}");
        if let Some(cursor) = cursor {
            use std::fmt::Write as _;
            write!(
                url,
                "&after={}&node={}&seq={}",
                cursor.timestamp, cursor.node, cursor.seq
            )
            .expect("writing to a String cannot fail");
        }
        url
    }
}

#[allow(clippy::too_many_arguments)]
pub fn rich_message(
    channel_id: Uuid,
    name: String,
    text: String,
    entities: Entities,
    in_game: bool,
    is_action: bool,
    media_id: Option<Uuid>,
    preview_id: Option<Uuid>,
) -> NewMessage {
    let entities = if entities.0.is_empty() {
        text_entities(&text)
    } else {
        entities
    };
    NewMessage {
        channel_id,
        name,
        entities,
        text,
        in_game,
        is_action,
        media_id,
        preview_id,
        ..Default::default()
    }
}

/// Builds a `PREVIEW` client-event frame for the Boluo WebSocket, as a web
/// client sends while composing. A cleared frame (empty text, no entities) tells
/// the server to cancel the preview.
#[allow(clippy::too_many_arguments)]
pub fn preview_frame(
    channel_id: Uuid,
    id: Uuid,
    version: u16,
    name: &str,
    in_game: bool,
    is_action: bool,
    text: Option<&str>,
    entities: Option<&Entities>,
    clear: bool,
) -> String {
    let (text_value, entities_value) = if clear {
        (json!(""), json!([]))
    } else {
        let entities_value = match (entities, text) {
            (Some(entities), _) if !entities.0.is_empty() => {
                serde_json::to_value(entities).unwrap_or_else(|_| json!([]))
            }
            (_, Some(text)) => {
                serde_json::to_value(text_entities(text)).unwrap_or_else(|_| json!([]))
            }
            _ => json!([]),
        };
        (json!(text), entities_value)
    };
    json!({
        "type": "PREVIEW",
        "preview": {
            "id": id,
            "v": version,
            "channelId": channel_id,
            "name": name,
            "mediaId": null,
            "inGame": in_game,
            "isAction": is_action,
            "text": text_value,
            "clear": clear,
            "entities": entities_value,
            "editFor": null,
            "edit": null,
        }
    })
    .to_string()
}

/// A single Text span over the whole message; the server rejects empty entities.
pub fn text_entities(text: &str) -> Entities {
    let len = text.encode_utf16().count() as i32;
    Entities(vec![Entity::Text(Span { start: 0, len })])
}

#[cfg(test)]
mod tests {
    use super::*;
    use shared_types::preview::PreviewPost;

    #[test]
    fn login_response_accepts_server_rfc3339_timestamps() {
        let response = json!({
            "isOk": true,
            "ok": {
                "me": {
                    "user": {
                        "id": "00000000-0000-0000-0000-000000000001",
                        "username": "bridge",
                        "nickname": "Bridge",
                        "bio": "",
                        "joined": "2026-11-15T08:54:14.188763Z",
                        "avatarId": null,
                        "defaultColor": "#ffffff"
                    },
                    "settings": {},
                    "myChannels": [],
                    "mySpaces": []
                },
                "token": "test-session"
            },
            "err": null
        });
        let decoded: WebResult<LoginReturn> = serde_json::from_value(response).unwrap();
        let login = decoded.into_result().unwrap();
        assert_eq!(login.me.user.id, Uuid::from_u128(1));
        assert_eq!(login.token.as_deref(), Some("test-session"));
        let encoded = serde_json::to_value(login.me.user).unwrap();
        assert_eq!(encoded["joined"], "2026-11-15T08:54:14.188763Z");
    }

    #[test]
    fn asset_query_response_extracts_media_id() {
        let media_id = Uuid::from_u128(42);
        let response = json!({
            "isOk": true,
            "ok": {
                "id": "00000000-0000-0000-0000-000000000010",
                "spaceId": "00000000-0000-0000-0000-000000000020",
                "mediaId": media_id,
                "creatorId": null,
                "name": "portrait.png",
                "policy": "UNLISTED",
                "mimeType": "image/png",
                "created": "2026-11-15T08:54:14.188763Z"
            },
            "err": null
        });
        let decoded: WebResult<AssetRecord> = serde_json::from_value(response).unwrap();
        assert_eq!(decoded.into_result().unwrap().media_id, media_id);
    }

    #[test]
    fn omitted_update_lifetime_defaults_to_persistent() {
        let frame = json!({
            "mailbox": "00000000-0000-0000-0000-000000000001",
            "id": { "timestamp": 1700000000000.0, "node": 1, "seq": 5 },
            "body": {
                "type": "MESSAGE_DELETED",
                "channelId": "00000000-0000-0000-0000-000000000002",
                "messageId": "00000000-0000-0000-0000-000000000003",
                "pos": 1.0
            }
        });
        let update: Update = serde_json::from_value(frame).unwrap();
        assert!(matches!(update.live, generated::UpdateLifetime::Persistent));
    }

    #[test]
    fn preview_frame_matches_the_server_client_event() {
        let channel_id = Uuid::new_v4();
        let id = Uuid::new_v4();
        let frame = preview_frame(
            channel_id,
            id,
            3,
            "Alice",
            false,
            false,
            Some("hi"),
            None,
            false,
        );
        let value: serde_json::Value = serde_json::from_str(&frame).unwrap();

        assert_eq!(value["type"], "PREVIEW");
        // The payload must deserialize into the shape the server accepts.
        let post: PreviewPost = serde_json::from_value(value["preview"].clone()).unwrap();
        assert_eq!(post.id, id);
        assert_eq!(post.channel_id, channel_id);
        assert_eq!(post.version, 3);
        assert_eq!(post.name, "Alice");
        assert_eq!(post.text.as_deref(), Some("hi"));
        assert!(!post.clear);
        assert_eq!(post.entities.0.len(), 1);
    }

    #[test]
    fn cleared_preview_frame_cancels_the_compose_preview() {
        let frame = preview_frame(
            Uuid::new_v4(),
            Uuid::new_v4(),
            4,
            "Alice",
            false,
            false,
            None,
            None,
            true,
        );
        let value: serde_json::Value = serde_json::from_str(&frame).unwrap();
        let post: PreviewPost = serde_json::from_value(value["preview"].clone()).unwrap();

        assert!(post.clear);
        assert_eq!(post.text.as_deref(), Some(""));
        assert!(post.entities.0.is_empty());
    }

    #[test]
    fn rich_message_links_preview_id_and_counts_utf16_len() {
        let channel_id = Uuid::new_v4();
        let preview_id = Uuid::new_v4();
        let msg = rich_message(
            channel_id,
            "Alice".to_string(),
            "hi 🐙".to_string(),
            Entities::default(),
            true,
            true,
            None,
            Some(preview_id),
        );

        assert_eq!(msg.preview_id, Some(preview_id));
        assert_eq!(msg.channel_id, channel_id);
        assert_eq!(msg.text, "hi 🐙");
        assert!(msg.in_game);
        assert!(msg.is_action);
        assert!(msg.media_id.is_none());
        match msg.entities.0.as_slice() {
            [Entity::Text(span)] => {
                assert_eq!(span.len, "hi 🐙".encode_utf16().count() as i32);
                assert_eq!(span.len, 5);
            }
            other => panic!("unexpected entities: {other:?}"),
        }
    }
}
