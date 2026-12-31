//! Grid maps, and the steps which change them. `packages/grid-map` has to agree with this, and the
//! test vectors there are shared. Only the client normalizes cell texts and colors.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};

use super::content::OpenedDocument;
use super::kind::{CompactError, Compacted};
use crate::error::AppError;

pub const GRID_MAP_FORMAT: i32 = 1;
pub const COMPACT_CONCURRENCY: usize = 4;
pub const MAX_STATE_BYTES: usize = 1024 * 1024;
pub const MAX_UPDATE_BYTES: usize = 1024 * 1024 + 64 * 1024;
pub const INLINE_SNAPSHOT_PENDING_BYTES: usize = 64 * 1024;
pub const CHECKPOINT_INTERVAL: i64 = 125;
pub const MAX_REPLAY_UPDATES: i64 = 10_000;

const GRID_MAP_SCHEMA_VERSION: i64 = 2;
const MAX_MAP_SIZE: usize = 100;
const MAX_LAYERS: usize = 20;
/// Maps from before `MAX_LAYERS` may have more, but not so many that decoding exhausts memory.
const MAX_DECODED_LAYERS: usize = 64;
const MAX_FILLED_CELLS: usize = 200_000;
const MAX_LAYER_ID_UTF16_LEN: usize = 64;
const MAX_CUSTOM_LAYER_NAME_UTF16_LEN: usize = 256;
const MAX_LAYER_DESCRIPTION_UTF16_LEN: usize = 1600;
const MAX_TEXT_UTF16_LEN: usize = 4096;
const MAX_BADGE_UTF16_LEN: usize = 128;
const MAX_LOG_ENTRIES: usize = 50;
const MAX_LOG_ID_UTF16_LEN: usize = 64;
const MAX_LOG_ACTOR_ID_UTF16_LEN: usize = 64;
const MAX_LOG_ACTOR_NAME_UTF16_LEN: usize = 64;
const MAX_SAFE_INTEGER: i64 = (1i64 << 53) - 1;

