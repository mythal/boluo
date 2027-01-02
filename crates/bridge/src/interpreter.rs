use std::sync::mpsc;
use std::thread;

use anyhow::{Context, Result, anyhow};
use rquickjs::{CatchResultExt, Context as JsContext, Function, Object, Runtime};
use serde::{Deserialize, Serialize};
use shared_types::components::ComponentPayload;
use shared_types::entities::Entity;
use uuid::Uuid;

const BUNDLE_SOURCE: &str = include_str!(concat!(env!("OUT_DIR"), "/interpreter.js"));
const JS_MEMORY_LIMIT_BYTES: usize = 16 * 1024 * 1024;
const JS_STACK_LIMIT_BYTES: usize = 512 * 1024;
pub const DEFAULT_DICE_FACE: u32 = 20;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryComponentEffectInput {
    pub scope_id: Option<Uuid>,
    pub entry_id: Option<Uuid>,
    pub component_type: String,
    pub key: String,
    pub display_name: Option<String>,
    pub before: Option<ComponentPayload>,
    pub after: Option<ComponentPayload>,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EvaluatedExprSummary {
    pub index: usize,
    pub summary_text: String,
    pub detail_text: Option<String>,
    pub is_complex: bool,
    pub is_script: bool,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
pub enum ReportKind {
    Snapshot,
    Change,
    ChangePreview,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FormattedReport {
    pub index: usize,
    pub report_type: ReportKind,
    pub title: String,
    pub lines: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EvaluatedMessage {
    pub exprs: Vec<EvaluatedExprSummary>,
    pub reports: Vec<FormattedReport>,
    pub extra_effect_lines: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ParseMode {
    Message,
    Roll,
    Check,
    Pool,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ParsedModifiers {
    pub prefix_len: usize,
    pub rest: String,
    pub mode: ParseMode,
    pub is_action: bool,
    pub in_game: Option<bool>,
    pub character_name: String,
    pub is_whisper: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EvaluateMessageInput<'a> {
    text: &'a str,
    entities: &'a [Entity],
    seed: &'a [u8],
    entry_effects: &'a [EntryComponentEffectInput],
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ParseModifiersInput<'a> {
    text: &'a str,
    default_dice_face: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ParseSegmentInput<'a> {
    text: &'a str,
    mode: ParseMode,
    default_dice_face: u32,
}

#[derive(Deserialize)]
struct ParseSegmentOutput {
    entities: Vec<Entity>,
}

struct Request {
    method: &'static str,
    payload: String,
    reply: mpsc::Sender<Result<String>>,
}

// Single worker thread keeps QuickJS's !Send runtime off Tokio threads and caps memory to one instance.
#[derive(Clone)]
pub struct Interpreter {
    tx: mpsc::Sender<Request>,
}

impl Interpreter {
    pub fn new() -> Result<Self> {
        let (tx, rx) = mpsc::channel::<Request>();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<()>>();

        thread::Builder::new()
            .name("boluo-interpreter-js".into())
            .spawn(move || run_worker(rx, ready_tx))
            .context("failed to spawn QuickJS interpreter thread")?;

        ready_rx
            .recv()
            .context("QuickJS interpreter thread exited during startup")??;
        Ok(Self { tx })
    }

    pub fn evaluate_message(
        &self,
        text: &str,
        entities: &[Entity],
        seed: &[u8],
        entry_effects: &[EntryComponentEffectInput],
    ) -> Result<EvaluatedMessage> {
        let payload = serde_json::to_string(&EvaluateMessageInput {
            text,
            entities,
            seed,
            entry_effects,
        })?;
        let raw = self.call("evaluateMessage", payload)?;
        serde_json::from_str(&raw).context("failed to decode evaluateMessage response")
    }

    pub fn parse_modifiers(&self, text: &str, default_dice_face: u32) -> Result<ParsedModifiers> {
        let payload = serde_json::to_string(&ParseModifiersInput {
            text,
            default_dice_face,
        })?;
        let raw = self.call("parseModifiersOnly", payload)?;
        serde_json::from_str(&raw).context("failed to decode parseModifiersOnly response")
    }

    pub fn parse_segment(
        &self,
        text: &str,
        mode: ParseMode,
        default_dice_face: u32,
    ) -> Result<Vec<Entity>> {
        let payload = serde_json::to_string(&ParseSegmentInput {
            text,
            mode,
            default_dice_face,
        })?;
        let raw = self.call("parseSegment", payload)?;
        let out: ParseSegmentOutput =
            serde_json::from_str(&raw).context("failed to decode parseSegment response")?;
        Ok(out.entities)
    }

    fn call(&self, method: &'static str, payload: String) -> Result<String> {
        let (reply_tx, reply_rx) = mpsc::channel();
        self.tx
            .send(Request {
                method,
                payload,
                reply: reply_tx,
            })
            .map_err(|_| anyhow!("QuickJS interpreter thread stopped"))?;
        reply_rx
            .recv()
            .context("QuickJS interpreter thread closed reply channel")?
    }
}

fn run_worker(rx: mpsc::Receiver<Request>, ready_tx: mpsc::Sender<Result<()>>) {
    let init = (|| -> Result<(Runtime, JsContext)> {
        let runtime = Runtime::new().context("failed to create QuickJS runtime")?;
        runtime.set_memory_limit(JS_MEMORY_LIMIT_BYTES);
        runtime.set_max_stack_size(JS_STACK_LIMIT_BYTES);
        let context = JsContext::full(&runtime).context("failed to create QuickJS context")?;
        context.with(|ctx| -> Result<()> {
            ctx.eval::<(), _>(BUNDLE_SOURCE)
                .catch(&ctx)
                .map_err(|err| anyhow!("failed to load interpreter bundle: {err}"))?;
            Ok(())
        })?;
        Ok((runtime, context))
    })();

    let (_runtime, context) = match init {
        Ok(pair) => {
            let _ = ready_tx.send(Ok(()));
            pair
        }
        Err(error) => {
            let _ = ready_tx.send(Err(error));
            return;
        }
    };

    for request in rx {
        let result = context.with(|ctx| -> Result<String> {
            let globals = ctx.globals();
            let namespace: Object = globals
                .get("BoluoInterpreter")
                .catch(&ctx)
                .map_err(|err| anyhow!("BoluoInterpreter global missing: {err}"))?;
            let func: Function = namespace
                .get(request.method)
                .catch(&ctx)
                .map_err(|err| anyhow!("BoluoInterpreter.{} missing: {err}", request.method))?;
            let out: String = func
                .call((request.payload,))
                .catch(&ctx)
                .map_err(|err| anyhow!("BoluoInterpreter.{} threw: {err}", request.method))?;
            Ok(out)
        });
        let _ = request.reply.send(result);
    }
}

pub fn parse_default_dice_face(default_dice_type: &str) -> u32 {
    let trimmed = default_dice_type.trim();
    let digits = trimmed.strip_prefix(['d', 'D']).unwrap_or(trimmed);
    digits
        .parse::<u32>()
        .ok()
        .filter(|&face| face >= 2)
        .unwrap_or(DEFAULT_DICE_FACE)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_default_dice_type_faces() {
        assert_eq!(parse_default_dice_face("d20"), 20);
        assert_eq!(parse_default_dice_face("D100"), 100);
        assert_eq!(parse_default_dice_face("6"), 6);
        assert_eq!(parse_default_dice_face("invalid"), 20);
        assert_eq!(parse_default_dice_face("d1"), 20);
    }

    #[test]
    fn parses_roll_and_modifiers_with_channel_default_face() {
        let interpreter = Interpreter::new().unwrap();
        let mods = interpreter.parse_modifiers(".r 2d+3 attack", 100).unwrap();
        assert_eq!(mods.mode, ParseMode::Roll);
        assert_eq!(mods.rest, "2d+3 attack");
        assert!(!mods.is_action);

        let entities = interpreter
            .parse_segment(&mods.rest, mods.mode, 100)
            .unwrap();
        assert!(matches!(entities.first(), Some(Entity::Expr(_))));
        let evaluated = interpreter
            .evaluate_message(&mods.rest, &entities, &[1, 2, 3, 4], &[])
            .unwrap();
        assert_eq!(evaluated.exprs.len(), 1);
        assert!(evaluated.exprs[0].summary_text.contains("2d100"));
    }

    #[test]
    fn evaluates_deterministic_dice_and_keeps_script_rng_aligned() {
        let interpreter = Interpreter::new().unwrap();
        let seed = [12, 34, 56, 78];

        let entities_plain: Vec<Entity> = serde_json::from_value(serde_json::json!([
            {
                "type": "Expr",
                "start": 0,
                "len": 4,
                "node": { "type": "Roll", "counter": 1, "face": 20 }
            }
        ]))
        .unwrap();
        let first = interpreter
            .evaluate_message("1d20", &entities_plain, &seed, &[])
            .unwrap();
        let second = interpreter
            .evaluate_message("1d20", &entities_plain, &seed, &[])
            .unwrap();
        assert_eq!(first, second);

        let entities_with_script: Vec<Entity> = serde_json::from_value(serde_json::json!([
            {
                "type": "Expr",
                "start": 0,
                "len": 6,
                "node": {
                    "type": "ScriptRoll",
                    "name": "SanCheck",
                    "apiVersion": 1,
                    "scriptAssetId": "00000000-0000-0000-0000-000000000001",
                    "args": [],
                    "states": []
                }
            },
            {
                "type": "Expr",
                "start": 7,
                "len": 4,
                "node": { "type": "Roll", "counter": 1, "face": 20 }
            }
        ]))
        .unwrap();
        let with_script = interpreter
            .evaluate_message("SanChk 1d20", &entities_with_script, &seed, &[])
            .unwrap();
        assert_eq!(with_script.exprs.len(), 2);
        assert!(with_script.exprs[0].is_script);
        assert_eq!(with_script.exprs[0].summary_text, "SanCheck");
        assert!(with_script.exprs[1].summary_text.starts_with("1d20="));
        assert_ne!(
            with_script.exprs[1].summary_text,
            first.exprs[0].summary_text
        );
    }

    #[test]
    fn marks_large_rolls_as_complex_with_details() {
        let interpreter = Interpreter::new().unwrap();
        let entities = interpreter
            .parse_segment("8d6", ParseMode::Roll, 20)
            .unwrap();
        let evaluated = interpreter
            .evaluate_message("8d6", &entities, &[9, 8, 7, 6], &[])
            .unwrap();
        assert_eq!(evaluated.exprs.len(), 1);
        assert!(evaluated.exprs[0].is_complex);
        assert!(
            evaluated.exprs[0]
                .detail_text
                .as_deref()
                .unwrap()
                .contains('[')
        );
        assert!(!evaluated.exprs[0].summary_text.contains('['));
    }

    #[test]
    fn formats_component_reports_and_entry_effects() {
        let interpreter = Interpreter::new().unwrap();
        let entities: Vec<Entity> = serde_json::from_value(serde_json::json!([
            {
                "type": "ComponentReport",
                "start": 0,
                "len": 2,
                "report": {
                    "type": "Change",
                    "items": [{
                        "scopeId": "00000000-0000-0000-0000-000000000002",
                        "entryId": "00000000-0000-0000-0000-000000000001",
                        "key": "hp",
                        "componentType": "core/counter"
                    }]
                }
            }
        ]))
        .unwrap();
        let effects = vec![EntryComponentEffectInput {
            scope_id: Some(Uuid::parse_str("00000000-0000-0000-0000-000000000002").unwrap()),
            entry_id: Some(Uuid::parse_str("00000000-0000-0000-0000-000000000001").unwrap()),
            component_type: "core/counter".into(),
            key: "hp".into(),
            display_name: Some("HP".into()),
            before: Some(
                serde_json::from_value(serde_json::json!({
                    "payloadType": "JSON",
                    "schemaVersion": 1,
                    "data": { "value": 12, "min": 0, "max": 20 }
                }))
                .unwrap(),
            ),
            after: Some(
                serde_json::from_value(serde_json::json!({
                    "payloadType": "JSON",
                    "schemaVersion": 1,
                    "data": { "value": 9, "min": 0, "max": 20 }
                }))
                .unwrap(),
            ),
        }];
        let evaluated = interpreter
            .evaluate_message("hp", &entities, &[1, 2, 3, 4], &effects)
            .unwrap();
        assert_eq!(evaluated.reports.len(), 1);
        assert_eq!(evaluated.reports[0].lines, vec!["HP: 12 → 9"]);
        assert!(evaluated.extra_effect_lines.is_empty());
    }
}
