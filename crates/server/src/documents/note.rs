//! The content of notes: a single Yjs text executed in a bounded QuickJS sandbox.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};

use anyhow::{Context, anyhow};
use parking_lot::Mutex;
use rquickjs::function::Args;
use rquickjs::{Array, Context as JsContext, Ctx, Function, Object, Runtime, TypedArray};
use tokio::sync::Semaphore;
use uuid::Uuid;

use super::content::{MAX_DOCUMENT_BYTES, NewUpdate, OpenedDocument};
use super::kind::{CompactError, Compacted, ValidateError};
use crate::error::AppError;

/// Yjs updates in the v1 encoding.
pub(super) const NOTE_FORMAT: i32 = 1;

/// What the bundle needs and QuickJS does not have.
const SHIM_JS: &str = r#"
globalThis.crypto = {
  getRandomValues(arr) {
    for (let i = 0; i < arr.length; i++) arr[i] = (Math.random() * 256) | 0;
    return arr;
  },
};
globalThis.console = { warn() {}, error() {}, log() {} };
globalThis.TextDecoder = class TextDecoder {
  decode(bytes) {
    if (bytes.byteLength === 0) return '';
    return globalThis.__noteUtf8Decode(bytes);
  }
};
globalThis.TextEncoder = class TextEncoder {
  encode(str) {
    if (str.length === 0) return new Uint8Array(0);
    return globalThis.__noteUtf8Encode(str);
  }
  // lib0 always passes a buffer which is large enough.
  encodeInto(str, dest) {
    const bytes = this.encode(str);
    dest.set(bytes);
    return { read: str.length, written: bytes.byteLength };
  }
};
"#;

const BUNDLE_JS: &str = include_str!(env!("NOTE_YJS_BUNDLE_PATH"));

const VALIDATE_CONCURRENCY: usize = 2;
pub(super) const COMPACT_CONCURRENCY: usize = 1;
const VALIDATE_MEMORY_BYTES: usize = 16 * 1024 * 1024;
const VALIDATE_BUDGET: Budget = Budget {
    max_interrupt_checks: None,
    timeout: Duration::from_secs(2),
};
const COMPACT_MEMORY_BYTES: usize = 64 * 1024 * 1024;
const APPEND_BUDGET: Budget = Budget {
    max_interrupt_checks: Some(10_000),
    timeout: COMPACT_BUDGET.timeout,
};
const COMPACT_BUDGET: Budget = Budget {
    max_interrupt_checks: Some(25_000),
    // Long enough for a slow server to reach the limit above first.
    timeout: Duration::from_secs(30),
};
/// Otherwise what was just accepted could be impossible to compact.
const _: () = assert!(
    COMPACT_BUDGET.max_interrupt_checks.unwrap() >= 2 * APPEND_BUDGET.max_interrupt_checks.unwrap()
);
const MAX_STACK_BYTES: usize = 512 * 1024;

#[derive(Debug, thiserror::Error)]
enum SandboxError {
    #[error("{message}")]
    InputRejected {
        message: String,
        is_stored_input: bool,
    },
    #[error("{0}")]
    ResourceLimit(String),
    #[error("QuickJS execution timed out")]
    Timeout,
    #[error("{0:#}")]
    Runtime(anyhow::Error),
}

#[derive(Clone, Copy)]
struct Budget {
    /// QuickJS checks after a fixed amount of work, however busy the server is.
    max_interrupt_checks: Option<u64>,
    timeout: Duration,
}

struct Sandbox {
    runtime: Runtime,
    context: JsContext,
}

impl Sandbox {
    fn new(memory_limit: usize) -> Result<Self, SandboxError> {
        let runtime = Runtime::new()
            .context("failed to create QuickJS runtime")
            .map_err(SandboxError::Runtime)?;
        runtime.set_memory_limit(memory_limit);
        runtime.set_max_stack_size(MAX_STACK_BYTES);
        let context = JsContext::full(&runtime)
            .context("failed to create QuickJS context")
            .map_err(SandboxError::Runtime)?;
        context.with(|ctx| {
            let load = || {
                let globals = ctx.globals();
                globals.set("__noteUtf8Decode", Function::new(ctx.clone(), decode_utf8)?)?;
                globals.set("__noteUtf8Encode", Function::new(ctx.clone(), encode_utf8)?)?;
                ctx.eval::<(), _>(SHIM_JS)?;
                ctx.eval::<(), _>(BUNDLE_JS)
            };
            load().map_err(|error| sandbox_js_error(&ctx, error))
        })?;
        Ok(Self { runtime, context })
    }

