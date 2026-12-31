import assert from 'node:assert/strict';
import test from 'node:test';
import type { Entity } from '@boluo/api';
import { evaluate, makeRng } from './evaluate';
import { closeUnclosedSpoilers, parseMessageContent, parseModifiers } from './message-parser';

const parse = (source: string) => {
  const result = parseMessageContent({ text: '', rest: source }, 'message');
  assert.ok(result);
  const [entities, state] = result;
  assert.equal(state.text, source);
  assert.equal(state.rest, '');
  return entities.filter((entity) => entity.type !== 'Text');
};

test('parse emphasis', () => {
  const expected: Entity[] = [
    {
      start: 6,
      len: 7,
      type: 'Emphasis',
      child: {
        type: 'Text',
        start: 7,
        len: 5,
      },
    },
  ];

  assert.deepStrictEqual(parse('hello *world*!'), expected);
});

test('arithmetic keeps left associativity and multiplication precedence', () => {
  const [entity] = parse('{20-6-2*3}');
  assert.ok(entity?.type === 'Expr');
  assert.deepEqual(entity.node, {
    type: 'Binary',
    op: '-',
    l: {
      type: 'Binary',
      op: '-',
      l: { type: 'Num', value: 20 },
      r: { type: 'Num', value: 6 },
    },
    r: {
      type: 'Binary',
      op: '×',
      l: { type: 'Num', value: 2 },
      r: { type: 'Num', value: 3 },
    },
  });
});

test('parse link', () => {
  const expected: Entity[] = [
    {
      start: 6,
      len: 27,
      type: 'Link',
      href: {
        start: 14,
        len: 18,
      },
      child: {
        type: 'Text',
        start: 7,
        len: 5,
      },
    },
  ];

  assert.deepStrictEqual(parse('hello [world](https://masiro.me/)!'), expected);
});

test('parse string', () => {
  const expected: Entity[] = [
    {
      start: 6,
      len: 6,
      type: 'Strong',
      child: {
        type: 'Text',
        start: 8,
        len: 2,
      },
    },
  ];

  assert.deepStrictEqual(parse('hello **世界**！！！！'), expected);
});

test('parse strong emphasis', () => {
  const expected: Entity[] = [
    {
      start: 6,
      len: 11,
      type: 'StrongEmphasis',
      child: {
        type: 'Text',
        start: 9,
        len: 5,
      },
    },
  ];

  assert.deepStrictEqual(parse('hello ***world***!'), expected);
});

test('parse auto link', () => {
  const expected: Entity[] = [
    {
      start: 6,
      len: 31,
      type: 'Link',
      href: {
        start: 6,
        len: 31,
      },
      child: {
        type: 'Text',
        start: 6,
        len: 31,
      },
    },
  ];

  assert.deepStrictEqual(parse('hello https://www.lightnovel.app/home'), expected);
});

test('parse code', () => {
  const inlineCode: Entity[] = [
    {
      start: 6,
      len: 6,
      type: 'Code',
      child: {
        type: 'Text',
        start: 7,
        len: 4,
      },
    },
  ];

  assert.deepStrictEqual(parse('hello `Uw U` world'), inlineCode);
  assert.deepStrictEqual(parse('hello `Uw\n U` world'), []);
  assert.deepStrictEqual(parse('文字`{1d20}`后面'), [
    {
      start: 2,
      len: 8,
      type: 'Code',
      child: {
        type: 'Text',
        start: 3,
        len: 6,
      },
    },
  ]);
});

test('parse code block', () => {
  const expected: Entity[] = [
    {
      start: 6,
      len: 10,
      type: 'CodeBlock',
      child: {
        type: 'Text',
        start: 9,
        len: 4,
      },
    },
  ];

  assert.deepStrictEqual(parse('hello ```Uw U``` world'), expected);
});

test('parse fenced code block with optional info string and without eating trailing whitespace', () => {
  const source = '```json\n{"a": 1}\n```\nnext';
  const [block] = parse(source);
  assert.deepStrictEqual(block, {
    start: 0,
    len: 20,
    type: 'CodeBlock',
    child: {
      type: 'Text',
      start: 8,
      len: 8,
    },
  });
  assert.equal(source.slice(block.child.start, block.child.start + block.child.len), '{"a": 1}');

  const compact = '```第一行\n第二行```';
  const [compactBlock] = parse(compact);
  assert.deepStrictEqual(compactBlock, {
    start: 0,
    len: compact.length,
    type: 'CodeBlock',
    child: {
      type: 'Text',
      start: 3,
      len: 7,
    },
  });

  assert.deepStrictEqual(parse('``````'), []);
  assert.deepStrictEqual(parse('```\n```'), []);
  assert.deepStrictEqual(parse('```js\n```'), []);
});

