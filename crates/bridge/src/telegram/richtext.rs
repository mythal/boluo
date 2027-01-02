use std::collections::HashMap;

use frankenstein::input_file::FileUpload;
use frankenstein::input_media::{InputMediaDocument, InputMediaPhoto};
use frankenstein::rich_message::{
    InputRichBlock, InputRichBlockDetails, InputRichBlockDocument, InputRichBlockFooter,
    InputRichBlockParagraph, InputRichBlockPhoto, InputRichBlockPreformatted, InputRichMessage,
    RichBlock, RichText, RichTextBold, RichTextCode, RichTextCustomEmoji, RichTextItalic,
    RichTextSpoiler, RichTextStrikethrough, RichTextUrl,
};
use frankenstein::types::{Message, MessageEntity, MessageEntityType};
use shared_types::entities::{ChildText, Entity, Href, Span};
use tracing::warn;

use super::avatar_emoji::AVATAR_FALLBACK_EMOJI;
use super::{TELEGRAM_TEXT_LIMIT, TRUNCATION_HINT};
use crate::interpreter::{
    EntryComponentEffectInput, EvaluatedExprSummary, EvaluatedMessage, FormattedReport,
    Interpreter, ReportKind,
};
use crate::store::TgMediaKind;

const RICH_TEXT_CHAR_LIMIT: usize = 30_000;
const RICH_BLOCK_LIMIT: usize = 450;
const MIN_TRIMMED_BLOCK_CHARS: usize = 64;
const COMPACT_REPORT_MAX_LINES: usize = 2;
pub const MAX_MESSAGE_INDENT: usize = 4;

pub fn clamp_indent(indent: i16) -> usize {
    usize::try_from(indent.clamp(0, MAX_MESSAGE_INDENT as i16)).unwrap_or(0)
}

fn indent_prefix(indent: usize) -> Option<String> {
    (indent > 0).then(|| format!("{}↳ ", "│ ".repeat(indent - 1)))
}

#[derive(Debug, Clone)]
pub enum RichMediaInput {
    Photo(FileUpload),
    Document(FileUpload),
}

impl RichMediaInput {
    pub fn from_file_id(file_id: String, kind: TgMediaKind) -> Self {
        let upload = FileUpload::String(file_id);
        match kind {
            TgMediaKind::Photo => Self::Photo(upload),
            TgMediaKind::Document => Self::Document(upload),
        }
    }
}

#[derive(Debug, Clone)]
pub struct PlainTelegramPayload {
    pub text: String,
    pub entities: Option<Vec<MessageEntity>>,
}

#[derive(Debug, Clone)]
pub enum TelegramPayload {
    Text(PlainTelegramPayload),
    Rich(InputRichMessage),
}

#[derive(Debug, Clone)]
enum InlineSegment {
    Plain(String),
    Bold(String),
    Italic(String),
    BoldItalic(String),
    Strike(String),
    Spoiler(String),
    Code(String),
    Link { label: String, url: String },
    Dice { summary: String, is_script: bool },
}

#[derive(Debug, Clone)]
enum BodyBlock {
    Inline(Vec<InlineSegment>),
    CodeBlock(String),
}

#[derive(Debug, Clone)]
enum ExtraBlock {
    DiceDetails(Vec<String>),
    ReportCompact(Vec<String>),
    ReportDetails { title: String, lines: Vec<String> },
}

#[derive(Debug, Clone)]
struct RenderedDocument {
    name: String,
    is_action: bool,
    is_whisper: bool,
    indent: usize,
    body: Vec<BodyBlock>,
    extras: Vec<ExtraBlock>,
}

pub fn extract_rich_media_handle(message: &Message) -> Option<(String, TgMediaKind)> {
    if let Some(rich) = message.rich_message.as_ref()
        && let Some(handle) = rich.blocks.iter().find_map(|block| match block {
            RichBlock::Photo(photo) => photo
                .photo
                .last()
                .map(|size| (size.file_id.clone(), TgMediaKind::Photo)),
            RichBlock::Document(doc) => Some((doc.document.file_id.clone(), TgMediaKind::Document)),
            _ => None,
        })
    {
        return Some(handle);
    }
    if let Some(photo) = message.photo.as_ref().and_then(|sizes| sizes.last()) {
        return Some((photo.file_id.clone(), TgMediaKind::Photo));
    }
    if let Some(doc) = message.document.as_ref() {
        return Some((doc.file_id.clone(), TgMediaKind::Document));
    }
    None
}

pub fn render_initial(
    interpreter: &Interpreter,
    message: &generated::Message,
    entry_effects: &[EntryComponentEffectInput],
    avatar_emoji_id: Option<&str>,
    media: Option<RichMediaInput>,
) -> TelegramPayload {
    let doc = build_document(interpreter, message, entry_effects);
    if doc.is_whisper {
        return TelegramPayload::Text(render_whisper(&doc.name, doc.indent));
    }

    let needs_rich = media.is_some()
        || !doc.extras.is_empty()
        || doc
            .body
            .iter()
            .any(|b| matches!(b, BodyBlock::CodeBlock(_)));

    if !needs_rich {
        let plain = render_plain_doc(&doc, avatar_emoji_id, usize::MAX);
        if utf16_len(&plain.text) <= TELEGRAM_TEXT_LIMIT {
            return TelegramPayload::Text(plain);
        }
    }

    TelegramPayload::Rich(render_rich_doc(&doc, avatar_emoji_id, media))
}

pub fn render_plain(
    interpreter: &Interpreter,
    message: &generated::Message,
    entry_effects: &[EntryComponentEffectInput],
    avatar_emoji_id: Option<&str>,
    utf16_limit: usize,
) -> PlainTelegramPayload {
    let doc = build_document(interpreter, message, entry_effects);
    if doc.is_whisper {
        return render_whisper(&doc.name, doc.indent);
    }
    render_plain_doc(&doc, avatar_emoji_id, utf16_limit)
}

pub fn render_rich(
    interpreter: &Interpreter,
    message: &generated::Message,
    entry_effects: &[EntryComponentEffectInput],
    avatar_emoji_id: Option<&str>,
    media: Option<RichMediaInput>,
) -> InputRichMessage {
    let doc = build_document(interpreter, message, entry_effects);
    if doc.is_whisper {
        let mut parts = Vec::new();
        if let Some(prefix) = indent_prefix(doc.indent) {
            parts.push(RichText::from(prefix));
        }
        parts.push(rich_italic(RichText::from(format!(
            "{} is whispering…",
            doc.name
        ))));
        return InputRichMessage::builder()
            .blocks(vec![rich_paragraph(collapse_rich_list(parts))])
            .skip_entity_detection(true)
            .build();
    }
    render_rich_doc(&doc, avatar_emoji_id, media)
}