    fn run<R>(
        &self,
        budget: Budget,
        work: impl for<'js> FnOnce(&Ctx<'js>, Object<'js>) -> rquickjs::Result<R>,
    ) -> Result<R, SandboxError> {
        let deadline = Instant::now() + budget.timeout;
        let max_checks = budget.max_interrupt_checks.unwrap_or(u64::MAX);
        let checks = Arc::new(AtomicU64::new(0));
        self.runtime.set_interrupt_handler(Some(Box::new({
            let checks = checks.clone();
            move || {
                checks.fetch_add(1, Ordering::Relaxed) >= max_checks || Instant::now() >= deadline
            }
        })));
        let result = self.context.with(|ctx| {
            ctx.globals()
                .get("NoteYjs")
                .and_then(|api| work(&ctx, api))
                .map_err(|error| sandbox_js_error(&ctx, error))
        });
        let is_late = Instant::now() >= deadline;
        self.runtime.run_gc();
        if result.is_err() && checks.load(Ordering::Relaxed) > max_checks {
            return Err(SandboxError::ResourceLimit(
                "QuickJS execution took too much work".to_string(),
            ));
        }
        if result.is_err() && is_late {
            return Err(SandboxError::Timeout);
        }
        result
    }

    /// Calls a function of the bundle which returns an object with `ok`.
    fn call<R>(
        &self,
        budget: Budget,
        name: &str,
        push_args: impl for<'js> FnOnce(&Ctx<'js>, &mut Args<'js>) -> rquickjs::Result<()>,
        read: impl for<'js> FnOnce(&Object<'js>) -> rquickjs::Result<R>,
    ) -> Result<R, SandboxError> {
        self.run(budget, |ctx, api| {
            let mut args = Args::new_unsized(ctx.clone());
            push_args(ctx, &mut args)?;
            let output: Object<'_> = api.get::<_, Function<'_>>(name)?.call_arg(args)?;
            if output.get("ok")? {
                return read(&output).map(Ok);
            }
            let message: String = output.get("error")?;
            Ok(Err(if is_resource_limit_message(&message) {
                SandboxError::ResourceLimit(message)
            } else {
                SandboxError::InputRejected {
                    message,
                    is_stored_input: output.get::<_, Option<bool>>("stored")? == Some(true),
                }
            }))
        })?
    }
}

fn decode_utf8<'js>(bytes: TypedArray<'js, u8>) -> rquickjs::Result<String> {
    // SAFETY: No JS runs while `slice` is borrowed; it is copied into a `String` before returning.
    let slice = unsafe { bytes.as_bytes() }
        .ok_or_else(|| rquickjs::Error::new_from_js("object", "Uint8Array"))?;
    std::str::from_utf8(slice)
        .map(str::to_owned)
        .map_err(|_| rquickjs::Error::new_from_js("Uint8Array", "utf-8 string"))
}

fn encode_utf8<'js>(
    ctx: Ctx<'js>,
    text: rquickjs::String<'js>,
) -> rquickjs::Result<TypedArray<'js, u8>> {
    let cstr = text.to_cstring()?;
    let bytes = cstr.as_bytes();
    if std::str::from_utf8(bytes).is_ok() {
        TypedArray::new_copy(ctx, bytes)
    } else {
        TypedArray::new(
            ctx,
            String::from_utf8_lossy(bytes).into_owned().into_bytes(),
        )
    }
}

fn is_resource_limit_message(message: &str) -> bool {
    message.contains("out of memory") || message.contains("Maximum call stack size exceeded")
}

fn sandbox_js_error(ctx: &Ctx<'_>, error: rquickjs::Error) -> SandboxError {
    if matches!(error, rquickjs::Error::Allocation) {
        return SandboxError::ResourceLimit("QuickJS out of memory".to_string());
    }
    if error.is_exception() {
        let exception = ctx.catch();
        if let Some(obj) = exception.as_object()
            && let Ok(message) = obj.get::<_, String>("message")
        {
            if is_resource_limit_message(&message) {
                return SandboxError::ResourceLimit(format!("QuickJS error: {message}"));
            }
            return SandboxError::Runtime(anyhow!("QuickJS error: {message}"));
        }
        return SandboxError::Runtime(anyhow!("QuickJS exception: {exception:?}"));
    }
    SandboxError::Runtime(anyhow!("QuickJS error: {error}"))
}

struct SandboxPool {
    memory_limit: usize,
    slots: Vec<Mutex<Option<Sandbox>>>,
}

impl SandboxPool {
    fn new(size: usize, memory_limit: usize) -> Self {
        let slots = (0..size).map(|_| Mutex::new(None)).collect();
        Self {
            memory_limit,
            slots,
        }
    }

