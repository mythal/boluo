import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state';
import { stripNulInsertion } from './extensions';
import { formatCommands, type NoteFormat } from './formatting';
import { continueLine, indentListItems, outdentListItems } from './lineCommands';
import { noteBlocks } from './noteBlocks';

/** `«` and `»` around the selection, or `|` for the caret. */
const parseSelection = (written: string) => {
  const anchor = written.indexOf('«');
  if (anchor !== -1) {
    return { doc: written.replace(/[«»]/g, ''), anchor, head: written.indexOf('»') - 1 };
  }
  const caret = written.indexOf('|');
  return { doc: written.replace('|', ''), anchor: caret, head: caret };
};

const showSelection = ({ doc, selection: { main } }: EditorState): string => {
  const text = doc.toString();
  if (main.empty) return `${text.slice(0, main.head)}|${text.slice(main.head)}`;
  return `${text.slice(0, main.from)}«${text.slice(main.from, main.to)}»${text.slice(main.to)}`;
};

/** Null if the command leaves the key to others. */
const run = (command: StateCommand, written: string, readOnly = false): string | null => {
  const { doc, anchor, head } = parseSelection(written);
  let state = EditorState.create({
    doc,
    selection: EditorSelection.single(anchor, head),
    extensions: [noteBlocks, EditorState.readOnly.of(readOnly)],
  });
  const isHandled = command({ state, dispatch: (transaction) => (state = transaction.state) });
  return isHandled ? showSelection(state) : null;
};

const assertRuns = (command: StateCommand, cases: [before: string, after: string | null][]) => {
  for (const [before, after] of cases) assert.equal(run(command, before), after, before);
};

test('Enter goes on with a list or a quote', () => {
  assertRuns(continueLine, [
    ['- 甲|', '- 甲\n- |'],
    ['- 甲|乙', '- 甲\n- |乙'],
    ['- 甲«乙»', '- 甲\n- |'],
    ['  9. 甲|', '  9. 甲\n  10. |'],
    ['1) 甲|\n2) 乙', '1) 甲\n2) |\n2) 乙'],
    ['> 甲|', '> 甲\n> |'],
  ]);
});

test('Enter on an empty item ends the list', () => {
  assertRuns(continueLine, [
    ['- 甲\n- |', '- 甲\n|'],
    ['- 甲\n  - |\n- 乙', '- 甲\n|\n- 乙'],
    ['> |', '|'],
  ]);
});

test('Enter elsewhere is left to the editor', () => {
  assertRuns(continueLine, [
    ['甲|', null],
    ['|- 甲', null],
    ['```\n- 甲|\n```', null],
    ['- «甲\n乙»', null],
  ]);
  assert.equal(run(continueLine, '- 甲|', true), null);
});

test('Tab nests an item under the one above', () => {
  assertRuns(indentListItems, [
    ['- 甲\n- 乙|', '- 甲\n  - 乙|'],
    ['- 甲\n- 乙|\n  - 丙\n- 丁', '- 甲\n  - 乙|\n    - 丙\n- 丁'],
    ['- 甲\n- 乙«\n- 丙»', '- 甲\n  - 乙«\n  - 丙»'],
    ['- 甲|', '- 甲|'],
    ['- 甲\n  - 乙|', '- 甲\n  - 乙|'],
  ]);
});

test('Tab outside of a list leaves the editor', () => {
  assertRuns(indentListItems, [
    ['甲|', null],
    ['|', null],
    ['> 甲|', null],
  ]);
  assert.equal(run(indentListItems, '- 甲\n- 乙|', true), null);
});

test('Shift-Tab moves an item and its nested items out by one level', () => {
  assertRuns(outdentListItems, [
    ['- 甲\n  - 乙|\n    - 丙', '- 甲\n- 乙|\n  - 丙'],
    ['1. 甲\n   - 乙\n      - 丙|', '1. 甲\n   - 乙\n   - 丙|'],
    ['- 甲\n  - «乙\n    - 丙\n  - 丁»', '- 甲\n- «乙\n  - 丙\n- 丁»'],
    ['- «甲\n- 乙»', '- «甲\n- 乙»'],
    ['- 甲|', '- 甲|'],
  ]);
});

