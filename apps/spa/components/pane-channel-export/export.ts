import {
  type Channel,
  type ChannelMemberWithUser,
  type Character,
  type Export,
  type Message,
  type EntryEffectHistory,
} from '@boluo/api';
import { indexCharactersById, resolveMemberCharacter } from '../../characters/memberCharacter';
import { type ExportEntity, nodeToText, type ScriptNode } from '@boluo/interpreter';
import { scriptProblemText, type ScriptOutcome, scriptRollToText } from '@boluo/interpreter/script';
import { type EvaluatedEntity, evaluateEntities, rolledScripts } from '../../script-rolls/evaluate';
import { runKey, scriptOutcome } from '../../script-rolls/script-runs';
import { resolveEntities } from '../../script-rolls/state-changes';
import { computeColors, parseGameColor } from '@boluo/color';
import { getMediaUrl } from '@boluo/utils/media';
import { type IntlShape } from 'react-intl';
import { get, post } from '@boluo/api-browser';
import { exportComponentReportText } from './component-report';
import { fileNameDateTimeFormat, generateDetailDate } from '../../date';
import { clampMessageIndent } from '@boluo/ui/chat/MessageIndentGuides';
import { splitByLine } from '@boluo/utils/string';

export interface ExportOptions {
  format: 'txt' | 'csv' | 'json' | 'bbcode';
  range: '30d' | '7d' | '1d' | 'all';
  includeOutGame: boolean;
  includeArchived: boolean;
  simple: boolean;
  splitByLineBreak: boolean;
  colorOutGame: boolean;
}

export interface ExportResult {
  filename: string;
  blob: Blob;
  /** Why some rolls have no result, each reason once. */
  scriptFailures: string[];
}

export interface ExportContext {
  intl: IntlShape;
  options: ExportOptions;
}

export interface ExportMember {
  userId: string;
  nickname: string;
  characterName: string;
  isMaster: boolean;
  color: string;
}

export const makeDefaultMember = (intl: IntlShape): ExportMember => ({
  userId: '00000000-0000-0000-0000-000000000000',
  nickname: `[${intl.formatMessage({ defaultMessage: 'Left Member' })}]`,
  characterName: `[${intl.formatMessage({ defaultMessage: 'Anonymous' })}]`,
  isMaster: false,
  color: '#333333',
});

export interface ExportMessage {
  id: string;
  sender: ExportMember;
  name: string;
  color: string;
  mediaUrl: string | null;
  inGame: boolean;
  isAction: boolean;
  isMaster: boolean;
  folded: boolean;
  created: string;
  modified: string;
  text: string;
  entities: ExportEntity[];
  entryEffects: EntryEffectHistory[];
  whisperTo: null | ExportMember[];
  whisperExcludesMaster: boolean;
  indent: number;
}

export const formatDateString = (dateString: string): string => {
  const date = new Date(dateString);
  return generateDetailDate(date);
};

export type ReadOutcome = (node: ScriptNode) => ScriptOutcome;

const entityToExportEntity =
  (intl: IntlShape, readOutcome: ReadOutcome, text: string, effects: EntryEffectHistory[]) =>
  (entity: EvaluatedEntity, index: number): ExportEntity => {
    if (entity.type === 'ComponentReport') {
      const report = exportComponentReportText(intl, entity, effects);
      // Keep the report off the line that shows the rolls.
      return { ...entity, text: index > 0 ? `\n${report}` : report };
    } else if (entity.type === 'EvaluatedExpr') {
      const { node, start, len } = entity;
      return {
        type: 'Expr',
        start,
        len,
        node,
        exprText: nodeToText(intl, node, (script) =>
          scriptRollToText(intl, script, readOutcome(script)),
        ),
        text: text.substring(start, start + len).trimEnd(),
      };
    } else if (entity.type === 'Link') {
      const { start, len } = entity.child;
      return {
        type: 'Link',
        text: text.substring(start, start + len),
        href:
          typeof entity.href === 'string'
            ? entity.href
            : text.substr(entity.href.start, entity.href.len),
        start: entity.start,
        len: entity.len,
      };
    } else if (
      entity.type === 'Emphasis' ||
      entity.type === 'Strong' ||
      entity.type === 'Code' ||
      entity.type === 'CodeBlock' ||
      entity.type === 'StrongEmphasis' ||
      entity.type === 'Strike' ||
      entity.type === 'Spoiler'
    ) {
      return {
        ...entity,
        text: text.substring(entity.child.start, entity.child.start + entity.child.len),
      };
    } else {
      return { ...entity, text: text.substring(entity.start, entity.start + entity.len) };
    }
  };