    fn call<R>(
        &self,
        budget: Budget,
        name: &str,
        push_args: impl for<'js> FnOnce(&Ctx<'js>, &mut Args<'js>) -> rquickjs::Result<()>,
        read: impl for<'js> FnOnce(&Object<'js>) -> rquickjs::Result<R>,
    ) -> Result<R, SandboxError> {
        let mut slot = self
            .slots
            .iter()
            .find_map(Mutex::try_lock)
            .unwrap_or_else(|| self.slots[0].lock());
        let sandbox = match slot.take() {
            Some(sandbox) => sandbox,
            None => Sandbox::new(self.memory_limit)?,
        };
        let result = sandbox.call(budget, name, push_args, read);
        let is_reusable = matches!(result, Ok(_) | Err(SandboxError::InputRejected { .. }));
        if is_reusable {
            *slot = Some(sandbox);
        }
        result
    }
}

static VALIDATE_LIMIT: Semaphore = Semaphore::const_new(VALIDATE_CONCURRENCY);

static VALIDATE_POOL: LazyLock<SandboxPool> =
    LazyLock::new(|| SandboxPool::new(VALIDATE_CONCURRENCY, VALIDATE_MEMORY_BYTES));

static COMPACT_POOL: LazyLock<SandboxPool> =
    LazyLock::new(|| SandboxPool::new(COMPACT_CONCURRENCY, COMPACT_MEMORY_BYTES));

fn read_bytes(output: &Object<'_>, key: &str) -> rquickjs::Result<Vec<u8>> {
    let array: TypedArray<'_, u8> = output.get(key)?;
    // SAFETY: No JS runs while the slice is borrowed; it is immediately copied into a `Vec<u8>`.
    unsafe { array.as_bytes() }
        .map(<[u8]>::to_vec)
        .ok_or_else(|| rquickjs::Error::new_from_js("detached Uint8Array", "bytes"))
}

fn read_state_and_text(output: &Object<'_>) -> rquickjs::Result<(Vec<u8>, String)> {
    let text: rquickjs::String<'_> = output.get("text")?;
    Ok((read_bytes(output, "state")?, text.to_string_lossy()?))
}

fn check_stored_formats(document: &OpenedDocument) -> Result<(), anyhow::Error> {
    let snapshot = document.snapshot.iter().map(|it| (it.seq, it.format));
    let updates = document.updates.iter().map(|it| (it.seq, it.format));
    for (seq, format) in snapshot.chain(updates) {
        anyhow::ensure!(
            format == NOTE_FORMAT,
            "unsupported format {format} at seq {seq}"
        );
    }
    Ok(())
}

fn push_stored<'js>(
    ctx: &Ctx<'js>,
    args: &mut Args<'js>,
    document: &OpenedDocument,
) -> rquickjs::Result<()> {
    let snapshot = document
        .snapshot
        .as_ref()
        .map(|snapshot| TypedArray::<u8>::new_copy(ctx.clone(), &snapshot.state))
        .transpose()?;
    let updates = Array::new(ctx.clone())?;
    for (index, update) in document.updates.iter().enumerate() {
        updates.set(
            index,
            TypedArray::<u8>::new_copy(ctx.clone(), &update.payload)?,
        )?;
    }
    args.push_arg(snapshot)?;
    args.push_arg(updates)
}

fn validate_update(bytes: &[u8]) -> Result<Vec<Uuid>, ValidateError> {
    VALIDATE_POOL
        .call(
            VALIDATE_BUDGET,
            "validateUpdate",
            |ctx, args| args.push_arg(TypedArray::<u8>::new_copy(ctx.clone(), bytes)?),
            |output| {
                let mut asset_ids = Vec::new();
                for text in output.get::<_, Array<'_>>("texts")?.iter::<String>() {
                    extend_referenced_assets(&mut asset_ids, &text?);
                }
                asset_ids.sort_unstable();
                asset_ids.dedup();
                Ok(asset_ids)
            },
        )
        .map_err(|error| match error {
            SandboxError::InputRejected { message, .. } | SandboxError::ResourceLimit(message) => {
                ValidateError::Invalid(message)
            }
            SandboxError::Timeout | SandboxError::Runtime(_) => {
                ValidateError::Unavailable(error.into())
            }
        })
}

pub(super) async fn validate_update_async(
    update: Arc<NewUpdate>,
) -> Result<Vec<Uuid>, ValidateError> {
    let permit = VALIDATE_LIMIT
        .acquire()
        .await
        .expect("semaphore stays open");
    tokio::spawn(async move {
        let _permit = permit;
        tokio::task::spawn_blocking(move || validate_update(&update.payload)).await
    })
    .await
    .map_err(|error| ValidateError::Unavailable(error.into()))?
    .map_err(|error| ValidateError::Unavailable(error.into()))?
}