pub fn render_dice_reply(
    interpreter: &Interpreter,
    message: &generated::Message,
) -> Option<TelegramPayload> {
    let has_expr = message
        .entities
        .0
        .iter()
        .any(|entity| matches!(entity, Entity::Expr(_)));
    if !has_expr {
        return None;
    }
    let evaluated = match interpreter.evaluate_message(
        &message.text,
        &message.entities.0,
        &message.seed,
        &[],
    ) {
        Ok(evaluated) => evaluated,
        Err(error) => {
            warn!(error = %error, message_id = %message.id, "failed to evaluate outbound dice");
            return None;
        }
    };
    if evaluated.exprs.is_empty() {
        return None;
    }

    let details: Vec<String> = evaluated
        .exprs
        .iter()
        .filter_map(|expr| {
            if expr.is_complex {
                expr.detail_text.clone()
            } else {
                None
            }
        })
        .collect();

    if details.is_empty() {
        let plain = render_dice_reply_plain(&evaluated.exprs, usize::MAX);
        if utf16_len(&plain.text) <= TELEGRAM_TEXT_LIMIT {
            return Some(TelegramPayload::Text(plain));
        }
    }

    Some(TelegramPayload::Rich(render_dice_reply_rich(
        &evaluated.exprs,
        &details,
    )))
}

pub fn render_dice_reply_as_plain(
    interpreter: &Interpreter,
    message: &generated::Message,
) -> Option<PlainTelegramPayload> {
    let evaluated = interpreter
        .evaluate_message(&message.text, &message.entities.0, &message.seed, &[])
        .ok()?;
    if evaluated.exprs.is_empty() {
        return None;
    }
    Some(render_dice_reply_plain(
        &evaluated.exprs,
        TELEGRAM_TEXT_LIMIT,
    ))
}

pub fn render_dice_reply_as_rich(
    interpreter: &Interpreter,
    message: &generated::Message,
) -> Option<InputRichMessage> {
    let evaluated = interpreter
        .evaluate_message(&message.text, &message.entities.0, &message.seed, &[])
        .ok()?;
    if evaluated.exprs.is_empty() {
        return None;
    }
    let details: Vec<String> = evaluated
        .exprs
        .iter()
        .filter_map(|expr| {
            if expr.is_complex {
                expr.detail_text.clone()
            } else {
                None
            }
        })
        .collect();
    Some(render_dice_reply_rich(&evaluated.exprs, &details))
}

fn render_dice_reply_plain(
    exprs: &[EvaluatedExprSummary],
    utf16_limit: usize,
) -> PlainTelegramPayload {
    let mut builder = EntityTextBuilder::new();
    for (idx, expr) in exprs.iter().enumerate() {
        if idx > 0 {
            builder.push_plain("\n");
        }
        builder.push_plain("🎲 ");
        let display = expr.detail_text.as_deref().unwrap_or(&expr.summary_text);
        if expr.is_script {
            builder.push_styled(display, MessageEntityType::Italic);
        } else {
            builder.push_styled(display, MessageEntityType::Code);
        }
    }
    builder.finish(utf16_limit)
}

fn render_dice_reply_rich(exprs: &[EvaluatedExprSummary], details: &[String]) -> InputRichMessage {
    let mut blocks = Vec::new();
    for expr in exprs {
        let value = if expr.is_script {
            RichText::from(
                RichTextItalic::builder()
                    .text(Box::new(RichText::from(expr.summary_text.clone())))
                    .build(),
            )
        } else {
            RichText::from(
                RichTextCode::builder()
                    .text(Box::new(RichText::from(expr.summary_text.clone())))
                    .build(),
            )
        };
        blocks.push(InputRichBlock::Paragraph(
            InputRichBlockParagraph::builder()
                .text(RichText::List(vec![RichText::from("🎲 "), value]))
                .build(),
        ));
    }
    if !details.is_empty() {
        let detail_blocks = details
            .iter()
            .map(|line| {
                InputRichBlock::Paragraph(
                    InputRichBlockParagraph::builder()
                        .text(RichText::from(line.clone()))
                        .build(),
                )
            })
            .collect();
        blocks.push(InputRichBlock::Details(
            InputRichBlockDetails::builder()
                .summary(RichText::from("Dice details"))
                .blocks(detail_blocks)
                .build(),
        ));
    }
    InputRichMessage::builder()
        .blocks(truncate_rich_blocks(blocks))
        .skip_entity_detection(true)
        .build()
}

