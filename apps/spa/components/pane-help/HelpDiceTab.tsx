import Dice from '@boluo/icons/Dice';
import { Disclosure } from '@boluo/ui/Disclosure';
import { type FC, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  HelpPaneLink,
  HelpSection,
  type HelpSyntaxItem,
  HelpSyntaxList,
  HelpTabLink,
} from './HelpPrimitives';

const PRESET_EXAMPLES: HelpSyntaxItem[] = [
  {
    code: '.skill 3 7',
    description: (
      <FormattedMessage defaultMessage="Roll the preset “skill” with the values 3 and 7" />
    ),
  },
  {
    code: '{skill 3 7}',
    description: (
      <FormattedMessage defaultMessage="Use braces to roll in the middle of a message" />
    ),
  },
  {
    code: '.r (skill 3 STR+1) - 1',
    description: (
      <FormattedMessage defaultMessage="Use states as values, and parentheses to add to the result" />
    ),
  },
  {
    code: '.sanity 1 1d6',
    description: <FormattedMessage defaultMessage="Scripts can take dice and change states" />,
  },
];

const HOW_TO_ROLL_ITEMS: HelpSyntaxItem[] = [
  {
    code: '.r 1d20+4 attack',
    description: <FormattedMessage defaultMessage="Start with .r; trailing text is the reason" />,
  },
  {
    code: '{1d20+4}',
    description: <FormattedMessage defaultMessage="Roll inline (【...】 works too)" />,
  },
  {
    code: '.rh 1d100',
    description: (
      <FormattedMessage
        defaultMessage="Secret roll to Game Master ({whisperLink})"
        values={{
          whisperLink: (
            <HelpTabLink tab="CHAT">
              <FormattedMessage defaultMessage="Whisper" />
            </HelpTabLink>
          ),
        }}
      />
    ),
  },
];

const BASIC_ITEMS: HelpSyntaxItem[] = [
  {
    code: '2d6 + 3',
    description: <FormattedMessage defaultMessage="Math (+ - * / ()) and d% for d100" />,
  },
  {
    code: 'd',
    description: <FormattedMessage defaultMessage="Channel's default die (e.g. 2d)" />,
  },
  {
    code: '4d6kh3',
    description: <FormattedMessage defaultMessage="Keep highest 3 (h3; lowest: kl1 / l1)" />,
  },
  {
    code: '4d6dl1',
    description: <FormattedMessage defaultMessage="Drop lowest 1 (highest: dh1)" />,
  },
  {
    code: '3#1d20+4',
    description: <FormattedMessage defaultMessage="Repeat 3 times" />,
  },
  {
    code: '.r 1d20 + STR',
    description: (
      <FormattedMessage
        defaultMessage="Character state (special names: $[name]; {statesLink})"
        values={{
          statesLink: (
            <HelpTabLink tab="CHARACTERS">
              <FormattedMessage defaultMessage="States" />
            </HelpTabLink>
          ),
        }}
      />
    ),
  },
];

const COC_EXAMPLES: HelpSyntaxItem[] = [
  {
    code: '.ra 60',
    description: (
      <FormattedMessage defaultMessage="Check against 60 (same as .rc 60 or .r coc 60; accepts state names)" />
    ),
  },
  {
    code: '.r cocb 60',
    description: <FormattedMessage defaultMessage="1 bonus die (cocbb for 2)" />,
  },
  {
    code: '.r cocp 60',
    description: <FormattedMessage defaultMessage="1 penalty die (cocpp for 2)" />,
  },
];

const POOL_EXAMPLES: HelpSyntaxItem[] = [
  {
    code: '.r 6d4s=3',
    description: <FormattedMessage defaultMessage="Roll 6d4 and count the 3s" />,
  },
  {
    code: '.r 8d10e10s>=7',
    description: (
      <FormattedMessage defaultMessage="Count dice of 7 or more, and add a die for each 10" />
    ),
  },
  {
    code: '.r 5d10s>=6 f=1',
    description: (
      <FormattedMessage defaultMessage="Count dice of 6 or more, and remove one success for each 1" />
    ),
  },
  {
    code: '.r 3d10s<=7 s=1 f=10',
    description: (
      <FormattedMessage defaultMessage="Count dice of 7 or less; a 1 counts twice, a 10 removes one" />
    ),
  },
];

const POOL_SYNTAX: HelpSyntaxItem[] = [
  {
    code: 's>=7',
    description: <FormattedMessage defaultMessage="One success for each die of 7 or more" />,
  },
  {
    code: 'f=1',
    description: <FormattedMessage defaultMessage="Remove one success for each 1" />,
  },
  {
    code: 'b=1',
    description: (
      <FormattedMessage defaultMessage="Mark and count each 1 without changing the successes" />
    ),
  },
  {
    code: 'e10',
    description: <FormattedMessage defaultMessage="Add a die for each 10 or more" />,
  },
];