pub(super) fn compact(document: &OpenedDocument) -> Result<Compacted, CompactError> {
    compact_within(COMPACT_BUDGET, document)
}

fn compact_within(budget: Budget, document: &OpenedDocument) -> Result<Compacted, CompactError> {
    check_stored_formats(document).map_err(CompactError::Content)?;
    let (state, text) = COMPACT_POOL
        .call(
            budget,
            "compact",
            |ctx, args| push_stored(ctx, args, document),
            read_state_and_text,
        )
        .map_err(|error| match error {
            SandboxError::InputRejected { .. } | SandboxError::ResourceLimit(_) => {
                CompactError::Content(error.into())
            }
            SandboxError::Timeout | SandboxError::Runtime(_) => {
                CompactError::Unavailable(error.into())
            }
        })?;
    let asset_ids = referenced_assets(&text);
    Ok(Compacted {
        seq: document.head_seq,
        format: NOTE_FORMAT,
        state,
        text,
        summary: None,
        changes_layout: false,
        asset_ids,
    })
}

/// Compares compacted sizes. Against the size of the log, an edit could grow a
/// full note by as much as compacting the updates before it saves.
pub(super) fn preview_append(
    document: &OpenedDocument,
    payload: &[u8],
) -> Result<Compacted, AppError> {
    preview_append_within(APPEND_BUDGET, document, payload)
}

fn preview_append_within(
    budget: Budget,
    document: &OpenedDocument,
    payload: &[u8],
) -> Result<Compacted, AppError> {
    check_stored_formats(document).map_err(AppError::Unexpected)?;
    let (state, text, before, text_shrank, only_deletes) = COMPACT_POOL
        .call(
            budget,
            "previewAppend",
            |ctx, args| {
                push_stored(ctx, args, document)?;
                args.push_arg(TypedArray::<u8>::new_copy(ctx.clone(), payload)?)
            },
            |output| {
                let (state, text) = read_state_and_text(output)?;
                Ok((
                    state,
                    text,
                    output.get::<_, u32>("beforeBytes")? as usize,
                    output.get::<_, bool>("textShrank")?,
                    output.get::<_, bool>("onlyDeletes")?,
                ))
            },
        )
        .map_err(|error| match error {
            SandboxError::InputRejected {
                is_stored_input: true,
                ..
            } => AppError::Unexpected(error.into()),
            SandboxError::InputRejected { message, .. } => {
                AppError::BadRequest(format!("Invalid update payload: {message}"))
            }
            SandboxError::ResourceLimit(_) => AppError::PayloadTooLarge,
            SandboxError::Timeout | SandboxError::Runtime(_) => AppError::Unavailable {
                reason: "Document computation unavailable",
            },
        })?;
    let after = state.len();
    // A deletion can split an item and grow the encoded state, but must still be
    // possible in a full note.
    const RECOVERY_LIMIT: usize = MAX_DOCUMENT_BYTES + 64 * 1024;
    if after <= MAX_DOCUMENT_BYTES
        || after < before
        || (only_deletes && after <= RECOVERY_LIMIT && text_shrank)
    {
        let asset_ids = referenced_assets(&text);
        Ok(Compacted {
            seq: document.head_seq + 1,
            format: NOTE_FORMAT,
            state,
            text,
            summary: None,
            changes_layout: false,
            asset_ids,
        })
    } else {
        Err(AppError::PayloadTooLarge)
    }
}

fn extend_referenced_assets(ids: &mut Vec<Uuid>, text: &str) {
    ids.extend(
        regex!(r"(?i-u:asset):([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})")
            .captures_iter(text)
            .filter_map(|captures| captures[1].parse::<Uuid>().ok()),
    );
}

/// References inside of code count too. Keeping an Asset needlessly is harmless.
pub(super) fn referenced_assets(text: &str) -> Vec<Uuid> {
    let mut ids = Vec::new();
    extend_referenced_assets(&mut ids, text);
    ids.sort_unstable();
    ids.dedup();
    ids
}

