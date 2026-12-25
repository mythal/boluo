import { CopyableCode } from '@boluo/ui/CopyableCode';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { DicePresetsLink } from './DicePresetsLink';

interface HelpItem {
  code: string;
  description: ReactNode;
}

const POOL_EXAMPLES: HelpItem[] = [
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

const POOL_SYNTAX: HelpItem[] = [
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

const BOT_EXAMPLES: HelpItem[] = [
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

const PRESET_EXAMPLES: HelpItem[] = [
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

interface HelpGroupProps {
  lead?: ReactNode;
  items: HelpItem[];
  hasShortCodes?: boolean;
  children?: ReactNode;
}

const HelpGroup: FC<HelpGroupProps> = ({ lead, items, hasShortCodes = false, children }) => (
  <div className="space-y-2">
    {lead && <p>{lead}</p>}
    <dl
      className={clsx(
        'border-border-subtle divide-border-subtle grid divide-y rounded border',
        hasShortCodes ? 'grid-cols-[auto_1fr]' : '@lg:grid-cols-[auto_1fr]',
      )}
    >
      {items.map(({ code, description }) => (
        <div
          key={code}
          className={clsx(
            'grid gap-x-3 gap-y-1.5 px-3 py-2',
            hasShortCodes
              ? 'col-span-2 grid-cols-subgrid items-baseline'
              : '@lg:col-span-2 @lg:grid-cols-subgrid @lg:items-baseline',
          )}
        >
          <dt>
            <CopyableCode text={code} className="inline-block px-1.5 py-0.5 font-mono" />
          </dt>
          <dd className="text-text-secondary min-w-0">{description}</dd>
        </div>
      ))}
    </dl>
    {children}
  </div>
);

const HelpSection: FC<{ title: ReactNode; children: ReactNode }> = ({ title, children }) => (
  <section className="space-y-5 py-6 first:pt-0 last:pb-0">
    <h3 className="mb-3 text-lg font-bold">{title}</h3>
    {children}
  </section>
);

export const DiceHelp: FC<{ spaceId: string | null }> = ({ spaceId }) => (
  <div className="divide-border-subtle max-w-xl divide-y text-sm">
    <HelpSection title={<FormattedMessage defaultMessage="Dice Pool" />}>
      <HelpGroup items={POOL_EXAMPLES} />
      <HelpGroup
        lead={<FormattedMessage defaultMessage="Write these after the dice. Conditions add up." />}
        items={POOL_SYNTAX}
        hasShortCodes
      >
        <p className="text-text-secondary">
          <FormattedMessage
            defaultMessage="Numbers can also be expressions in parentheses, such as {code}."
            values={{
              code: <code className="font-mono whitespace-nowrap">{'(3+2)d10s>=(6+1)'}</code>,
            }}
          />
        </p>
      </HelpGroup>
      <HelpGroup
        lead={<FormattedMessage defaultMessage="SealDice-style notation has limited support." />}
        items={BOT_EXAMPLES}
        hasShortCodes
      />
    </HelpSection>
    <HelpSection title={<FormattedMessage defaultMessage="Dice presets" />}>
      <HelpGroup
        lead={
          <>
            <FormattedMessage defaultMessage="Save a roll under a name, in a character or in the space." />
            {spaceId !== null && (
              <>
                {' '}
                <DicePresetsLink spaceId={spaceId}>
                  <FormattedMessage defaultMessage="Manage dice presets" />
                </DicePresetsLink>
              </>
            )}
          </>
        }
        items={PRESET_EXAMPLES}
      />
    </HelpSection>
  </div>
);