test('strips NUL bytes from local edits while preserving selection and remote updates', () => {
  const state = EditorState.create({ doc: '原文', extensions: stripNulInsertion });

  const single = state.update({
    changes: { from: 1, insert: '甲\0\n乙\0丙' },
    selection: { anchor: 7 },
    userEvent: 'input.paste',
  });
  assert.equal(single.state.doc.toString(), '原甲\n乙丙文');
  assert.equal(single.state.selection.main.head, 5);
  assert.equal(single.isUserEvent('input.paste'), true);

  const multi = state.update({
    changes: [
      { from: 0, insert: '\0' },
      { from: 2, insert: '尾\0' },
    ],
  });
  assert.equal(multi.state.doc.toString(), '原文尾');

  const remote = state.update({
    changes: { from: 0, insert: '\0' },
    filter: false,
  });
  assert.equal(remote.state.doc.toString(), '\0原文');
});

const assertFormats = (format: NoteFormat, cases: [before: string, after: string | null][]) =>
  assertRuns(formatCommands[format], cases);

test('formats the selected text and back', () => {
  assertFormats('Bold', [
    ['这是«重点»。', '这是**«重点»**。'],
    ['这是**«重点»**。', '这是«重点»。'],
    ['这是«**重点**»。', '这是«重点»。'],
    ['甲|', '甲**|**'],
    ['**重|点**', '重|点'],
    ['*重|点*', '***重|点***'],
    ['`重|点`', '**重|点**'],
    ['- «甲\n\n> 乙»', '- **«甲**\n\n> **乙»**'],
    ['```\n«甲»\n```', '```\n«甲»\n```'],
    ['|- 甲', '- **|**甲'],
    ['«甲 **乙** 丙»', '**«甲 乙 丙»**'],
    ['**«甲 乙 丙»**', '«甲 乙 丙»'],
    ['«**甲** *乙*»', '**«甲 乙»**'],
    ['«**甲** ***乙***»', '«甲 *乙*»'],
    ['**甲«乙** 丙»', '**甲«乙 丙»**'],
    ['看 [«渡口»](https://a.com)', '看 [«渡口»](https://a.com)'],
    ['看 [渡|口](https://a.com)', '看 [渡|口](https://a.com)'],
    ['«甲 [渡口](https://a.com) 乙»', '**«甲** [渡口](https://a.com) **乙»**'],
    ['**«甲** [渡口](https://a.com) **乙»**', '«甲 [渡口](https://a.com) 乙»'],
  ]);
  assertFormats('Italic', [
    ['**重|点**', '***重|点***'],
    ['«甲 `乙` 丙»', '*«甲 乙 丙»*'],
  ]);
  assertFormats('Code', [
    ['看 «a»', '看 `«a»`'],
    ['这是«重点»。', '这是`«重点»`。'],
    ['这是`«重点»`。', '这是«重点»。'],
  ]);
  assertFormats('Strikethrough', [
    ['这是«错字»。', '这是~~«错字»~~。'],
    ['这是~~«错字»~~。', '这是«错字»。'],
    ['看« 错字 »吧', '看« ~~错字~~ »吧'],
    ['看« **甲** »吧', '看« ~~甲~~ »吧'],
  ]);
  assertFormats('Spoiler', [
    ['看到«真凶»。', '看到||«真凶»||。'],
    ['看到||«真凶»||。', '看到«真凶»。'],
  ]);
});

test('makes and removes links', () => {
  assertFormats('Link', [
    ['见«渡口»', '见[渡口](|)'],
    ['见«https://a.com/b»', '见[|](https://a.com/b)'],
    ['见|', '见[|]()'],
    ['见[渡|口](https://a.com)', '见渡|口'],
    ['«甲\n乙»', null],
  ]);
});

test('changes the kind of lines', () => {
  assertFormats('Heading2', [
    ['标|题', '## 标|题'],
    ['## 标|题', '标|题'],
    ['# 标|题', '## 标|题'],
    ['|', '## |'],
  ]);
  assertFormats('OrderedList', [
    ['«甲\n\n乙»', '1. «甲\n\n2. 乙»'],
    ['  - 甲|', '  1. 甲|'],
  ]);
  assertFormats('BulletList', [['  - 甲|', '甲|']]);
  assertFormats('Heading1', [['  - 甲|', '# 甲|']]);
  assertFormats('Quote', [['- 甲|', '> 甲|']]);
});

test('cannot format a read-only note', () => {
  for (const command of Object.values(formatCommands))
    assert.equal(run(command, '甲|', true), null);
});
