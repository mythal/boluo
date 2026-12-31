//! What each kind of document does with its content.

use std::sync::Arc;

use uuid::Uuid;

use super::content::{self, NewUpdate, OpenedDocument};
use super::grid_map;
use super::models::DocumentKind;
use super::note;
use crate::error::AppError;

#[derive(Debug)]
pub struct Compacted {
    /// The last update which the snapshot covers.
    pub seq: i64,
    pub format: i32,
    pub state: Vec<u8>,
    pub text: String,
    pub summary: Option<serde_json::Value>,
    /// Whether the update at `seq` itself moved coordinates or replaced the content.
    pub changes_layout: bool,
    pub asset_ids: Vec<Uuid>,
}

#[derive(Debug, thiserror::Error)]
pub enum ValidateError {
    #[error("invalid note update: {0}")]
    Invalid(String),
    #[error("{0:#}")]
    Unavailable(anyhow::Error),
}

impl ValidateError {
    pub(super) fn into_app_error(self) -> AppError {
        match self {
            Self::Invalid(_) => AppError::BadRequest(format!("Invalid update payload: {self}")),
            Self::Unavailable(_) => AppError::Unavailable {
                reason: "Document validation unavailable",
            },
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum CompactError {
    #[error("{0:#}")]
    Content(anyhow::Error),
    #[error("{0:#}")]
    Unavailable(anyhow::Error),
}

impl DocumentKind {
    pub(super) fn supports_format(self, format: i32) -> bool {
        match self {
            Self::Note => format == note::NOTE_FORMAT,
            Self::GridMap => format == grid_map::GRID_MAP_FORMAT,
        }
    }

    pub(super) fn max_update_bytes(self) -> usize {
        match self {
            Self::Note => content::MAX_UPDATE_BYTES,
            Self::GridMap => grid_map::MAX_UPDATE_BYTES,
        }
    }

    /// Returns the Assets which the inserted content references.
    pub(super) async fn validate_update(
        self,
        update: Arc<NewUpdate>,
    ) -> Result<Vec<Uuid>, ValidateError> {
        match self {
            Self::Note => note::validate_update_async(update).await,
            Self::GridMap => Ok(Vec::new()),
        }
    }

    pub(super) fn compact(self, document: &OpenedDocument) -> Result<Compacted, CompactError> {
        match self {
            Self::Note => note::compact(document),
            Self::GridMap => grid_map::compact(document),
        }
    }

    /// The document with the update applied, unless that makes it too large or too slow to compact.
    pub(super) fn preview_append(
        self,
        document: &OpenedDocument,
        payload: &[u8],
    ) -> Result<Compacted, AppError> {
        match self {
            Self::Note => note::preview_append(document, payload),
            Self::GridMap => grid_map::preview_append(document, payload),
        }
    }

    pub(super) fn referenced_assets(self, text: &str) -> Vec<Uuid> {
        match self {
            Self::Note => note::referenced_assets(text),
            Self::GridMap => Vec::new(),
        }
    }

    pub(super) fn cover_asset(self, preview_text: &str) -> Option<Uuid> {
        match self {
            Self::Note => note::cover_asset(preview_text),
            Self::GridMap => None,
        }
    }
}