fn build_document(
    interpreter: &Interpreter,
    message: &generated::Message,
    entry_effects: &[EntryComponentEffectInput],
) -> RenderedDocument {
    let indent = clamp_indent(message.indent);
    let is_whisper = message.whisper_to_users.is_some();
    if is_whisper {
        return RenderedDocument {
            name: message.name.clone(),
            is_action: message.is_action,
            is_whisper: true,
            indent,
            body: Vec::new(),
            extras: Vec::new(),
        };
    }

    let entities: Vec<Entity> = if message.entities.0.is_empty() {
        let len = utf16_len(&message.text) as i32;
        if len > 0 {
            vec![Entity::Text(Span { start: 0, len })]
        } else {
            Vec::new()
        }
    } else {
        message.entities.0.clone()
    };

    let evaluated: EvaluatedMessage = match interpreter.evaluate_message(
        &message.text,
        &entities,
        &message.seed,
        entry_effects,
    ) {
        Ok(evaluated) => evaluated,
        Err(error) => {
            warn!(error = %error, message_id = %message.id, "interpreter evaluation failed; falling back to plain text");
            EvaluatedMessage {
                exprs: Vec::new(),
                reports: Vec::new(),
                extra_effect_lines: Vec::new(),
            }
        }
    };

    let expr_map: HashMap<usize, &EvaluatedExprSummary> =
        evaluated.exprs.iter().map(|e| (e.index, e)).collect();
    let report_map: HashMap<usize, &FormattedReport> =
        evaluated.reports.iter().map(|r| (r.index, r)).collect();

    let mut body: Vec<BodyBlock> = Vec::new();
    let mut current_inline: Vec<InlineSegment> = Vec::new();
    let mut dice_details: Vec<String> = Vec::new();
    let mut extras: Vec<ExtraBlock> = Vec::new();
    let mut after_code_block = false;

    for (index, entity) in entities.iter().enumerate() {
        match entity {
            Entity::Text(span) => {
                let mut slice = utf16_slice(&message.text, span.start, span.len);
                if after_code_block {
                    slice = slice.strip_prefix('\n').unwrap_or(slice);
                    after_code_block = false;
                }
                push_text_paragraphs(&mut body, &mut current_inline, slice);
            }
            Entity::Strong(node) => {
                after_code_block = false;
                let content = child_text(&message.text, &node.child);
                if !content.is_empty() {
                    current_inline.push(InlineSegment::Bold(content.to_owned()));
                }
            }
            Entity::Emphasis(node) => {
                after_code_block = false;
                let content = child_text(&message.text, &node.child);
                if !content.is_empty() {
                    current_inline.push(InlineSegment::Italic(content.to_owned()));
                }
            }
            Entity::StrongEmphasis(node) => {
                after_code_block = false;
                let content = child_text(&message.text, &node.child);
                if !content.is_empty() {
                    current_inline.push(InlineSegment::BoldItalic(content.to_owned()));
                }
            }
            Entity::Strike(node) => {
                after_code_block = false;
                let content = child_text(&message.text, &node.child);
                if !content.is_empty() {
                    current_inline.push(InlineSegment::Strike(content.to_owned()));
                }
            }
            Entity::Spoiler(node) => {
                after_code_block = false;
                let content = child_text(&message.text, &node.child);
                if !content.is_empty() {
                    current_inline.push(InlineSegment::Spoiler(content.to_owned()));
                }
            }
            Entity::Code(node) => {
                after_code_block = false;
                let content = child_text(&message.text, &node.child);
                if !content.is_empty() {
                    current_inline.push(InlineSegment::Code(content.to_owned()));
                }
            }
            Entity::CodeBlock(node) => {
                trim_trailing_newline(&mut current_inline);
                flush_inline(&mut body, &mut current_inline);
                let content = child_text(&message.text, &node.child);
                body.push(BodyBlock::CodeBlock(content.to_owned()));
                after_code_block = true;
            }
            Entity::Link(link) => {
                after_code_block = false;
                let label = child_text(&message.text, &link.child);
                let url = match &link.href {
                    Href::Link(url) => url.as_str(),
                    Href::Position(span) => utf16_slice(&message.text, span.start, span.len),
                };
                if !label.is_empty() {
                    if is_http_url(url) {
                        current_inline.push(InlineSegment::Link {
                            label: label.to_owned(),
                            url: url.to_owned(),
                        });
                    } else {
                        current_inline.push(InlineSegment::Plain(label.to_owned()));
                    }
                }
            }
            Entity::Expr(expr) => {
                after_code_block = false;
                if let Some(summary) = expr_map.get(&index) {
                    current_inline.push(InlineSegment::Dice {
                        summary: summary.summary_text.clone(),
                        is_script: summary.is_script,
                    });
                    if summary.is_complex
                        && let Some(detail) = &summary.detail_text
                    {
                        dice_details.push(detail.clone());
                    }
                } else {
                    let raw = utf16_slice(&message.text, expr.span.start, expr.span.len);
                    if !raw.is_empty() {
                        current_inline.push(InlineSegment::Plain(raw.to_owned()));
                    }
                }
            }
            Entity::ComponentReport(_) => {
                after_code_block = false;
                if let Some(report) = report_map.get(&index) {
                    push_report_extra(&mut extras, report);
                }
            }
        }
    }
    flush_inline(&mut body, &mut current_inline);

    if !dice_details.is_empty() {
        extras.insert(0, ExtraBlock::DiceDetails(dice_details));
    }

    if !evaluated.extra_effect_lines.is_empty() {
        if evaluated.extra_effect_lines.len() <= COMPACT_REPORT_MAX_LINES {
            extras.push(ExtraBlock::ReportCompact(evaluated.extra_effect_lines));
        } else {
            let title = format!("State changes ({})", evaluated.extra_effect_lines.len());
            extras.push(ExtraBlock::ReportDetails {
                title,
                lines: evaluated.extra_effect_lines,
            });
        }
    }

    RenderedDocument {
        name: message.name.clone(),
        is_action: message.is_action,
        is_whisper: false,
        indent,
        body,
        extras,
    }
}

fn push_report_extra(extras: &mut Vec<ExtraBlock>, report: &FormattedReport) {
    match report.report_type {
        ReportKind::Snapshot => {
            extras.push(ExtraBlock::ReportDetails {
                title: report.title.clone(),
                lines: report.lines.clone(),
            });
        }
        ReportKind::Change | ReportKind::ChangePreview => {
            if report.lines.len() <= COMPACT_REPORT_MAX_LINES {
                extras.push(ExtraBlock::ReportCompact(report.lines.clone()));
            } else {
                extras.push(ExtraBlock::ReportDetails {
                    title: report.title.clone(),
                    lines: report.lines.clone(),
                });
            }
        }
    }
}

fn push_text_paragraphs(
    body: &mut Vec<BodyBlock>,
    current_inline: &mut Vec<InlineSegment>,
    slice: &str,
) {
    if slice.is_empty() {
        return;
    }
    let mut first = true;
    for part in slice.split("\n\n") {
        if !first {
            flush_inline(body, current_inline);
        }
        first = false;
        if !part.is_empty() {
            current_inline.push(InlineSegment::Plain(part.to_owned()));
        }
    }
}

fn trim_trailing_newline(current_inline: &mut Vec<InlineSegment>) {
    if let Some(InlineSegment::Plain(text)) = current_inline.last_mut()
        && let Some(stripped) = text.strip_suffix('\n')
    {
        *text = stripped.to_owned();
        if text.is_empty() {
            current_inline.pop();
        }
    }
}

fn flush_inline(body: &mut Vec<BodyBlock>, current_inline: &mut Vec<InlineSegment>) {
    if !current_inline.is_empty() {
        body.push(BodyBlock::Inline(std::mem::take(current_inline)));
    }
}

fn render_whisper(name: &str, indent: usize) -> PlainTelegramPayload {
    let mut builder = EntityTextBuilder::new();
    if let Some(prefix) = indent_prefix(indent) {
        builder.push_plain(&prefix);
    }
    builder.push_styled(&format!("{name} is whispering…"), MessageEntityType::Italic);
    builder.finish(usize::MAX)
}