test('parse strikethrough and spoiler markup', () => {
  const strikeSource = '这是~~错字~~、~~“台词！”~~和~~a~b~~。';
  assert.deepStrictEqual(parse(strikeSource), [
    { type: 'Strike', start: 2, len: 6, child: { type: 'Text', start: 4, len: 2 } },
    { type: 'Strike', start: 9, len: 9, child: { type: 'Text', start: 11, len: 5 } },
    { type: 'Strike', start: 19, len: 7, child: { type: 'Text', start: 21, len: 3 } },
  ]);

  assert.deepStrictEqual(parse('好耶~~ 真的~~错了~~吗'), [
    { type: 'Strike', start: 7, len: 6, child: { type: 'Text', start: 9, len: 2 } },
  ]);
  assert.deepStrictEqual(parse('好耶~~，~~错了~~'), [
    { type: 'Strike', start: 5, len: 6, child: { type: 'Text', start: 7, len: 2 } },
  ]);

  const spoilerSource = '看到||真凶||和||a|b||。';
  assert.deepStrictEqual(parse(spoilerSource), [
    { type: 'Spoiler', start: 2, len: 6, child: { type: 'Text', start: 4, len: 2 } },
    { type: 'Spoiler', start: 9, len: 7, child: { type: 'Text', start: 11, len: 3 } },
  ]);

  for (const plain of [
    '嗯~~~~',
    '~~~~',
    '~~~波浪~~~',
    '好耶~~ 太棒了~~',
    '好耶~~，太棒了~~',
    '哇~~！真的~~',
    '10 ~~ 20',
    '~~ 空格 ~~',
    '||||',
    '|||剧透|||',
    '||   ||',
    '~~跨\n行~~',
    '||跨\n行||',
    '~~未闭合',
    '||未闭合',
  ]) {
    assert.deepStrictEqual(parse(plain), [], plain);
  }
});

test('closeUnclosedSpoilers masks unfinished spoilers in live previews', () => {
  const check = (source: string) => {
    const raw = parseMessageContent({ text: '', rest: source }, 'message')![0];
    return closeUnclosedSpoilers(source, raw).map((entity) =>
      entity.type === 'Spoiler'
        ? ['Spoiler', source.slice(entity.child.start, entity.child.start + entity.child.len)]
        : [entity.type, source.slice(entity.start, entity.start + entity.len)],
    );
  };

  assert.deepStrictEqual(check('我看到 ||真凶其实是管家'), [
    ['Text', '我看到 '],
    ['Spoiler', '真凶其实是管家'],
  ]);
  assert.deepStrictEqual(check('我看到 ||**真凶**是管家'), [
    ['Text', '我看到 '],
    ['Spoiler', '**真凶**是管家'],
  ]);
  assert.deepStrictEqual(check('||秘密\n普通第二行'), [
    ['Spoiler', '秘密'],
    ['Text', '\n普通第二行'],
  ]);
  assert.deepStrictEqual(check('我看到 ||'), [['Text', '我看到 ||']]);
  assert.deepStrictEqual(check('我看到 ||   '), [['Text', '我看到 ||   ']]);
  assert.deepStrictEqual(check('我看到 |||秘密'), [['Text', '我看到 |||秘密']]);
  assert.deepStrictEqual(check('`||代码` 普通'), [
    ['Code', '`||代码`'],
    ['Text', ' 普通'],
  ]);
});

test('modifiers accept case variants and preserve word boundaries', () => {
  for (const source of ['.mute', '.Mute']) {
    assert.ok(parseModifiers(source).mute);
  }
  for (const source of ['.in ', '.In ']) {
    const { inGame } = parseModifiers(source);
    assert.ok(inGame && inGame.inGame);
  }
  assert.equal(parseModifiers('.Ins').inGame, false);
});