const DEFAULT_WIDTH: usize = 24;
const DEFAULT_HEIGHT: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
pub enum GridKind {
    #[serde(rename = "square")]
    Square,
    #[serde(rename = "hex")]
    Hex,
    #[serde(rename = "flat-hex")]
    FlatHex,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
pub struct GridMapSummary {
    pub grid: GridKind,
    pub width: u32,
    pub height: u32,
}

impl From<&GridMap> for GridMapSummary {
    fn from(map: &GridMap) -> Self {
        Self {
            grid: map.grid,
            width: map.width as u32,
            height: map.height as u32,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PresetLayer {
    Terrain,
    Object,
    Effect,
    Creature,
    Overlay,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum LayerName {
    Preset { preset: PresetLayer },
    Custom { text: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum LayerKind {
    #[default]
    Normal,
    Draft,
    Mask,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LayerIcon {
    Layers,
    Mountain,
    Wall,
    Package,
    Sparkles,
    Paw,
    Users,
    Flag,
    Cloud,
    Mask,
    Scroll,
    Key,
    Alert,
    Sun,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
pub struct EncodedCell {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub badge: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fg: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bg: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncodedLayer {
    pub id: String,
    pub name: LayerName,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<LayerKind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<LayerIcon>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub runs: Vec<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncodedLogEntry {
    pub id: String,
    pub at: i64,
    pub actor_id: String,
    pub actor_name: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bounds: Option<[i64; 4]>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncodedGridMap {
    pub schema_version: i64,
    pub grid: GridKind,
    pub width: usize,
    pub height: usize,
    #[serde(default)]
    pub dict: Vec<EncodedCell>,
    pub layers: Vec<EncodedLayer>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_layer: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub log: Option<Vec<EncodedLogEntry>>,
}

/// Distinct cells. Layers refer to them by position, counted from 1; `0` means empty.
#[derive(Debug, Clone, Default)]
pub struct CellDict {
    cells: Vec<EncodedCell>,
    ids: HashMap<EncodedCell, u32>,
}

impl CellDict {
    fn intern(&mut self, cell: EncodedCell) -> u32 {
        if let Some(&id) = self.ids.get(&cell) {
            return id;
        }
        self.cells.push(cell.clone());
        let id = self.cells.len() as u32;
        self.ids.insert(cell, id);
        id
    }

    fn get(&self, id: u32) -> &EncodedCell {
        &self.cells[id as usize - 1]
    }
}

#[derive(Debug, Clone)]
pub struct GridMap {
    pub grid: GridKind,
    pub width: usize,
    pub height: usize,
    pub dict: CellDict,
    pub layers: Vec<Layer>,
    pub default_layer: Option<String>,
    pub log: Vec<EncodedLogEntry>,
}

#[derive(Debug, Clone)]
pub struct Layer {
    pub id: String,
    pub name: LayerName,
    pub kind: LayerKind,
    pub icon: Option<LayerIcon>,
    pub description: String,
    /// Row-major ids from `GridMap::dict`.
    pub cells: Vec<u32>,
}

#[derive(Debug, thiserror::Error)]
#[error("{0}")]
pub struct GridMapError(pub String);

fn fail<T>(message: impl Into<String>) -> Result<T, GridMapError> {
    Err(GridMapError(message.into()))
}

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// JavaScript's `trim`, unlike Rust's, also strips U+FEFF.
fn trim_js(s: &str) -> &str {
    s.trim_matches(|c: char| c.is_whitespace() || c == '\u{FEFF}')
}

/// Requires the JSON field to be present while still allowing `null` or `T`.
fn deserialize_required_option<'de, T, D>(deserializer: D) -> Result<Option<T>, D::Error>
where
    T: Deserialize<'de>,
    D: Deserializer<'de>,
{
    Option::<T>::deserialize(deserializer)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CellsLayerPatchInput {
    id: String,
    patch_runs: Vec<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum MapStepInput {
    #[serde(rename_all = "camelCase")]
    Cells {
        kind: String,
        dict: Vec<Value>,
        layers: Vec<CellsLayerPatchInput>,
    },
    #[serde(rename_all = "camelCase")]
    AddLayer {
        layer: Value,
        #[serde(default)]
        dict: Option<Vec<Value>>,
        index: i64,
    },
    #[serde(rename_all = "camelCase")]
    RemoveLayer { id: String },
    #[serde(rename_all = "camelCase")]
    UpdateLayer { id: String, patch: Value },
    #[serde(rename_all = "camelCase")]
    MoveLayer { id: String, to: i64 },
    #[serde(rename_all = "camelCase")]
    SetDefaultLayer {
        #[serde(deserialize_with = "deserialize_required_option")]
        id: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    Resize {
        width: i64,
        height: i64,
        dx: i64,
        dy: i64,
    },
    #[serde(rename_all = "camelCase")]
    Log { entry: Value },
    #[serde(rename_all = "camelCase")]
    Replace { map: Value },
}

const VALID_COMMAND_KINDS: &[&str] = &[
    "paint",
    "text",
    "facing",
    "erase",
    "fill",
    "clear",
    "move",
    "copy",
    "addLayer",
    "removeLayer",
    "updateLayer",
    "moveLayer",
    "setDefaultLayer",
];

fn parse_color(value: &str) -> Option<String> {
    let trimmed = trim_js(value);
    let hex = trimmed.strip_prefix('#').unwrap_or(trimmed);
    if !matches!(hex.len(), 3 | 6 | 8) || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let rgb = if hex.len() == 3 {
        hex.chars().flat_map(|c| [c, c]).collect::<String>()
    } else {
        hex[..6].to_string()
    };
    Some(format!("#{}", rgb.to_ascii_lowercase()))
}

fn decode_color_value(value: Option<&Value>) -> Result<Option<String>, GridMapError> {
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => parse_color(s)
            .map(Some)
            .ok_or_else(|| GridMapError(format!("Invalid color: {s}"))),
        Some(other) => fail(format!("Invalid color: {other}")),
    }
}

fn decode_bounded_string(
    value: Option<&Value>,
    max_utf16_len: usize,
    field: &str,
) -> Result<String, GridMapError> {
    match value {
        None | Some(Value::Null) => Ok(String::new()),
        Some(Value::String(s)) => {
            if utf16_len(s) > max_utf16_len {
                return fail(format!("{field} is too long"));
            }
            Ok(s.clone())
        }
        Some(_) => fail(format!("{field} is not a string")),
    }
}

fn decode_cell(value: &Value) -> Result<Option<EncodedCell>, GridMapError> {
    let Some(obj) = value.as_object() else {
        return fail("Dictionary entry is not an object");
    };
    let text = decode_bounded_string(obj.get("text"), MAX_TEXT_UTF16_LEN, "Cell text")?;
    let badge = decode_bounded_string(obj.get("badge"), MAX_BADGE_UTF16_LEN, "Cell badge")?;
    let fg = decode_color_value(obj.get("fg"))?;
    let bg = decode_color_value(obj.get("bg"))?;
    let text_blank = trim_js(&text).is_empty();
    let badge_blank = trim_js(&badge).is_empty();
    if text_blank && fg.is_some() {
        return fail("Foreground color requires cell text");
    }
    if text_blank && badge_blank && bg.is_none() {
        return Ok(None);
    }
    Ok(Some(EncodedCell {
        text: (!text_blank).then_some(text),
        badge: (!badge_blank).then_some(badge),
        fg,
        bg,
    }))
}

fn decode_strict_cell(value: &Value) -> Result<EncodedCell, GridMapError> {
    decode_cell(value)?.ok_or_else(|| GridMapError("Dictionary entry is empty".to_string()))
}

fn is_valid_layer_id(id: &str) -> bool {
    !id.is_empty() && utf16_len(id) <= MAX_LAYER_ID_UTF16_LEN
}

fn validate_layer_name(name: LayerName) -> Result<LayerName, GridMapError> {
    match name {
        LayerName::Preset { preset } => Ok(LayerName::Preset { preset }),
        LayerName::Custom { text } => {
            let trimmed = trim_js(&text);
            if trimmed.is_empty() || utf16_len(trimmed) > MAX_CUSTOM_LAYER_NAME_UTF16_LEN {
                return fail("Invalid layer name");
            }
            Ok(LayerName::Custom {
                text: trimmed.to_string(),
            })
        }
    }
}

fn validate_layer_description(desc: &str) -> Result<String, GridMapError> {
    let trimmed = trim_js(desc);
    if utf16_len(trimmed) > MAX_LAYER_DESCRIPTION_UTF16_LEN {
        return fail("Layer description is too long");
    }
    Ok(trimmed.to_string())
}

fn decode_layer_name(value: Option<&Value>) -> Result<LayerName, GridMapError> {
    let Some(value) = value else {
        return fail("Invalid layer name");
    };
    let parsed: LayerName = serde_json::from_value(value.clone())
        .map_err(|_| GridMapError("Invalid layer name".to_string()))?;
    validate_layer_name(parsed)
}

fn decode_layer_kind(value: Option<&Value>) -> Result<LayerKind, GridMapError> {
    match value {
        None | Some(Value::Null) => Ok(LayerKind::Normal),
        Some(v) => serde_json::from_value(v.clone())
            .map_err(|_| GridMapError("Invalid layer kind".to_string())),
    }
}

fn decode_layer_icon(value: Option<&Value>) -> Result<Option<LayerIcon>, GridMapError> {
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(v) => serde_json::from_value(v.clone())
            .map(Some)
            .map_err(|_| GridMapError("Invalid layer icon".to_string())),
    }
}

fn decode_layer_description(value: Option<&Value>) -> Result<String, GridMapError> {
    match value {
        None | Some(Value::Null) => Ok(String::new()),
        Some(Value::String(s)) => validate_layer_description(s),
        Some(_) => fail("Layer description is not a string"),
    }
}

fn has_non_draft_layer(layers: &[Layer]) -> bool {
    layers.iter().any(|layer| layer.kind != LayerKind::Draft)
}

fn decode_log_entry(value: &Value) -> Result<EncodedLogEntry, GridMapError> {
    let Some(obj) = value.as_object() else {
        return fail("Log entry is not an object");
    };
    let Some(id) = obj.get("id").and_then(Value::as_str) else {
        return fail("Invalid log id");
    };
    if id.is_empty() || utf16_len(id) > MAX_LOG_ID_UTF16_LEN {
        return fail("Invalid log id");
    }
    let Some(at) = obj.get("at").and_then(Value::as_i64) else {
        return fail("Invalid log timestamp");
    };
    if !(0..=MAX_SAFE_INTEGER).contains(&at) {
        return fail("Invalid log timestamp");
    }
    let Some(actor_id) = obj.get("actorId").and_then(Value::as_str) else {
        return fail("Invalid log actor id");
    };
    if actor_id.is_empty() || utf16_len(actor_id) > MAX_LOG_ACTOR_ID_UTF16_LEN {
        return fail("Invalid log actor id");
    }
    let Some(actor_name_raw) = obj.get("actorName").and_then(Value::as_str) else {
        return fail("Invalid log actor name");
    };
    let actor_name = trim_js(actor_name_raw);
    if actor_name.is_empty() || utf16_len(actor_name) > MAX_LOG_ACTOR_NAME_UTF16_LEN {
        return fail("Invalid log actor name");
    }
    let Some(kind) = obj.get("kind").and_then(Value::as_str) else {
        return fail("Invalid log kind");
    };
    match kind {
        "gm-mode" => Ok(EncodedLogEntry {
            id: id.to_string(),
            at,
            actor_id: actor_id.to_string(),
            actor_name: actor_name.to_string(),
            kind: "gm-mode".to_string(),
            count: None,
            bounds: None,
        }),
        "unmask" => {
            let Some(count) = obj.get("count").and_then(Value::as_i64) else {
                return fail("Invalid unmask count");
            };
            if !(1..=MAX_SAFE_INTEGER).contains(&count) {
                return fail("Invalid unmask count");
            }
            let Some(bounds_arr) = obj.get("bounds").and_then(Value::as_array) else {
                return fail("Invalid log bounds");
            };
            if bounds_arr.len() != 4 {
                return fail("Invalid log bounds");
            }
            let x0 = bounds_arr[0]
                .as_i64()
                .ok_or_else(|| GridMapError("Invalid log bounds".into()))?;
            let y0 = bounds_arr[1]
                .as_i64()
                .ok_or_else(|| GridMapError("Invalid log bounds".into()))?;
            let x1 = bounds_arr[2]
                .as_i64()
                .ok_or_else(|| GridMapError("Invalid log bounds".into()))?;
            let y1 = bounds_arr[3]
                .as_i64()
                .ok_or_else(|| GridMapError("Invalid log bounds".into()))?;
            if x0 < 0
                || y0 < 0
                || x1 < x0
                || y1 < y0
                || x1 > MAX_SAFE_INTEGER
                || y1 > MAX_SAFE_INTEGER
            {
                return fail("Invalid log bounds");
            }
            Ok(EncodedLogEntry {
                id: id.to_string(),
                at,
                actor_id: actor_id.to_string(),
                actor_name: actor_name.to_string(),
                kind: "unmask".to_string(),
                count: Some(count),
                bounds: Some([x0, y0, x1, y1]),
            })
        }
        _ => fail("Invalid log kind"),
    }
}

fn decode_runs_into(
    runs_value: &Value,
    total: usize,
    filled: &mut usize,
    cells: &mut [u32],
    dict_ids: &[u32],
) -> Result<(), GridMapError> {
    let Some(runs) = runs_value.as_array() else {
        return fail("Runs are not an array");
    };
    if runs.len() % 2 != 0 {
        return fail("Run without a dictionary index");
    }
    let mut pos = 0usize;
    for pair in runs.as_chunks::<2>().0 {
        let count = pair[0]
            .as_i64()
            .filter(|v| *v >= 1)
            .ok_or_else(|| GridMapError("Invalid run length".into()))? as usize;
        let idx = pair[1]
            .as_i64()
            .filter(|v| *v >= 0 && (*v as usize) <= dict_ids.len())
            .ok_or_else(|| GridMapError("Invalid dictionary index".into()))?
            as usize;
        if pos.saturating_add(count) > total {
            return fail("Runs exceed the map");
        }
        let mapped = if idx == 0 { 0 } else { dict_ids[idx - 1] };
        if mapped != 0 {
            *filled += count;
            if *filled > MAX_FILLED_CELLS {
                return fail("Too many filled cells");
            }
            for slot in &mut cells[pos..pos + count] {
                *slot = mapped;
            }
        }
        pos += count;
    }
    Ok(())
}

fn decode_layer_value(
    value: &Value,
    width: usize,
    height: usize,
    dict_ids: &[u32],
    dict: &mut CellDict,
    existing_ids: &mut HashSet<String>,
    filled: &mut usize,
) -> Result<Layer, GridMapError> {
    let Some(obj) = value.as_object() else {
        return fail("Layer is not an object");
    };
    let Some(id) = obj.get("id").and_then(Value::as_str) else {
        return fail("Invalid layer id");
    };
    if !is_valid_layer_id(id) || !existing_ids.insert(id.to_string()) {
        return fail(format!("Invalid or duplicate layer id: {id}"));
    }
    let name = decode_layer_name(obj.get("name"))?;
    let kind = decode_layer_kind(obj.get("kind"))?;
    let icon = decode_layer_icon(obj.get("icon"))?;
    let description = decode_layer_description(obj.get("description"))?;
    let total = width * height;
    let mut cells = vec![0u32; total];
    if let Some(runs) = obj.get("runs").filter(|v| !v.is_null()) {
        decode_runs_into(runs, total, filled, &mut cells, dict_ids)?;
    }
    if let Some(cell_list) = obj.get("cells").filter(|v| !v.is_null()) {
        let Some(entries) = cell_list.as_array() else {
            return fail("Cells are not an array");
        };
        for entry in entries {
            let cell = decode_cell(entry)?;
            let Some(cell) = cell else {
                continue;
            };
            let Some(entry_obj) = entry.as_object() else {
                return fail("Cell entry is not an object");
            };
            let x = entry_obj
                .get("x")
                .and_then(Value::as_i64)
                .filter(|v| *v >= 0)
                .ok_or_else(|| GridMapError("Invalid cell position".into()))?
                as usize;
            let y = entry_obj
                .get("y")
                .and_then(Value::as_i64)
                .filter(|v| *v >= 0)
                .ok_or_else(|| GridMapError("Invalid cell position".into()))?
                as usize;
            if x >= width || y >= height {
                return fail("Cell outside the map");
            }
            *filled += 1;
            if *filled > MAX_FILLED_CELLS {
                return fail("Too many filled cells");
            }
            cells[y * width + x] = dict.intern(cell);
        }
    }
    Ok(Layer {
        id: id.to_string(),
        name,
        kind,
        icon,
        description,
        cells,
    })
}

pub fn decode_grid_map_value(value: &Value) -> Result<GridMap, GridMapError> {
    let Some(obj) = value.as_object() else {
        return fail("Map is not an object");
    };
    let Some(schema_version) = obj.get("schemaVersion").and_then(Value::as_i64) else {
        return fail("Unsupported schema version");
    };
    if !matches!(schema_version, 1 | GRID_MAP_SCHEMA_VERSION) {
        return fail(format!("Unsupported schema version: {schema_version}"));
    }
    let grid: GridKind = match obj.get("grid") {
        Some(v) => serde_json::from_value(v.clone())
            .map_err(|_| GridMapError("Invalid grid kind".into()))?,
        None => return fail("Missing grid kind"),
    };
    let width = obj
        .get("width")
        .and_then(Value::as_i64)
        .filter(|v| (1..=MAX_MAP_SIZE as i64).contains(v))
        .ok_or_else(|| GridMapError("Invalid map size".into()))? as usize;
    let height = obj
        .get("height")
        .and_then(Value::as_i64)
        .filter(|v| (1..=MAX_MAP_SIZE as i64).contains(v))
        .ok_or_else(|| GridMapError("Invalid map size".into()))? as usize;
    let mut dict = CellDict::default();
    let dict_ids = match obj.get("dict") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(arr)) => arr
            .iter()
            .map(|entry| Ok(decode_cell(entry)?.map_or(0, |cell| dict.intern(cell))))
            .collect::<Result<Vec<_>, GridMapError>>()?,
        Some(_) => return fail("Dictionary is not an array"),
    };
    let Some(raw_layers) = obj.get("layers").and_then(Value::as_array) else {
        return fail("No layers");
    };
    if raw_layers.is_empty() {
        return fail("No layers");
    }
    if raw_layers.len() > MAX_DECODED_LAYERS {
        return fail("Too many layers");
    }
    let mut existing_ids = HashSet::new();
    let mut filled = 0usize;
    let mut layers = Vec::with_capacity(raw_layers.len());
    for raw_layer in raw_layers {
        layers.push(decode_layer_value(
            raw_layer,
            width,
            height,
            &dict_ids,
            &mut dict,
            &mut existing_ids,
            &mut filled,
        )?);
    }
    if !has_non_draft_layer(&layers) {
        return fail("Map must have at least one non-draft layer");
    }
    let mut log = Vec::new();
    if let Some(raw_log) = obj.get("log").filter(|v| !v.is_null()) {
        let Some(entries) = raw_log.as_array() else {
            return fail("Log is not an array");
        };
        let mut seen = HashSet::new();
        for raw_entry in entries {
            let entry = decode_log_entry(raw_entry)?;
            if seen.insert(entry.id.clone()) {
                log.push(entry);
            }
        }
        if log.len() > MAX_LOG_ENTRIES {
            let start = log.len() - MAX_LOG_ENTRIES;
            log.drain(..start);
        }
    }
    let default_layer = obj
        .get("defaultLayer")
        .and_then(Value::as_str)
        .filter(|id| is_valid_layer_id(id))
        .map(ToString::to_string);
    Ok(GridMap {
        grid,
        width,
        height,
        dict,
        layers,
        default_layer,
        log,
    })
}

pub fn decode_grid_map_bytes(bytes: &[u8]) -> Result<GridMap, GridMapError> {
    let value: Value = serde_json::from_slice(bytes)
        .map_err(|error| GridMapError(format!("Invalid grid map JSON: {error}")))?;
    decode_grid_map_value(&value)
}

pub fn encode_grid_map(map: &GridMap) -> EncodedGridMap {
    let mut out_dict: Vec<EncodedCell> = Vec::new();
    let mut remap = vec![0u32; map.dict.cells.len() + 1];
    let mut layers = Vec::with_capacity(map.layers.len());
    for layer in &map.layers {
        let mut runs = Vec::new();
        let mut current = 0u32;
        let mut count = 0i64;
        for &raw_idx in &layer.cells {
            let out_idx = if raw_idx == 0 {
                0
            } else {
                let mapped = remap[raw_idx as usize];
                if mapped != 0 {
                    mapped
                } else {
                    out_dict.push(map.dict.get(raw_idx).clone());
                    let next = out_dict.len() as u32;
                    remap[raw_idx as usize] = next;
                    next
                }
            };
            if out_idx == current {
                count += 1;
                continue;
            }
            if count > 0 {
                runs.push(count);
                runs.push(i64::from(current));
            }
            current = out_idx;
            count = 1;
        }
        if current != 0 {
            runs.push(count);
            runs.push(i64::from(current));
        }
        layers.push(EncodedLayer {
            id: layer.id.clone(),
            name: layer.name.clone(),
            kind: (layer.kind != LayerKind::Normal).then_some(layer.kind),
            icon: layer.icon,
            description: (!layer.description.is_empty()).then(|| layer.description.clone()),
            runs,
        });
    }
    let log = (!map.log.is_empty()).then(|| {
        let len = map.log.len();
        let start = len.saturating_sub(MAX_LOG_ENTRIES);
        map.log[start..].to_vec()
    });
    EncodedGridMap {
        schema_version: GRID_MAP_SCHEMA_VERSION,
        grid: map.grid,
        width: map.width,
        height: map.height,
        dict: out_dict,
        layers,
        default_layer: map.default_layer.clone(),
        log,
    }
}

pub fn encode_grid_map_bytes(map: &GridMap) -> Result<Vec<u8>, GridMapError> {
    let encoded = encode_grid_map(map);
    serde_json::to_vec(&encoded)
        .map_err(|error| GridMapError(format!("Failed to encode grid map: {error}")))
}

fn prefer_log_entry(a: &EncodedLogEntry, b: &EncodedLogEntry) -> EncodedLogEntry {
    if a.kind == "unmask"
        && b.kind == "unmask"
        && let (Some(ab), Some(bb), Some(ac), Some(bc)) = (a.bounds, b.bounds, a.count, b.count)
    {
        let newer = if b.at >= a.at { b } else { a };
        let x0 = ab[0].min(bb[0]);
        let y0 = ab[1].min(bb[1]);
        let x1 = ab[2].max(bb[2]);
        let y1 = ab[3].max(bb[3]);
        let area = (x1 - x0 + 1).saturating_mul(y1 - y0 + 1);
        let count = area.min(ac.max(bc));
        return EncodedLogEntry {
            count: Some(count),
            bounds: Some([x0, y0, x1, y1]),
            ..newer.clone()
        };
    }
    if b.at >= a.at { b.clone() } else { a.clone() }
}

fn merge_logs(a: &[EncodedLogEntry], b: &[EncodedLogEntry]) -> Vec<EncodedLogEntry> {
    if a.is_empty() {
        let start = b.len().saturating_sub(MAX_LOG_ENTRIES);
        return b[start..].to_vec();
    }
    if b.is_empty() {
        let start = a.len().saturating_sub(MAX_LOG_ENTRIES);
        return a[start..].to_vec();
    }
    let mut by_id: HashMap<String, EncodedLogEntry> = HashMap::with_capacity(a.len() + b.len());
    for entry in a {
        by_id.insert(entry.id.clone(), entry.clone());
    }
    for entry in b {
        let merged = match by_id.get(&entry.id) {
            Some(existing) => prefer_log_entry(existing, entry),
            None => entry.clone(),
        };
        by_id.insert(entry.id.clone(), merged);
    }
    let mut entries: Vec<EncodedLogEntry> = by_id.into_values().collect();
    entries.sort_by(|left, right| {
        left.at
            .cmp(&right.at)
            .then_with(|| left.id.encode_utf16().cmp(right.id.encode_utf16()))
    });
    if entries.len() > MAX_LOG_ENTRIES {
        let start = entries.len() - MAX_LOG_ENTRIES;
        entries.drain(..start);
    }
    entries
}

fn intern_strict_cells(dict: &mut CellDict, cells: &[Value]) -> Result<Vec<u32>, GridMapError> {
    cells
        .iter()
        .map(|cell| decode_strict_cell(cell).map(|cell| dict.intern(cell)))
        .collect()
}

/// Returns whether a step moved coordinates or replaced the map.
pub fn apply_step_bytes(map: &mut GridMap, payload: &[u8]) -> Result<bool, GridMapError> {
    let raw_steps: Vec<Value> = serde_json::from_slice(payload)
        .map_err(|error| GridMapError(format!("Invalid map step JSON: {error}")))?;
    if raw_steps.is_empty() {
        return fail("Map steps must be a non-empty array");
    }
    let mut changes_layout = false;

    for raw_step in raw_steps {
        let step: MapStepInput = serde_json::from_value(raw_step)
            .map_err(|error| GridMapError(format!("Invalid map step: {error}")))?;
        match step {
            MapStepInput::Cells { kind, dict, layers } => {
                if !VALID_COMMAND_KINDS.contains(&kind.as_str()) {
                    return fail("Invalid cell step kind");
                }
                if layers.is_empty() {
                    return fail("Cell step layers must be a non-empty array");
                }
                let dict_ids = intern_strict_cells(&mut map.dict, &dict)?;
                let total = map.width * map.height;
                let mut seen_layers = HashSet::new();
                for layer_patch in layers {
                    if !is_valid_layer_id(&layer_patch.id)
                        || !seen_layers.insert(layer_patch.id.clone())
                    {
                        return fail(format!("Invalid or duplicate layer id: {}", layer_patch.id));
                    }
                    let Some(layer) = map.layers.iter_mut().find(|l| l.id == layer_patch.id) else {
                        return fail(format!("Unknown layer id: {}", layer_patch.id));
                    };
                    if layer_patch.patch_runs.is_empty() || layer_patch.patch_runs.len() % 3 != 0 {
                        return fail("Invalid patchRuns length");
                    }
                    let mut cursor = 0usize;
                    for triple in layer_patch.patch_runs.as_chunks::<3>().0 {
                        let skip = triple[0];
                        let count = triple[1];
                        let d_idx = triple[2];
                        if skip < 0 || count < 1 || d_idx < 0 || (d_idx as usize) > dict_ids.len() {
                            return fail("Invalid patchRuns entry");
                        }
                        cursor = cursor.saturating_add(skip as usize);
                        if cursor.saturating_add(count as usize) > total {
                            return fail("patchRuns exceed map bounds");
                        }
                        let mapped = if d_idx == 0 {
                            0
                        } else {
                            dict_ids[d_idx as usize - 1]
                        };
                        for slot in &mut layer.cells[cursor..cursor + count as usize] {
                            *slot = mapped;
                        }
                        cursor += count as usize;
                    }
                }
            }
            MapStepInput::AddLayer { layer, dict, index } => {
                if map.layers.len() >= MAX_LAYERS {
                    return fail("Too many layers");
                }
                if index < 0 || (index as usize) > map.layers.len() {
                    return fail("Invalid addLayer index");
                }
                let dict_ids =
                    intern_strict_cells(&mut map.dict, dict.as_deref().unwrap_or_default())?;
                let mut existing_ids: HashSet<String> =
                    map.layers.iter().map(|l| l.id.clone()).collect();
                let mut filled: usize = map
                    .layers
                    .iter()
                    .map(|l| l.cells.iter().filter(|&&c| c != 0).count())
                    .sum();
                let new_layer = decode_layer_value(
                    &layer,
                    map.width,
                    map.height,
                    &dict_ids,
                    &mut map.dict,
                    &mut existing_ids,
                    &mut filled,
                )?;
                map.layers.insert(index as usize, new_layer);
            }
            MapStepInput::RemoveLayer { id } => {
                if !is_valid_layer_id(&id) {
                    return fail("Invalid layer id");
                }
                let Some(index) = map.layers.iter().position(|l| l.id == id) else {
                    return fail(format!("Unknown layer id: {id}"));
                };
                let remaining_non_draft = map
                    .layers
                    .iter()
                    .enumerate()
                    .any(|(i, l)| i != index && l.kind != LayerKind::Draft);
                if !remaining_non_draft {
                    return fail("Map must have at least one non-draft layer");
                }
                map.layers.remove(index);
            }
            MapStepInput::UpdateLayer { id, patch } => {
                if !is_valid_layer_id(&id) {
                    return fail("Invalid layer id");
                }
                let Some(patch_obj) = patch.as_object() else {
                    return fail("Invalid layer patch");
                };
                let name = patch_obj
                    .get("name")
                    .map(|value| decode_layer_name(Some(value)))
                    .transpose()?;
                let kind = patch_obj
                    .get("kind")
                    .map(|value| decode_layer_kind(Some(value)))
                    .transpose()?;
                let icon = patch_obj
                    .get("icon")
                    .map(|value| decode_layer_icon(Some(value)))
                    .transpose()?;
                let description = patch_obj
                    .get("description")
                    .map(|value| decode_layer_description(Some(value)))
                    .transpose()?;
                if name.is_none() && kind.is_none() && icon.is_none() && description.is_none() {
                    return fail("Layer patch is empty");
                }
                let Some(index) = map.layers.iter().position(|l| l.id == id) else {
                    return fail(format!("Unknown layer id: {id}"));
                };
                if let Some(name) = name {
                    map.layers[index].name = name;
                }
                if let Some(kind) = kind {
                    map.layers[index].kind = kind;
                }
                if let Some(icon) = icon {
                    map.layers[index].icon = icon;
                }
                if let Some(description) = description {
                    map.layers[index].description = description;
                }
                if !has_non_draft_layer(&map.layers) {
                    return fail("Map must have at least one non-draft layer");
                }
            }
            MapStepInput::MoveLayer { id, to } => {
                if !is_valid_layer_id(&id) {
                    return fail("Invalid layer id");
                }
                let Some(from) = map.layers.iter().position(|l| l.id == id) else {
                    return fail(format!("Unknown layer id: {id}"));
                };
                if to < 0 || (to as usize) >= map.layers.len() {
                    return fail("Invalid moveLayer index");
                }
                let to = to as usize;
                if from != to {
                    let moved = map.layers.remove(from);
                    map.layers.insert(to, moved);
                }
            }
            MapStepInput::SetDefaultLayer { id } => {
                // `defaultLayer` may name a removed layer so undoing the removal restores it.
                if let Some(ref target_id) = id
                    && !is_valid_layer_id(target_id)
                {
                    return fail(format!("Invalid default layer id: {target_id}"));
                }
                map.default_layer = id;
            }
            MapStepInput::Resize {
                width,
                height,
                dx,
                dy,
            } => {
                if !(1..=MAX_MAP_SIZE as i64).contains(&width)
                    || !(1..=MAX_MAP_SIZE as i64).contains(&height)
                {
                    return fail("Invalid resize dimensions");
                }
                let max_off = MAX_MAP_SIZE as i64;
                if !(-max_off..=max_off).contains(&dx) || !(-max_off..=max_off).contains(&dy) {
                    return fail("Invalid resize offset");
                }
                let old_w = map.width;
                let old_h = map.height;
                let new_w = width as usize;
                let new_h = height as usize;
                for layer in &mut map.layers {
                    let mut next = vec![0u32; new_w * new_h];
                    for y in 0..old_h {
                        let ny = y as i64 + dy;
                        if ny < 0 || ny >= height {
                            continue;
                        }
                        let src_row = y * old_w;
                        let dst_row = ny as usize * new_w;
                        for x in 0..old_w {
                            let val = layer.cells[src_row + x];
                            if val == 0 {
                                continue;
                            }
                            let nx = x as i64 + dx;
                            if nx >= 0 && nx < width {
                                next[dst_row + nx as usize] = val;
                            }
                        }
                    }
                    layer.cells = next;
                }
                map.width = new_w;
                map.height = new_h;
                changes_layout = true;
            }
            MapStepInput::Log { entry } => {
                let entry = decode_log_entry(&entry)?;
                if let Some(existing) = map.log.iter_mut().find(|item| item.id == entry.id) {
                    *existing = entry;
                } else {
                    map.log.push(entry);
                    if map.log.len() > MAX_LOG_ENTRIES {
                        let start = map.log.len() - MAX_LOG_ENTRIES;
                        map.log.drain(..start);
                    }
                }
            }
            MapStepInput::Replace { map: raw_map } => {
                let mut replacement = decode_grid_map_value(&raw_map)?;
                replacement.log = merge_logs(&map.log, &replacement.log);
                *map = replacement;
                changes_layout = true;
            }
        }
    }

    Ok(changes_layout)
}

pub fn default_map() -> GridMap {
    let total = DEFAULT_WIDTH * DEFAULT_HEIGHT;
    let layers = [
        PresetLayer::Terrain,
        PresetLayer::Object,
        PresetLayer::Creature,
    ]
    .into_iter()
    .map(|preset| Layer {
        id: match preset {
            PresetLayer::Terrain => "terrain",
            PresetLayer::Object => "object",
            PresetLayer::Creature => "creature",
            _ => unreachable!(),
        }
        .to_string(),
        name: LayerName::Preset { preset },
        kind: LayerKind::Normal,
        icon: None,
        description: String::new(),
        cells: vec![0; total],
    })
    .collect();
    GridMap {
        grid: GridKind::Square,
        width: DEFAULT_WIDTH,
        height: DEFAULT_HEIGHT,
        dict: CellDict::default(),
        layers,
        default_layer: Some("creature".to_string()),
        log: Vec::new(),
    }
}

pub fn compact_map(
    map: &GridMap,
    seq: i64,
    changes_layout: bool,
) -> Result<Compacted, GridMapError> {
    Ok(Compacted {
        seq,
        format: GRID_MAP_FORMAT,
        state: encode_grid_map_bytes(map)?,
        text: String::new(),
        summary: Some(json!(GridMapSummary::from(map))),
        changes_layout,
        asset_ids: Vec::new(),
    })
}

/// Refuses a map which became too large to store.
fn compact_input(map: &GridMap, seq: i64, changes_layout: bool) -> Result<Compacted, AppError> {
    let compacted = compact_map(map, seq, changes_layout)
        .map_err(|error| AppError::BadRequest(format!("Failed to encode grid map: {error}")))?;
    if compacted.state.len() > MAX_STATE_BYTES {
        return Err(AppError::PayloadTooLarge);
    }
    Ok(compacted)
}

pub fn default_initial_compacted() -> Compacted {
    compact_map(&default_map(), 1, false).expect("default grid map encodes")
}

pub fn validate_initial_state(raw: &[u8]) -> Result<Compacted, AppError> {
    if raw.len() > MAX_UPDATE_BYTES {
        return Err(AppError::PayloadTooLarge);
    }
    let map = decode_grid_map_bytes(raw)
        .map_err(|error| AppError::BadRequest(format!("Invalid grid map state: {error}")))?;
    compact_input(&map, 1, false)
}

fn load_map_from_opened(document: &OpenedDocument) -> Result<GridMap, GridMapError> {
    let mut map = match &document.snapshot {
        Some(snapshot) => {
            if snapshot.format != GRID_MAP_FORMAT {
                return fail(format!("Unsupported grid map format {}", snapshot.format));
            }
            decode_grid_map_bytes(&snapshot.state)?
        }
        None => default_map(),
    };
    for update in &document.updates {
        if update.format != GRID_MAP_FORMAT {
            return fail(format!("Unsupported grid map format {}", update.format));
        }
        apply_step_bytes(&mut map, &update.payload)?;
    }
    Ok(map)
}

pub fn compact(document: &OpenedDocument) -> Result<Compacted, CompactError> {
    load_map_from_opened(document)
        .and_then(|map| compact_map(&map, document.head_seq, false))
        .map_err(|error| CompactError::Content(anyhow::anyhow!(error)))
}

/// The update which replaces the whole map with an encoded one.
pub fn replace_payload(state: &[u8]) -> Vec<u8> {
    [br#"[{"type":"replace","map":"#, state, b"}]"].concat()
}

pub fn preview_append(document: &OpenedDocument, payload: &[u8]) -> Result<Compacted, AppError> {
    let mut map = load_map_from_opened(document).map_err(|error| {
        AppError::Unexpected(anyhow::anyhow!("Stored grid map failed to load: {error}"))
    })?;
    let changes_layout = apply_step_bytes(&mut map, payload)
        .map_err(|error| AppError::BadRequest(format!("Invalid grid map update: {error}")))?;
    compact_input(&map, document.head_seq + 1, changes_layout)
}

/// A map which only just fits into `MAX_STATE_BYTES`.
#[cfg(test)]
pub(super) fn near_limit_state() -> Vec<u8> {
    let width = 100usize;
    let height = 100usize;
    let total = width * height;
    let mut dict = CellDict::default();
    let mut cells = Vec::with_capacity(total);
    for i in 0..total {
        let id = dict.intern(EncodedCell {
            text: Some(format!("Room {i:04}: ancient stone tile #{:04}", i % 997)),
            badge: Some(format!("{:02}", i % 99)),
            fg: Some("#112233".to_string()),
            bg: Some(format!("#{:06x}", (i * 2654435761 % 0x1000000) as u32)),
        });
        cells.push(id);
    }
    let mut map = GridMap {
        grid: GridKind::Square,
        width,
        height,
        dict,
        layers: vec![Layer {
            id: "terrain".to_string(),
            name: LayerName::Preset {
                preset: PresetLayer::Terrain,
            },
            kind: LayerKind::Normal,
            icon: None,
            description: String::new(),
            cells,
        }],
        default_layer: Some("terrain".to_string()),
        log: Vec::new(),
    };
    let mut snapshot = encode_grid_map_bytes(&map).expect("encode");
    while snapshot.len() > MAX_STATE_BYTES - 1024 {
        for cell in &mut map.dict.cells {
            if let Some(ref mut text) = cell.text
                && text.len() > 8
            {
                text.truncate(text.len() - 4);
            }
        }
        snapshot = encode_grid_map_bytes(&map).expect("re-encode");
    }
    assert!(
        (900_000..=MAX_STATE_BYTES).contains(&snapshot.len()),
        "size={}",
        snapshot.len()
    );
    snapshot
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct TestVector {
        name: String,
        initial_map: Value,
        steps: Value,
        expected_map: Option<Value>,
        #[serde(default)]
        expect_error: bool,
    }

    #[test]
    fn shared_v2_steps_vectors_match_typescript() {
        let raw = include_str!("../../../../packages/grid-map/test-vectors/v2-steps.json");
        let vectors: Vec<TestVector> = serde_json::from_str(raw).expect("valid vectors json");
        assert!(vectors.len() >= 16);
        for vector in vectors {
            let mut map = decode_grid_map_value(&vector.initial_map)
                .unwrap_or_else(|e| panic!("initial decode failed for {}: {e}", vector.name));
            let steps_bytes = serde_json::to_vec(&vector.steps).expect("serialize steps");
            let result = apply_step_bytes(&mut map, &steps_bytes);
            if vector.expect_error {
                assert!(
                    result.is_err(),
                    "vector '{}' should have failed but succeeded",
                    vector.name
                );
            } else {
                result.unwrap_or_else(|e| panic!("vector '{}' failed: {e}", vector.name));
                let encoded =
                    serde_json::to_value(encode_grid_map(&map)).expect("serialize encoded map");
                let expected = vector.expected_map.expect("expected_map present");
                assert_eq!(encoded, expected, "vector '{}' mismatch", vector.name);
            }
        }
    }

    #[test]
    fn benchmark_near_1mib_map_cpu_cost() {
        use std::time::Instant;

        let snapshot = near_limit_state();
        let size = snapshot.len();

        let step = br##"[{"type":"cells","kind":"paint","dict":[{"text":"X","bg":"#ffffff"}],"layers":[{"id":"terrain","patchRuns":[0,1,1]}]}]"##;
        let opened = OpenedDocument {
            snapshot: Some(super::super::content::DocumentSnapshot {
                seq: 1,
                format: GRID_MAP_FORMAT,
                state: snapshot,
            }),
            updates: Vec::new(),
            head_seq: 1,
            layout_seq: 0,
        };
        let iterations = 10;
        let mut times = Vec::with_capacity(iterations);
        for _ in 0..iterations {
            let start = Instant::now();
            let compacted = preview_append(&opened, step).expect("apply");
            assert!(compacted.state.len() <= MAX_STATE_BYTES);
            times.push(start.elapsed().as_secs_f64() * 1000.0);
        }
        times.sort_by(f64::total_cmp);
        let p50 = times[times.len() / 2];
        let max = times[times.len() - 1];
        println!("BENCH_1MIB size={size}B p50={p50:.2}ms max={max:.2}ms");
    }
}
