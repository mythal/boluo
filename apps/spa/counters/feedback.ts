import { formatStIdentifier } from '@boluo/interpreter';
import type { IntlShape } from 'react-intl';
import { presetIssueMessage } from '../presets/feedback';
import type { CommandIssue } from './types';

export const commandIssueMessage = (intl: IntlShape, issue: CommandIssue): string => {
  switch (issue.type) {
    case 'LoadingCounters':
      return intl.formatMessage({ defaultMessage: 'Loading counters…' });
    case 'LoadFailed':
      return intl.formatMessage({ defaultMessage: 'Could not load counters. Please try again.' });
    case 'InvalidStateCommand':
      return intl.formatMessage({
        defaultMessage: 'Invalid command. Try .st hp12, .st hp-3, or .st show.',
      });
    case 'MissingStateValue':
      return intl.formatMessage(
        { defaultMessage: 'Add a value for “{name}”, such as {example}.' },
        {
          name: issue.name,
          example: `.st ${formatStIdentifier(issue.name)}${issue.operator}3`,
        },
      );
    case 'EditingCommand':
      return intl.formatMessage({ defaultMessage: 'Send a new message to change counters.' });
    case 'MissingCharacter':
      return intl.formatMessage({ defaultMessage: 'Select a character to use .st commands.' });
    case 'UnknownCounter':
      return intl.formatMessage(
        { defaultMessage: 'Counter “{name}” does not exist.' },
        { name: issue.counterName },
      );
    case 'UnknownShownCounter':
      return intl.formatMessage(
        { defaultMessage: 'There is no state “{name}”. Use {command} to create it.' },
        {
          name: issue.counterName,
          command: `.st ${formatStIdentifier(issue.counterName)}=…`,
        },
      );
    case 'NewCounterNamedLikeDisplayName':
      return intl.formatMessage(
        { defaultMessage: 'This will create a new counter “{name}”.' },
        { name: issue.counterName },
      );
    case 'UnsupportedComponent':
      return intl.formatMessage(
        { defaultMessage: 'Counter “{name}” is unsupported.' },
        { name: issue.counterName },
      );
    case 'InvalidName':
      return intl.formatMessage(
        { defaultMessage: '“{name}” is not a valid counter name.' },
        { name: issue.counterName },
      );
    case 'PendingRollReference':
      return intl.formatMessage(
        {
          defaultMessage:
            'Counter “{name}” is still being rolled, so it cannot be used together with other dice.',
        },
        { name: issue.counterName },
      );
    case 'InvalidNumber':
      return intl.formatMessage(
        { defaultMessage: 'Counter “{name}” requires a safe integer value.' },
        { name: issue.counterName },
      );
    case 'PresetEntry':
      return intl.formatMessage(
        { defaultMessage: '“{name}” is a dice preset, not a counter.' },
        { name: issue.counterName },
      );
    default:
      return presetIssueMessage(intl, issue);
  }
};
