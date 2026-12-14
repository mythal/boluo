import type { JsonValue } from '@boluo/api';
import { DEFAULT_PING_EMOJI, PING_EMOJIS, type PingEmoji } from '@boluo/ui/chat/PingIcon';

export { DEFAULT_PING_EMOJI, PING_EMOJIS, type PingEmoji };

const PING_EMOJI_SET: ReadonlySet<string> = new Set(PING_EMOJIS);

export const isPingEmoji = (value: string): value is PingEmoji => PING_EMOJI_SET.has(value);

export type ChannelPingTarget = {
  readonly messageId: string;
  readonly pos: number;
  readonly inGame: boolean;
  readonly archived: boolean;
  readonly emoji?: PingEmoji;
  readonly senderName?: string;
  readonly senderColor?: string;
  readonly senderColorSeed?: string;
};

export type ChannelPingState = Omit<
  ChannelPingTarget,
  'emoji' | 'senderName' | 'senderColor' | 'senderColorSeed'
> & {
  /** Monotonically increasing per-connection ping sequence id. */
  readonly id: number;
  readonly emoji: PingEmoji;
  readonly senderName?: string;
  readonly senderColor?: string;
  readonly senderColorSeed?: string;
};

type SenderFields = Pick<ChannelPingState, 'senderName' | 'senderColor' | 'senderColorSeed'>;

/** Trims sender fields and omits the empty ones. */
export const normalizeSenderFields = (fields: SenderFields): SenderFields => {
  const result: { -readonly [K in keyof SenderFields]: SenderFields[K] } = {};
  for (const key of ['senderName', 'senderColor', 'senderColorSeed'] as const) {
    const trimmed = fields[key]?.trim();
    if (trimmed) result[key] = trimmed;
  }
  return result;
};

export const parseChannelPingState = (state: JsonValue): ChannelPingState | null => {
  if (typeof state !== 'object' || state == null || Array.isArray(state)) return null;
  const { id, messageId, pos, inGame, archived, emoji, senderName, senderColor, senderColorSeed } =
    state;
  if (
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof messageId !== 'string' ||
    messageId.length === 0 ||
    typeof pos !== 'number' ||
    !Number.isFinite(pos) ||
    typeof inGame !== 'boolean' ||
    typeof archived !== 'boolean' ||
    (emoji !== undefined && typeof emoji !== 'string') ||
    (senderName !== undefined && typeof senderName !== 'string') ||
    (senderColor !== undefined && typeof senderColor !== 'string') ||
    (senderColorSeed !== undefined && typeof senderColorSeed !== 'string')
  ) {
    return null;
  }
  return {
    id,
    messageId,
    pos,
    inGame,
    archived,
    emoji: typeof emoji === 'string' && isPingEmoji(emoji) ? emoji : DEFAULT_PING_EMOJI,
    ...normalizeSenderFields({ senderName, senderColor, senderColorSeed }),
  };
};
