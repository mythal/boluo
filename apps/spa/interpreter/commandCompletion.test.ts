import assert from 'node:assert/strict';
import test from 'node:test';
import { type RollData } from '@boluo/components/roll';
import type { Presets, Variables } from '@boluo/interpreter';
import { readName } from '../names/reading';
import {
  type CommandContext,
  completeCommand,
  confirmCommand,
  matchCommands,
  presetHints,
} from './commandCompletion';

const NO_PRESETS = { byName: {}, variables: {}, suggestions: [], isIncomplete: false };
const context = (options: Partial<CommandContext> = {}): CommandContext => ({
  isDraftInGame: false,
  isEditing: false,
  presets: NO_PRESETS,
  recentPresetKeys: [],
  readName,
  ...options,
});

const list = (source: string, isDraftInGame = false) =>
  matchCommands(source, source.length, context({ isDraftInGame }))?.builtIns.join(' ') ?? null;

test('a dot lists the commands, and letters narrow them down', () => {
  assert.equal(list('.'), 'r rh h st as me mute');
  assert.equal(list('。'), list('.'));
  assert.equal(list('.r'), 'r rh');
  assert.equal(list('.M'), 'me mute');
});

test('nothing is listed once the command is written, or in other text', () => {
  for (const source of [
    '',
    '.me',
    '.st',
    '.ra',
    '.r ',
    '.r 1',
    '.x',
    '..',
    '。。',
    'Hello .',
    'a.',
  ]) {
    assert.equal(list(source), null, source);
  }
});

test('commands can follow others, unless they would repeat them', () => {
  assert.equal(list('.as @dolu; .'), 'r rh h st me mute');
  assert.equal(list('.me .mute .h @alice; .'), 'r st as');
  assert.equal(list('.as Bob .'), null);
  assert.equal(list('.r .'), null);
});

test('commands that an edit cannot carry out are not offered in one', () => {
  const match = matchCommands('.', 1, context({ isEditing: true }));
  assert.equal(match?.builtIns.join(' '), 'r as me mute');
  assert.equal(confirmCommand('.s ', 3, context({ isEditing: true })), null);
});

test('leaving the game is only offered in game', () => {
  assert.equal(list('.o'), null);
  assert.equal(list('.o', true), 'out');
  assert.equal(list('.as @dolu; .o', true), null);
});

test('a command is completed in front of the message', () => {
  const complete = (source: string, caret: number) => {
    const match = matchCommands(source, caret, context());
    return match && completeCommand(source, caret, match, '.me');
  };
  assert.deepEqual(complete('.as @dolu; 。m waves', 13), {
    source: '.as @dolu; .me waves',
    caret: 15,
  });
  assert.equal(complete('.5 miles', 1), null);
});

test('a completed command does not take the start of the message for its own', () => {
  const complete = (source: string, command: string) => {
    const caret = source.indexOf('|');
    const written = source.replace('|', '');
    const start = written.lastIndexOf('.', caret - 1);
    const completed = completeCommand(written, caret, { start }, command);
    return `${completed.source.slice(0, completed.caret)}|${completed.source.slice(completed.caret)}`;
  };
  assert.equal(complete('.| @bob; secret', '.h'), '.h |\n@bob; secret');
  assert.equal(complete('.r|@bob; secret', '.rh'), '.rh |\n@bob; secret');
  assert.equal(complete('.| .me @bob; hi', '.h'), '.h |.me @bob; hi');
  assert.equal(complete('.a| hello; there', '.as'), '.as |\nhello; there');
  assert.equal(complete('.| hello', '.h'), '.h |hello');
  assert.equal(complete('.| 1d6; hi', '.r'), '.r |1d6; hi');
});

test('the first command is always selected', () => {
  for (const [source, selected] of [
    ['.', 'r'],
    ['.r', 'r'],
    ['.m', 'me'],
    ['.as @dolu; .', 'r'],
  ] as const) {
    assert.equal(matchCommands(source, source.length, context())?.selected, `.${selected}`, source);
  }
});

