import Dice from '@boluo/icons/Dice';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  HelpCollapsedSection,
  type HelpCommand,
  HelpCommandList,
  HelpPaneButton,
  HelpSection,
  HelpTab,
  HelpText,
} from './HelpPrimitives';

const ROLL_COMMANDS: HelpCommand[] = [
  {
    codes: ['.r 1d20+4 attack'],
    description: <FormattedMessage defaultMessage="Start with .r; trailing text is the reason" />,
  },
  {
    codes: ['{1d20+4}'],
    description: <FormattedMessage defaultMessage="Roll inline (【...】 works too)" />,
  },
  {
    codes: ['.rh 1d100'],
    description: <FormattedMessage defaultMessage="Secret roll, visible only to the Game Master" />,
  },
];

const SYNTAX_COMMANDS: HelpCommand[] = [
  {
    codes: ['2d6 + 3'],
    description: <FormattedMessage defaultMessage="Calculate with + - * / and parentheses" />,
  },
  {
    codes: ['2d'],
    description: (
      <FormattedMessage defaultMessage="Leave out the sides to use the channel's default die" />
    ),
  },
  { codes: ['d%'], description: <FormattedMessage defaultMessage="Same as d100" /> },
  {
    codes: ['4d6kh3', '4d6kl1'],
    description: <FormattedMessage defaultMessage="Keep the highest 3, or the lowest 1" />,
  },
  {
    codes: ['4d6dh1', '4d6dl1'],
    description: <FormattedMessage defaultMessage="Drop the highest 1, or the lowest 1" />,
  },
  { codes: ['3#1d20+4'], description: <FormattedMessage defaultMessage="Repeat 3 times" /> },
  {
    codes: ['.r 1d20 + STR'],
    description: <FormattedMessage defaultMessage="Use a character state" />,
  },
  {
    codes: ['.r d20 + $[HP max]'],
    description: (
      <FormattedMessage defaultMessage="Use a state with symbols or spaces in its name" />
    ),
  },
];

const PRESET_COMMANDS: HelpCommand[] = [
  {
    codes: ['.skill 3 7'],
    description: (
      <FormattedMessage defaultMessage="Roll the preset “skill” with the values 3 and 7" />
    ),
  },
  {
    codes: ['{skill 3 7}'],
    description: (
      <FormattedMessage defaultMessage="Use braces to roll in the middle of a message" />
    ),
  },
  {
    codes: ['.r (skill 3 STR)+1'],
    description: (
      <FormattedMessage defaultMessage="Use states as values, and parentheses to add to the result" />
    ),
  },
  {
    codes: ['.sanity 1 1d6'],
    description: <FormattedMessage defaultMessage="Scripts can take dice and change states" />,
  },
];

const COC_COMMANDS: HelpCommand[] = [
  {
    codes: ['.ra 60', '.rc 60', '.r coc 60'],
    description: <FormattedMessage defaultMessage="Check against 60. State names work too." />,
  },
  {
    codes: ['.r cocb 60', '.r cocbb 60'],
    description: <FormattedMessage defaultMessage="With 1 or 2 bonus dice" />,
  },
  {
    codes: ['.r cocp 60', '.r cocpp 60'],
    description: <FormattedMessage defaultMessage="With 1 or 2 penalty dice" />,
  },
];

const POOL_COMMANDS: HelpCommand[] = [
  {
    codes: ['.r 6d4s=3'],
    description: <FormattedMessage defaultMessage="Roll 6d4 and count the 3s" />,
  },
  {
    codes: ['.r 8d10e10s>=7'],
    description: (
      <FormattedMessage defaultMessage="Count dice of 7 or more, and add a die for each 10" />
    ),
  },
  {
    codes: ['.r 5d10s>=6 f=1'],
    description: (
      <FormattedMessage defaultMessage="Count dice of 6 or more, and remove one success for each 1" />
    ),
  },
  {
    codes: ['.r 3d10s<=7s=1f=10'],
    description: (
      <FormattedMessage defaultMessage="Count dice of 7 or less; a 1 counts twice, a 10 removes one" />
    ),
  },
];

