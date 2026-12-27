import { type Message } from '@boluo/api';
import { type FC, useMemo, type ReactNode } from 'react';
import { FormattedMessage, type IntlShape } from 'react-intl';
import { formatIntlDateTime } from '../../date';
import { escapeRegExp } from '@boluo/utils/string';
import clsx from 'clsx';
import { searchResultText, searchTokens } from './search-result-text';

interface Props {
  intl: IntlShape;
  message: Message;
  handleResultClick: (message: Message) => void;
  keyword: string;
}

const highlightKeyword = (text: string, keyword: string): ReactNode => {
  const longestTokensFirst = searchTokens(keyword).sort((a, b) => b.length - a.length);
  if (longestTokensFirst.length === 0) return text;

  const regex = new RegExp(`(${longestTokensFirst.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(regex);

  if (parts.length === 1) return text;

  let offset = 0;
  return parts.map((part, index) => {
    const key = offset;
    offset += part.length;
    return index % 2 === 1 ? (
      <mark key={key} className="bg-brand-strong/20 text-text-primary rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    );
  });
};

export const ChannelSearchResultMessage: FC<Props> = ({
  message,
  intl,
  handleResultClick,
  keyword,
}) => {
  const highlightedName = useMemo(
    () => highlightKeyword(message.name || message.senderId, keyword),
    [keyword, message.name, message.senderId],
  );

  const highlightedText = useMemo(
    () => highlightKeyword(searchResultText(intl, message, keyword), keyword),
    [intl, keyword, message],
  );

  return (
    <button
      type="button"
      key={message.id}
      onClick={() => handleResultClick(message)}
      className="border-border-subtle hover:bg-surface-interactive-hover w-full cursor-pointer px-3 py-2 text-left"
    >
      <div className="text-text-muted flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold">{highlightedName}</span>
        <span>{formatIntlDateTime(intl, message.created)}</span>
      </div>
      <div
        className={clsx(
          'mt-1 leading-snug wrap-break-word whitespace-pre-wrap',
          message.folded ? 'line-through' : '',
          message.inGame ? 'text-base' : 'text-text-secondary text-sm',
        )}
      >
        {message.whisperToUsers != null && (
          <span className="text-text-secondary mr-1 text-sm italic">
            <FormattedMessage defaultMessage="(Whisper)" />
          </span>
        )}
        {highlightedText}
      </div>
    </button>
  );
};