test('a space completes an unfinished command', () => {
  const confirm = (written: string, isDraftInGame = false) =>
    confirmCommand(written, written.length, context({ isDraftInGame }))?.source ?? null;
  assert.equal(confirm('. '), '.r ');
  assert.equal(confirm('.mu '), '.mute ');
  assert.equal(confirm('。m\u3000'), '.me ');
  assert.equal(confirm('.as @dolu; .s '), '.as @dolu; .st ');
  assert.equal(confirm('.o ', true), '.out ');
  for (const written of [
    '.. ',
    '.r ',
    '.h ',
    '.ra ',
    '.o ',
    '.x ',
    '.mu',
    '.mu;',
    'a .m ',
    '.r .m ',
  ]) {
    assert.equal(confirm(written), null, written);
  }
  assert.deepEqual(confirmCommand('.m  waves', 3, context()), { source: '.me waves', caret: 4 });
});

const preset = (key: string, aliases: string[] = [], params: string[] = [], prefix = '.') => {
  const data: RollData = {
    kind: 'formula',
    params: params.map((name) => ({ name })),
    formula: { type: 'Num', value: 1 },
  };
  return { key, name: key, aliases, command: prefix + key, inlineCall: 'any' as const, data };
};

const withPresets = (
  suggestions: Array<ReturnType<typeof preset>>,
  options: { isIncomplete?: boolean; recentPresetKeys?: string[] } = {},
): CommandContext => {
  const { isIncomplete = false, recentPresetKeys = [] } = options;
  const byName = Object.fromEntries(
    suggestions.flatMap(({ key, aliases, data }) =>
      [key, ...aliases].map((name) => [name, { name: key, data }]),
    ),
  ) as Presets;
  return context({
    presets: { ...NO_PRESETS, byName, suggestions, isIncomplete },
    recentPresetKeys,
  });
};

const listWith = (source: string, presets: CommandContext) => {
  const match = matchCommands(source, source.length, presets);
  if (match == null) return null;
  const commands = [
    ...match.builtIns.map((name) => `.${name}`),
    ...match.presets.map(({ command }) => command),
  ];
  return [match.selected, commands.join(' ')];
};
const confirmWith = (written: string, presets: CommandContext) =>
  confirmCommand(written, written.length, presets)?.source ?? null;

test('presets are listed after the commands, recently used ones first', () => {
  const presets = [preset('攻击'), preset('闪避')];
  const commands = '.r .rh .h .st .as .me .mute';
  assert.deepEqual(listWith('.', withPresets(presets)), ['.r', `${commands} .攻击 .闪避`]);
  assert.deepEqual(listWith('.', withPresets(presets, { recentPresetKeys: ['闪避'] })), [
    '.r',
    `${commands} .闪避 .攻击`,
  ]);
  assert.equal(listWith('.r .', withPresets(presets)), null);
});

test('presets are found by their names, aliases and readings', () => {
  const presets = withPresets([preset('攻击', ['strike']), preset('格挡'), preset('dodge')]);
  assert.deepEqual(listWith('.攻', presets), ['.攻击', '.攻击']);
  assert.deepEqual(listWith('.g', presets), ['.攻击', '.攻击 .格挡']);
  assert.deepEqual(listWith('.str', presets), ['.攻击', '.攻击']);
  assert.equal(confirmWith('.gd ', presets), '.格挡 ');
  assert.equal(confirmWith('.me 。D ', presets), '.me .dodge ');
});

test('recent use does not change what is completed', () => {
  const presets = [preset('攻击'), preset('格挡')];
  assert.equal(confirmWith('.g ', withPresets(presets, { recentPresetKeys: ['格挡'] })), '.攻击 ');
});

test('presets do not change what unfinished commands complete to', () => {
  const presets = withPresets([preset('melee'), preset('mind')]);
  assert.equal(confirmWith('.m ', presets), '.me ');
  assert.equal(confirmWith('.mi ', presets), '.mind ');
});

test('a written preset name is selected and stays as it is', () => {
  const presets = withPresets([
    preset('s', ['mu']),
    preset('sneak'),
    preset('shot', [], ['bonus']),
  ]);
  assert.deepEqual(listWith('.s', presets), ['.s', '.st .s .sneak .shot']);
  assert.deepEqual(listWith('.mu', presets), ['.s', '.mute .s']);
  for (const written of ['.s ', '.S ', '.mu ']) {
    assert.equal(confirmWith(written, presets), null, written);
  }
  assert.equal(listWith('.sneak', presets), null);
  assert.deepEqual(listWith('.shot', presets), ['.shot', '.shot']);
});

