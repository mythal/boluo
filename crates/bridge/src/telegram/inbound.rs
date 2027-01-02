use frankenstein::types::{MessageEntity, MessageEntityType};
use shared_types::entities::{ChildText, Entity, Href, LinkEntity, Span, SpanWithChild};
use shared_types::messages::Entities;
use tracing::warn;

use super::richtext::{utf16_len, utf16_slice};
use crate::boluo::text_entities;
use crate::interpreter::{Interpreter, ParseMode};

#[derive(Debug, Clone)]
pub struct ParsedBoluoMessage {
    pub name: String,
    pub text: String,
    pub entities: Entities,
    pub in_game: bool,
    pub in_game_explicit: Option<bool>,
    pub is_action: bool,
}

impl ParsedBoluoMessage {
    pub fn has_expr(&self) -> bool {
        self.entities
            .0
            .iter()
            .any(|entity| matches!(entity, Entity::Expr(_)))
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum TgStyle {
    Plain,
    CodeBlock,
    Code,
    Link(Option<String>),
    Spoiler,
    Strike,
    StrongEmphasis,
    Strong,
    Emphasis,
}

struct ShiftedTgEntity {
    start: usize,
    end: usize,
    kind: MessageEntityType,
    url: Option<String>,
}

pub fn parse_telegram_message(
    interpreter: &Interpreter,
    raw_text: &str,
    tg_entities: &[MessageEntity],
    default_name: &str,
    default_dice_face: u32,
) -> ParsedBoluoMessage {
    let mods = match interpreter.parse_modifiers(raw_text, default_dice_face) {
        Ok(mods) => mods,
        Err(error) => {
            warn!(error = %error, "failed to parse Boluo modifiers from Telegram message");
            return ParsedBoluoMessage {
                name: default_name.to_owned(),
                text: raw_text.to_owned(),
                entities: text_entities(raw_text),
                in_game: false,
                in_game_explicit: None,
                is_action: false,
            };
        }
    };

    let (body, prefix_len, initial_mode, is_action, in_game_explicit, name) =
        if mods.is_whisper || mods.rest.trim().is_empty() {
            // Public Telegram groups cannot whisper privately, and Boluo rejects empty text.
            (
                raw_text.to_owned(),
                0usize,
                ParseMode::Message,
                false,
                None,
                default_name.to_owned(),
            )
        } else {
            let name = if mods.character_name.is_empty() {
                default_name.to_owned()
            } else {
                mods.character_name
            };
            (
                mods.rest,
                mods.prefix_len,
                mods.mode,
                mods.is_action,
                mods.in_game,
                name,
            )
        };

    let body_utf16_len = utf16_len(&body);
    let shifted = collect_shifted_tg_entities(tg_entities, prefix_len, body_utf16_len);

    let raw_entities = if shifted.is_empty() {
        parse_gap(interpreter, &body, 0, initial_mode, default_dice_face)
    } else {
        merge_tg_entities_with_interpreter(
            interpreter,
            &body,
            body_utf16_len,
            &shifted,
            initial_mode,
            default_dice_face,
        )
    };

    let merged = merge_adjacent_text_entities(raw_entities);
    let entities = if merged.is_empty() {
        text_entities(&body)
    } else {
        Entities(merged)
    };

    ParsedBoluoMessage {
        name,
        text: body,
        entities,
        in_game: in_game_explicit.unwrap_or(false),
        in_game_explicit,
        is_action,
    }
}

fn collect_shifted_tg_entities(
    tg_entities: &[MessageEntity],
    prefix_len: usize,
    body_utf16_len: usize,
) -> Vec<ShiftedTgEntity> {
    let mut out = Vec::new();
    for entity in tg_entities {
        if !matches!(
            entity.type_field,
            MessageEntityType::Bold
                | MessageEntityType::Italic
                | MessageEntityType::Strikethrough
                | MessageEntityType::Spoiler
                | MessageEntityType::Code
                | MessageEntityType::Pre
                | MessageEntityType::TextLink
                | MessageEntityType::Url
        ) {
            continue;
        }
        let start = usize::from(entity.offset);
        let end = start.saturating_add(usize::from(entity.length));
        if end <= prefix_len {
            continue;
        }
        let shifted_start = start.saturating_sub(prefix_len).min(body_utf16_len);
        let shifted_end = end.saturating_sub(prefix_len).min(body_utf16_len);
        if shifted_start < shifted_end {
            out.push(ShiftedTgEntity {
                start: shifted_start,
                end: shifted_end,
                kind: entity.type_field,
                url: entity.url.clone(),
            });
        }
    }
    out
}

fn merge_tg_entities_with_interpreter(
    interpreter: &Interpreter,
    body: &str,
    body_utf16_len: usize,
    shifted: &[ShiftedTgEntity],
    initial_mode: ParseMode,
    default_dice_face: u32,
) -> Vec<Entity> {
    let mut points = Vec::with_capacity(shifted.len() * 2 + 2);
    points.push(0);
    points.push(body_utf16_len);
    for entity in shifted {
        points.push(entity.start);
        points.push(entity.end);
    }
    points.sort_unstable();
    points.dedup();

    let mut runs: Vec<(usize, usize, TgStyle)> = Vec::new();
    for window in points.windows(2) {
        let a = window[0];
        let b = window[1];
        if a >= b {
            continue;
        }
        let style = resolve_style(shifted, a, b);
        if let Some(last) = runs.last_mut()
            && last.1 == a
            && last.2 == style
        {
            last.1 = b;
        } else {
            runs.push((a, b, style));
        }
    }

    let mut out = Vec::new();
    let mut mode = initial_mode;

    for (start, end, style) in runs {
        let span = Span {
            start: start as i32,
            len: (end - start) as i32,
        };
        let child = ChildText::Text(span);
        match style {
            TgStyle::Plain => {
                let slice = utf16_slice(body, span.start, span.len);
                let parsed = parse_gap(interpreter, slice, start, mode, default_dice_face);
                if matches!(mode, ParseMode::Check | ParseMode::Pool)
                    && parsed.iter().any(|e| matches!(e, Entity::Expr(_)))
                {
                    mode = ParseMode::Message;
                }
                out.extend(parsed);
            }
            TgStyle::CodeBlock => {
                out.push(Entity::CodeBlock(SpanWithChild { span, child }));
            }
            TgStyle::Code => {
                out.push(Entity::Code(SpanWithChild { span, child }));
            }
            TgStyle::Link(explicit_url) => {
                let href = match explicit_url {
                    Some(url) => Href::Link(url),
                    None => {
                        let raw_url = utf16_slice(body, span.start, span.len);
                        if raw_url.starts_with("http://") || raw_url.starts_with("https://") {
                            Href::Position(span)
                        } else {
                            Href::Link(format!("https://{raw_url}"))
                        }
                    }
                };
                out.push(Entity::Link(LinkEntity {
                    span,
                    href,
                    child,
                    title: None,
                }));
            }
            TgStyle::Spoiler => {
                out.push(Entity::Spoiler(SpanWithChild { span, child }));
            }
            TgStyle::Strike => {
                out.push(Entity::Strike(SpanWithChild { span, child }));
            }
            TgStyle::StrongEmphasis => {
                out.push(Entity::StrongEmphasis(SpanWithChild { span, child }));
            }
            TgStyle::Strong => {
                out.push(Entity::Strong(SpanWithChild { span, child }));
            }
            TgStyle::Emphasis => {
                out.push(Entity::Emphasis(SpanWithChild { span, child }));
            }
        }
    }

    out
}

fn resolve_style(shifted: &[ShiftedTgEntity], a: usize, b: usize) -> TgStyle {
    let mut has_pre = false;
    let mut has_code = false;
    let mut link_url: Option<Option<String>> = None;
    let mut has_spoiler = false;
    let mut has_strike = false;
    let mut has_bold = false;
    let mut has_italic = false;

    for entity in shifted {
        if entity.start <= a && entity.end >= b {
            match entity.kind {
                MessageEntityType::Pre => has_pre = true,
                MessageEntityType::Code => has_code = true,
                MessageEntityType::TextLink => link_url = Some(entity.url.clone()),
                MessageEntityType::Url if link_url.is_none() => link_url = Some(None),
                MessageEntityType::Spoiler => has_spoiler = true,
                MessageEntityType::Strikethrough => has_strike = true,
                MessageEntityType::Bold => has_bold = true,
                MessageEntityType::Italic => has_italic = true,
                _ => {}
            }
        }
    }

    if has_pre {
        TgStyle::CodeBlock
    } else if has_code {
        TgStyle::Code
    } else if let Some(url) = link_url {
        TgStyle::Link(url)
    } else if has_spoiler {
        TgStyle::Spoiler
    } else if has_strike {
        TgStyle::Strike
    } else if has_bold && has_italic {
        TgStyle::StrongEmphasis
    } else if has_bold {
        TgStyle::Strong
    } else if has_italic {
        TgStyle::Emphasis
    } else {
        TgStyle::Plain
    }
}

fn parse_gap(
    interpreter: &Interpreter,
    gap: &str,
    utf16_offset: usize,
    mode: ParseMode,
    default_dice_face: u32,
) -> Vec<Entity> {
    if gap.is_empty() {
        return Vec::new();
    }
    let entities = match interpreter.parse_segment(gap, mode, default_dice_face) {
        Ok(entities) => entities,
        Err(error) => {
            warn!(error = %error, "failed to parse Telegram message segment");
            vec![Entity::Text(Span {
                start: 0,
                len: utf16_len(gap) as i32,
            })]
        }
    };
    let delta = utf16_offset as i32;
    entities
        .into_iter()
        .map(|entity| shift_entity(entity, delta))
        .collect()
}

fn shift_entity(entity: Entity, delta: i32) -> Entity {
    if delta == 0 {
        return entity;
    }
    match entity {
        Entity::Text(span) => Entity::Text(shift_span(span, delta)),
        Entity::Code(node) => Entity::Code(shift_span_with_child(node, delta)),
        Entity::CodeBlock(node) => Entity::CodeBlock(shift_span_with_child(node, delta)),
        Entity::Strong(node) => Entity::Strong(shift_span_with_child(node, delta)),
        Entity::Emphasis(node) => Entity::Emphasis(shift_span_with_child(node, delta)),
        Entity::StrongEmphasis(node) => Entity::StrongEmphasis(shift_span_with_child(node, delta)),
        Entity::Strike(node) => Entity::Strike(shift_span_with_child(node, delta)),
        Entity::Spoiler(node) => Entity::Spoiler(shift_span_with_child(node, delta)),
        Entity::Link(link) => Entity::Link(LinkEntity {
            span: shift_span(link.span, delta),
            href: match link.href {
                Href::Link(url) => Href::Link(url),
                Href::Position(span) => Href::Position(shift_span(span, delta)),
            },
            child: shift_child(link.child, delta),
            title: link.title,
        }),
        Entity::Expr(mut expr) => {
            expr.span = shift_span(expr.span, delta);
            Entity::Expr(expr)
        }
        Entity::ComponentReport(mut report) => {
            report.span = shift_span(report.span, delta);
            Entity::ComponentReport(report)
        }
    }
}

fn shift_span(span: Span, delta: i32) -> Span {
    Span {
        start: span.start + delta,
        len: span.len,
    }
}

fn shift_child(child: ChildText, delta: i32) -> ChildText {
    match child {
        ChildText::Text(span) => ChildText::Text(shift_span(span, delta)),
    }
}

fn shift_span_with_child(node: SpanWithChild, delta: i32) -> SpanWithChild {
    SpanWithChild {
        span: shift_span(node.span, delta),
        child: shift_child(node.child, delta),
    }
}

fn merge_adjacent_text_entities(entities: Vec<Entity>) -> Vec<Entity> {
    let mut out: Vec<Entity> = Vec::with_capacity(entities.len());
    for entity in entities {
        match (out.last_mut(), entity) {
            (Some(Entity::Text(prev)), Entity::Text(next))
                if prev.start + prev.len == next.start =>
            {
                prev.len += next.len;
            }
            (_, other) => out.push(other),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tg_entity_for(text: &str, needle: &str, kind: MessageEntityType) -> MessageEntity {
        let byte_offset = text.find(needle).expect("needle not found in test text");
        let offset = text[..byte_offset].encode_utf16().count() as u16;
        let length = needle.encode_utf16().count() as u16;
        MessageEntity::builder()
            .type_field(kind)
            .offset(offset)
            .length(length)
            .build()
    }

    #[test]
    fn merges_telegram_formatting_including_strike_spoiler_and_drops_underline_to_plain() {
        let interpreter = Interpreter::new().unwrap();
        let text = "hello world secret old plain";
        let tg_entities = vec![
            tg_entity_for(text, "hello world", MessageEntityType::Bold),
            tg_entity_for(text, "world", MessageEntityType::Italic),
            tg_entity_for(text, "secret", MessageEntityType::Spoiler),
            tg_entity_for(text, "old", MessageEntityType::Strikethrough),
            tg_entity_for(text, "plain", MessageEntityType::Underline),
        ];

        let parsed = parse_telegram_message(&interpreter, text, &tg_entities, "Alice", 20);
        assert_eq!(parsed.text, text);
        assert!(
            matches!(parsed.entities.0[0], Entity::Strong(ref s) if s.span.start == 0 && s.span.len == 6)
        );
        assert!(
            matches!(parsed.entities.0[1], Entity::StrongEmphasis(ref s) if s.span.start == 6 && s.span.len == 5)
        );
        assert!(
            parsed
                .entities
                .0
                .iter()
                .any(|e| matches!(e, Entity::Spoiler(s) if s.span.start == 12 && s.span.len == 6))
        );
        assert!(
            parsed
                .entities
                .0
                .iter()
                .any(|e| matches!(e, Entity::Strike(s) if s.span.start == 19 && s.span.len == 3))
        );
        assert!(
            matches!(parsed.entities.0.last(), Some(Entity::Text(span)) if span.start == 22 && span.len == 6)
        );
    }

    #[test]
    fn combines_roll_modifier_with_telegram_formatted_reason() {
        let interpreter = Interpreter::new().unwrap();
        let text = ".r 1d20+5 Sneak Attack";
        let tg_entities = vec![tg_entity_for(text, "Sneak Attack", MessageEntityType::Bold)];

        let parsed = parse_telegram_message(&interpreter, text, &tg_entities, "Alice", 20);
        assert_eq!(parsed.text, "1d20+5 Sneak Attack");
        assert!(parsed.has_expr());
        assert!(matches!(parsed.entities.0[0], Entity::Expr(_)));
        assert!(
            parsed
                .entities
                .0
                .iter()
                .any(|e| matches!(e, Entity::Strong(_)))
        );
    }

    #[test]
    fn parses_me_and_as_modifiers() {
        let interpreter = Interpreter::new().unwrap();
        let parsed = parse_telegram_message(
            &interpreter,
            ".as Bob; .me opens the door",
            &[],
            "Alice",
            20,
        );
        assert_eq!(parsed.name, "Bob");
        assert!(parsed.in_game);
        assert!(parsed.is_action);
        assert_eq!(parsed.text, "opens the door");
    }

    #[test]
    fn parses_inline_braces_and_text_link_with_emoji_offsets() {
        let interpreter = Interpreter::new().unwrap();
        let text = "🐙 roll {2d6} see docs";
        let docs_offset = "🐙 roll {2d6} see ".encode_utf16().count() as u16;
        let tg_entities = vec![
            MessageEntity::builder()
                .type_field(MessageEntityType::TextLink)
                .offset(docs_offset)
                .length(4u16)
                .url("https://boluo.chat")
                .build(),
        ];

        let parsed = parse_telegram_message(&interpreter, text, &tg_entities, "Alice", 20);
        assert!(parsed.has_expr());
        assert!(parsed.entities.0.iter().any(|e| matches!(
            e,
            Entity::Link(link) if matches!(&link.href, Href::Link(url) if url == "https://boluo.chat")
        )));
    }

    #[test]
    fn whisper_modifier_is_not_stripped_into_public_roll() {
        let interpreter = Interpreter::new().unwrap();
        let parsed = parse_telegram_message(&interpreter, ".rh 1d20+5", &[], "Alice", 20);
        assert_eq!(parsed.text, ".rh 1d20+5");
        assert!(!parsed.has_expr());
        assert!(!parsed.is_action);
    }

    #[test]
    fn bare_telegram_url_gets_https_scheme_while_full_url_uses_position() {
        let interpreter = Interpreter::new().unwrap();
        let text = "visit example.com and https://boluo.chat";
        let tg_entities = vec![
            tg_entity_for(text, "example.com", MessageEntityType::Url),
            tg_entity_for(text, "https://boluo.chat", MessageEntityType::Url),
        ];
        let parsed = parse_telegram_message(&interpreter, text, &tg_entities, "Alice", 20);
        let links: Vec<&Href> = parsed
            .entities
            .0
            .iter()
            .filter_map(|e| match e {
                Entity::Link(link) => Some(&link.href),
                _ => None,
            })
            .collect();
        assert_eq!(links.len(), 2);
        assert!(matches!(links[0], Href::Link(url) if url == "https://example.com"));
        assert!(matches!(links[1], Href::Position(span) if span.start == 22 && span.len == 18));
    }
}
