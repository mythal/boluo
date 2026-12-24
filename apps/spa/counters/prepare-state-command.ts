import type {
  StateCommandError,
  StateCommandPreparation,
  CounterMutationPlan,
  EntryMaybeCounter,
  ShownFormulas,
} from './types';
import type { ComponentReport, Entity } from '@boluo/api';
import {
  type ParseResult,
  type SourceRange,
  type StateAssignment,
  stateCommandBodyRanges,
} from '@boluo/interpreter';
import { counterSnapshot, planCounterRemovals, planCounterUpdates } from './operations';

export const stateCommandError = (
  parsed: ParseResult,
  editing: boolean,
  hasCharacter: boolean,
): StateCommandError | null => {
  if (!parsed.stateCommand) return null;
  if (parsed.stateCommand.diagnostic) return parsed.stateCommand.diagnostic;
  if (editing) return { type: 'EditingCommand' };
  if (!hasCharacter) return { type: 'MissingCharacter' };
  return null;
};

// Shows the command without its prefixes, with formulas in place so their dice are visible.
const formulaEntities = (
  source: string,
  body: SourceRange,
  assignments: readonly StateAssignment[],
  formulas: ShownFormulas,
): Entity[] => {
  const entities: Entity[] = [];
  const pushText = (start: number, end: number) => {
    if (end > start) entities.push({ type: 'Text', start, len: end - start });
  };
  const shown = assignments.flatMap(({ exprRange }, index) => {
    const node = formulas[index];
    return node == null ? [] : [{ ...exprRange, node }];
  });
  for (const range of stateCommandBodyRanges(source, body)) {
    const end = range.start + range.len;
    let position = range.start;
    for (const formula of shown) {
      if (formula.start < range.start || formula.start >= end) continue;
      pushText(position, formula.start);
      entities.push({ type: 'Expr', ...formula });
      position = formula.start + formula.len;
    }
    pushText(position, end);
  }
  return entities;
};

export const prepareStateCommand = (
  parsed: ParseResult,
  {
    entries,
    scopeId,
    mode,
  }: {
    entries: readonly EntryMaybeCounter[];
    scopeId: string;
    mode: 'preview' | 'message';
  },
): StateCommandPreparation => {
  const syntax = parsed.stateCommand;
  if (!syntax) return { type: 'NotApplicable', parsed };
  if (syntax.diagnostic) return { type: 'Error', parsed, error: syntax.diagnostic };

  const command = syntax.command;
  const changeReport = (plans: CounterMutationPlan[]): ComponentReport =>
    mode === 'preview'
      ? { type: 'ChangePreview', items: plans.map(({ change }) => change) }
      : { type: 'Change', items: plans.map(({ change }) => change.component) };
  let plans: CounterMutationPlan[] = [];
  let report: ComponentReport;
  if (command.type === 'Show') {
    const result = counterSnapshot(entries, command.names);
    if (!result.isOk) return { type: 'Error', parsed, error: result.err };
    report = { type: 'Snapshot', items: result.some };
  } else if (command.type === 'Remove') {
    const result = planCounterRemovals(scopeId, command.names, entries);
    if (!result.isOk) return { type: 'Error', parsed, error: result.err };
    plans = result.some;
    report = changeReport(plans);
  } else {
    const result = planCounterUpdates(scopeId, command.assignments, entries);
    if (!result.isOk) return { type: 'Error', parsed, error: result.err };
    const { formulas } = result.some;
    plans = result.some.plans;
    report = changeReport(plans);
    if (result.some.hasDice) {
      return {
        type: 'Ready',
        parsed: {
          ...parsed,
          entities: [
            ...formulaEntities(parsed.text, syntax.body, command.assignments, formulas),
            { type: 'ComponentReport', start: parsed.text.length, len: 0, report },
          ],
        },
        plans,
        shownFormulas: formulas,
      };
    }
  }
  const start = syntax.prefix.start;
  return {
    type: 'Ready',
    parsed: {
      ...parsed,
      entities: [{ type: 'ComponentReport', start, len: parsed.text.length - start, report }],
    },
    plans,
    shownFormulas: [],
  };
};
