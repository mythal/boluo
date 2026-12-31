use serde::Deserialize;
use uuid::Uuid;

use super::content::{base64_bytes, optional_base64_bytes};
use super::models::DocumentKind;
use crate::spaces::ResourceAccess;

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct QueryDocument {
    pub space_id: Uuid,
    pub document_id: Uuid,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ListDocuments {
    pub space_id: Uuid,
    #[serde(default)]
    pub include_archived: bool,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct CreateDocument {
    pub space_id: Uuid,
    pub kind: DocumentKind,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    pub access: ResourceAccess,
    #[serde(default, with = "optional_base64_bytes")]
    #[specta(type = Option<String>)]
    pub initial_state: Option<Vec<u8>>,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct EditDocument {
    pub space_id: Uuid,
    pub document_id: Uuid,
    pub edit: DocumentEdit,
}

/// What the user wants to change. `base` is the value which they began from:
/// the edit is a conflict when someone else has replaced it in the meantime.
#[derive(Deserialize, Debug, specta::Type)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum DocumentEdit {
    SetTitle {
        title: String,
        base: String,
    },
    /// Removes first, then adds.
    ChangeTags {
        add: Vec<String>,
        remove: Vec<String>,
    },
    /// Removes first, then adds.
    ChangeKeywords {
        add: Vec<String>,
        remove: Vec<String>,
    },
    SetAccess {
        access: ResourceAccess,
        base: ResourceAccess,
    },
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveDocument {
    pub space_id: Uuid,
    pub document_id: Uuid,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RestoreDocument {
    pub space_id: Uuid,
    pub document_id: Uuid,
}

#[derive(Deserialize, Debug, Clone, Copy, PartialEq, Eq, specta::Type)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum AppendPrecondition {
    Merge,
    AtSeq {
        #[specta(type = f64)]
        base_seq: i64,
    },
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AppendToDocument {
    pub space_id: Uuid,
    pub document_id: Uuid,
    /// Stays the same when the submission is sent again, so it is stored only once.
    pub submission_id: Uuid,
    pub precondition: AppendPrecondition,
    #[specta(type = f64)]
    pub known_seq: i64,
    pub format: i32,
    #[serde(with = "base64_bytes")]
    #[specta(type = String)]
    pub payload: Vec<u8>,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct QueryDocumentUpdates {
    pub space_id: Uuid,
    pub document_id: Uuid,
    #[specta(type = f64)]
    pub after_seq: i64,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct QueryDocumentVersion {
    pub space_id: Uuid,
    pub document_id: Uuid,
    #[specta(type = f64)]
    pub seq: i64,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct NameDocumentVersion {
    pub space_id: Uuid,
    pub document_id: Uuid,
    pub name: String,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RestoreDocumentVersion {
    pub space_id: Uuid,
    pub document_id: Uuid,
    /// Any version which can still be replayed, not only a stored one.
    #[specta(type = f64)]
    pub seq: i64,
    /// Stays the same when the request is sent again, so it is carried out only once.
    pub submission_id: Uuid,
    /// What the content before the restore is kept as, unless it already has a name.
    pub backup_name: String,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct QueryDocumentReplayUpdates {
    pub space_id: Uuid,
    pub document_id: Uuid,
    #[specta(type = f64)]
    pub after_seq: i64,
    pub limit: Option<u16>,
}

#[derive(Deserialize, Debug, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct SetDocumentReplayStart {
    pub space_id: Uuid,
    pub document_id: Uuid,
    #[specta(type = Option<f64>)]
    pub seq: Option<i64>,
}