fn render_plain_doc(
    doc: &RenderedDocument,
    avatar_emoji_id: Option<&str>,
    utf16_limit: usize,
) -> PlainTelegramPayload {
    let mut builder = EntityTextBuilder::new();
    if let Some(prefix) = indent_prefix(doc.indent) {
        builder.push_plain(&prefix);
    }
    if let Some(custom_emoji_id) = avatar_emoji_id {
        builder.push_custom_emoji(AVATAR_FALLBACK_EMOJI, custom_emoji_id);
        builder.push_plain(" ");
    }

    let name_start = builder.utf16_len;
    builder.push_styled(&doc.name, MessageEntityType::Bold);
    if doc.is_action && builder.utf16_len > name_start {
        builder.add_span(
            name_start,
            builder.utf16_len - name_start,
            MessageEntityType::Italic,
        );
    }

    let starts_with_code_block = matches!(doc.body.first(), Some(BodyBlock::CodeBlock(_)));
    let has_body = !doc.body.is_empty();
    if doc.is_action {
        if has_body && !starts_with_code_block {
            builder.push_styled(" ", MessageEntityType::Italic);
        }
    } else if has_body {
        builder.push_plain(if starts_with_code_block { ":" } else { ": " });
    }

    for (block_idx, block) in doc.body.iter().enumerate() {
        match block {
            BodyBlock::Inline(segments) => {
                if block_idx > 0 {
                    builder.push_plain("\n\n");
                }
                for seg in segments {
                    push_inline_plain(&mut builder, seg, doc.is_action);
                }
            }
            BodyBlock::CodeBlock(code) => {
                builder.push_plain("\n");
                builder.push_styled(code, MessageEntityType::Pre);
            }
        }
    }

    for extra in &doc.extras {
        match extra {
            ExtraBlock::DiceDetails(lines) => {
                for line in lines {
                    builder.push_plain("\n");
                    builder.push_styled(line, MessageEntityType::Code);
                }
            }
            ExtraBlock::ReportCompact(lines) => {
                for line in lines {
                    builder.push_plain("\n");
                    builder.push_styled(line, MessageEntityType::Italic);
                }
            }
            ExtraBlock::ReportDetails { title, lines } => {
                builder.push_plain("\n");
                builder.push_styled(title, MessageEntityType::Bold);
                for line in lines {
                    builder.push_plain("\n");
                    builder.push_plain(line);
                }
            }
        }
    }

    builder.finish(utf16_limit)
}

fn push_inline_plain(builder: &mut EntityTextBuilder, seg: &InlineSegment, italic: bool) {
    match seg {
        InlineSegment::Plain(text) => {
            if italic {
                builder.push_styled(text, MessageEntityType::Italic);
            } else {
                builder.push_plain(text);
            }
        }
        InlineSegment::Bold(text) => {
            let start = builder.utf16_len;
            builder.push_plain(text);
            let len = builder.utf16_len - start;
            if len > 0 {
                builder.add_span(start, len, MessageEntityType::Bold);
                if italic {
                    builder.add_span(start, len, MessageEntityType::Italic);
                }
            }
        }
        InlineSegment::Italic(text) => builder.push_styled(text, MessageEntityType::Italic),
        InlineSegment::BoldItalic(text) => {
            let start = builder.utf16_len;
            builder.push_plain(text);
            let len = builder.utf16_len - start;
            if len > 0 {
                builder.add_span(start, len, MessageEntityType::Bold);
                builder.add_span(start, len, MessageEntityType::Italic);
            }
        }
        InlineSegment::Strike(text) => {
            let start = builder.utf16_len;
            builder.push_plain(text);
            let len = builder.utf16_len - start;
            if len > 0 {
                builder.add_span(start, len, MessageEntityType::Strikethrough);
                if italic {
                    builder.add_span(start, len, MessageEntityType::Italic);
                }
            }
        }
        InlineSegment::Spoiler(text) => {
            let start = builder.utf16_len;
            builder.push_plain(text);
            let len = builder.utf16_len - start;
            if len > 0 {
                builder.add_span(start, len, MessageEntityType::Spoiler);
                if italic {
                    builder.add_span(start, len, MessageEntityType::Italic);
                }
            }
        }
        // Telegram forbids overlapping `code` with formatting entities such as `italic`.
        InlineSegment::Code(text) => builder.push_styled(text, MessageEntityType::Code),
        InlineSegment::Link { label, url } => {
            let start = builder.utf16_len;
            builder.push_link(label, url);
            let len = builder.utf16_len - start;
            if italic && len > 0 {
                builder.add_span(start, len, MessageEntityType::Italic);
            }
        }
        InlineSegment::Dice { summary, is_script } => {
            if italic {
                builder.push_styled("🎲 ", MessageEntityType::Italic);
            } else {
                builder.push_plain("🎲 ");
            }
            if *is_script {
                builder.push_styled(summary, MessageEntityType::Italic);
            } else {
                builder.push_styled(summary, MessageEntityType::Code);
            }
        }
    }
}

fn render_rich_doc(
    doc: &RenderedDocument,
    avatar_emoji_id: Option<&str>,
    media: Option<RichMediaInput>,
) -> InputRichMessage {
    let mut blocks: Vec<InputRichBlock> = Vec::new();

    if let Some(media) = media {
        match media {
            RichMediaInput::Photo(upload) => {
                let photo = InputMediaPhoto::builder().media(upload).build();
                blocks.push(InputRichBlock::Photo(
                    InputRichBlockPhoto::builder().photo(photo).build(),
                ));
            }
            RichMediaInput::Document(upload) => {
                let document = InputMediaDocument::builder().media(upload).build();
                blocks.push(InputRichBlock::Document(
                    InputRichBlockDocument::builder().document(document).build(),
                ));
            }
        }
    }

    let mut header_parts: Vec<RichText> = Vec::new();
    if let Some(prefix) = indent_prefix(doc.indent) {
        header_parts.push(RichText::from(prefix));
    }
    if let Some(custom_emoji_id) = avatar_emoji_id {
        header_parts.push(RichText::from(
            RichTextCustomEmoji::builder()
                .custom_emoji_id(custom_emoji_id)
                .alternative_text(AVATAR_FALLBACK_EMOJI)
                .build(),
        ));
        header_parts.push(RichText::from(" "));
    }

    let mut body_iter = doc.body.iter().peekable();
    match body_iter.peek() {
        Some(BodyBlock::Inline(first_segments)) => {
            let mut content_parts = Vec::new();
            let name = rich_bold(RichText::from(doc.name.clone()));
            content_parts.push(if doc.is_action {
                rich_italic(name)
            } else {
                name
            });
            let sep = RichText::from(if doc.is_action { " " } else { ": " });
            content_parts.push(if doc.is_action { rich_italic(sep) } else { sep });
            for seg in first_segments {
                content_parts.push(inline_to_rich(seg, doc.is_action));
            }
            header_parts.push(collapse_rich_list(content_parts));
            blocks.push(rich_paragraph(collapse_rich_list(header_parts)));
            body_iter.next();
        }
        _ => {
            let name_part = rich_bold(RichText::from(doc.name.clone()));
            let name_part = if doc.is_action {
                rich_italic(name_part)
            } else {
                name_part
            };
            header_parts.push(name_part);
            blocks.push(rich_paragraph(collapse_rich_list(header_parts)));
        }
    }

    for block in body_iter {
        match block {
            BodyBlock::Inline(segments) => {
                let parts: Vec<RichText> = segments
                    .iter()
                    .map(|seg| inline_to_rich(seg, doc.is_action))
                    .collect();
                blocks.push(rich_paragraph(collapse_rich_list(parts)));
            }
            BodyBlock::CodeBlock(code) => {
                blocks.push(InputRichBlock::Pre(
                    InputRichBlockPreformatted::builder()
                        .text(RichText::from(code.clone()))
                        .build(),
                ));
            }
        }
    }

    for extra in &doc.extras {
        match extra {
            ExtraBlock::DiceDetails(lines) => {
                let detail_blocks = lines
                    .iter()
                    .map(|line| rich_paragraph(RichText::from(line.clone())))
                    .collect();
                blocks.push(InputRichBlock::Details(
                    InputRichBlockDetails::builder()
                        .summary(RichText::from("Dice details"))
                        .blocks(detail_blocks)
                        .build(),
                ));
            }
            ExtraBlock::ReportCompact(lines) => {
                for line in lines {
                    blocks.push(InputRichBlock::Footer(
                        InputRichBlockFooter::builder()
                            .text(RichText::from(line.clone()))
                            .build(),
                    ));
                }
            }
            ExtraBlock::ReportDetails { title, lines } => {
                let detail_blocks = lines
                    .iter()
                    .map(|line| rich_paragraph(RichText::from(line.clone())))
                    .collect();
                blocks.push(InputRichBlock::Details(
                    InputRichBlockDetails::builder()
                        .summary(RichText::from(title.clone()))
                        .blocks(detail_blocks)
                        .build(),
                ));
            }
        }
    }

    InputRichMessage::builder()
        .blocks(truncate_rich_blocks(blocks))
        .skip_entity_detection(true)
        .build()
}