const OTHER_SYSTEM_EXAMPLES: HelpSyntaxItem[] = [
  {
    code: '.r dF',
    description: (
      <FormattedMessage
        defaultMessage="Fate dice (also .r fate, {code})"
        values={{ code: '{dF + 2}' }}
      />
    ),
  },
  {
    code: '.r w 10',
    description: <FormattedMessage defaultMessage="nWoD 10d10 (w_8 10 explodes on 8+)" />,
  },
  {
    code: '.r sr 10',
    description: <FormattedMessage defaultMessage="Shadowrun 10d6 (srp 10 explodes on 6)" />,
  },
];

const BOT_EXAMPLES: HelpSyntaxItem[] = [
  {
    code: '.ww 8',
    description: (
      <FormattedMessage defaultMessage="Roll 8d10, count dice of 8 or more, and add a die for each 10" />
    ),
  },
  {
    code: '.ww 8a10k7',
    description: <FormattedMessage defaultMessage="The same, but count dice of 7 or more" />,
  },
  {
    code: '.ww 7a0m6k5',
    description: <FormattedMessage defaultMessage="a0 adds no dice, and m6 rolls d6" />,
  },
];

export const HelpDiceTab: FC<{ spaceId: string | null }> = ({ spaceId }) => {
  const [showCompatibility, setShowCompatibility] = useState(false);

  return (
    <div className="max-w-xl space-y-5 text-sm">
      <p className="text-text-muted text-xs">
        <FormattedMessage defaultMessage="Click any code to copy. Commands starting with . also accept full-width 。." />
      </p>
      <div className="divide-border-subtle divide-y">
        <HelpSection
          title={<FormattedMessage defaultMessage="Dice presets" />}
          action={
            spaceId !== null && (
              <HelpPaneLink pane={{ type: 'DICE_PRESETS', spaceId }} icon={<Dice />}>
                <FormattedMessage defaultMessage="Manage dice presets" />
              </HelpPaneLink>
            )
          }
        >
          <HelpSyntaxList
            lead={
              <FormattedMessage defaultMessage="Save a roll under a name, in a character or in the space. Trying out the preset form is also a handy way to learn dice syntax." />
            }
            items={PRESET_EXAMPLES}
            layout="wide"
          />
        </HelpSection>

        <HelpSection title={<FormattedMessage defaultMessage="Rolling dice" />}>
          <HelpSyntaxList items={HOW_TO_ROLL_ITEMS} layout="normal" />
          <p className="text-text-secondary flex items-start gap-1.5 text-xs leading-relaxed">
            <Dice className="text-text-muted mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <FormattedMessage defaultMessage="Click the dice button to insert the default roll, or open its menu for presets." />
            </span>
          </p>
        </HelpSection>

        <HelpSection title={<FormattedMessage defaultMessage="Basics & modifiers" />}>
          <HelpSyntaxList items={BASIC_ITEMS} layout="normal" />
        </HelpSection>

        <HelpSection title={<FormattedMessage defaultMessage="Call of Cthulhu" />}>
          <HelpSyntaxList items={COC_EXAMPLES} layout="normal" />
        </HelpSection>

        <HelpSection title={<FormattedMessage defaultMessage="Dice Pool" />}>
          <HelpSyntaxList items={POOL_EXAMPLES} layout="wide" />
          <HelpSyntaxList
            lead={
              <FormattedMessage defaultMessage="Write these after the dice. Conditions add up." />
            }
            items={POOL_SYNTAX}
            layout="compact"
          >
            <p className="text-text-secondary text-xs">
              <FormattedMessage
                defaultMessage="Numbers can also be expressions in parentheses, such as {code}."
                values={{
                  code: <code className="font-mono whitespace-nowrap">{'(3+2)d10s>=(6+1)'}</code>,
                }}
              />
            </p>
          </HelpSyntaxList>
          <Disclosure
            variant="compact"
            open={showCompatibility}
            onToggle={() => setShowCompatibility((value) => !value)}
            label={
              <FormattedMessage defaultMessage="Compatibility & other systems (Fate, WoD, Shadowrun, .ww)" />
            }
          >
            <div className="space-y-3 pt-1">
              <HelpSyntaxList items={OTHER_SYSTEM_EXAMPLES} layout="compact" />
              <HelpSyntaxList
                lead={
                  <FormattedMessage defaultMessage="SealDice-style notation has limited support." />
                }
                items={BOT_EXAMPLES}
                layout="compact"
              />
            </div>
          </Disclosure>
        </HelpSection>
      </div>
    </div>
  );
};