/// The first image outside of code. Clients choose the same one with `findCoverImage`
/// in `packages/note/src/blocks.ts`.
pub(super) fn cover_asset(text: &str) -> Option<Uuid> {
    let opening_fence = regex!(r"^[ \t]*```[^`]*$");
    let closing_fence = regex!(r"^[ \t]*```[ \t]*$");
    let image_line = regex!(
        r"^\s*!\[(?:\\.|[^\\\]])*\]\((?i-u:asset):([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})\)\s*$"
    );
    let lines: Vec<&str> = text.split('\n').collect();
    let last_fence = lines.iter().rposition(|line| closing_fence.is_match(line));
    let mut is_code = false;
    for (index, line) in lines.into_iter().enumerate() {
        if is_code {
            is_code = !closing_fence.is_match(line);
        } else if last_fence.is_some_and(|last| index < last) && opening_fence.is_match(line) {
            is_code = true;
        } else if let Some(captures) = image_line.captures(line) {
            return captures[1].parse().ok();
        }
    }
    None
}

/// Edits like `Array.prototype.splice`. Returns the next state and the update.
#[cfg(test)]
pub(super) fn splice_text(
    state: &[u8],
    client_id: u32,
    index: u32,
    delete_length: u32,
    insertion: &str,
) -> (Vec<u8>, Vec<u8>) {
    thread_local! {
        static TEST_SANDBOX: Sandbox =
            Sandbox::new(COMPACT_MEMORY_BYTES).expect("failed to create sandbox");
    }
    TEST_SANDBOX
        .with(|sandbox| {
            sandbox.run(COMPACT_BUDGET, |ctx, api| {
                let state = TypedArray::<u8>::new_copy(ctx.clone(), state)?;
                let edited: Object<'_> = api.get::<_, Function<'_>>("spliceText")?.call((
                    state,
                    client_id,
                    index,
                    delete_length,
                    insertion,
                ))?;
                Ok((
                    read_bytes(&edited, "state")?,
                    read_bytes(&edited, "update")?,
                ))
            })
        })
        .expect("failed to edit")
}

#[cfg(test)]
mod tests {
    use base64::{Engine as _, engine::general_purpose::STANDARD};
    use serde::Deserialize;

    use super::super::content::{DocumentSnapshot, DocumentUpdate, MAX_UNMERGED_BYTES};
    use super::super::test_support::{CLIENT, NoteEditor, costly_insertions, push_varuint};
    use super::*;

    /// Made by the real Yjs, see `scripts/generate-note-updates.ts`.
    #[derive(Deserialize)]
    struct YjsCase {
        name: String,
        updates: Vec<String>,
        text: String,
    }

    fn document(snapshot: Option<Compacted>, payloads: &[Vec<u8>]) -> OpenedDocument {
        let snapshot_seq = snapshot.as_ref().map_or(0, |snapshot| snapshot.seq);
        OpenedDocument {
            snapshot: snapshot.map(|snapshot| DocumentSnapshot {
                seq: snapshot.seq,
                format: snapshot.format,
                state: snapshot.state,
            }),
            head_seq: snapshot_seq + payloads.len() as i64,
            layout_seq: 0,
            updates: payloads
                .iter()
                .zip(snapshot_seq + 1..)
                .map(|(payload, seq)| DocumentUpdate {
                    seq,
                    submission_id: Uuid::new_v4(),
                    author_id: None,
                    format: NOTE_FORMAT,
                    payload: payload.clone(),
                })
                .collect(),
        }
    }

    #[test]
    fn yjs_updates_give_the_same_text_wherever_the_snapshot_is_taken() {
        let cases: Vec<YjsCase> =
            serde_json::from_str(include_str!("../../testdata/note-updates.json"))
                .expect("invalid test data");
        assert!(!cases.is_empty());
        for case in cases {
            let updates: Vec<Vec<u8>> = case
                .updates
                .iter()
                .map(|update| STANDARD.decode(update).expect("invalid base64"))
                .collect();
            for update in &updates {
                validate_update(update).expect("real Yjs update was rejected");
            }
            for taken_at in 1..=updates.len() {
                let (covered, later) = updates.split_at(taken_at);
                let snapshot = compact(&document(None, covered)).expect("first failed");
                assert_eq!(snapshot.seq, taken_at as i64);
                let compacted = compact(&document(Some(snapshot), later)).expect("second failed");
                assert_eq!(compacted.text, case.text, "{} at {taken_at}", case.name);
                assert_eq!(compacted.seq, updates.len() as i64);
            }
        }
    }

    #[test]
    fn rejects_an_unknown_format_and_invalid_bytes() {
        let mut unknown_format = document(None, &[vec![0, 0]]);
        compact(&unknown_format).expect("an update without changes is valid");
        unknown_format.updates[0].format = 2;
        compact(&unknown_format).expect_err("accepted an unknown format");
        compact(&document(None, &[vec![1, 2, 3]])).expect_err("accepted invalid bytes");
        validate_update(&[1, 2, 3]).expect_err("accepted invalid bytes");
    }