fn inline_to_rich(seg: &InlineSegment, italic: bool) -> RichText {
    match seg {
        InlineSegment::Plain(text) => {
            let node = RichText::from(text.clone());
            if italic { rich_italic(node) } else { node }
        }
        InlineSegment::Bold(text) => {
            let node = rich_bold(RichText::from(text.clone()));
            if italic { rich_italic(node) } else { node }
        }
        InlineSegment::Italic(text) => rich_italic(RichText::from(text.clone())),
        InlineSegment::BoldItalic(text) => rich_bold(rich_italic(RichText::from(text.clone()))),
        InlineSegment::Strike(text) => {
            let node = RichText::from(
                RichTextStrikethrough::builder()
                    .text(Box::new(RichText::from(text.clone())))
                    .build(),
            );
            if italic { rich_italic(node) } else { node }
        }
        InlineSegment::Spoiler(text) => {
            let node = RichText::from(
                RichTextSpoiler::builder()
                    .text(Box::new(RichText::from(text.clone())))
                    .build(),
            );
            if italic { rich_italic(node) } else { node }
        }
        InlineSegment::Code(text) => rich_code(RichText::from(text.clone())),
        InlineSegment::Link { label, url } => {
            let link = RichText::from(
                RichTextUrl::builder()
                    .text(Box::new(RichText::from(label.clone())))
                    .url(url.clone())
                    .build(),
            );
            if italic { rich_italic(link) } else { link }
        }
        InlineSegment::Dice { summary, is_script } => {
            let prefix = RichText::from("🎲 ");
            let prefix = if italic { rich_italic(prefix) } else { prefix };
            let styled = if *is_script {
                rich_italic(RichText::from(summary.clone()))
            } else {
                rich_code(RichText::from(summary.clone()))
            };
            RichText::List(vec![prefix, styled])
        }
    }
}

fn rich_paragraph(text: RichText) -> InputRichBlock {
    InputRichBlock::Paragraph(InputRichBlockParagraph::builder().text(text).build())
}

fn rich_bold(text: RichText) -> RichText {
    RichText::from(RichTextBold::builder().text(Box::new(text)).build())
}

fn rich_italic(text: RichText) -> RichText {
    RichText::from(RichTextItalic::builder().text(Box::new(text)).build())
}

fn rich_code(text: RichText) -> RichText {
    RichText::from(RichTextCode::builder().text(Box::new(text)).build())
}

fn collapse_rich_list(mut items: Vec<RichText>) -> RichText {
    match items.len() {
        0 => RichText::from(""),
        1 => items.pop().unwrap(),
        _ => RichText::List(items),
    }
}

fn truncate_rich_blocks(blocks: Vec<InputRichBlock>) -> Vec<InputRichBlock> {
    let mut out = Vec::new();
    let mut used_chars = 0usize;
    let mut truncated = false;

    for block in blocks {
        if out.len() >= RICH_BLOCK_LIMIT {
            truncated = true;
            break;
        }
        let block_chars = rich_block_char_len(&block);
        if used_chars + block_chars > RICH_TEXT_CHAR_LIMIT {
            let remaining = RICH_TEXT_CHAR_LIMIT.saturating_sub(used_chars);
            if remaining > MIN_TRIMMED_BLOCK_CHARS
                && let Some(trimmed) = trim_rich_block(block, remaining)
            {
                out.push(trimmed);
            }
            truncated = true;
            break;
        }
        used_chars += block_chars;
        out.push(block);
    }

    if truncated {
        out.push(InputRichBlock::Footer(
            InputRichBlockFooter::builder()
                .text(RichText::from(TRUNCATION_HINT.trim()))
                .build(),
        ));
    }
    out
}

fn trim_rich_block(block: InputRichBlock, max_chars: usize) -> Option<InputRichBlock> {
    match block {
        InputRichBlock::Pre(pre) => {
            let plain = rich_text_plain(&pre.text);
            let cut: String = plain.chars().take(max_chars).collect();
            Some(InputRichBlock::Pre(
                InputRichBlockPreformatted::builder()
                    .text(RichText::from(cut))
                    .build(),
            ))
        }
        InputRichBlock::Paragraph(para) => {
            let plain = rich_text_plain(&para.text);
            let cut: String = plain.chars().take(max_chars).collect();
            Some(rich_paragraph(RichText::from(cut)))
        }
        _ => None,
    }
}

fn rich_block_char_len(block: &InputRichBlock) -> usize {
    match block {
        InputRichBlock::Paragraph(b) => rich_text_char_len(&b.text),
        InputRichBlock::Pre(b) => rich_text_char_len(&b.text),
        InputRichBlock::Footer(b) => rich_text_char_len(&b.text),
        InputRichBlock::Details(b) => {
            rich_text_char_len(&b.summary) + b.blocks.iter().map(rich_block_char_len).sum::<usize>()
        }
        _ => 1,
    }
}

