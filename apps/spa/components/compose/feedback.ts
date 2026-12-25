import type { ComposeIssue } from '../../state/compose-issues';
import { commandIssueMessage } from '../../counters/feedback';
import { type IntlShape } from 'react-intl';
import { formatMediaError } from '../../media';

export interface ComposeFeedbackItem {
  key: string;
  kind: 'error' | 'status';
  message: string;
  /** The preview already shows it, so it does not open by itself. */
  isShownInPreview?: boolean;
}

export interface FeedbackPopoverState {
  errorKeys: string[];
  open: boolean;
}

export const updateFeedbackPopover = (
  previous: FeedbackPopoverState,
  items: readonly ComposeFeedbackItem[],
): FeedbackPopoverState => {
  const currentErrorKeys = items.filter((item) => item.kind === 'error').map((item) => item.key);
  // Pending validation does not mean a previously reported error was resolved.
  const errorKeys = items.some((item) => item.kind === 'status')
    ? [...new Set([...previous.errorKeys, ...currentErrorKeys])]
    : currentErrorKeys;
  const hasNewError = items.some(
    ({ kind, key, isShownInPreview }) =>
      kind === 'error' && !isShownInPreview && !previous.errorKeys.includes(key),
  );
  const open = items.length > 0 && (hasNewError || previous.open);
  if (
    open === previous.open &&
    errorKeys.length === previous.errorKeys.length &&
    errorKeys.every((key, index) => key === previous.errorKeys[index])
  )
    return previous;
  return { errorKeys, open };
};

const isPending = (issue: ComposeIssue): boolean =>
  issue.type === 'SENDING' ||
  issue.type === 'LoadingCounters' ||
  issue.type === 'LoadingPresets' ||
  (issue.type === 'CharacterReferenceUnavailable' && issue.reason === 'Loading');

const issueKey = (issue: ComposeIssue): string => {
  if (issue.type === 'CharacterReferenceUnavailable') {
    return JSON.stringify([issue.type, issue.identifier, issue.reason]);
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
      kind: isPending(issue) ? 'status' : 'error',
      message: composeIssueMessage(intl, issue),
      isShownInPreview: issue.type === 'MissingArgument',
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
    case 'MEDIA_TOO_LARGE':
    case 'MEDIA_TYPE_NOT_SUPPORTED':
      return formatMediaError(intl, issue.type);
    default:
      return commandIssueMessage(intl, issue);
  }
};