    #[test]
    fn rejects_recursive_any_payload_without_deep_recursion() {
        const DEPTH: usize = 250_000;
        let mut payload = vec![1, 1, 1, 0, 8, 1, 7];
        payload.extend(b"content");
        payload.push(1);
        payload.extend([117, 1].repeat(DEPTH));
        payload.extend([126, 0]);
        validate_update(&payload).expect_err("accepted recursive Any payload");
        compact(&document(None, &[payload])).expect_err("compacted recursive Any payload");
    }

    #[test]
    fn rejects_long_varints_extra_roots_trailing_bytes_and_nul() {
        let ten_byte_len = [
            &[1, 1, 7, 0, 4, 1, 7][..],
            b"content",
            &[
                0x81, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x02, b'a', 0,
            ],
        ]
        .concat();
        let eleven_byte_clock = [
            &[
                1, 1, 7, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01, 4, 1, 7,
            ][..],
            b"content",
            &[1, b'a', 0],
        ]
        .concat();
        let hidden_root = [&[1, 1, 7, 0, 4, 1, 6][..], b"hidden", &[1, b'a', 0]].concat();
        let nul_text = [&[1, 1, 7, 0, 4, 1, 7][..], b"content", &[1, 0, 0]].concat();
        let trailing = vec![0, 0, 1];
        let huge_count = vec![1, 0xff, 0xff, 0xff, 0xff, 0x07, 0, 0, 0];
        for bad in [
            ten_byte_len,
            eleven_byte_clock,
            hidden_root,
            nul_text,
            trailing,
            huge_count,
        ] {
            validate_update(&bad).expect_err("accepted malformed update");
            compact(&document(None, &[bad])).expect_err("compacted malformed update");
        }
    }

    #[test]
    fn rejects_non_text_content_payloads() {
        for update in [
            "AQECAFJ/xAEBAQIJ44CQ5LmZ44CRAQEBAAI=",
            "AQFvbgIAAAEBAQIJ44CQ5LmZ44CRAQEBAAI=",
            "AQEBWIIMxAEBAQIE8J+UpQA=",
        ] {
            let bytes = STANDARD.decode(update).expect("invalid base64");
            validate_update(&bytes).expect_err("accepted non-text update");
        }
    }

    #[test]
    fn splits_and_deletes_surrogate_pair_without_error() {
        let editor = NoteEditor::new();
        let insert = editor.push("a😀b");
        let first_half = editor.delete_range(1, 1);
        let half_compacted =
            compact(&document(None, &[insert.clone(), first_half.clone()])).expect("half compact");
        assert_eq!(half_compacted.text, "a\u{FFFD}b");
        let second_half = editor.delete_range(1, 1);
        let compacted =
            compact(&document(None, &[insert, first_half, second_half])).expect("compact");
        assert_eq!(compacted.text, "ab");
    }

    #[test]
    fn finds_every_referenced_asset_once() {
        let id = Uuid::from_u128(0x0193_0000_0000_7000_8000_0000_0000_0001);
        let other = Uuid::from_u128(0x0193_0000_0000_7000_8000_0000_0000_0002);
        let text = format!(
            "![旧渡口|400](ASSET:{other})\n![](asset:{id}) ![](asset:{id})\n\
             {id} asset:0193 ![](asset:not-an-id)"
        );
        assert_eq!(referenced_assets(&text), [id, other]);
        let update = NoteEditor::new().push(&text);
        assert_eq!(validate_update(&update).expect("valid update"), [id, other]);
    }

    #[test]
    fn interrupts_runaway_js_promptly() {
        let sandbox = Sandbox::new(VALIDATE_MEMORY_BYTES).expect("sandbox");
        let started = Instant::now();
        let result = sandbox.run(
            Budget {
                max_interrupt_checks: None,
                timeout: Duration::from_millis(20),
            },
            |ctx, _api| ctx.eval::<(), _>("while (true) {}"),
        );
        assert!(
            matches!(result, Err(SandboxError::Timeout)),
            "expected Timeout, got {result:?}"
        );
        assert!(
            started.elapsed() < Duration::from_millis(500),
            "interrupt took too long: {:?}",
            started.elapsed()
        );
    }

