import assert from 'node:assert/strict';
import test from 'node:test';
import { formatStAssignment, formatStIdentifier, parseStateCommandSyntax } from './state-command';

const parsedCommand = (source: string) => parseStateCommandSyntax(source, 0)?.command ?? null;
const parsedAssignments = (source: string) => {
  const command = parsedCommand(source);
  assert.ok(command?.type === 'Update', source);
  return command.assignments;
};

test('state commands accept common QQ spellings', () => {
  for (const source of [
    '.st hp:12',
    '.st hp=12',
    '.st hp 12',
    '.st hp12',
    '.sthp12',
    '。SThp:12',
    '。ST hp：12',
  ]) {
    assert.deepEqual(parsedAssignments(source), [{ type: 'Set', name: 'hp', value: 12 }], source);
  }
  assert.deepEqual(parsedAssignments('.st hp-3'), [{ type: 'Adjust', name: 'hp', value: -3 }]);
  assert.deepEqual(parsedAssignments('.st hp -3'), [{ type: 'Adjust', name: 'hp', value: -3 }]);
  assert.deepEqual(parsedAssignments('.st hp - 3'), [{ type: 'Adjust', name: 'hp', value: -3 }]);
  assert.deepEqual(parsedAssignments('.st hp + 2'), [{ type: 'Adjust', name: 'hp', value: 2 }]);
  assert.deepEqual(parsedAssignments('.st hp=-2'), [{ type: 'Set', name: 'hp', value: -2 }]);
  assert.deepEqual(parsedAssignments('.st $[hp:满]=20'), [
    { type: 'Set', name: 'hp:满', value: 20 },
  ]);
  assert.deepEqual(parsedCommand('.st show hp'), { type: 'Show', names: ['hp'] });
  assert.deepEqual(parsedCommand('.st'), { type: 'Show' });
  assert.deepEqual(parsedCommand('.st del hp'), { type: 'Remove', names: ['hp'] });
  assert.equal(parsedCommand('We should use .st hp:12'), null);
});

test('state command separators are unambiguous and explicit names preserve punctuation', () => {
  for (const name of ['hp:满', 'hp-3']) {
    assert.deepEqual(parsedAssignments(`.st $[${name}]=20`), [{ type: 'Set', name, value: 20 }]);
    assert.deepEqual(parsedAssignments(`.st $[${name}]-2`), [{ type: 'Adjust', name, value: -2 }]);
    assert.deepEqual(parsedCommand(`.st show $[${name}]`), { type: 'Show', names: [name] });
  }
  assert.deepEqual(parsedAssignments('.st hp2=12'), [{ type: 'Set', name: 'hp2', value: 12 }]);
  assert.deepEqual(parsedCommand('.st hp2foo'), { type: 'Show', names: ['hp2foo'] });
  assert.deepEqual(parsedAssignments('.st $[ HP:满 ]=0'), [
    { type: 'Set', name: 'HP:满', value: 0 },
  ]);
  for (const source of [
    '.st hp:',
    '.st hp::20',
    '.st :hp=20',
    '.st hp:12:34',
    '.st hp-3-2',
    '.st $[ ]=2',
  ]) {
    assert.equal(
      parseStateCommandSyntax(source, 0)?.diagnostic?.type,
      'InvalidStateCommand',
      source,
    );
  }
});

test('state commands collect every assignment in source order', () => {
  for (const source of [
    '.st 力量60敏捷70',
    '.st力量60敏捷70',
    '.st 力量60 敏捷70',
    '.st 力量:60 敏捷=70',
  ]) {
    assert.deepEqual(
      parsedCommand(source),
      {
        type: 'Update',
        assignments: [
          { type: 'Set', name: '力量', value: 60 },
          { type: 'Set', name: '敏捷', value: 70 },
        ],
      },
      source,
    );
  }
  assert.deepEqual(parsedAssignments('.st hp:12 hp-3 $[hp2]=5'), [
    { type: 'Set', name: 'hp', value: 12 },
    { type: 'Adjust', name: 'hp', value: -3 },
    { type: 'Set', name: 'hp2', value: 5 },
  ]);
  for (const source of [
    '.st hp:12 mp:',
    '.st hp:12 mp=2.5',
    '.st hp:12 mp=9007199254740992',
    '.st hp=1d6',
    '.st hp:12 trailing',
    '.st hp:12 $[mp',
  ]) {
    const parsed = parseStateCommandSyntax(source, 0);
    assert.deepEqual(parsed?.diagnostic, { type: 'InvalidStateCommand' }, source);
    assert.equal(parsed?.command, null, source);
  }
});

