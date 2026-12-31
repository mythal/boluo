import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useInGameKey } from '../../hooks/useInGameKey';
import { InGameKeyKbd } from '../InGameKeyKbd';
import {
  type HelpCommand,
  HelpCommandList,
  HelpSection,
  HelpTab,
  HelpText,
} from './HelpPrimitives';

const MUTE_COMMANDS: HelpCommand[] = [
  {
    codes: ['.mute'],
    description: <FormattedMessage defaultMessage="Hide this draft until it is sent" />,
  },
];

const WHISPER_COMMANDS: HelpCommand[] = [
  { codes: ['.h'], description: <FormattedMessage defaultMessage="Whisper to the Game Master" /> },
  {
    codes: ['.h @username;'],
    description: <FormattedMessage defaultMessage="Whisper to a player as well" />,
  },
  {
    codes: ['.h! @username;'],
    description: (
      <FormattedMessage defaultMessage="Whisper to a player, but not to the Game Master" />
    ),
  },
  {
    codes: ['.rh 1d100'],
    description: <FormattedMessage defaultMessage="Secret roll, visible only to the Game Master" />,
  },
];

const MODE_COMMANDS: HelpCommand[] = [
  {
    codes: ['.in', '.out'],
    description: <FormattedMessage defaultMessage="Send as In Game, or as Out of Game" />,
  },
  {
    codes: ['.me'],
    description: (
      <FormattedMessage defaultMessage="Send as an action, like Action on the preview bar" />
    ),
  },
];

const FORMAT_COMMANDS: HelpCommand[] = [
  { codes: ['**bold**'], description: <FormattedMessage defaultMessage="Bold" /> },
  { codes: ['*italic*'], description: <FormattedMessage defaultMessage="Italic" /> },
  { codes: ['~~strike~~'], description: <FormattedMessage defaultMessage="Strikethrough" /> },
  { codes: ['||spoiler||'], description: <FormattedMessage defaultMessage="Spoiler" /> },
  { codes: ['`code`'], description: <FormattedMessage defaultMessage="Inline code" /> },
  { codes: ['```text```'], description: <FormattedMessage defaultMessage="Code block" /> },
  {
    codes: ['[text](https://…)'],
    description: <FormattedMessage defaultMessage="Link (URLs auto-link)" />,
  },
];

const InGameSwitchHelp: FC = () => {
  const inGameKey = useInGameKey();
  if (inGameKey === 'none') {
    return <FormattedMessage defaultMessage="Switch with the mask button." />;
  }
  return (
    <FormattedMessage
      defaultMessage="Switch with the mask button or {key}."
      values={{ key: <InGameKeyKbd key="in-game-key" inGameKey={inGameKey} /> }}
    />
  );
};

export const HelpChatTab: FC = () => (
  <HelpTab>
    <HelpSection title={<FormattedMessage defaultMessage="Live broadcast & Mute" />}>
      <HelpText>
        <FormattedMessage defaultMessage="Others can see what you are typing before you send it. Click Mute on the preview bar to hide it." />
      </HelpText>
      <HelpCommandList commands={MUTE_COMMANDS} />
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Whisper" />}>
      <HelpText>
        <FormattedMessage defaultMessage="Only the Game Master and the players you choose can see a whisper, and it is not broadcast while you type. Click Whisper on the preview bar to choose them, or to leave out the Game Master." />
      </HelpText>
      <HelpCommandList commands={WHISPER_COMMANDS} />
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="In Game / Out of Game & Actions" />}>
      <HelpText>
        <InGameSwitchHelp />
      </HelpText>
      <HelpCommandList commands={MODE_COMMANDS} />
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Text formatting" />}>
      <HelpCommandList commands={FORMAT_COMMANDS} />
    </HelpSection>
  </HelpTab>
);