    #[test]
    fn classifies_oom_and_stack_overflow_as_resource_limit() {
        let sandbox = Sandbox::new(4 * 1024 * 1024).expect("sandbox");
        let oom = sandbox.run(COMPACT_BUDGET, |ctx, _api| {
            ctx.eval::<(), _>("const a = []; while (true) a.push(new Uint8Array(1024 * 1024));")
        });
        assert!(
            matches!(oom, Err(SandboxError::ResourceLimit(_))),
            "expected ResourceLimit for OOM, got {oom:?}"
        );
        assert!(is_resource_limit_message("InternalError: out of memory"));

        let stack_sandbox = Sandbox::new(4 * 1024 * 1024).expect("sandbox");
        let overflow = stack_sandbox.run(COMPACT_BUDGET, |ctx, _api| {
            ctx.eval::<(), _>("function f() { return f(); } f();")
        });
        assert!(
            matches!(overflow, Err(SandboxError::ResourceLimit(_))),
            "expected ResourceLimit for stack overflow, got {overflow:?}"
        );
    }

    #[tokio::test]
    async fn async_validation_returns_the_assets_or_the_rejection() {
        let id = Uuid::from_u128(0x0193_0000_0000_7000_8000_0000_0000_0003);
        let valid = Arc::new(NewUpdate {
            submission_id: Uuid::new_v4(),
            author_id: Uuid::new_v4(),
            format: NOTE_FORMAT,
            payload: NoteEditor::new().push(&format!("![](asset:{id})")),
        });
        let ids = validate_update_async(valid).await.expect("valid update");
        assert_eq!(ids, [id]);

        let invalid = Arc::new(NewUpdate {
            submission_id: Uuid::new_v4(),
            author_id: Uuid::new_v4(),
            format: NOTE_FORMAT,
            payload: vec![1, 2, 3],
        });
        let result = validate_update_async(invalid).await;
        assert!(
            matches!(result, Err(ValidateError::Invalid(_))),
            "expected malformed update to be rejected as Invalid, got {result:?}"
        );
    }

    fn separate_deletions(count: u32) -> Vec<u8> {
        const STRUCT_CLIENTS: u8 = 0;
        const DELETE_CLIENTS: u8 = 1;
        let mut out = vec![STRUCT_CLIENTS, DELETE_CLIENTS, CLIENT];
        push_varuint(&mut out, count);
        for index in 0..count {
            let (clock, length) = (index * 2, 1);
            push_varuint(&mut out, clock);
            push_varuint(&mut out, length);
        }
        out
    }

    #[test]
    fn rejects_too_many_delete_items() {
        let result = validate_update(&separate_deletions(50_001));
        assert!(
            matches!(result, Err(ValidateError::Invalid(_))),
            "expected too many delete items to be rejected, got {result:?}"
        );
    }

    #[test]
    fn full_note_preview_and_fragmented_validation_fit_sandbox_memory() {
        let editor = NoteEditor::new();
        let full_ascii = editor.push(&"a".repeat(super::super::content::MAX_DOCUMENT_BYTES - 24));
        let replace_ascii =
            editor.replace(&"b".repeat(super::super::content::MAX_DOCUMENT_BYTES - 100));
        let full_doc = document(
            Some(Compacted {
                seq: 1,
                format: NOTE_FORMAT,
                state: full_ascii,
                text: String::new(),
                summary: None,
                changes_layout: false,
                asset_ids: Vec::new(),
            }),
            &[],
        );
        preview_append(&full_doc, &replace_ascii).expect("full ASCII replace fits compact memory");

        let frag_editor = NoteEditor::new();
        let frag_updates: Vec<_> = (0..200)
            .map(|_| frag_editor.push(&"x".repeat(2500)))
            .collect();
        compact(&document(None, &frag_updates))
            .expect("200-fragment 500 KiB note fits compact memory");

        let largest_validated = NoteEditor::new().push(&"z".repeat(MAX_UNMERGED_BYTES));
        validate_update(&largest_validated).expect("fits validate memory");

        validate_update(&separate_deletions(50_000))
            .expect("50,000 delete items fit validate memory");
    }

    fn prepend_batch(start_clock: u32, count: u32) -> Vec<u8> {
        const STRUCT_CLIENTS: u8 = 1;
        const DELETE_CLIENTS: u8 = 0;
        const CONTENT_STRING: u8 = 4;
        const HAS_RIGHT_ORIGIN: u8 = 64;
        const NAMED_ROOT: u8 = 1;
        const ROOT: &str = "content";
        const TEXT: &str = "a";

        let mut out = vec![STRUCT_CLIENTS];
        push_varuint(&mut out, count);
        out.push(CLIENT);
        push_varuint(&mut out, start_clock);
        for clock in start_clock..start_clock + count {
            if clock == 0 {
                out.extend([CONTENT_STRING, NAMED_ROOT, ROOT.len() as u8]);
                out.extend(ROOT.as_bytes());
            } else {
                out.extend([CONTENT_STRING | HAS_RIGHT_ORIGIN, CLIENT]);
                push_varuint(&mut out, clock - 1);
            }
            out.push(TEXT.len() as u8);
            out.extend(TEXT.as_bytes());
        }
        out.push(DELETE_CLIENTS);
        out
    }

