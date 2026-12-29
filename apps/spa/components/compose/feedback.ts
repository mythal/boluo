import type { ComposeIssue } from '../../state/compose-issues';
import { commandIssueMessage } from '../../counters/feedback';
import { unknownStateName } from '../../counters/suggest-states';
import { type IntlShape } from 'react-intl';
import { formatMediaError } from '../../media';

export interface ComposeFeedbackItem {
  key: string;
  /** A hint opens by itself like an error, but does not stop the message from being sent. */
  kind: 'error' | 'hint' | 'status';
  message: string;
  /** The preview already shows it, so it does not open by itself. */
  isShownInPreview?: boolean;
  unknownStateName?: string;
  isNameMissing?: boolean;
}

export interface FeedbackPopoverState {
  noticeKeys: string[];
  open: boolean;
}

export const updateFeedbackPopover = (
  previous: FeedbackPopoverState,
  items: readonly ComposeFeedbackItem[],
): FeedbackPopoverState => {
  const currentKeys = items.filter((item) => item.kind !== 'status').map((item) => item.key);
  // Pending validation does not mean a previously reported notice was resolved.
  const noticeKeys = items.some((item) => item.kind === 'status')
    ? [...new Set([...previous.noticeKeys, ...currentKeys])]
    : currentKeys;
  const hasNewNotice = items.some(
    ({ kind, key, isShownInPreview }) =>
      kind !== 'status' && !isShownInPreview && !previous.noticeKeys.includes(key),
  );
  const open = items.length > 0 && (hasNewNotice || previous.open);
  if (
    open === previous.open &&
    noticeKeys.length === previous.noticeKeys.length &&
    noticeKeys.every((key, index) => key === previous.noticeKeys[index])
  )
    return previous;
  return { noticeKeys, open };
};

const isPending = (issue: ComposeIssue): boolean =>
  issue.type === 'SENDING' ||
  issue.type === 'LoadingCounters' ||
  issue.type === 'LoadingPresets' ||
  (issue.type === 'CharacterReferenceUnavailable' && issue.reason === 'Loading');

const feedbackKind = (issue: ComposeIssue): ComposeFeedbackItem['kind'] => {
  if (isPending(issue)) return 'status';
  return issue.type === 'NewCounterNamedLikeDisplayName' || issue.type === 'MentionedOutsideWhisper'
    ? 'hint'
    : 'error';
};

const issueKey = (issue: ComposeIssue): string => {
  if (issue.type === 'CharacterReferenceUnavailable') {
    return JSON.stringify([issue.type, issue.identifier, issue.reason]);
  }
  if ('target' in issue) {
    return JSON.stringify([issue.type, issue.target]);
  }
  if ('preset' in issue) return JSON.stringify(issue);
  if ('counterName' in issue) return JSON.stringify([issue.type, issue.counterName]);
  return issue.type;
};

export const composeFeedback = (
  intl: IntlShape,
  issues: readonly ComposeIssue[],
): ComposeFeedbackItem[] =>
  issues
    .filter((issue) => issue.type !== 'TEXT_EMPTY')
    .map((issue) => ({
      key: issueKey(issue),
      kind: feedbackKind(issue),
      message: composeIssueMessage(intl, issue),
      isShownInPreview: issue.type === 'MissingArgument',
      unknownStateName: unknownStateName(issue) ?? undefined,
      isNameMissing: issue.type === 'NO_NAME',
    }));

export const composeIssueMessage = (intl: IntlShape, issue: ComposeIssue): string => {
  if (issue.type === 'CharacterReferenceUnavailable') {
    switch (issue.reason) {
      case 'Loading':
        return intl.formatMessage({
          defaultMessage: 'Characters are still loading. Please try again.',
        });
      case 'Error':
        return intl.formatMessage({ defaultMessage: 'Characters could not be loaded.' });
      case 'NotFound':
        return intl.formatMessage(
          { defaultMessage: 'Character “@{identifier}” is unavailable or cannot be portrayed.' },
          { identifier: issue.identifier },
        );
    }
  }
  switch (issue.type) {
    case 'SENDING':
      return intl.formatMessage({ defaultMessage: 'Sending…' });
    case 'TEXT_EMPTY':
      return intl.formatMessage({ defaultMessage: 'Message cannot be empty.' });
    case 'NO_NAME':
      return intl.formatMessage({
        defaultMessage: 'Sending an in-game message requires a character or temporary name.',
      });
    case 'UnknownWhisperTarget':
      return intl.formatMessage(
        { defaultMessage: '“{target}” is not in this channel.' },
        { target: issue.target },
      );
    case 'WhisperToNobody':
      return intl.formatMessage({
        defaultMessage: 'Without the Master, a whisper needs a recipient.',
      });
    case 'MentionedOutsideWhisper':
      return intl.formatMessage(
        { defaultMessage: '{target} will not see this. To include them, add “;” after the name.' },
        { target: issue.target },
      );
    case 'MEDIA_TOO_LARGE':
    case 'MEDIA_TYPE_NOT_SUPPORTED':
      return formatMediaError(intl, issue.type);
    default:
      return commandIssueMessage(intl, issue);
  }
};