export const exportMessage = (
  intl: IntlShape,
  publicMediaUrl: string,
  members: ChannelMemberWithUser[],
  characterById?: ReadonlyMap<string, Character>,
  readOutcome: ReadOutcome = () => ({ type: 'Unavailable', reason: 'Script' }),
) => {
  const memberMap: Record<string, ExportMember | undefined> = {};
  for (const member of members) {
    const userId = member.user.id;
    const { isMaster } = member.member;
    const characterName = resolveMemberCharacter(member.member, characterById).name;
    memberMap[userId] = {
      userId,
      nickname: member.user.nickname,
      characterName,
      isMaster,
      color: computeColors(member.user.id, parseGameColor(member.user.defaultColor))['light'],
    };
  }
  return (message: Message, effects: EntryEffectHistory[] = []): ExportMessage => {
    const {
      id,
      senderId,
      name,
      mediaId,
      inGame,
      isAction,
      isMaster,
      folded,
      created,
      modified,
      text,
      entities,
      seed,
    } = message;
    const exportEntities = resolveEntities(entities, seed, readOutcome, effects.length > 0).map(
      entityToExportEntity(intl, readOutcome, text, effects),
    );
    let whisperTo: ExportMessage['whisperTo'] = null;
    if (message.whisperToUsers) {
      whisperTo = message.whisperToUsers
        .map((id) => memberMap[id])
        .filter((member) => member !== undefined);
    }
    const sender = memberMap[senderId] || makeDefaultMember(intl);
    const color = message.color
      ? computeColors(message.characterId ?? senderId, parseGameColor(message.color)).light
      : sender.color;
    let media: string | null = null;
    if (mediaId) {
      media = getMediaUrl(publicMediaUrl, mediaId);
    }
    return {
      id,
      sender,
      name,
      color,
      mediaUrl: media,
      inGame: inGame ?? false,
      isAction: isAction ?? false,
      isMaster: isMaster ?? false,
      folded: folded ?? false,
      created,
      modified,
      text,
      entities: exportEntities,
      entryEffects: effects,
      whisperTo,
      whisperExcludesMaster: message.whisperExcludesMaster ?? false,
      indent: clampMessageIndent(message.indent),
    };
  };
};

export function jsonBlob(messages: ExportMessage[]): Blob {
  return new Blob([JSON.stringify(messages)], { type: 'text/json' });
}

function whisperToText(
  intl: IntlShape,
  { whisperTo, whisperExcludesMaster, inGame }: ExportMessage,
): string {
  if (whisperTo == null) return 'N/A';
  const names = whisperTo.map((member) => (inGame && member.characterName) || member.nickname);
  if (whisperExcludesMaster) {
    const targets = names.join(', ') || intl.formatMessage({ defaultMessage: 'Left Member' });
    return intl.formatMessage({ defaultMessage: '{targets} (Master excluded)' }, { targets });
  }
  return names.join(', ') || intl.formatMessage({ defaultMessage: 'Master' });
}