test('roll and check modifier spellings leave the complete target as content', () => {
  for (const [source, rest, isCheck] of [
    ['.ra 侦查', '侦查', true],
    ['。RA 侦查', '侦查', true],
    ['.as @hero; .ra 侦查', '侦查', true],
    ['.ra侦查', '侦查', true],
    ['.ra60', '60', true],
    ['.rahp', 'hp', true],
    ['.rc 侦查', '侦查', true],
    ['。RC 侦查', '侦查', true],
    ['.as @hero; .rc 侦查', '侦查', true],
    ['.h .rc 侦查', '侦查', true],
    ['.rc侦查', '侦查', true],
    ['.rc60', '60', true],
    ['.rc(侦查+20)/2', '(侦查+20)/2', true],
    ['.r1d20+hp', '1d20+hp', false],
    ['.r c 侦查', 'c 侦查', false],
    ['.rcoc 60', 'coc 60', false],
    ['.rcocb60', 'cocb60', false],
    ['.rcon', 'con', false],
    ['.rc_1', 'c_1', false],
  ] as const) {
    const parsed = parseModifiers(source);
    assert.equal(parsed.isRoll, true, source);
    assert.equal(parsed.isCheck, isCheck, source);
    assert.equal(parsed.rest, rest, source);
    assert.equal(parsed.text + parsed.rest, source);
  }
});

test('parse temporary character name modifier', () => {
  const withAs = parseModifiers('.as Alice; hello world');
  assert.strictEqual(withAs.characterName, 'Alice');
  assert.deepStrictEqual(withAs.asTarget, { type: 'TemporaryName', name: 'Alice' });
  assert.strictEqual(withAs.inGame && withAs.inGame.inGame, true);
  assert.ok(withAs.modifiers.some((modifier) => modifier.type === 'As'));

  const modifiers = parseModifiers('.as   Bob the Brave;  hi');
  assert.strictEqual(modifiers.characterName, 'Bob the Brave');
  assert.strictEqual(modifiers.rest.trimStart(), 'hi');

  const chinesePunctuation = parseModifiers('.as 贝伦卡斯泰露； 泥嘻嘻');
  assert.strictEqual(chinesePunctuation.characterName, '贝伦卡斯泰露');
  assert.strictEqual(chinesePunctuation.rest.trimStart(), '泥嘻嘻');

  const withSpaces = parseModifiers('.as  Alice  Bob  ; greetings');
  assert.strictEqual(withSpaces.characterName, 'Alice  Bob');
  assert.strictEqual(withSpaces.rest.trimStart(), 'greetings');

  const newlineDelimiter = parseModifiers('.as 勇者\n战斗!');
  assert.strictEqual(newlineDelimiter.characterName, '勇者');
  assert.strictEqual(newlineDelimiter.rest.trimStart(), '战斗!');

  const newlineDelimiterAndWhitespace = parseModifiers('.as 魔女工艺掌门 玻璃匠薇儿   \n逃跑!');
  assert.strictEqual(newlineDelimiterAndWhitespace.characterName, '魔女工艺掌门 玻璃匠薇儿');
  assert.strictEqual(newlineDelimiterAndWhitespace.rest.trimStart(), '逃跑!');

  const delimiterAndNewline = parseModifiers('.as 魔女工艺掌门 玻璃匠薇儿;   \n逃跑!');
  assert.strictEqual(delimiterAndNewline.characterName, '魔女工艺掌门 玻璃匠薇儿');
  assert.strictEqual(delimiterAndNewline.rest.trimStart(), '逃跑!');

  const delimiterAndNewlineAndRest = parseModifiers('.as 魔女工艺掌门 玻璃匠薇儿;Magic\n逃跑!');
  assert.strictEqual(delimiterAndNewlineAndRest.characterName, '魔女工艺掌门 玻璃匠薇儿');
  assert.strictEqual(delimiterAndNewlineAndRest.rest.trimStart(), 'Magic\n逃跑!');
});

test('parse character reference in .as modifier', () => {
  const parsed = parseModifiers('.as @alice; hello world');
  assert.strictEqual(parsed.characterName, '');
  assert.deepStrictEqual(parsed.asTarget, {
    type: 'CharacterReference',
    identifier: 'alice',
  });
  assert.strictEqual(parsed.inGame && parsed.inGame.inGame, true);

  const identifier = `@${'a'.repeat(64)}`;
  assert.deepStrictEqual(parseModifiers(`.as ${identifier}; hello`).asTarget, {
    type: 'CharacterReference',
    identifier: 'a'.repeat(64),
  });
});