test('adjacent adjustments cannot fall back to compact assignments', () => {
  for (const sign of ['-', '+']) {
    const direction = sign === '-' ? -1 : 1;
    assert.deepEqual(parsedAssignments(`.st hp${sign}3 mp${sign}2`), [
      { type: 'Adjust', name: 'hp', value: direction * 3 },
      { type: 'Adjust', name: 'mp', value: direction * 2 },
    ]);
    const parsed = parseStateCommandSyntax(`.st hp${sign}3mp${sign}2`, 0);
    assert.equal(parsed?.command, null);
    assert.deepEqual(parsed?.diagnostic, { type: 'InvalidStateCommand' });
  }
});

test('state commands reject fractional and unsafe integer writes', () => {
  for (const source of [
    '.st hp=2.5',
    '.st hp+2.5',
    '.st hp2.5',
    '.st hp 2.5',
    '.st hp=9007199254740992',
    '.st hp=-9007199254740992',
  ]) {
    assert.equal(
      parseStateCommandSyntax(source, 0)?.diagnostic?.type,
      'InvalidStateCommand',
      source,
    );
  }
  for (const value of [0, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(parsedAssignments(`.st hp=${value}`), [{ type: 'Set', name: 'hp', value }]);
  }
});

test('source ranges include the supplied offset and exclude surrounding whitespace', () => {
  const earlierText = '🐉 earlier text ';
  const source = ' \t。ST $[HP:满]=0\n力量60  ';
  const parsed = parseStateCommandSyntax(source, earlierText.length);
  assert.ok(parsed?.command?.type === 'Update');
  assert.equal(parsed.command.assignments.length, 2);
  assert.deepEqual(parsed.prefix, { start: earlierText.length + 2, len: 3 });
  assert.deepEqual(parsed.body, {
    start: earlierText.length + 6,
    len: '$[HP:满]=0\n力量60'.length,
  });
  const original = earlierText + source;
  assert.equal(
    original.slice(parsed.body.start, parsed.body.start + parsed.body.len),
    '$[HP:满]=0\n力量60',
  );

  assert.deepEqual(parseStateCommandSyntax('.st  ', 7), {
    prefix: { start: 7, len: 3 },
    body: { start: 12, len: 0 },
    command: { type: 'Show' },
  });
});

test('omitting the prefix space only recognizes updates, not similar words', () => {
  for (const source of ['.status', '.sthp', 'hello .sthp12']) {
    assert.equal(parseStateCommandSyntax(source, 0), undefined, source);
  }
  assert.deepEqual(parsedCommand('.st showman'), { type: 'Show', names: ['showman'] });
});

test('updates accept a repeated prefix at the start of each line', () => {
  const expected = [
    { type: 'Set', name: 'HP', value: 1 },
    { type: 'Set', name: 'MP', value: 2 },
    { type: 'Set', name: 'GP', value: 3 },
  ];
  for (const source of [
    '.st HP=1\n.st MP=2\n.st GP=3',
    '.st HP=1\r\n.st MP=2\r\n.st GP=3\r\n',
    '.st HP=1\n\n  。ST MP=2\n.stGP3',
    '.st HP=1 MP=2\n.st GP=3',
  ]) {
    assert.deepEqual(parsedAssignments(source), expected, JSON.stringify(source));
  }
  for (const source of ['.st HP=1 .st MP=2', '.st HP=1\n.st show', '.st HP=1\n.r 1d6']) {
    assert.deepEqual(
      parseStateCommandSyntax(source, 0)?.diagnostic,
      { type: 'InvalidStateCommand' },
      JSON.stringify(source),
    );
  }
});

test('formatStIdentifier and formatStAssignment escape special punctuation and reserved keywords', () => {
  assert.equal(formatStIdentifier('hp'), 'hp');
  assert.equal(formatStIdentifier('生命力'), '生命力');
  assert.equal(formatStIdentifier('艺术(摄影)'), '艺术(摄影)');
  assert.equal(formatStIdentifier('hp-max'), '$[hp-max]');
  assert.equal(formatStIdentifier('hp:cur'), '$[hp:cur]');
  assert.equal(formatStIdentifier('show'), '$[show]');
  assert.equal(formatStIdentifier('list'), '$[list]');
  assert.equal(formatStIdentifier('del'), '$[del]');
  assert.equal(formatStIdentifier('rm'), '$[rm]');
  assert.equal(formatStIdentifier('all'), '$[all]');
  assert.equal(formatStIdentifier('(bad)'), '$[(bad)]');
  assert.equal(formatStAssignment('hp', { mode: 'adjust', delta: -3 }), 'hp-3');
  assert.equal(formatStAssignment('hp', { mode: 'adjust', delta: 4 }), 'hp+4');
  assert.equal(formatStAssignment('hp', { mode: 'set', value: 12 }), 'hp:12');
  assert.equal(formatStAssignment('hp', { mode: 'set', value: 12, max: 20 }), 'hp:12/20');
  assert.equal(formatStAssignment('hp', { mode: 'set', value: -2 }), 'hp=-2');
  assert.equal(formatStAssignment('hp', { mode: 'set', value: -2, max: 10 }), 'hp=-2/10');
  assert.equal(formatStAssignment('hp-cur', { mode: 'adjust', delta: -1 }), '$[hp-cur]-1');
});

test('set assignments support optional /max bounds across explicit, spaced, and compact forms', () => {
  for (const source of [
    '.st 生命值:12/10',
    '.st 生命值=12/10',
    '.st 生命值：12／10',
    '.st 生命值 12/10',
    '.st 生命值12/10',
    '.st 生命值:12 / 10',
  ]) {
    assert.deepEqual(
      parsedAssignments(source),
      [{ type: 'Set', name: '生命值', value: 12, max: 10 }],
      source,
    );
  }
  assert.deepEqual(parsedAssignments('.st 生命值:12/10 魔法值:0/14 力量:60'), [
    { type: 'Set', name: '生命值', value: 12, max: 10 },
    { type: 'Set', name: '魔法值', value: 0, max: 14 },
    { type: 'Set', name: '力量', value: 60 },
  ]);
  assert.deepEqual(parsedAssignments('.st 生命值12/10魔法值0/14'), [
    { type: 'Set', name: '生命值', value: 12, max: 10 },
    { type: 'Set', name: '魔法值', value: 0, max: 14 },
  ]);
  assert.deepEqual(parsedAssignments('.st hp:-2/10 mp:5/-1'), [
    { type: 'Set', name: 'hp', value: -2, max: 10 },
    { type: 'Set', name: 'mp', value: 5, max: -1 },
  ]);
  for (const source of [
    '.st hp:12/',
    '.st hp:/10',
    '.st hp12/',
    '.st hp:12/10/5',
    '.st hp:12/10.5',
    '.st hp:12/9007199254740992',
    '.st hp-3/10',
  ]) {
    assert.equal(
      parseStateCommandSyntax(source, 0)?.diagnostic?.type,
      'InvalidStateCommand',
      source,
    );
  }
});

test('supports common separators, fullwidth operators, and += / -= adjustments', () => {
  for (const source of [
    '.st 力量:60,敏捷:80,体质:60',
    '.st 力量:60，敏捷:80；体质:60',
    '.st 力量:60 | 敏捷:80; 体质:60',
    '.st 力量60|敏捷80,体质60',
    '.st 力量＝60，敏捷：80，体质=60,',
  ]) {
    assert.deepEqual(
      parsedAssignments(source),
      [
        { type: 'Set', name: '力量', value: 60 },
        { type: 'Set', name: '敏捷', value: 80 },
        { type: 'Set', name: '体质', value: 60 },
      ],
      source,
    );
  }
  assert.deepEqual(parsedAssignments('.st hp-=3, mp+=2; san＋＝5 | luck－2 hp＝－4'), [
    { type: 'Adjust', name: 'hp', value: -3 },
    { type: 'Adjust', name: 'mp', value: 2 },
    { type: 'Adjust', name: 'san', value: 5 },
    { type: 'Adjust', name: 'luck', value: -2 },
    { type: 'Set', name: 'hp', value: -4 },
  ]);
  for (const source of ['.st ,hp:12', '.st hp:12,,mp:8', '.st hp:12 .st mp:8']) {
    assert.equal(
      parseStateCommandSyntax(source, 0)?.diagnostic?.type,
      'InvalidStateCommand',
      source,
    );
  }
});

test('supports multi-target show/list/del/rm subcommands and show/list all', () => {
  for (const source of ['.st', '.st show', '.st list', '.st show all', '.st list all']) {
    assert.deepEqual(parsedCommand(source), { type: 'Show' }, source);
  }
  for (const source of ['.st show hp mp san', '.st list hp, mp，san', '.st show hp|mp;san']) {
    assert.deepEqual(parsedCommand(source), { type: 'Show', names: ['hp', 'mp', 'san'] }, source);
  }
  for (const source of ['.st del hp mp', '.st rm hp, mp', '.st del hp|mp']) {
    assert.deepEqual(parsedCommand(source), { type: 'Remove', names: ['hp', 'mp'] }, source);
  }
  assert.deepEqual(parsedCommand('.st show all hp'), { type: 'Show', names: ['all', 'hp'] });
  assert.deepEqual(parsedCommand('.st $[del]'), { type: 'Show', names: ['del'] });
  assert.deepEqual(parsedCommand(".st 'rm'"), { type: 'Show', names: ['rm'] });
  for (const source of ['.st del', '.st rm', '.st del hp,']) {
    assert.equal(
      parseStateCommandSyntax(source, 0)?.diagnostic?.type,
      'InvalidStateCommand',
      source,
    );
  }
});

test('supports namespaced colons, parenthesized skill names, and single-quoted identifiers', () => {
  for (const source of [
    '.st 射击:手枪:60',
    '.st 射击:手枪=60',
    '.st 射击:手枪 60',
    '.st 射击:手枪60',
    ".st '射击:手枪':60",
  ]) {
    assert.deepEqual(
      parsedAssignments(source),
      [{ type: 'Set', name: '射击:手枪', value: 60 }],
      source,
    );
  }
  assert.deepEqual(
    parsedAssignments('.st 射击:手枪:60/80 射击：步霰50 艺术(摄影)40 科学（化学）30'),
    [
      { type: 'Set', name: '射击:手枪', value: 60, max: 80 },
      { type: 'Set', name: '射击：步霰', value: 50 },
      { type: 'Set', name: '艺术(摄影)', value: 40 },
      { type: 'Set', name: '科学（化学）', value: 30 },
    ],
  );
  assert.deepEqual(parsedAssignments(".st '力量123'+=3 射击:手枪-5 艺术(摄影)+10 'hp-3'=-2"), [
    { type: 'Adjust', name: '力量123', value: 3 },
    { type: 'Adjust', name: '射击:手枪', value: -5 },
    { type: 'Adjust', name: '艺术(摄影)', value: 10 },
    { type: 'Set', name: 'hp-3', value: -2 },
  ]);
  assert.deepEqual(parsedCommand('.st show 射击:手枪 艺术(摄影)'), {
    type: 'Show',
    names: ['射击:手枪', '艺术(摄影)'],
  });
  assert.deepEqual(parsedCommand(".st del '力量123' 科学（化学）"), {
    type: 'Remove',
    names: ['力量123', '科学（化学）'],
  });
  assert.deepEqual(parsedCommand('.st 射击:手枪'), { type: 'Show', names: ['射击:手枪'] });
  for (const source of [
    ".st ' '=2",
    ".st 'unclosed=2",
    '.st 艺术(40',
    '.st 艺术()40',
    '.st (12)',
    '.st hp:1d6',
  ]) {
    assert.equal(
      parseStateCommandSyntax(source, 0)?.diagnostic?.type,
      'InvalidStateCommand',
      source,
    );
  }
});

test('single-quoted names accept curly quotes', () => {
  for (const source of [
    ".st '力量123':50",
    '.st ‘力量123’:50',
    '.st ’力量123’:50',
    ".st ‘力量123':50",
  ]) {
    assert.deepEqual(
      parsedAssignments(source),
      [{ type: 'Set', name: '力量123', value: 50 }],
      source,
    );
  }
  assert.equal(
    parseStateCommandSyntax('.st ‘力量123:50', 0)?.diagnostic?.type,
    'InvalidStateCommand',
  );
});

test('long names parse without exponential backtracking', () => {
  const name = '力'.repeat(64);
  assert.deepEqual(parsedCommand(`.st ${name}`), { type: 'Show', names: [name] });
  assert.deepEqual(parsedAssignments(`.st ${name}-1`), [{ type: 'Adjust', name, value: -1 }]);
  assert.equal(formatStIdentifier(`${name}-x`), `$[${name}-x]`);
});