const POOL_CONDITIONS: HelpCommand[] = [
  {
    codes: ['s>=7'],
    description: <FormattedMessage defaultMessage="One success for each die of 7 or more" />,
  },
  {
    codes: ['f=1'],
    description: <FormattedMessage defaultMessage="Remove one success for each 1" />,
  },
  {
    codes: ['b=1'],
    description: (
      <FormattedMessage defaultMessage="Mark and count each 1 without changing the successes" />
    ),
  },
  {
    codes: ['e10'],
    description: <FormattedMessage defaultMessage="Add a die for each 10 or more" />,
  },
];

const OTHER_SYSTEM_COMMANDS: HelpCommand[] = [
  { codes: ['.r dF', '{dF + 2}'], description: <FormattedMessage defaultMessage="Fate dice" /> },
  {
    codes: ['.r w 10', '.r w_8 10'],
    description: (
      <FormattedMessage defaultMessage="World of Darkness, 10d10. The second adds a die for each 8 or more." />
    ),
  },
  {
    codes: ['.r sr 10', '.r srp 10'],
    description: (
      <FormattedMessage defaultMessage="Shadowrun, 10d6. The second adds a die for each 6." />
    ),
  },
];

const SEAL_DICE_COMMANDS: HelpCommand[] = [
  {
    codes: ['.ww 8'],
    description: (
      <FormattedMessage defaultMessage="Roll 8d10, count dice of 8 or more, and add a die for each 10" />
    ),
  },
  {
    codes: ['.ww 8a10k7'],
    description: <FormattedMessage defaultMessage="The same, but count dice of 7 or more" />,
  },
  {
    codes: ['.ww 7a0m6k5'],
    description: <FormattedMessage defaultMessage="a0 adds no dice, and m6 rolls d6" />,
  },
];

export const HelpDiceTab: FC<{ spaceId: string | null }> = ({ spaceId }) => (
  <HelpTab>
    <HelpText>
      <FormattedMessage defaultMessage="Click any code to copy. Commands starting with . also accept full-width 。." />
    </HelpText>
    <HelpSection title={<FormattedMessage defaultMessage="Rolling dice" />}>
      <HelpCommandList commands={ROLL_COMMANDS} />
      <HelpText>
        <FormattedMessage defaultMessage="Click the dice button to insert the default roll, or open its menu for presets." />
      </HelpText>
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Basics & modifiers" />}>
      <HelpCommandList commands={SYNTAX_COMMANDS} />
    </HelpSection>
    <HelpSection
      title={<FormattedMessage defaultMessage="Dice presets" />}
      action={
        spaceId !== null && (
          <HelpPaneButton pane={{ type: 'DICE_PRESETS', spaceId }} icon={<Dice />}>
            <FormattedMessage defaultMessage="Manage dice presets" />
          </HelpPaneButton>
        )
      }
    >
      <HelpText>
        <FormattedMessage defaultMessage="Save a roll under a name, in a character or in the space. Trying out the preset form is also a handy way to learn dice syntax." />
      </HelpText>
      <HelpCommandList commands={PRESET_COMMANDS} />
    </HelpSection>
    <div className="space-y-2">
      <HelpCollapsedSection title={<FormattedMessage defaultMessage="Call of Cthulhu" />}>
        <HelpCommandList commands={COC_COMMANDS} />
      </HelpCollapsedSection>
      <HelpCollapsedSection title={<FormattedMessage defaultMessage="Dice Pool" />}>
        <HelpCommandList commands={POOL_COMMANDS} />
        <HelpText>
          <FormattedMessage defaultMessage="Write these after the dice. Conditions add up." />
        </HelpText>
        <HelpCommandList commands={POOL_CONDITIONS} />
        <HelpText>
          <FormattedMessage
            defaultMessage="Numbers can also be expressions in parentheses, such as {code}."
            values={{
              code: <code className="font-mono whitespace-nowrap">{'(3+2)d10s>=(6+1)'}</code>,
            }}
          />
        </HelpText>
      </HelpCollapsedSection>
      <HelpCollapsedSection title={<FormattedMessage defaultMessage="Other systems & notations" />}>
        <HelpCommandList commands={OTHER_SYSTEM_COMMANDS} />
        <HelpText>
          <FormattedMessage defaultMessage="SealDice-style notation has limited support." />
        </HelpText>
        <HelpCommandList commands={SEAL_DICE_COMMANDS} />
      </HelpCollapsedSection>
    </div>
  </HelpTab>
);