test('the preset that a name calls is selected, not another one displayed with that name', () => {
  const presets = withPresets([{ ...preset('slash'), name: '斩' }, preset('attack', ['斩'])]);
  assert.deepEqual(listWith('.斩', presets), ['.attack', '.slash .attack']);
});

test('text that already is another command is left alone', () => {
  const presets = withPresets([
    preset('燃'),
    preset('热度', ['rd', 'rd6', 'r2']),
    preset('ra侦查', [], [], '.r '),
    preset('strike'),
    preset('rstrike', [], [], '.r '),
  ]);
  assert.deepEqual(listWith('.ra', presets), [null, '.r ra侦查 .燃']);
  for (const written of ['.ra ', '.rd ', '.rd6 ', '.r2 ', '.ra侦 ', '.ra侦查 ', '.rstrike ']) {
    assert.equal(confirmWith(written, presets), null, written);
  }
});

test('rolling a state is not replaced by a preset', () => {
  const { presets } = withPresets([preset('rstrength', [], [], '.r ')]);
  assert.equal(confirmWith('.rstr ', context({ presets })), '.r rstrength ');
  const variables = { str: 5 } as Variables;
  assert.equal(confirmWith('.rstr ', context({ presets: { ...presets, variables } })), null);
});

test('a preset name that runs into a command is completed', () => {
  const presets = withPresets([
    preset('ritual', [], ['bonus'], '.r '),
    preset('rage', [], [], '.r '),
    preset('燃'),
    preset('攻击', ['rush']),
  ]);
  assert.deepEqual(listWith('.rit', presets), ['.r ritual', '.r ritual']);
  assert.equal(confirmWith('.rit ', presets), '.r ritual ');
  assert.equal(confirmWith('.ritual ', presets), '.r ritual ');
  assert.equal(confirmWith('.me .Rage ', presets), '.me .r rage ');
  assert.equal(confirmWith('.ran ', presets), '.燃 ');
  assert.equal(confirmWith('.rush ', presets), '.攻击 ');
  assert.equal(confirmWith('.rest ', presets), null);
});

test('nothing is guessed while presets are missing', () => {
  const incomplete = withPresets([], { isIncomplete: true });
  assert.deepEqual(listWith('.s', incomplete), [null, '.st']);
  assert.equal(confirmWith('.s ', incomplete), null);
  assert.equal(confirmWith('. ', incomplete), '.r ');
});

test('fate dice are not replaced by a preset', () => {
  const presets = withPresets([preset('bonus', ['rdfbonus'])]);
  assert.equal(confirmWith('.rdF ', presets), null);
  assert.equal(confirmWith('.rdf ', presets), '.bonus ');
});

test('a preset this version cannot read is not replaced', () => {
  const presets = { ...NO_PRESETS, byName: { s: { name: 's', data: null } } as Presets };
  assert.equal(confirmWith('.s ', context({ presets })), null);
});

test('presets hint at the shortest text that selects them', () => {
  const hintsFor = (source: string, presets: CommandContext) => {
    const match = matchCommands(source, source.length, presets);
    return match && Object.fromEntries(presetHints(source, match, presets));
  };
  const presets = withPresets([
    preset('攻击'),
    preset('格挡'),
    preset('闪避'),
    preset('dodge'),
    preset('燃'),
  ]);
  assert.deepEqual(hintsFor('.', presets), { '.攻击': 'g', '.格挡': 'gd', '.闪避': 'sb' });
  assert.deepEqual(hintsFor('.me .g', presets), { '.攻击': 'g', '.格挡': 'gd' });
  assert.deepEqual(hintsFor('.s', presets), { '.闪避': 'sb' });
  assert.deepEqual(hintsFor('.攻', presets), {});
  assert.deepEqual(hintsFor('.ra', presets), { '.燃': 'ran' });
  assert.deepEqual(hintsFor('.g', withPresets([preset('攻击'), preset('公鸡')])), { '.攻击': 'g' });
});
