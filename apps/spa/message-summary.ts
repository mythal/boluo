import type { Message } from '@boluo/api';
import { messageToParsed, toSimpleText } from '@boluo/interpreter';
import type { IntlShape } from 'react-intl';

export const messageSummary = (
  intl: IntlShape,
  message: Pick<Message, 'text' | 'entities' | 'whisperToUsers'>,
): string => {
  if (message.whisperToUsers != null) {
    return `[${intl.formatMessage({ defaultMessage: 'Whisper' })}]`;
  }
  const parsed = messageToParsed(message.text, message.entities);
  return toSimpleText(intl, parsed.text, parsed.entities);
};
