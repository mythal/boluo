import type { FormulaRollData } from '@boluo/components/roll';
import {
  buildVariables,
  evaluate,
  expandPreset,
  lookupVariable,
  makeRng,
  type Variables,
} from '@boluo/interpreter';
import { EntityExprNode } from '@boluo/ui/entities/EntityExprNode';
import { type FC, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { splitVariables } from '../../presets/draft';
import { presetIssueMessage } from '../../presets/feedback';
import { newSeed, readNumber } from './trial';
import { TrialLayout } from './TrialLayout';
import { useTrialInputs } from './useTrialInputs';

const DEFAULT_VALUE = 5;

interface Props {
  name: string;
  data: FormulaRollData;
  variables: Variables;
}

export const PresetTrial: FC<Props> = ({ name, data, variables }) => {
  const intl = useIntl();
  const [seed, setSeed] = useState(newSeed);
  const { inputOf, setInput } = useTrialInputs();
  const names = [
    ...data.params.map((param) => param.name),
    ...splitVariables(data.formula, data.params).states,
  ];
  const textOf = (variable: string): string =>
    inputOf(variable, String(lookupVariable(variables, variable) ?? DEFAULT_VALUE));
  const values = names.map((variable) => readNumber(textOf(variable)));

  const roll = () => {
    const numbers = values.filter((value) => value !== null);
    if (numbers.length < values.length) return null;
    const args = numbers
      .slice(0, data.params.length)
      .map((value) => ({ type: 'Num' as const, value }));
    const stateValues = buildVariables(
      names.map((key, index) => ({ key, aliases: [], value: numbers[index] })),
      ({ value }) => value,
    );
    return expandPreset(name, data, args, stateValues).map((node) => evaluate(node, makeRng(seed)));
  };
  const result = roll();

  return (
    <TrialLayout
      inputs={names.map((name, index) => ({
        id: name,
        name,
        text: textOf(name),
        isValid: values[index] !== null,
      }))}
      onChange={setInput}
      rollLabel={<FormattedMessage defaultMessage="Roll again" />}
      onRoll={() => setSeed(newSeed())}
    >
      <div className="min-h-12 wrap-anywhere">
        {result === null ? (
          <span className="text-text-muted">
            <FormattedMessage defaultMessage="Enter whole numbers." />
          </span>
        ) : result.isOk ? (
          <EntityExprNode node={result.some} />
        ) : (
          <span className="text-state-danger-text">{presetIssueMessage(intl, result.err)}</span>
        )}
      </div>
    </TrialLayout>
  );
};
