import Mask from '@boluo/icons/Mask';
import PersonRunning from '@boluo/icons/PersonRunning';
import TowerBroadcast from '@boluo/icons/TowerBroadcast';
import Type from '@boluo/icons/Type';
import Whisper from '@boluo/icons/Whisper';
import { CopyableCode } from '@boluo/ui/CopyableCode';
import { Kbd } from '@boluo/ui/Kbd';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  HelpConceptCard,
  HelpSection,
  type HelpSyntaxItem,
  HelpSyntaxList,
} from './HelpPrimitives';

const FORMAT_ITEMS: HelpSyntaxItem[] = [
  {
    code: '**bold**',
    description: <FormattedMessage defaultMessage="Bold" />,
  },
  {
    code: '*italic*',
    description: <FormattedMessage defaultMessage="Italic" />,
  },
  {
    code: '`code`',
    description: <FormattedMessage defaultMessage="Inline code" />,
  },
  {
    code: '```text```',
    description: <FormattedMessage defaultMessage="Code block" />,
  },
  {
    code: '[label](https://...)',
    description: <FormattedMessage defaultMessage="Link (URLs auto-link)" />,
  },
];

export const HelpChatTab: FC = () => (
  <div className="max-w-xl space-y-4 text-sm">
    <HelpConceptCard
      icon={<TowerBroadcast />}
      title={<FormattedMessage defaultMessage="Live broadcast & Mute" />}
      footer={<CopyableCode text=".mute" className="px-1.5 py-0.5 font-mono" />}
    >
      <p>
        <FormattedMessage defaultMessage="Typing previews broadcast live by default. Click Mute on the preview bar or start with .mute to hide your draft until sent." />
      </p>
    </HelpConceptCard>

    <HelpConceptCard
      icon={<Whisper />}
      title={<FormattedMessage defaultMessage="Whisper" />}
      footer={
        <>
          <CopyableCode text=".h" className="px-1.5 py-0.5 font-mono" />
          <CopyableCode text=".h(@username)" className="px-1.5 py-0.5 font-mono" />
          <CopyableCode text=".rh 1d100" className="px-1.5 py-0.5 font-mono" />
        </>
      }
    >
      <p>
        <FormattedMessage defaultMessage="Visible only to the Game Master and selected players, with live broadcast paused automatically. Pick recipients via Whisper on the preview bar, or use .h (GM only), .h(@user), or .rh (secret roll)." />
      </p>
    </HelpConceptCard>

    <HelpConceptCard
      icon={<Mask />}
      title={<FormattedMessage defaultMessage="In Game / Out of Game & Actions" />}
      footer={
        <>
          <Kbd variant="small">Esc</Kbd>
          <CopyableCode text=".in" className="px-1.5 py-0.5 font-mono" />
          <CopyableCode text=".out" className="px-1.5 py-0.5 font-mono" />
          <CopyableCode text=".me" className="px-1.5 py-0.5 font-mono" />
        </>
      }
    >
      <p>
        <FormattedMessage defaultMessage="Toggle In Game / Out of Game with the mask button, Esc, or .in / .out." />
      </p>
      <p className="flex items-start gap-1.5">
        <PersonRunning className="text-text-muted mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <FormattedMessage defaultMessage="Mark a message as an action with Action on the preview bar or .me." />
        </span>
      </p>
    </HelpConceptCard>

    <div className="border-border-subtle border-t pt-4">
      <HelpSection icon={<Type />} title={<FormattedMessage defaultMessage="Text formatting" />}>
        <HelpSyntaxList items={FORMAT_ITEMS} layout="normal" />
      </HelpSection>
    </div>
  </div>
);