test('parse default character reference in .as modifier', () => {
  const parsed = parseModifiers('.as @; hello world');
  assert.deepStrictEqual(parsed.asTarget, { type: 'DefaultCharacter' });
  assert.strictEqual(parsed.inGame && parsed.inGame.inGame, true);
  assert.strictEqual(parseModifiers('.as @; hello world').rest.trimStart(), 'hello world');
});

test('parse .as without name acts as in-game', () => {
  const parsed = parseModifiers('.as hello');
  assert.strictEqual(parsed.inGame && parsed.inGame.inGame, true);
  assert.strictEqual(parsed.characterName, '');
  const modifiers = parseModifiers('.as some text');
  assert.strictEqual(modifiers.characterName, '');
  assert.strictEqual(modifiers.inGame && modifiers.inGame.type, 'As');
  assert.strictEqual(modifiers.rest.trimStart(), 'some text');

  const newlineBody = parseModifiers('.as\n写一些话\n换行继续写');
  assert.strictEqual(newlineBody.characterName, '');
  assert.strictEqual(newlineBody.inGame && newlineBody.inGame.type, 'As');
  assert.strictEqual(newlineBody.rest, '写一些话\n换行继续写');

  const spacedNewlineBody = parseModifiers('.as   \n写一些话');
  assert.strictEqual(spacedNewlineBody.characterName, '');
  assert.strictEqual(spacedNewlineBody.rest, '写一些话');
});

test('a name after .as cannot start with a dot, so that commands are still read', () => {
  const whispered = parseModifiers('.as .h @alice; secret');
  assert.deepEqual(whispered.whisper && whispered.whisper.usernames, ['alice']);
  assert.equal(whispered.asTarget, null);
  assert.equal(whispered.rest, 'secret');
  assert.notEqual(parseModifiers('.as 。mute hi; there').mute, false);
});

test('an overlong .as name is treated as message text', () => {
  const longText = 'a'.repeat(33);
  const modifiers = parseModifiers(`.as ${longText}\n换行继续写`);
  assert.strictEqual(modifiers.characterName, '');
  assert.strictEqual(modifiers.inGame && modifiers.inGame.type, 'As');
  assert.strictEqual(modifiers.rest, `${longText}\n换行继续写`);

  const delimited = parseModifiers(`.as ${longText}; 正文`);
  assert.strictEqual(delimited.characterName, '');
  assert.strictEqual(delimited.rest, `${longText}; 正文`);
});

test('parse roll', () => {
  assert.deepStrictEqual(parse('1d20'), []);

  const singleRoll: Entity[] = [
    {
      type: 'Expr',
      start: 0,
      len: 6,
      node: {
        counter: 1,
        face: 20,
        type: 'Roll',
      },
    },
  ];

  assert.deepStrictEqual(parse('{1d20}'), singleRoll);

  const prefixedRoll: Entity[] = [
    {
      type: 'Expr',
      start: 3,
      len: 6,
      node: {
        counter: 1,
        face: 20,
        type: 'Roll',
      },
    },
  ];

  assert.deepStrictEqual(parse('/r {1d20}'), prefixedRoll);
});

const rollNode = (source: string) => {
  const [entity] = parse(`{${source}}`);
  return entity?.type === 'Expr' ? entity.node : null;
};

test('rolls accept keep and drop modifiers and percentile dice', () => {
  const roll = (counter: number, face: number, filter?: ['HIGH' | 'LOW', number]) => ({
    type: 'Roll',
    counter,
    face,
    ...(filter ? { filter } : {}),
  });
  for (const [source, expected] of [
    ['4d6kh3', roll(4, 6, ['HIGH', 3])],
    ['4d6KL1', roll(4, 6, ['LOW', 1])],
    ['4d6dl1', roll(4, 6, ['HIGH', 3])],
    ['4d6dh1', roll(4, 6, ['LOW', 3])],
    ['2d20k', roll(2, 20, ['HIGH', 1])],
    ['2d20h', roll(2, 20, ['HIGH', 1])],
    ['2d20l', roll(2, 20, ['LOW', 1])],
    ['2d20q', roll(2, 20, ['LOW', 1])],
    ['3dk2', roll(3, 20, ['HIGH', 2])],
    ['d%', roll(1, 100)],
    ['2d%', roll(2, 100)],
  ] as const) {
    assert.deepEqual(rollNode(source), expected, source);
  }
  // Dropping every die, a word that only looks like a modifier, and a face that is cut short.
  for (const source of ['2d6dl2', 'dl', '1d12x', '1d12345']) {
    assert.equal(rollNode(source), null, source);
  }
});

