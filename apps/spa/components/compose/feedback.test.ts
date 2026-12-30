import assert from 'node:assert/strict';
import test from 'node:test';
import type { MessageDescriptor } from 'react-intl';
import { intl } from '../../test-helpers/intl';
import { composeFeedback, updateFeedbackPopover } from './feedback';
import type { ComposeIssue } from '../../state/compose-issues';

test('feedback keeps simultaneous errors and distinguishes pending states from errors', () => {
  const items = composeFeedback(intl, [
    { type: 'TEXT_EMPTY' },
    { type: 'NO_NAME' },
    { type: 'MissingCharacter' },
    { type: 'LoadingCounters' },
    { type: 'CharacterReferenceUnavailable', identifier: 'hero', reason: 'Loading' },
    { type: 'SENDING' },
  ]);
  assert.deepEqual(
    items.map(({ kind }) => kind),
    ['error', 'error', 'status', 'status', 'status'],
  );
  assert.equal(new Set(items.map(({ key }) => key)).size, items.length);
  assert.ok(items.every(({ message }) => message.length > 0));
});

test('a missing state leads to the command that creates it', () => {
  const messages = composeFeedback(intl, [
    { type: 'UnknownShownCounter', counterName: 'a' },
    { type: 'MissingStateValue', name: 'a', operator: '=' },
    { type: 'MissingStateValue', name: 'hp-3', operator: '+' },
  ]).map(({ message }) => message);
  assert.match(messages[0]!, /\.st a=…/);
  assert.match(messages[1]!, /\.st a=3/);
  assert.match(messages[2]!, /\.st \$\[hp-3\]\+3/);
});

test('error identity distinguishes references and survives translated message changes', () => {
  const issues: ComposeIssue[] = [
    { type: 'UnknownCounter', counterName: 'hp' },
    { type: 'UnknownCounter', counterName: 'mp' },
    { type: 'CharacterReferenceUnavailable', identifier: 'hero', reason: 'NotFound' },
    { type: 'CharacterReferenceUnavailable', identifier: 'hero', reason: 'Error' },
  ];
  const items = composeFeedback(intl, issues);
  const translated = composeFeedback(
    {
      ...intl,
      formatMessage: ((
        descriptor: MessageDescriptor,
        values?: Parameters<typeof intl.formatMessage>[1],
        options?: Parameters<typeof intl.formatMessage>[2],
      ) =>
        intl.formatMessage(
          { ...descriptor, defaultMessage: 'Translated message' },
          values,
          options,
        )) as typeof intl.formatMessage,
    },
    issues,
  );
  assert.equal(new Set(items.map(({ key }) => key)).size, issues.length);
  assert.deepEqual(
    items.map(({ key }) => key),
    translated.map(({ key }) => key),
  );
  assert.ok(items.every(({ kind }) => kind === 'error'));
});

test('a missing argument is shown in the preview instead of opening the popover', () => {
  const issue = { type: 'MissingArgument', preset: 'WoD', parameter: 'dice' } as const;
  const items = composeFeedback(intl, [issue]);
  assert.equal(items[0]?.kind, 'error');
  const closed = updateFeedbackPopover({ noticeKeys: [], open: false }, items);
  assert.equal(closed.open, false);
  const others = composeFeedback(intl, [issue, { type: 'NO_NAME' }]);
  assert.equal(updateFeedbackPopover(closed, others).open, true);
});

test('dismissed errors stay closed through pending validation, but new or resolved errors can reopen', () => {
  const hpError: ComposeIssue = { type: 'UnknownCounter', counterName: 'hp' };
  const mpError: ComposeIssue = { type: 'UnknownCounter', counterName: 'mp' };
  const feedback = (...issues: ComposeIssue[]) => composeFeedback(intl, issues);
  let state = updateFeedbackPopover({ noticeKeys: [], open: false }, feedback(hpError));
  assert.equal(state.open, true);
  state = { ...state, open: false };
  state = updateFeedbackPopover(state, feedback({ type: 'LoadingCounters' }));
  assert.equal(state.open, false);
  state = updateFeedbackPopover(state, feedback(hpError));
  assert.equal(state.open, false);
  state = updateFeedbackPopover(state, feedback(hpError, mpError));
  assert.equal(state.open, true);
  state = { ...state, open: false };
  state = updateFeedbackPopover(state, feedback(hpError));
  assert.equal(state.open, false);
  state = updateFeedbackPopover(state, feedback());
  assert.equal(state.open, false);
  state = updateFeedbackPopover(state, feedback(hpError));
  assert.equal(state.open, true);
});

test('a hint opens by itself without counting as an error', () => {
  const items = composeFeedback(intl, [
    { type: 'NewCounterNamedLikeDisplayName', counterName: '生命值' },
  ]);
  assert.equal(items[0]?.kind, 'hint');
  assert.equal(items[0]?.unknownStateName, '生命值');
  const opened = updateFeedbackPopover({ noticeKeys: [], open: false }, items);
  assert.equal(opened.open, true);
  assert.equal(updateFeedbackPopover({ ...opened, open: false }, items).open, false);
});