function entityBbCode(entity: ExportEntity, color: string | null): string {
  switch (entity.type) {
    case 'Code':
      return `[tt]${entity.text}[/tt]`;
    case 'CodeBlock':
      if (color == null) {
        return `\n[code]${entity.text}[/code]\n`;
      }
      return `[/color]\n[code]${entity.text}[/code]\n[color=${color}]`;
    case 'Emphasis':
      return `[i]${entity.text}[/i]`;
    case 'Link':
      return `[url=${entity.href}]${entity.text}[/url]`;
    case 'Strong':
      return `[b]${entity.text}[/b]`;
    case 'StrongEmphasis':
      return `[b][i]${entity.text}[/i][/b]`;
    case 'Strike':
      return `[s]${entity.text}[/s]`;
    case 'Spoiler':
      return `[spoiler]${entity.text}[/spoiler]`;
    case 'ComponentReport':
    case 'Text':
      return entity.text;
    case 'Expr':
      return `[tt]{${entity.exprText}}[/tt]`;
    default:
      return `[???]`;
  }
}
function entityMarkdown(entity: ExportEntity): string {
  switch (entity.type) {
    case 'Code':
      return `\`${entity.text}\``;
    case 'CodeBlock':
      return `\n\`\`\`\n${entity.text}\n\`\`\`\n`;
    case 'Emphasis':
      return `*${entity.text}*`;
    case 'Link':
      return `[${entity.text}](${entity.href})`;
    case 'Strong':
      return `**${entity.text}**`;
    case 'StrongEmphasis':
      return `***${entity.text}***`;
    case 'Strike':
      return `~~${entity.text}~~`;
    case 'Spoiler':
      return `||${entity.text}||`;
    case 'ComponentReport':
    case 'Text':
      return entity.text;
    case 'Expr':
      return `{${entity.exprText}}`;
    default:
      return `[???]`;
  }
}

function booleanToText(intl: IntlShape, value: boolean): string {
  return value
    ? intl.formatMessage({ defaultMessage: 'Yes' })
    : intl.formatMessage({ defaultMessage: 'No' });
}

function prefixPhysicalLines(block: string, prefix: string): string {
  if (prefix === '' || block === '') return block;
  const endsWithNewline = block.endsWith('\n');
  const body = endsWithNewline ? block.slice(0, -1) : block;
  const prefixed = body
    .split('\n')
    .map((line) => prefix + line)
    .join('\n');
  return endsWithNewline ? prefixed + '\n' : prefixed;
}