    #[test]
    fn compacts_reloads_and_recovers_snapshot_exceeding_single_update_struct_limit() {
        let batches: Vec<_> = (0..6).map(|i| prepend_batch(i * 9_000, 9_000)).collect();
        for batch in &batches {
            validate_update(batch).expect("each batch passes per-update limit");
        }

        let snapshot =
            compact(&document(None, &batches)).expect("compacting 6x9,000 prepends succeeds");
        assert_eq!(snapshot.text.len(), 54_000);
        assert!(snapshot.state.len() <= MAX_DOCUMENT_BYTES);

        let reloaded = compact(&document(
            Some(Compacted {
                seq: 6,
                format: snapshot.format,
                state: snapshot.state.clone(),
                text: snapshot.text.clone(),
                summary: None,
                changes_layout: false,
                asset_ids: Vec::new(),
            }),
            &[vec![0, 0]],
        ))
        .expect("reloading 54,000-struct snapshot succeeds");
        assert_eq!(reloaded.text.len(), 54_000);

        let mut delete_all = vec![0, 1, 1, 1, 0];
        push_varuint(&mut delete_all, 54_000);
        let recovered = preview_append(&document(Some(snapshot), &[]), &delete_all)
            .expect("delete-all recovery on 54,000-struct snapshot succeeds");
        assert!(recovered.text.is_empty());

        let hidden_root = [&[1, 1, 7, 0, 4, 1, 6][..], b"hidden", &[1, b'a', 0]].concat();
        let nul_text = [&[1, 1, 7, 0, 4, 1, 7][..], b"content", &[1, 0, 0]].concat();
        let trailing = vec![0, 0, 1];
        for bad in [hidden_root, nul_text, trailing] {
            compact(&document(
                Some(Compacted {
                    seq: 1,
                    format: NOTE_FORMAT,
                    state: bad,
                    text: String::new(),
                    summary: None,
                    changes_layout: false,
                    asset_ids: Vec::new(),
                }),
                &[],
            ))
            .expect_err("malformed snapshot must still be rejected");
        }
    }

    const SMALL_BUDGET: Budget = Budget {
        max_interrupt_checks: Some(100),
        timeout: COMPACT_BUDGET.timeout,
    };

    #[test]
    fn refuses_an_update_which_would_take_too_long_to_compact() {
        let stored = document(None, &[costly_insertions(0, 10)]);
        preview_append_within(SMALL_BUDGET, &stored, &costly_insertions(10, 10))
            .expect("a few are fine");
        let costly = costly_insertions(10, 400);
        validate_update(&costly).expect("nothing is wrong with it on its own");
        assert!(matches!(
            preview_append_within(SMALL_BUDGET, &stored, &costly),
            Err(AppError::PayloadTooLarge)
        ));
    }

    #[test]
    fn compacting_a_document_which_takes_too_long_fails_for_good() {
        let costly = document(None, &[costly_insertions(0, 400)]);
        assert!(matches!(
            compact_within(SMALL_BUDGET, &costly),
            Err(CompactError::Content(_))
        ));
    }

    #[test]
    fn compacting_is_worth_another_try_when_the_server_was_too_slow() {
        let slow = Budget {
            max_interrupt_checks: None,
            timeout: Duration::ZERO,
        };
        let costly = document(None, &[costly_insertions(0, 400)]);
        assert!(matches!(
            compact_within(slow, &costly),
            Err(CompactError::Unavailable(_))
        ));
    }

    /// The same cases as for `findCoverImage` in `packages/note/src/blocks.test.ts`.
    #[test]
    fn cover_is_the_first_image_outside_of_code() {
        let first = Uuid::from_u128(0x0193_0000_0000_7000_8000_0000_0000_0001);
        let second = Uuid::from_u128(0x0193_0000_0000_7000_8000_0000_0000_0002);
        let cases = [
            (
                format!("![Portrait|240](AsSeT:{first})\nIntro\n![](asset:{second})"),
                Some(first),
            ),
            (
                format!("```\n![](asset:{first})\n```\n![](asset:{second})"),
                Some(second),
            ),
            (format!("```\n![](asset:{first})"), Some(first)),
            (
                format!("{}\n![](asset:{first})", "字".repeat(1000)),
                Some(first),
            ),
            (
                format!("Inline ![](asset:{first})\n- ![](asset:{first})"),
                None,
            ),
            (String::new(), None),
        ];
        for (text, expected) in cases {
            assert_eq!(cover_asset(&text), expected, "{text}");
        }
    }
}