fn rich_text_char_len(text: &RichText) -> usize {
    match text {
        RichText::Text(s) => s.chars().count(),
        RichText::List(list) => list.iter().map(rich_text_char_len).sum(),
        RichText::Object(obj) => {
            use frankenstein::rich_message::RichTextObject;
            match obj {
                RichTextObject::Bold(x) => rich_text_char_len(&x.text),
                RichTextObject::Italic(x) => rich_text_char_len(&x.text),
                RichTextObject::Strikethrough(x) => rich_text_char_len(&x.text),
                RichTextObject::Spoiler(x) => rich_text_char_len(&x.text),
                RichTextObject::Code(x) => rich_text_char_len(&x.text),
                RichTextObject::Url(x) => rich_text_char_len(&x.text),
                RichTextObject::CustomEmoji(x) => x.alternative_text.chars().count(),
                _ => 0,
            }
        }
    }
}

fn rich_text_plain(text: &RichText) -> String {
    match text {
        RichText::Text(s) => s.clone(),
        RichText::List(list) => list.iter().map(rich_text_plain).collect(),
        RichText::Object(obj) => {
            use frankenstein::rich_message::RichTextObject;
            match obj {
                RichTextObject::Bold(x) => rich_text_plain(&x.text),
                RichTextObject::Italic(x) => rich_text_plain(&x.text),
                RichTextObject::Strikethrough(x) => rich_text_plain(&x.text),
                RichTextObject::Spoiler(x) => rich_text_plain(&x.text),
                RichTextObject::Code(x) => rich_text_plain(&x.text),
                RichTextObject::Url(x) => rich_text_plain(&x.text),
                RichTextObject::CustomEmoji(x) => x.alternative_text.clone(),
                _ => String::new(),
            }
        }
    }
}

struct EntityTextBuilder {
    text: String,
    utf16_len: usize,
    entities: Vec<MessageEntity>,
}

impl EntityTextBuilder {
    fn new() -> Self {
        Self {
            text: String::new(),
            utf16_len: 0,
            entities: Vec::new(),
        }
    }

    fn push_plain(&mut self, s: &str) {
        self.text.push_str(s);
        self.utf16_len += utf16_len(s);
    }

    fn push_styled(&mut self, s: &str, kind: MessageEntityType) {
        let start = self.utf16_len;
        self.push_plain(s);
        let len = self.utf16_len - start;
        if len > 0 {
            self.add_span(start, len, kind);
        }
    }

    fn push_link(&mut self, label: &str, url: &str) {
        let start = self.utf16_len;
        self.push_plain(label);
        let len = self.utf16_len - start;
        if len > 0
            && let (Ok(offset), Ok(length)) = (u16::try_from(start), u16::try_from(len))
        {
            self.entities.push(
                MessageEntity::builder()
                    .type_field(MessageEntityType::TextLink)
                    .offset(offset)
                    .length(length)
                    .url(url)
                    .build(),
            );
        }
    }

    fn push_custom_emoji(&mut self, fallback: &str, custom_emoji_id: &str) {
        let start = self.utf16_len;
        self.push_plain(fallback);
        let len = self.utf16_len - start;
        if len > 0
            && let (Ok(offset), Ok(length)) = (u16::try_from(start), u16::try_from(len))
        {
            self.entities.push(
                MessageEntity::builder()
                    .type_field(MessageEntityType::CustomEmoji)
                    .offset(offset)
                    .length(length)
                    .custom_emoji_id(custom_emoji_id)
                    .build(),
            );
        }
    }

    fn add_span(&mut self, start: usize, len: usize, kind: MessageEntityType) {
        if let (Ok(offset), Ok(length)) = (u16::try_from(start), u16::try_from(len)) {
            self.entities.push(
                MessageEntity::builder()
                    .type_field(kind)
                    .offset(offset)
                    .length(length)
                    .build(),
            );
        }
    }

    fn finish(mut self, utf16_limit: usize) -> PlainTelegramPayload {
        if self.utf16_len > utf16_limit {
            let hint_len = utf16_len(TRUNCATION_HINT);
            let content_limit = utf16_limit.saturating_sub(hint_len);
            let mut acc_utf16 = 0;
            let mut cut_utf8 = 0;
            for (index, ch) in self.text.char_indices() {
                let next = acc_utf16 + ch.len_utf16();
                if next > content_limit {
                    break;
                }
                acc_utf16 = next;
                cut_utf8 = index + ch.len_utf8();
            }
            self.text.truncate(cut_utf8);
            self.text.push_str(TRUNCATION_HINT);

            self.entities.retain_mut(|entity| {
                let start = usize::from(entity.offset);
                let end = start + usize::from(entity.length);
                if start >= acc_utf16 {
                    return false;
                }
                if end > acc_utf16 {
                    if entity.type_field == MessageEntityType::CustomEmoji {
                        return false;
                    }
                    let clamped = acc_utf16 - start;
                    if clamped == 0 {
                        return false;
                    }
                    entity.length = clamped as u16;
                }
                true
            });
        }

        let entities = if self.entities.is_empty() {
            None
        } else {
            Some(self.entities)
        };
        PlainTelegramPayload {
            text: self.text,
            entities,
        }
    }
}

fn child_text<'a>(source: &'a str, child: &ChildText) -> &'a str {
    match child {
        ChildText::Text(span) => utf16_slice(source, span.start, span.len),
    }
}

pub fn utf16_len(text: &str) -> usize {
    text.encode_utf16().count()
}

pub fn utf16_slice(text: &str, utf16_start: i32, utf16_len: i32) -> &str {
    if utf16_len <= 0 {
        return "";
    }
    let start = usize::try_from(utf16_start.max(0)).unwrap_or(0);
    let end = start.saturating_add(usize::try_from(utf16_len).unwrap_or(0));

    let mut utf16_pos = 0usize;
    let mut byte_start = text.len();
    let mut byte_end = text.len();
    let mut found_start = false;

    for (byte_idx, ch) in text.char_indices() {
        if !found_start && utf16_pos >= start {
            byte_start = byte_idx;
            found_start = true;
        }
        if utf16_pos >= end {
            byte_end = byte_idx;
            break;
        }
        utf16_pos += ch.len_utf16();
    }

    if !found_start {
        return "";
    }
    if byte_end < byte_start {
        return "";
    }
    &text[byte_start..byte_end]
}

fn is_http_url(url: &str) -> bool {
    url.starts_with("http://") || url.starts_with("https://")
}

