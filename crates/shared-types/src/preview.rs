use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::entities::Entity;
use crate::messages::Entities;

fn is_false(value: &bool) -> bool {
    !*value
}

fn is_zero_i16(value: &i16) -> bool {
    *value == 0
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(tag = "type")]
pub enum PreviewDiffOp {
    #[serde(rename = "SPLICE")]
    Splice {
        /// The start index for inserting.
        ///
        /// UTF-16 code units.
        ///
        /// Assumes the text length fits within u16 (no overflow expected).
        i: u16,
        /// The length of the text to be replaced.
        ///
        /// UTF-16 code units.
        ///
        /// Assumes the text length fits within u16 (no overflow expected).
        len: u16,
        /// The text to be inserted
        #[serde(rename = "_")]
        text: String,
    },
    #[serde(rename = "A")]
    Append {
        /// The text to be appended
        #[serde(rename = "_")]
        text: String,
    },
    #[serde(rename = "NAME")]
    ChangeName { name: String },
}

/// A diff to be applied to a keyframe preview
///
/// Diff ops are a full patch relative to the referenced keyframe preview.
///
/// Changes to fields outside text/name/entities (e.g., media_id, in_game, is_action, clear,
/// edit_for, edit) must be sent as a full Preview keyframe.
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct PreviewDiffPost {
    /// Channel ID
    #[serde(rename = "ch")]
    pub channel_id: Uuid,
    /// The id of the keyframe preview that is being edited
    pub id: Uuid,
    /// The version of the keyframe preview that this diff is based on.
    ///
    /// Assumes the version fits within u16 (no overflow expected).
    #[serde(rename = "ref")]
    pub keyframe_version: u16,
    /// The version of the diff
    ///
    /// Every edit will increase the version.
    ///
    /// Assumes the version fits within u16 (no overflow expected).
    #[serde(default, rename = "v")]
    pub version: u16,
    /// The modifications to be applied
    pub op: Vec<PreviewDiffOp>,
    /// Entities. If empty, the client should parse the text to regenerate entities.
    #[serde(default, rename = "xs", skip_serializing_if = "Vec::is_empty")]
    pub entities: Vec<Entity>,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct PreviewDiff {
    pub sender: Uuid,
    #[serde(rename = "_")]
    pub payload: PreviewDiffPost,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub id: Uuid,
    /// The version of the preview
    ///
    /// Every edit will increase the version.
    ///
    /// Start from 1.
    #[serde(default, rename = "v")]
    pub version: u16,
    pub sender_id: Uuid,
    pub channel_id: Uuid,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_message_id: Option<Uuid>,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub media_id: Option<Uuid>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub in_game: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub is_action: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub is_master: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub clear: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub whisper_to_users: Option<Vec<Uuid>>,
    pub entities: Entities,
    pub pos: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(type = Option<String>)]
    #[serde(with = "time::serde::rfc3339::option")]
    pub edit_for: Option<OffsetDateTime>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edit: Option<PreviewEdit>,
    #[serde(default, skip_serializing_if = "is_zero_i16")]
    pub indent: i16,
}

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct PreviewEdit {
    #[specta(type = OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    pub time: OffsetDateTime,
    pub p: i32,
    pub q: i32,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct PreviewPost {
    pub id: Uuid,
    #[serde(default, rename = "v")]
    pub version: u16,
    pub channel_id: Uuid,
    pub name: String,
    pub media_id: Option<Uuid>,
    #[serde(default)]
    pub in_game: bool,
    #[serde(default)]
    pub is_action: bool,
    pub text: Option<String>,
    #[serde(default)]
    pub clear: bool,
    pub entities: Entities,
    #[serde(default)]
    #[specta(type = Option<String>)]
    #[serde(with = "time::serde::rfc3339::option")]
    pub edit_for: Option<OffsetDateTime>,
    #[serde(default)]
    pub edit: Option<PreviewEdit>,
    #[serde(default)]
    pub indent: i16,
}
