import assert from 'node:assert/strict';
import test from 'node:test';
import type { Formula } from './formula';
import {
  formatStAssignment,
  formatStIdentifier,
  parseStateCommandSyntax,
  readLiteralAssignmentValue,
  stateCommandBodyRanges,
  type StateAssignment,
} from './state-command';

// Literal assignments read better as plain numbers.
const summarize = (assignment: StateAssignment) => {
  const value = readLiteralAssignmentValue(assignment);
  assert.ok(value != null, JSON.stringify(assignment.expr));
  const { type, name } = assignment;
  return assignment.type === 'Set' && assignment.max !== undefined
    ? { type, name, value, max: assignment.max }
    : { type, name, value };
};
const parsedCommand = (source: string) => {
  const command = parseStateCommandSyntax(source, 0)?.command ?? null;
  return command?.type === 'Update'
    ? { ...command, assignments: command.assignments.map(summarize) }
    : command;
};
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
  for (const source of ['.st hp::20', '.st :hp=20', '.st hp:12:34', '.st $[ ]=2']) {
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
    '.st hp:12 mp=2.5',
    '.st hp:12 mp=9007199254740992',
    '.st hp:12 trailing',
    '.st hp:12 $[mp',
  ]) {
    const parsed = parseStateCommandSyntax(source, 0);
    assert.deepEqual(parsed?.diagnostic, { type: 'InvalidStateCommand' }, source);
    assert.equal(parsed?.command, null, source);
  }
});

