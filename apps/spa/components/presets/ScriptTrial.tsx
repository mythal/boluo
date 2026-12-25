import type { ScriptArg } from '@boluo/api';
import type { ScriptRollParam, ScriptRollSpec } from '@boluo/components/roll';
import {
  buildVariables,
  callScript,
  evaluate,
  formulaVariables,
  lookupVariable,
  makeRng,
  parseDiceArgument,
  type ScriptNode,
  type Variables,
} from '@boluo/interpreter';
import type { ScriptChange } from '@boluo/interpreter/script';
import { EntityExprNode } from '@boluo/ui/entities/EntityExprNode';
import {
  ScriptOutcomesContext,
  type ScriptState,
  scriptValue,
} from '@boluo/ui/entities/script-outcome';
import { type FC, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { presetIssueMessage } from '../../presets/feedback';
import { scriptRunner } from '../../script-rolls/script-runs';
import { newSeed, readNumber } from './trial';
import { TrialLayout } from './TrialLayout';
import { useTrialInputs } from './useTrialInputs';

interface Props {
  name: string;
  data: ScriptRollSpec;
  source: string;
  variables: Variables;
}

const readArg = ({ name, type }: ScriptRollParam, text: string): ScriptArg | null => {
  if (type === 'dice') {
    const value = parseDiceArgument(text);
    return value && formulaVariables(value).length === 0 ? { type, name, value } : null;
  }
  const value = readNumber(text);
  return value === null ? null : { type, name, value: { type: 'Num', value } };
};

const changeText = (change: ScriptChange): string =>
  change.type === 'Set'
    ? `${change.state} = ${change.value}`
    : `${change.state} ${change.delta > 0 ? '+' : '−'} ${Math.abs(change.delta)}`;

export const ScriptTrial: FC<Props> = ({ name, data, source, variables }) => {
  const intl = useIntl();
  const { inputOf, setInput } = useTrialInputs();
  const [rolled, setRolled] = useState<{ node: ScriptNode; state: ScriptState } | null>(null);
  const [issue, setIssue] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const latestRun = useRef(0);
  const resultRef = useRef<HTMLDivElement>(null);
  // Results differ in height. Shrinking at the end of the form would scroll it.
  const [resultHeight, setResultHeight] = useState(0);

  const params = data.params.map((param) => {
    const id = `param-${param.name}`;
    const text = inputOf(id, param.type === 'dice' ? '1d6' : '5');
    return { id, name: param.name, type: param.type, text, arg: readArg(param, text) };
  });
  const states = data.states.map((name) => {
    const id = `state-${name}`;
    const text = inputOf(id, String(lookupVariable(variables, name) ?? 50));
    return { id, name, text, value: readNumber(text) };
  });
  const isComplete =
    params.every(({ arg }) => arg !== null) && states.every(({ value }) => value !== null);

  const run = async (node: ScriptNode) => {
    latestRun.current += 1;
    const current = latestRun.current;
    const height = resultRef.current?.offsetHeight ?? 0;
    setResultHeight((highest) => Math.max(highest, height));
    setIsRunning(true);
    // The last result stays until there is a new one.
    setRolled((last) => last ?? { node, state: { type: 'Pending' } });
    const state = await scriptRunner.runSource(source, node);
    // The script may have been rolled again in the meantime.
    if (latestRun.current !== current) return;
    setIsRunning(false);
    setRolled({ node, state });
  };

  const roll = () => {
    const args = params.map(({ arg }) => arg).filter((arg) => arg !== null);
    const stateValues = buildVariables(
      states.map(({ name, value }) => ({ key: name, aliases: [], value })),
      ({ value }) => value ?? undefined,
    );
    const called = callScript(name, { ...data, scriptAssetId: '' }, args, stateValues);
    setIssue(called.isOk ? null : presetIssueMessage(intl, called.err));
    if (!called.isOk) return;
    const node = evaluate(called.some, makeRng(newSeed()));
    if (node.type === 'ScriptRoll') void run(node);
  };

  const state = rolled?.state;
  return (
    <TrialLayout
      inputs={[
        ...params.map(({ id, name, type, text, arg }) => ({
          id,
          name,
          text,
          isValid: arg !== null,
          acceptsDice: type === 'dice',
        })),
        ...states.map(({ id, name, text, value }) => ({ id, name, text, isValid: value !== null })),
      ]}
      onChange={setInput}
      rollLabel={<FormattedMessage defaultMessage="Roll" />}
      canRoll={isComplete && !isRunning}
      onRoll={roll}
    >
      <div
        ref={resultRef}
        className="flow-root space-y-1 wrap-anywhere"
        style={{ minHeight: resultHeight }}
      >
        {!isComplete && (
          <span className="text-text-muted">
            <FormattedMessage defaultMessage="Enter whole numbers, or dice such as 1d6." />
          </span>
        )}
        {issue !== null && <span className="text-state-danger-text">{issue}</span>}
        {rolled !== null && issue === null && (
          <ScriptOutcomesContext
            value={{ read: () => rolled.state, retry: () => void run(rolled.node) }}
          >
            <EntityExprNode node={{ ...rolled.node, value: scriptValue(rolled.state) }} />
          </ScriptOutcomesContext>
        )}
        {state?.type === 'Done' && data.states.length > 0 && (
          <p className="text-text-secondary">
            {state.changes.length === 0 ? (
              <FormattedMessage defaultMessage="No state changes." />
            ) : (
              <FormattedMessage
                defaultMessage="State changes: {changes}"
                values={{ changes: state.changes.map(changeText).join(', ') }}
              />
            )}
          </p>
        )}
      </div>
    </TrialLayout>
  );
};