#[cfg(test)]
mod tests {
    use super::*;
    use shared_types::messages::Entities;
    use uuid::Uuid;

    fn sample_message(text: &str, entities: Vec<Entity>) -> generated::Message {
        serde_json::from_value(serde_json::json!({
            "id": Uuid::nil(),
            "senderId": Uuid::nil(),
            "channelId": Uuid::nil(),
            "name": "Alice",
            "seed": [1, 2, 3, 4],
            "inGame": true,
            "isAction": false,
            "text": text,
            "entities": Entities(entities),
            "created": "1970-01-01T00:00:00Z",
            "modified": "1970-01-01T00:00:00Z",
            "posP": 0,
            "posQ": 1,
            "pos": 0.0,
            "color": ""
        }))
        .unwrap()
    }

    #[test]
    fn short_inline_message_stays_on_send_message_with_entities() {
        let interpreter = Interpreter::new().unwrap();
        let text = "Hello **bold** and `code`";
        let entities = interpreter
            .parse_segment(text, crate::interpreter::ParseMode::Message, 20)
            .unwrap();
        let msg = sample_message(text, entities);

        let payload = render_initial(&interpreter, &msg, &[], Some("12345"), None);
        let TelegramPayload::Text(plain) = payload else {
            panic!("expected plain MessageEntity payload for short text");
        };
        assert!(plain.text.contains("Alice: Hello bold and code"));
        let entities = plain.entities.unwrap();
        assert!(
            entities
                .iter()
                .any(|e| e.type_field == MessageEntityType::CustomEmoji)
        );
        assert!(
            entities
                .iter()
                .any(|e| e.type_field == MessageEntityType::Bold)
        );
        assert!(
            entities
                .iter()
                .any(|e| e.type_field == MessageEntityType::Code)
        );
    }

    #[test]
    fn code_block_upgrades_to_send_rich_message() {
        let interpreter = Interpreter::new().unwrap();
        let text = "Look:\n```\nlet x = 1;\n```";
        let entities = interpreter
            .parse_segment(text, crate::interpreter::ParseMode::Message, 20)
            .unwrap();
        let msg = sample_message(text, entities);

        let payload = render_initial(&interpreter, &msg, &[], None, None);
        let TelegramPayload::Rich(rich) = payload else {
            panic!("expected Rich payload when CodeBlock is present");
        };
        let json = serde_json::to_value(&rich).unwrap();
        assert_eq!(json["skip_entity_detection"], true);
        let blocks = json["blocks"].as_array().unwrap();
        assert!(blocks.iter().any(|b| b["type"] == "pre"));
    }

