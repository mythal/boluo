import Dice from '@boluo/icons/Dice';
import { Button } from '@boluo/ui/Button';
import type { FC, ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { type TrialInput, TrialInputs } from './TrialInputs';

interface Props {
  inputs: readonly TrialInput[];
  onChange: (id: string, text: string) => void;
  rollLabel: ReactNode;
  canRoll?: boolean;
  onRoll: () => void;
  children: ReactNode;
}

export const TrialLayout: FC<Props> = ({
  inputs,
  onChange,
  rollLabel,
  canRoll = true,
  onRoll,
  children,
}) => (
  <section className="border-border-subtle space-y-2 border-t pt-4">
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-medium">
        <FormattedMessage defaultMessage="Trial roll" />
      </h3>
      <Button small disabled={!canRoll} onClick={onRoll}>
        <Dice className="h-3.5 w-3.5" />
        {rollLabel}
      </Button>
    </div>
    <TrialInputs
      inputs={inputs}
      onChange={onChange}
      onRoll={() => {
        if (canRoll) onRoll();
      }}
    />
    {children}
  </section>
);
