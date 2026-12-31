import NotebookText from '@boluo/icons/NotebookText';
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

const FORMAT_COMMANDS: HelpCommand[] = [
  { codes: ['# text', '## text'], description: <FormattedMessage defaultMessage="Heading" /> },
  { codes: ['- text'], description: <FormattedMessage defaultMessage="Bulleted list" /> },
  { codes: ['1. text'], description: <FormattedMessage defaultMessage="Numbered list" /> },
  { codes: ['> text'], description: <FormattedMessage defaultMessage="Quote" /> },
  { codes: ['**bold**'], description: <FormattedMessage defaultMessage="Bold" /> },
  { codes: ['*italic*'], description: <FormattedMessage defaultMessage="Italic" /> },
  { codes: ['~~strike~~'], description: <FormattedMessage defaultMessage="Strikethrough" /> },
  { codes: ['||spoiler||'], description: <FormattedMessage defaultMessage="Spoiler" /> },
];

export const HelpNotesTab: FC<{ spaceId: string | null }> = ({ spaceId }) => (
  <HelpTab>
    <HelpSection
      title={<FormattedMessage defaultMessage="Notebook" />}
      action={
        spaceId !== null && (
          <HelpPaneButton pane={{ type: 'NOTES', spaceId }} icon={<NotebookText />}>
            <FormattedMessage defaultMessage="Open notebook" />
          </HelpPaneButton>
        )
      }
    >
      <HelpText>
        <FormattedMessage defaultMessage="Keep background, clues, and plans in notes. Multiple people can edit at the same time, and changes save automatically." />
      </HelpText>
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Keywords in messages" />}>
      <HelpText>
        <FormattedMessage defaultMessage="Add keywords to highlight matching words in chat for anyone who can view the note. Hover to preview or click to open." />
      </HelpText>
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Text formatting" />}>
      <HelpText>
        <FormattedMessage defaultMessage="Use the toolbar, or type the marks yourself." />
      </HelpText>
      <HelpCommandList commands={FORMAT_COMMANDS} />
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Images" />}>
      <HelpText>
        <FormattedMessage defaultMessage="Paste, drop, or pick images from the toolbar. Edit an image’s line to change its description or width:" />
      </HelpText>
      <HelpCommandList
        commands={[
          {
            codes: ['![map|400](asset:…)'],
            description: <FormattedMessage defaultMessage="An image, 400 pixels wide" />,
          },
        ]}
      />
    </HelpSection>
  </HelpTab>
);