    #[test]
    fn complex_roll_and_component_report_use_rich_blocks() {
        let interpreter = Interpreter::new().unwrap();
        let text = "Roll 8d6";
        let entities = interpreter
            .parse_segment(text, crate::interpreter::ParseMode::Roll, 20)
            .unwrap();
        let msg = sample_message(text, entities);
        let effects = vec![EntryComponentEffectInput {
            scope_id: None,
            entry_id: None,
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

        let payload = render_initial(&interpreter, &msg, &effects, None, None);
        let TelegramPayload::Rich(rich) = payload else {
            panic!("expected Rich payload for complex roll + effects");
        };
        let json = serde_json::to_value(&rich).unwrap();
        let blocks = json["blocks"].as_array().unwrap();
        assert!(blocks.iter().any(|b| b["type"] == "details"));
        assert!(
            blocks
                .iter()
                .any(|b| b["type"] == "footer" && b["text"] == "HP: 12 → 9")
        );
    }

    #[test]
    fn whisper_never_leaks_content_and_uses_italic() {
        let interpreter = Interpreter::new().unwrap();
        let mut msg = sample_message("secret plan", Vec::new());
        msg.whisper_to_users = Some(vec![Uuid::nil()]);

        let payload = render_initial(&interpreter, &msg, &[], Some("999"), None);
        let TelegramPayload::Text(plain) = payload else {
            panic!("expected plain whisper notice");
        };
        assert_eq!(plain.text, "Alice is whispering…");
        assert!(!plain.text.contains("secret"));
        let entities = plain.entities.unwrap();
        assert_eq!(entities.len(), 1);
        assert_eq!(entities[0].type_field, MessageEntityType::Italic);
    }

    #[test]
    fn utf16_slice_handles_cjk_and_surrogate_pair_emoji() {
        let text = "🐙你好ab";
        assert_eq!(utf16_slice(text, 0, 2), "🐙");
        assert_eq!(utf16_slice(text, 2, 2), "你好");
        assert_eq!(utf16_slice(text, 4, 2), "ab");
    }

    #[test]
    fn truncation_clamps_entities_without_invalid_utf16_offsets() {
        let interpreter = Interpreter::new().unwrap();
        let long_text = format!("{}🐙tail", "a".repeat(TELEGRAM_TEXT_LIMIT));
        let msg = sample_message(&long_text, Vec::new());
        let plain = render_plain(&interpreter, &msg, &[], Some("12345"), TELEGRAM_TEXT_LIMIT);
        assert!(utf16_len(&plain.text) <= TELEGRAM_TEXT_LIMIT);
        assert!(plain.text.ends_with(TRUNCATION_HINT));
        for entity in plain.entities.unwrap_or_default() {
            let end = usize::from(entity.offset) + usize::from(entity.length);
            assert!(end <= utf16_len(&plain.text));
        }
    }

    #[test]
    fn action_message_italic_never_overlaps_code_or_dice_entities() {
        let interpreter = Interpreter::new().unwrap();
        let text = "swings `sword` for {1d20+5}";
        let entities = interpreter
            .parse_segment(text, crate::interpreter::ParseMode::Message, 20)
            .unwrap();
        let mut msg = sample_message(text, entities);
        msg.is_action = true;

        let TelegramPayload::Text(plain) = render_initial(&interpreter, &msg, &[], None, None)
        else {
            panic!("expected plain MessageEntity payload for short action roll");
        };
        let entities = plain.entities.unwrap();
        let code_ranges: Vec<(u16, u16)> = entities
            .iter()
            .filter(|e| {
                matches!(
                    e.type_field,
                    MessageEntityType::Code | MessageEntityType::Pre
                )
            })
            .map(|e| (e.offset, e.offset + e.length))
            .collect();
        assert_eq!(code_ranges.len(), 2);

        for italic in entities
            .iter()
            .filter(|e| e.type_field == MessageEntityType::Italic)
        {
            let i_start = italic.offset;
            let i_end = italic.offset + italic.length;
            for &(c_start, c_end) in &code_ranges {
                assert!(
                    i_end <= c_start || i_start >= c_end,
                    "italic ({i_start}..{i_end}) overlaps code ({c_start}..{c_end})"
                );
            }
        }
    }

    #[test]
    fn code_block_trims_adjacent_newlines_and_first_block_omits_trailing_space() {
        let interpreter = Interpreter::new().unwrap();
        let text = "Look:\n```\nlet x = 1;\n```\nDone";
        let entities = interpreter
            .parse_segment(text, crate::interpreter::ParseMode::Message, 20)
            .unwrap();
        let msg = sample_message(text, entities);

        let TelegramPayload::Rich(rich) = render_initial(&interpreter, &msg, &[], None, None)
        else {
            panic!("expected Rich payload");
        };
        let blocks = serde_json::to_value(&rich).unwrap()["blocks"]
            .as_array()
            .unwrap()
            .clone();
        assert_eq!(blocks.len(), 3);
        let first_text = serde_json::to_string(&blocks[0]).unwrap();
        assert!(!first_text.contains("\\n"));
        assert_eq!(blocks[1]["type"], "pre");
        assert_eq!(blocks[2]["text"], "Done");

        let only_code_text = "```\nfn main() {}\n```";
        let only_code_entities = interpreter
            .parse_segment(only_code_text, crate::interpreter::ParseMode::Message, 20)
            .unwrap();
        let only_code_msg = sample_message(only_code_text, only_code_entities);
        let plain = render_plain(&interpreter, &only_code_msg, &[], None, TELEGRAM_TEXT_LIMIT);
        assert!(plain.text.starts_with("Alice:\nfn main() {}"));
    }

    #[test]
    fn render_dice_reply_uses_plain_for_simple_and_rich_for_complex_rolls() {
        let interpreter = Interpreter::new().unwrap();
        let simple_entities = interpreter
            .parse_segment("1d20+5", crate::interpreter::ParseMode::Roll, 20)
            .unwrap();
        let simple_msg = sample_message("1d20+5", simple_entities);
        let simple_reply = render_dice_reply(&interpreter, &simple_msg).unwrap();
        assert!(matches!(simple_reply, TelegramPayload::Text(_)));

        let complex_entities = interpreter
            .parse_segment("8d6", crate::interpreter::ParseMode::Roll, 20)
            .unwrap();
        let complex_msg = sample_message("8d6", complex_entities);
        let complex_reply = render_dice_reply(&interpreter, &complex_msg).unwrap();
        let TelegramPayload::Rich(rich) = complex_reply else {
            panic!("expected Rich payload with Details for 8d6 reply");
        };
        let blocks = serde_json::to_value(&rich).unwrap()["blocks"]
            .as_array()
            .unwrap()
            .clone();
        assert!(blocks.iter().any(|b| b["type"] == "details"));

        let plain_fallback = render_dice_reply_as_plain(&interpreter, &complex_msg).unwrap();
        assert!(plain_fallback.text.contains('['));
    }

    #[test]
    fn strike_and_spoiler_entities_map_to_telegram_formatting() {
        let interpreter = Interpreter::new().unwrap();
        let text = "~~old~~ and ||secret||";
        let entities = interpreter
            .parse_segment(text, crate::interpreter::ParseMode::Message, 20)
            .unwrap();
        let msg = sample_message(text, entities);

        let TelegramPayload::Text(plain) = render_initial(&interpreter, &msg, &[], None, None)
        else {
            panic!("expected plain MessageEntity payload");
        };
        assert_eq!(plain.text, "Alice: old and secret");
        let entities = plain.entities.unwrap();
        assert!(
            entities
                .iter()
                .any(|e| e.type_field == MessageEntityType::Strikethrough)
        );
        assert!(
            entities
                .iter()
                .any(|e| e.type_field == MessageEntityType::Spoiler)
        );
    }

    #[test]
    fn indented_messages_prepend_guides_in_plain_rich_and_whisper_payloads() {
        let interpreter = Interpreter::new().unwrap();

        let mut plain_msg = sample_message("hello", vec![Entity::Text(Span { start: 0, len: 5 })]);
        plain_msg.indent = 1;
        let TelegramPayload::Text(plain_l1) =
            render_initial(&interpreter, &plain_msg, &[], Some("999"), None)
        else {
            panic!("expected plain MessageEntity payload");
        };
        assert_eq!(
            plain_l1.text,
            format!("↳ {AVATAR_FALLBACK_EMOJI} Alice: hello")
        );
        let entities = plain_l1.entities.unwrap();
        let emoji = entities
            .iter()
            .find(|e| e.type_field == MessageEntityType::CustomEmoji)
            .unwrap();
        assert_eq!(emoji.offset, utf16_len("↳ ") as u16);

        plain_msg.indent = 7;
        let TelegramPayload::Text(plain_clamped) =
            render_initial(&interpreter, &plain_msg, &[], None, None)
        else {
            panic!("expected plain MessageEntity payload");
        };
        assert_eq!(plain_clamped.text, "│ │ │ ↳ Alice: hello");

        let code_text = "note\n```\nlet x = 1;\n```";
        let code_entities = interpreter
            .parse_segment(code_text, crate::interpreter::ParseMode::Message, 20)
            .unwrap();
        let mut rich_msg = sample_message(code_text, code_entities);
        rich_msg.indent = 2;
        let TelegramPayload::Rich(rich) = render_initial(&interpreter, &rich_msg, &[], None, None)
        else {
            panic!("expected Rich payload for code block message");
        };
        let rich_json = serde_json::to_value(&rich).unwrap();
        assert_eq!(rich_json["blocks"][0]["text"][0], "│ ↳ ");

        let mut whisper_msg =
            sample_message("secret", vec![Entity::Text(Span { start: 0, len: 6 })]);
        whisper_msg.whisper_to_users = Some(vec![Uuid::nil()]);
        whisper_msg.indent = 2;
        let whisper_plain =
            render_plain(&interpreter, &whisper_msg, &[], None, TELEGRAM_TEXT_LIMIT);
        assert_eq!(whisper_plain.text, "│ ↳ Alice is whispering…");
        let whisper_entities = whisper_plain.entities.unwrap();
        assert_eq!(whisper_entities.len(), 1);
        assert_eq!(whisper_entities[0].type_field, MessageEntityType::Italic);
        assert_eq!(whisper_entities[0].offset, utf16_len("│ ↳ ") as u16);

        let whisper_rich = render_rich(&interpreter, &whisper_msg, &[], None, None);
        let whisper_rich_json = serde_json::to_value(&whisper_rich).unwrap();
        assert_eq!(whisper_rich_json["blocks"][0]["text"][0], "│ ↳ ");
    }
}