test('division by zero evaluates to zero', () => {
  for (const source of ['10/0', '0/0', '(1-2)/0']) {
    const node = rollNode(source);
    assert.ok(node);
    assert.equal(evaluate(node, makeRng([0, 0, 0, 0])).value, 0, source);
  }
});

test('one-sided dice can be kept and dropped one by one', () => {
  for (const [source, value] of [
    ['4d1', 4],
    ['4d1dl1', 3],
    ['4d1kh1', 1],
  ] as const) {
    const node = rollNode(source);
    assert.ok(node);
    assert.equal(evaluate(node, makeRng([0, 0, 0, 0])).value, value, source);
  }
});

test('each whisper target is a mention that ends with a semicolon', () => {
  for (const [source, usernames, text] of [
    ['.h @alice; hi', ['alice'], 'hi'],
    ['.h@alice;hi', ['alice'], 'hi'],
    ['.rh @alice; @bob; 1d6', ['alice', 'bob'], '1d6'],
    ['.h @alice;@bob;@carol;hi', ['alice', 'bob', 'carol'], 'hi'],
    ['.h ＠alice；＠bob ；hi', ['alice', 'bob'], 'hi'],
    ['.h @小明; hi', ['小明'], 'hi'],
    ['.h @alice; @bob is lying; run', ['alice'], '@bob is lying; run'],
    ['.h @alice;\n@bob; hi', ['alice'], '@bob; hi'],
    ['.h @alice; bob; hi', ['alice'], 'bob; hi'],
  ] as const) {
    const { whisper, rest } = parseModifiers(source);
    assert.ok(whisper && whisper.hasList, source);
    assert.deepEqual([whisper.usernames, rest], [usernames, text], source);
  }
});

test('other text after a whisper command is the message', () => {
  for (const text of [
    'hi',
    '(笑)你好',
    'hi all; bye',
    '@alice is lying',
    '@alice is lying; run',
    '@alice @bob; hi',
    '@alice, @bob; hi',
    '@alice\n; hi',
    '; hi',
    '@; hi',
  ]) {
    const { whisper, rest } = parseModifiers(`.h ${text}`);
    assert.deepEqual(whisper && whisper.usernames, [], text);
    assert.equal(rest, text);
  }
});

test('an exclamation mark after a whisper command excludes the masters unless it starts the message', () => {
  for (const [source, excludesMaster, usernames, text] of [
    ['.h! @alice; hi', true, ['alice'], 'hi'],
    ['.h！@alice；hi', true, ['alice'], 'hi'],
    ['.rh! @alice; 1d6', true, ['alice'], '1d6'],
    ['.hr! @alice; 1d6', true, ['alice'], '1d6'],
    ['.h!', true, [], ''],
    ['.h! hi', true, [], 'hi'],
    ['.h @alice; hi', false, ['alice'], 'hi'],
    ['.h!(@alice) hi', true, ['alice'], 'hi'],
    ['.h!.me hi', true, [], 'hi'],
    ['.h！（笑）', false, [], '！（笑）'],
    ['.h！。。。', false, [], '！。。。'],
    ['.h !', false, [], '!'],
    ['.h！！救命', false, [], '！！救命'],
    ['.h!hi', false, [], '!hi'],
  ] as const) {
    const { whisper, rest } = parseModifiers(source);
    assert.ok(whisper, source);
    assert.deepEqual(
      [whisper.excludesMaster, whisper.usernames, rest],
      [excludesMaster, usernames, text],
      source,
    );
  }
});

test('whisper targets in brackets are still read, for editing earlier messages', () => {
  const read = (source: string) => {
    const { whisper, rest } = parseModifiers(source);
    return whisper && [whisper.usernames, rest];
  };
  assert.deepEqual(read('.h(@alice @bob) hi'), [['alice', 'bob'], 'hi']);
  assert.deepEqual(read('.rh（@alice） 1d6'), [['alice'], '1d6']);
  assert.deepEqual(read('.h() hi'), [[], 'hi']);
  assert.deepEqual(read('.h (@alice) hi'), [[], '(@alice) hi']);
  assert.deepEqual(read('.h(笑)你好'), [[], '(笑)你好']);
  assert.deepEqual(read('.h(@alice ask @bob) hi'), [[], '(@alice ask @bob) hi']);
});