export function csvBlob(intl: IntlShape, messages: ExportMessage[]): Blob {
  const headerRow = [
    intl.formatMessage({ defaultMessage: 'Time' }),
    intl.formatMessage({ defaultMessage: 'Name' }),
    intl.formatMessage({ defaultMessage: 'Nickname' }),
    intl.formatMessage({ defaultMessage: 'Is Master' }) + '?',
    intl.formatMessage({ defaultMessage: 'Is Action' }) + '?',
    intl.formatMessage({ defaultMessage: 'In Game' }) + '?',
    intl.formatMessage({ defaultMessage: 'Content' }),
    intl.formatMessage({ defaultMessage: 'Whisper' }),
    intl.formatMessage({ defaultMessage: 'Attachment' }),
    intl.formatMessage({ defaultMessage: 'Archived' }) + '?',
    intl.formatMessage({ defaultMessage: 'Indent' }),
  ].join(', ');
  let csv = headerRow + '\n';
  for (const message of messages) {
    const { created, name, sender, isMaster, isAction, inGame, entities, mediaUrl, folded } =
      message;
    const row: string[] = [
      formatDateString(created),
      name,
      sender.nickname,
      booleanToText(intl, isMaster),
      booleanToText(intl, isAction),
      booleanToText(intl, inGame),
      entities.map(entityMarkdown).join(''),
      whisperToText(intl, message),
      mediaUrl || '',
      booleanToText(intl, folded),
      String(message.indent),
    ].map((cell) => {
      return '"' + cell.replace(/"/g, '""') + '"';
    });
    csv += row.join(',') + '\n';
  }

  // https://stackoverflow.com/a/18925211/1137004
  return new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' });
}

function messageName(intl: IntlShape, message: ExportMessage, simple: boolean): string {
  if (message.inGame) {
    if (simple) {
      return message.name;
    }
    return `${message.name}|${message.sender.nickname}`;
  } else {
    if (simple) {
      return message.sender.nickname;
    }
    return message.sender.nickname + '|' + intl.formatMessage({ defaultMessage: 'OOC' });
  }
}

function messageMetaDataText(intl: IntlShape, message: ExportMessage): string {
  let span = '';
  if (message.folded) {
    span += '[' + intl.formatMessage({ defaultMessage: 'Archived' }) + ']';
  }
  if (message.whisperTo) {
    span +=
      '[' +
      intl.formatMessage(
        { defaultMessage: 'Whisper to {targets}' },
        { targets: whisperToText(intl, message) },
      ) +
      ']';
    if (message.entities.length === 0) {
      span += ' [' + intl.formatMessage({ defaultMessage: 'Whisper' }) + ']';
    }
  }
  return span;
}

export function bbCodeTextBlob(context: ExportContext, messages: ExportMessage[]): Blob {
  const {
    intl,
    options: { simple, splitByLineBreak, colorOutGame },
  } = context;
  let text = '';
  for (const message of messages) {
    const name = messageName(intl, message, simple);
    const { isAction } = message;
    let header = '';
    if (!simple || !isAction) {
      header = '[color=silver]';
      if (!simple) {
        header += formatDateString(message.created) + ' ';
      }
      if (!isAction) {
        header += `<${name}>`;
      }
      header += '[/color] ';
      if (!simple) {
        header += ' ' + messageMetaDataText(intl, message);
      }
    }
    const lines: string[] = [];
    const contentColor = message.inGame || colorOutGame ? message.color : null;
    let currentLine: string = '';
    for (const entity of message.entities) {
      const fragment = entityBbCode(entity, contentColor);
      if (!splitByLineBreak) {
        currentLine += fragment;
      } else if (entity.type === 'Text' || entity.type === 'ComponentReport') {
        const fragments = splitByLine(fragment);
        if (fragments.length === 0) {
          continue;
        } else if (fragments.length === 1) {
          currentLine += fragment;
        } else if (fragments.length === 2) {
          lines.push(currentLine + fragments[0]);
          currentLine = fragments[1]!;
        } else if (fragments.length > 2) {
          lines.push(currentLine + fragments[0]);
          for (let i = 1; i < fragments.length - 1; i++) {
            lines.push(fragments[i]!);
          }
          currentLine = fragments[fragments.length - 1]!;
        }
      } else {
        currentLine += fragment;
      }
    }
    lines.push(currentLine);
    let entry =
      lines
        .map((line) => {
          const actionHead = message.isAction ? `* ${name} ` : '';
          const content = actionHead + line;
          if (contentColor == null) {
            return header + content;
          }
          return `${header}[color=${contentColor}]${content}[/color]`;
        })
        .join('\n') + '\n';

    if (message.mediaUrl && !simple) {
      entry += `[img]${message.mediaUrl}[/img]\n`;
    }
    text += prefixPhysicalLines(entry, '\u3000\u3000'.repeat(message.indent));
  }
  return new Blob([text], { type: 'text/plain;charset=utf-8;' });
}

export function txtBlob(
  { intl, options: { simple } }: ExportContext,
  messages: ExportMessage[],
): Blob {
  let text = '';
  for (const message of messages) {
    const name = messageName(intl, message, simple);
    const { isAction } = message;
    let line = '';
    if (!simple || !isAction) {
      if (!simple) {
        const dateTime = formatDateString(message.created);
        line += `[${dateTime}] `;
      }
      if (!isAction) {
        line += `<${name}>`;
      }
      if (!simple) {
        line += ' ' + messageMetaDataText(intl, message);
      }
      line += ' ';
    }
    if (message.isAction) {
      line += `* ${name} `;
    }
    for (const entity of message.entities) {
      line += entityMarkdown(entity);
    }
    if (message.mediaUrl && !simple) {
      line += ` $ [📎](${message.mediaUrl})`;
    }
    text += prefixPhysicalLines(line + '\n', '  '.repeat(message.indent));
  }
  return new Blob([text], { type: 'text/plain;charset=utf-8;' });
}

const runScripts = async (
  intl: IntlShape,
  spaceId: string,
  messages: readonly Message[],
): Promise<{ readOutcome: ReadOutcome; failures: string[] }> => {
  const outcomes = new Map<string, ScriptOutcome>();
  const failures = new Set<string>();
  const nodes = messages.flatMap(({ entities, seed }) => rolledScripts(entities, seed));
  await Promise.all(
    nodes.map(async (node) => {
      const outcome = await scriptOutcome(spaceId, node);
      outcomes.set(runKey(node), outcome);
      const problem = scriptProblemText(intl, outcome);
      if (problem !== null) failures.add(`${node.name}: ${problem}`);
    }),
  );
  return {
    readOutcome: (node) =>
      outcomes.get(runKey(node)) ?? { type: 'Unavailable', reason: 'Unfinished' },
    failures: [...failures],
  };
};

export const exportChannel = async (
  intl: IntlShape,
  publicMediaUrl: string,
  channel: Channel,
  options: ExportOptions,
): Promise<ExportResult> => {
  const { includeArchived, includeOutGame } = options;
  const [membersResult, charactersResult] = await Promise.all([
    get('/channels/all_members', {
      id: channel.id,
      spaceId: channel.spaceId,
    }),
    get('/characters/by_space', {
      spaceId: channel.spaceId,
      includeArchived: true,
    }),
  ]);
  const members = membersResult.unwrap();
  let characterById: ReadonlyMap<string, Character> | undefined;
  if (charactersResult.isOk) {
    characterById = indexCharactersById(charactersResult.some);
  } else {
    console.warn(
      'Failed to load space characters for export; falling back to snapshot names',
      charactersResult.err,
    );
  }
  const exportQuery: Export = {
    channelId: channel.id,
    spaceId: channel.spaceId,
    after: null,
  };
  const now = new Date();
  if (options.range !== 'all') {
    const after = new Date();
    after.setHours(0, 0, 0, 0);
    const days = { '30d': 30, '7d': 7, '1d': 1 }[options.range];
    after.setDate(after.getDate() - days);
    exportQuery.after = after.toISOString();
  }
  const exportResult = await get('/channels/export', exportQuery);
  const sourceMessages = exportResult.unwrap().filter((message) => {
    if (!includeArchived && message.folded) {
      return false;
    } else if (!includeOutGame && !message.inGame) {
      return false;
    }
    return true;
  });
  const runningScripts = runScripts(intl, channel.spaceId, sourceMessages);
  const effectsByMessage = new Map<string, EntryEffectHistory[]>();
  const messageIds = sourceMessages
    .filter((message) => message.hasEntryEffects)
    .map(({ id }) => id);
  for (let offset = 0; offset < messageIds.length; offset += 256) {
    const result = await post('/entries/effects_by_messages', null, {
      spaceId: channel.spaceId,
      messageIds: messageIds.slice(offset, offset + 256),
    });
    for (const message of result.unwrap()) {
      effectsByMessage.set(message.messageId, message.effects);
    }
  }
  const { readOutcome, failures } = await runningScripts;
  const convertMessage = exportMessage(intl, publicMediaUrl, members, characterById, readOutcome);
  const messages = sourceMessages.map((message) =>
    convertMessage(message, effectsByMessage.get(message.id) ?? []),
  );
  const context: ExportContext = { intl, options };
  let blob: Blob;
  let ext: string;
  switch (options.format) {
    case 'csv':
      blob = csvBlob(intl, messages);
      ext = 'csv';
      break;
    case 'json':
      blob = jsonBlob(messages);
      ext = 'json';
      break;
    case 'bbcode':
      blob = bbCodeTextBlob(context, messages);
      ext = 'txt';
      break;
    case 'txt':
    default:
      blob = txtBlob(context, messages);
      ext = 'txt';
  }
  return {
    filename: `[${fileNameDateTimeFormat(now)}]${channel.name}.${ext}`,
    blob,
    scriptFailures: failures,
  };
};