test('an assignment without its value names the state and its operator', () => {
  for (const [source, name, operator] of [
    ['.st a=', 'a', '='],
    ['.st a = ', 'a', '='],
    ['.st hp2=', 'hp2', '='],
    ['.st 射击:手枪：', '射击:手枪', '：'],
    ['.st $[hp-3]=', 'hp-3', '='],
    ['.st a+', 'a', '+'],
    ['.st a-=', 'a', '-='],
    ['.st hp:12 mp=', 'mp', '='],
    ['.st 力量60 敏捷=', '敏捷', '='],
    ['.st 力量60敏捷=', '力量60敏捷', '='],
    ['.st hp=1\n.st mp=', 'mp', '='],
  ] as const) {
    const parsed = parseStateCommandSyntax(source, 0);
    assert.equal(parsed?.command, null, source);
    assert.deepEqual(parsed?.diagnostic, { type: 'MissingStateValue', name, operator }, source);
  }
  assert.deepEqual(parsedAssignments('.st 力量60敏捷=5'), [
    { type: 'Set', name: '力量60敏捷', value: 5 },
  ]);
  for (const source of ['.st =', '.st a=b=', '.st a=3+', '.st show a=']) {
    assert.deepEqual(
      parseStateCommandSyntax(source, 0)?.diagnostic,
      { type: 'InvalidStateCommand' },
      source,
    );
  }
  assert.equal(parseStateCommandSyntax('.status:', 0), undefined);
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

const formulaText = (node: Formula): string => {
  switch (node.type) {
    case 'Num':
      return `${node.value}`;
    case 'Variable':
      return `<${node.name}>`;
    case 'FateRoll':
      return 'dF';
    case 'Roll':
      return `${node.counter}d${node.face}${node.filter ? node.filter.join('') : ''}`;
    case 'SubExpr':
      return `[${formulaText(node.node)}]`;
    case 'Binary':
      return `(${formulaText(node.l)}${node.op}${formulaText(node.r)})`;
  }
};
const formulas = (source: string) => {
  const command = parseStateCommandSyntax(source, 0)?.command;
  if (command?.type !== 'Update') return command?.type ?? null;
  return command.assignments
    .map((item) => {
      const operator = item.type === 'Set' ? '=' : item.sign > 0 ? '+=' : '-=';
      const max = item.type === 'Set' && item.max !== undefined ? ` max ${item.max}` : '';
      return `${item.name}${operator}${formulaText(item.expr)}${max}`;
    })
    .join('; ');
};

test('assignments accept dice, arithmetic, and variables', () => {
  for (const [source, expected] of [
    ['.st san-1d6', 'san-=1d6'],
    ['.st san-d6', 'san-=1d6'],
    ['.st san-1d%', 'san-=1d100'],
    ['.st san-1-1d4', 'san-=1; san-=1d4'],
    ['.st hp-3-2', 'hp-=3; hp-=2'],
    ['.st hp-1d6+2 mp-1', 'hp-=1d6; hp+=2; mp-=1'],
    ['.st hp-1d6*2', 'hp-=(1d6×2)'],
    ['.st hp-=1d6+2', 'hp-=(1d6+2)'],
    ['.st hp-(1d6+2)', 'hp-=[(1d6+2)]'],
    ['.st hp+1d6-2', 'hp+=(1d6-2)'],
    ['.st 中毒+1d4', '中毒+=1d4'],
    ['.st luck+dF', 'luck+=dF'],
    ['.st 力量=3d6*5', '力量=(3d6×5)'],
    ['.st 力量:3d6*5', '力量=(3d6×5)'],
    ['.st 力量 3d6 * 5 敏捷 2d6', '力量=(3d6×5); 敏捷=2d6'],
    ['.st 力量3d6*5敏捷3d6*5', '力量=(3d6×5); 敏捷=(3d6×5)'],
    ['.st 射击:手枪3d6+2', '射击:手枪=(3d6+2)'],
    ['.st 力量=4d6kh3', '力量=4d6HIGH3'],
    ['.st 力量=4d6dl1', '力量=4d6HIGH3'],
    ['.st hp+2d20kh', 'hp+=2d20HIGH1'],
    ['.st 闪避=敏捷/2', '闪避=(<敏捷>÷2)'],
    ['.st 生命值=(体质+体型)/10', '生命值=([(<体质>+<体型>)]÷10)'],
    ['.st 生命值=（体质＋体型）／10', '生命值=([(<体质>+<体型>)]÷10)'],
    ['.st a=$[hp-cur]+射击:手枪', 'a=(<hp-cur>+<射击:手枪>)'],
    ['.st hp:$[mp]', 'hp=<mp>'],
    ['.st hp=-1d6', 'hp=[(0-1d6)]'],
    ['.st fate=1 a=fate', 'fate=1; a=<fate>'],
  ] as const) {
    assert.equal(formulas(source), expected, source);
  }
});

test('a slash sets the max only between two literal integers', () => {
  for (const [source, expected] of [
    ['.st 生命值:12/10', '生命值=12 max 10'],
    ['.st 生命值12/10', '生命值=12 max 10'],
    ['.st hp=10/2 + 3', 'hp=((10÷2)+3)'],
    ['.st hp 10/2 *3', 'hp=((10÷2)×3)'],
    ['.st hp=10/2 mp+3', 'hp=10 max 2; mp+=3'],
    ['.st hp=12÷2', 'hp=(12÷2)'],
    ['.st hp=1d6/2', 'hp=(1d6÷2)'],
    ['.st hp=(12)/2', 'hp=([12]÷2)'],
    ['.st san-1d6/2', 'san-=(1d6÷2)'],
    ['.st hp:12/10/5', null],
    ['.st hp12/10/5', null],
  ] as const) {
    assert.equal(formulas(source), expected, source);
  }
});

test('dice never change how plain names are read', () => {
  for (const [source, expected] of [
    ['.st 射击:手枪', 'Show'],
    ['.st 射击:手枪+5', '射击:手枪+=5'],
    ['.st 射击:手枪60', '射击:手枪=60'],
    ['.st 射击:手枪 60', '射击:手枪=60'],
    ['.st hp mp', null],
    ['.st hp: mp', null],
    ['.st hp:d6', 'hp=1d6'],
    ['.st san:d100', 'san=1d100'],
    ['.st 射击:d6mm 60', null],
    ['.st 射击:dodge60', '射击:dodge=60'],
    ['.st 射击:手枪:d6', '射击:手枪=1d6'],
    ['.st $[hp:d]=6', 'hp:d=6'],
    ['.st shield8', 'shield=8'],
    ['.st hd6', 'hd=6'],
    ['.st d:5', 'd=5'],
    ['.st 敏捷70dex70', '敏捷=70; dex=70'],
    ['.st str3d6 dex3d6', 'str=3d6; dex=3d6'],
    ['.st str3d6dex3d6', null],
    ['.st san3d6+2', 'san=(3d6+2)'],
    ['.st hp=65d6', null],
    ['.st hp=0d6', null],
    ['.st hp=3d', null],
    ['.st hp=3#1d6', null],
    ['.st hp=2d6dl2', null],
    ['.st hp=敏捷*0.5', null],
    [`.st hp=1${'+1'.repeat(100)}`, null],
    ['.st hp=1\n-2', null],
  ] as const) {
    assert.equal(formulas(source), expected, source);
  }
  assert.equal(formatStIdentifier('san3d6'), '$[san3d6]');
  assert.equal(formatStIdentifier('.r'), '$[.r]');
});

test('expression ranges point into the original source', () => {
  const source = '.st san - 1d6 mp:10/12\n  .st 力量3d6*5';
  const parsed = parseStateCommandSyntax(source.slice(1), 1);
  assert.equal(parsed, undefined);
  const command = parseStateCommandSyntax(source, 0);
  assert.ok(command?.command?.type === 'Update');
  const slice = ({ start, len }: { start: number; len: number }) =>
    source.slice(start, start + len);
  assert.deepEqual(
    command.command.assignments.map(({ exprRange }) => slice(exprRange)),
    ['1d6', '10', '3d6*5'],
  );
  assert.deepEqual(stateCommandBodyRanges(source, command.body).map(slice), [
    'san - 1d6 mp:10/12\n',
    '力量3d6*5',
  ]);
});
