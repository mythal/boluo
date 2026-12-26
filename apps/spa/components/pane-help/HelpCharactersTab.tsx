import Dice from '@boluo/icons/Dice';
import Drama from '@boluo/icons/Drama';
import HatGlasses from '@boluo/icons/HatGlasses';
import Variable from '@boluo/icons/Variable';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  HelpConceptCard,
  HelpPaneLink,
  HelpSection,
  type HelpSyntaxItem,
  HelpSyntaxList,
} from './HelpPrimitives';

const AS_ITEMS: HelpSyntaxItem[] = [
  {
    code: '.as @Alice; Hello!',
    description: <FormattedMessage defaultMessage="Speak as an existing character" />,
  },
  {
    code: '.as Innkeeper; Welcome!',
    description: <FormattedMessage defaultMessage="Speak in-game with a temporary name" />,
  },
];

const ST_ITEMS: HelpSyntaxItem[] = [
  {
    code: '.st hp:12/20',
    description: <FormattedMessage defaultMessage="Set value and max (.st hp:12 keeps max)" />,
  },
  {
    code: '.st hp:12 mp:8',
    description: <FormattedMessage defaultMessage="Set multiple states at once" />,
  },
  {
    code: '.st hp-3',
    description: <FormattedMessage defaultMessage="Adjust by a number (also +2)" />,
  },
  {
    code: '.st mp=INT/2',
    description: (
      <FormattedMessage defaultMessage="Use expressions, sub-expressions, or dice (e.g. .st san-1d6, .st hp-(1d6+2))" />
    ),
  },
  {
    code: '.st',
    description: <FormattedMessage defaultMessage="Show all states (.st hp for one)" />,
  },
  {
    code: '.st del shield',
    description: <FormattedMessage defaultMessage="Remove a state" />,
  },
];

export const HelpCharactersTab: FC<{ spaceId: string | null }> = ({ spaceId }) => (
  <div className="max-w-xl space-y-4 text-sm">
    <HelpConceptCard
      icon={<HatGlasses />}
      title={<FormattedMessage defaultMessage="Characters" />}
      footer={
        spaceId !== null ? (
          <>
            <HelpPaneLink pane={{ type: 'CHARACTERS', spaceId }} icon={<HatGlasses />}>
              <FormattedMessage defaultMessage="Open characters" />
            </HelpPaneLink>
            <HelpPaneLink pane={{ type: 'DICE_PRESETS', spaceId }} icon={<Dice />}>
              <FormattedMessage defaultMessage="Manage dice presets" />
            </HelpPaneLink>
          </>
        ) : undefined
      }
    >
      <p>
        <FormattedMessage defaultMessage="Characters store states, dice presets, and multiple portraits you can switch between on the fly. You can also create shared public characters for everyone to use." />
      </p>
      <p>
        <FormattedMessage defaultMessage="Click your name in the preview area to switch your channel default, active portrait, or temporary name." />
      </p>
    </HelpConceptCard>

    <HelpConceptCard
      icon={<Drama />}
      title={<FormattedMessage defaultMessage="Temporary speaker (.as)" />}
    >
      <p>
        <FormattedMessage defaultMessage="Switch speaker for a single message:" />
      </p>
      <HelpSyntaxList items={AS_ITEMS} layout="wide" />
    </HelpConceptCard>

    <div className="border-border-subtle border-t pt-4">
      <HelpSection
        icon={<Variable />}
        title={<FormattedMessage defaultMessage="Character states (.st)" />}
      >
        <HelpSyntaxList
          lead={
            <FormattedMessage defaultMessage="Edit on a character card, or in chat with .st:" />
          }
          items={ST_ITEMS}
          layout="normal"
        />
      </HelpSection>
    </div>
  </div>
);
