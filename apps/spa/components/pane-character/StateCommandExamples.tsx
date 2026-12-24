import {
  formatStAssignment,
  formatStIdentifier,
  formatVariableReference,
} from '@boluo/interpreter';
import { CopyableCode } from '@boluo/ui/CopyableCode';
import { type FC, useState } from 'react';
import { FormattedMessage } from 'react-intl';

type FormatExample = (name: string) => string;

const STATE_EXAMPLES: FormatExample[] = [
  (name) => `.st ${formatStAssignment(name, { mode: 'adjust', delta: -1 })}`,
  (name) => `.st ${formatStAssignment(name, { mode: 'adjust', delta: 2 })}`,
  (name) => `.st ${formatStAssignment(name, { mode: 'set', value: 10 })}`,
  (name) => `.st show ${formatStIdentifier(name)}`,
];

const DICE_EXAMPLES: FormatExample[] = [
  (name) => `.r d20+${formatVariableReference(name)}`,
  (name) => `.ra ${formatVariableReference(name)}`,
  (name) => `{${formatVariableReference(name)}}`,
];

const randomIndex = (examples: FormatExample[]) => Math.floor(Math.random() * examples.length);

interface Props {
  name: string;
  alias: string | undefined;
}

// Picks once per mount, so the examples stay put while the name is being edited.
export const StateCommandExamples: FC<Props> = ({ name, alias }) => {
  const [stateIndex] = useState(() => randomIndex(STATE_EXAMPLES));
  const [diceIndex] = useState(() => randomIndex(DICE_EXAMPLES));
  const examples = [STATE_EXAMPLES[stateIndex]!(name), DICE_EXAMPLES[diceIndex]!(alias ?? name)];
  return (
    <div className="text-text-muted flex flex-wrap items-center gap-1.5 text-xs">
      <FormattedMessage defaultMessage="Command" />
      {examples.map((example) => (
        <CopyableCode key={example} text={example} className="px-1.5 py-0.5 font-mono" />
      ))}
    </div>
  );
};
