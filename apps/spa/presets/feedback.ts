import type { IntlShape } from 'react-intl';
import type { PresetCallIssue } from './types';

export const presetIssueMessage = (intl: IntlShape, issue: PresetCallIssue): string => {
  switch (issue.type) {
    case 'LoadingPresets':
      return intl.formatMessage({ defaultMessage: 'Loading dice presets…' });
    case 'PresetsLoadFailed':
      return intl.formatMessage({
        defaultMessage: 'Could not load dice presets. Please try again.',
      });
    case 'MissingArgument':
      return intl.formatMessage(
        { defaultMessage: '“{preset}” needs a value for “{parameter}”.' },
        { preset: issue.preset, parameter: issue.parameter },
      );
    case 'InvalidArgument':
      return intl.formatMessage(
        {
          defaultMessage: '“{parameter}” must be a whole number or a state.',
        },
        { parameter: issue.parameter },
      );
    case 'MissingPresetState':
      return issue.parameter === null
        ? intl.formatMessage(
            { defaultMessage: '“{preset}” needs the state “{state}”.' },
            { preset: issue.preset, state: issue.state },
          )
        : intl.formatMessage(
            {
              defaultMessage: 'There is no state “{state}”.',
            },
            { state: issue.state },
          );
    case 'PresetNeedsCharacter':
      return intl.formatMessage(
        { defaultMessage: '“{preset}” needs a character with the state “{state}”.' },
        { preset: issue.preset, state: issue.state },
      );
    case 'SamePresetState':
      return intl.formatMessage(
        { defaultMessage: '“{first}” and “{second}” are the same state.' },
        { first: issue.states[0], second: issue.states[1] },
      );
    case 'UnsupportedPreset':
      return intl.formatMessage(
        { defaultMessage: 'Refresh the page to use “{preset}”.' },
        { preset: issue.preset },
      );
    case 'PresetNotAlone':
      return intl.formatMessage({
        defaultMessage: 'Dice that change states must be rolled alone.',
      });
    case 'PresetNeedsEditPermission':
      return intl.formatMessage({
        defaultMessage: 'You cannot change the states of this character.',
      });
    case 'PresetWhileEditing':
      return intl.formatMessage({
        defaultMessage: 'States cannot be changed while editing a message.',
      });
    case 'PresetUnavailable':
      return intl.formatMessage(
        { defaultMessage: 'Could not load “{preset}”. Please try again.' },
        { preset: issue.preset },
      );
    case 'TooComplexPreset':
      return intl.formatMessage(
        { defaultMessage: '“{preset}” is too complex.' },
        { preset: issue.preset },
      );
    case 'UnreadableCall':
      return intl.formatMessage(
        { defaultMessage: 'Could not read “{preset}”. Check the brackets.' },
        { preset: issue.preset },
      );
  }
};
