import HatGlasses from '@boluo/icons/HatGlasses';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  type HelpCommand,
  HelpCommandList,
  HelpPaneButton,
  HelpSection,
  HelpTab,
  HelpText,
} from './HelpPrimitives';

const SPEAKER_COMMANDS: HelpCommand[] = [
  {
    codes: ['.as @Alice; Hello!'],
    description: <FormattedMessage defaultMessage="Speak as an existing character" />,
  },
  {
    codes: ['.as Bob; Welcome!'],
    description: <FormattedMessage defaultMessage="Speak in-game with a temporary name" />,
  },
];

const QUICK_SWITCH_COMMANDS: HelpCommand[] = [
  {
    codes: ['al;'],
    description: (
      <FormattedMessage defaultMessage="Switch to the character whose name or alias matches the part you type" />
    ),
  },
  {
    codes: ['; '],
    description: (
      <FormattedMessage defaultMessage="Semicolon, then space: switch back to the previous character (;; for the one before)" />
    ),
  },
];

const STATE_COMMANDS: HelpCommand[] = [
  {
    codes: ['.st hp:12/20'],
    description: <FormattedMessage defaultMessage="Set the value and the maximum" />,
  },
  {
    codes: ['.st hp:12'],
    description: <FormattedMessage defaultMessage="Set the value and keep the maximum" />,
  },
  {
    codes: ['.st hp:12 mp:8'],
    description: <FormattedMessage defaultMessage="Set multiple states at once" />,
  },
  {
    codes: ['.st hp-3', '.st hp+2'],
    description: <FormattedMessage defaultMessage="Decrease or increase the value" />,
  },
  {
    codes: ['.st mp=INT/2', '.st san-1d6'],
    description: <FormattedMessage defaultMessage="Use expressions, other states, or dice" />,
  },
  {
    codes: ['.st', '.st hp'],
    description: <FormattedMessage defaultMessage="Show all states, or just one" />,
  },
  { codes: ['.st del shield'], description: <FormattedMessage defaultMessage="Remove a state" /> },
];

export const HelpCharactersTab: FC<{ spaceId: string | null }> = ({ spaceId }) => (
  <HelpTab>
    <HelpSection
      title={<FormattedMessage defaultMessage="Characters" />}
      action={
        spaceId !== null && (
          <HelpPaneButton pane={{ type: 'CHARACTERS', spaceId }} icon={<HatGlasses />}>
            <FormattedMessage defaultMessage="Open characters" />
          </HelpPaneButton>
        )
      }
    >
      <HelpText>
        <FormattedMessage defaultMessage="A character has its own name, color, and portraits, and can also have states, dice presets, and more. Several people can use the same character." />
      </HelpText>
      <HelpText>
        <FormattedMessage defaultMessage="Click the name in the preview area to choose a character." />
      </HelpText>
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Temporary speaker (.as)" />}>
      <HelpText>
        <FormattedMessage defaultMessage="Switch speaker for a single message:" />
      </HelpText>
      <HelpCommandList commands={SPEAKER_COMMANDS} />
      <HelpText>
        <FormattedMessage defaultMessage="Or switch quickly with a short form of the name:" />
      </HelpText>
      <HelpCommandList commands={QUICK_SWITCH_COMMANDS} />
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Character states (.st)" />}>
      <HelpText>
        <FormattedMessage defaultMessage="Edit on a character card, or in chat with .st:" />
      </HelpText>
      <HelpCommandList commands={STATE_COMMANDS} />
    </HelpSection>
  </HelpTab>
);
