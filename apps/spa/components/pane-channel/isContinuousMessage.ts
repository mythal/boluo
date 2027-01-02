import type { ChatItem } from '../../state/channel.types';
import { stateChangeOfRow } from './pureComponentChange';

export const isContinuousMessage = (
  a: ChatItem | null | undefined,
  b: ChatItem | null | undefined,
): boolean => {
  return !(
    a == null ||
    b == null ||
    a.type !== 'MESSAGE' ||
    b.type !== 'MESSAGE' || // type
    a.senderId !== b.senderId ||
    a.name !== b.name ||
    (a.characterId ?? null) !== (b.characterId ?? null) ||
    (a.portraitId ?? null) !== (b.portraitId ?? null) || // sender
    (a.inGame ?? false) !== (b.inGame ?? false) ||
    (a.isMaster ?? false) !== (b.isMaster ?? false) ||
    (a.indent ?? 0) !== (b.indent ?? 0) ||
    a.folded ||
    b.folded ||
    a.whisperToUsers ||
    b.whisperToUsers ||
    stateChangeOfRow(a) != null
  );
};
