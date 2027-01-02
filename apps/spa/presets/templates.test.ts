import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { IntlShape, MessageDescriptor } from 'react-intl';
import { formatRollFormula, isPlainName, normalizeVariableLookupKey } from '@boluo/interpreter';
import { isValidPresetKey } from './draft';
import { makeRequest, runSource } from '../test-helpers/script-engine';
import { SWORD_WORLD_POWER_TABLE } from './sword-world-table';
import { presetTemplates } from './templates';

type Messages = Record<string, { message: string; description?: string }>;

const readMessages = (locale: string): Messages =>
  JSON.parse(
    readFileSync(new URL(`../../../packages/lang/src/${locale}.json`, import.meta.url), 'utf8'),
  ) as Messages;

const english = Object.entries(readMessages('en'));

const translate = (locale: string): IntlShape => {
  const messages = readMessages(locale);
  const formatMessage = ({ defaultMessage, description }: MessageDescriptor): string => {
    const found = english.find(
      ([, entry]) => entry.message === defaultMessage && entry.description === description,
    );
    assert.ok(found, `not extracted: ${JSON.stringify(defaultMessage)}`);
    return messages[found[0]]!.message;
  };
  return { formatMessage } as IntlShape;
};

const allTemplates = (locale: string) => {
  const { common, others } = presetTemplates(translate(locale));
  return [...common, ...others];
};

test('templates can be called and filled in every language', () => {
  for (const locale of ['en', 'zh_CN', 'zh_TW', 'ja_JP']) {
    const templates = allTemplates(locale);
    assert.equal(new Set(templates.map(({ key }) => key)).size, 17, locale);
    const names = templates.flatMap(({ key, aliases }) => [key, ...aliases]);
    assert.equal(new Set(names.map(normalizeVariableLookupKey)).size, names.length, locale);
    for (const name of names) assert.ok(isValidPresetKey(name), `${locale}: ${name}`);
    for (const { data } of templates) {
      for (const { name } of data.params) assert.ok(isPlainName(name), `${locale}: ${name}`);
    }
  }
});

test('templates follow the rules they are named after', () => {
  assert.deepEqual(
    allTemplates('zh_CN').flatMap(({ data }) =>
      data.kind === 'formula' ? [formatRollFormula(data.formula)] : [],
    ),
    [
      '2d20kh1+加值',
      '2d20kl1+加值',
      '6d4s=3',
      '(数量)d10e10s>=(难度)',
      '(数量)d10s>=(难度) f=1',
      '(等级)d10s<=(判定值) s=1 f=10',
      '(数量)d6s>=5 b=1',
    ],
  );
});

const scriptTemplates = (locale: string) =>
  allTemplates(locale).flatMap(({ key, data, source }) =>
    source !== undefined ? [{ key, data, source }] : [],
  );
const scripts = scriptTemplates('zh_CN');
const roll = async (key: string, args: string[], diceSeed: number, san = 50) => {
  const template = scripts.find((template) => template.key === key);
  assert.ok(template);
  const request = makeRequest(template.data, args, { san }, [diceSeed, 0, 0, 0]);
  const outcome = await runSource(template.source, request);
  assert.ok(outcome.type === 'Done', JSON.stringify(outcome));
  const summary = outcome.summary.map((item) => (item.type === 'die' ? item.value : item.text));
  const dice = outcome.detail.map((block) => {
    const lines =
      block.type === 'group' ? block.lines : block.type === 'line' ? [block.content] : [];
    return lines.flat().flatMap((item) => (item.type === 'die' ? [item.value] : []));
  });
  return { value: outcome.value, summary, dice, changes: outcome.changes };
};

test('official scripts run in every language, and roll the same', async () => {
  const args = {
    SanityCheck: ['1', '1d6'],
    TemporaryInsanity: [],
    V5: ['7', '2', '3'],
    Daggerheart: ['2', '15'],
    PbtA: ['1'],
    Blades: ['3'],
    SwordWorld: ['20', '10', '5'],
    Shinobigami: ['5'],
    DoubleCross: ['5', '8', '3'],
    DeltaGreen: ['60'],
  };
  assert.deepEqual(
    scriptTemplates('en').map(({ key }) => key),
    Object.keys(args),
  );
  for (const [index, args_] of Object.values(args).entries()) {
    const values = new Set<number>();
    for (const locale of ['en', 'zh_CN', 'zh_TW', 'ja_JP']) {
      const { data, source } = scriptTemplates(locale)[index]!;
      const outcome = await runSource(source, makeRequest(data, args_, { san: 50 }, [1, 2, 3, 4]));
      assert.ok(outcome.type === 'Done', `${locale}: ${JSON.stringify(outcome)}`);
      values.add(outcome.value);
    }
    assert.equal(values.size, 1);
  }
});

test('V5 counts pairs of tens and names the special results', async () => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 400; seed += 1) {
    const { value, summary, dice } = await roll('V5', ['5', '2', '3'], seed);
    const [ordinary, hunger] = dice as [number[], number[]];
    assert.deepEqual([ordinary.length, hunger.length], [3, 2]);
    const all = [...ordinary, ...hunger];
    const tens = all.filter((die) => die === 10).length;
    const successes = all.filter((die) => die >= 6).length + [0, 0, 2, 2, 4, 4][tens]!;
    assert.equal(value, successes);
    const result =
      successes >= 3
        ? tens < 2
          ? '成功'
          : hunger.includes(10)
            ? '失控大成功'
            : '大成功'
        : hunger.includes(1)
          ? '兽性失败'
          : '失败';
    assert.deepEqual(summary, [result]);
    seen.add(result);
  }
  assert.equal(seen.size, 5);
  // Hunger dice never add to the pool.
  assert.deepEqual(
    (await roll('V5', ['1', '3', '1'], 1)).dice.map((dice) => dice.length),
    [1],
  );
});

test('V5 rolls no dice for a pool or hunger below zero', async () => {
  const noPool = await roll('V5', ['-1', '2', '1'], 1);
  assert.deepEqual([noPool.value, noPool.summary, noPool.dice], [0, ['失败'], []]);
  const noHunger = await roll('V5', ['3', '-2', '1'], 1);
  assert.deepEqual(
    noHunger.dice.map((dice) => dice.length),
    [3],
  );
});

test('Double Cross rolls criticals again and counts 10 for each such round', async () => {
  let fumbles = 0;
  let longest = 0;
  for (let seed = 0; seed < 400; seed += 1) {
    const { value, summary, dice } = await roll('双十字', ['2', '8', '3'], seed);
    dice.slice(1).forEach((round, index) => {
      assert.equal(round.length, dice[index]!.filter((die) => die >= 8).length);
    });
    const last = Math.max(...dice.at(-1)!);
    assert.ok(last < 8);
    longest = Math.max(longest, dice.length);
    if (dice[0]!.every((die) => die === 1)) {
      fumbles += 1;
      assert.deepEqual([value, summary], [0, ['大失败']]);
    } else {
      assert.equal(value, (dice.length - 1) * 10 + last + 3);
    }
  }
  assert.ok(fumbles > 0 && longest > 2);
  assert.deepEqual((await roll('双十字', ['0', '10', '5'], 1)).value, 0);
});

test('a sanity check loses the right amount, and no more than is left', async () => {
  const seen = new Set<string>();
  for (const san of [2, 40, 60]) {
    for (let seed = 0; seed < 250; seed += 1) {
      const { value, summary, changes } = await roll('理智检定', ['1', '1d6+1'], seed, san);
      const [die, , result] = summary as [number, string, string];
      const fumble = die === 100 || (san < 50 && die >= 96);
      assert.equal(result, fumble ? '大失败' : die <= san ? '成功' : '失败');
      if (fumble) assert.equal(value, Math.min(7, san));
      else if (die <= san) assert.equal(value, 1);
      else assert.ok(value >= Math.min(2, san) && value <= Math.min(7, san));
      assert.deepEqual(changes, [{ type: 'Adjust', state: 'san', delta: -value }]);
      seen.add(`${san} ${result}`);
    }
  }
  assert.ok(seen.has('40 大失败') && seen.has('60 失败') && seen.has('60 成功'));
});

test('temporary insanity picks a symptom, rolls duration, and rolls d100 for phobia or mania', async () => {
  const expectedNames = [
    '失忆',
    '假性残疾',
    '暴力倾向',
    '偏执',
    '人际依赖',
    '昏厥',
    '逃避行为',
    '歇斯底里',
    '恐惧',
    '躁狂',
  ];
  const seen = new Set<number>();
  for (let seed = 0; seed < 200; seed += 1) {
    const { value, summary, dice, changes } = await roll('临时疯狂', [], seed);
    assert.ok(value >= 1 && value <= 10);
    assert.deepEqual(summary, [expectedNames[value - 1]]);
    assert.deepEqual(changes, []);
    const [, duration, extra] = dice;
    assert.equal(duration?.length, 1);
    assert.ok(duration[0]! >= 1 && duration[0]! <= 10);
    if (value === 9 || value === 10) {
      assert.equal(extra?.length, 1);
      assert.ok(extra[0]! >= 1 && extra[0]! <= 100);
    } else {
      assert.equal(extra, undefined);
    }
    seen.add(value);
  }
  assert.equal(seen.size, 10);
});

test('a Delta Green check names the special results', async () => {
  const seen = new Set<string>();
  for (const target of [60, 120]) {
    for (let seed = 0; seed < 600; seed += 1) {
      const { value, summary } = await roll('绿色三角洲', [String(target)], seed);
      const success = value <= target && value !== 100;
      const isSpecial = [1, 11, 22, 33, 44, 55, 66, 77, 88, 99, 100].includes(value);
      const result = success ? (isSpecial ? '大成功' : '成功') : isSpecial ? '大失败' : '失败';
      assert.deepEqual(summary, [value, `${value <= target ? '≤' : '>'} ${target}`, result]);
      if (value === 1 || value === 100) seen.add(`${value} of ${target}`);
      seen.add(result);
    }
  }
  assert.equal(seen.size, 8, [...seen].join());
});

test('Sword World looks up each roll in the power table, and rolls again on a critical', async () => {
  const table = SWORD_WORLD_POWER_TABLE.split('\n').map((row) => row.split(' ').map(Number));
  assert.equal(table.length, 101);
  // A higher power or a higher roll is never worse.
  table.forEach((row, power) => {
    assert.equal(row.length, 10);
    row.forEach((value, column) => {
      assert.ok(value >= (row[column - 1] ?? 0) && value >= (table[power - 1]?.[column] ?? 0));
    });
  });

  let failures = 0;
  let longest = 0;
  for (let seed = 0; seed < 600; seed += 1) {
    const { value, summary, dice } = await roll('剑世界', ['20', '9', '-1'], seed);
    const totals = dice.map(([a, b]) => a! + b!);
    longest = Math.max(longest, totals.length);
    assert.ok(totals.at(-1)! < 9 && totals.slice(0, -1).every((total) => total >= 9));
    if (totals[0] === 2) {
      failures += 1;
      assert.deepEqual([value, summary], [0, ['自动失败']]);
    } else {
      const damage = totals.reduce((sum, total) => sum + (table[20]![total - 3] ?? 0), 0);
      assert.deepEqual([value, summary], [damage - 1, [`${damage} - 1`]]);
    }
  }
  assert.ok(failures > 0 && longest > 2);
  for (const args of [
    ['101', '10', '0'],
    ['20', '2', '0'],
  ]) {
    await assert.rejects(roll('剑世界', args, 1));
  }
  assert.equal((await roll('剑世界', ['100', '13', '0'], 1)).dice.length, 1);
});

/** Rolls with many seeds, and returns every result that was seen. */
const outcomes = async (
  key: string,
  args: string[],
  expected: (dice: number[]) => [value: number, result: string],
) => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 600; seed += 1) {
    const { value, summary } = await roll(key, args, seed);
    const dice = summary.filter((item) => typeof item === 'number');
    assert.deepEqual([value, summary.at(-1)], expected(dice), `${key} ${dice.join()}`);
    seen.add(String(summary.at(-1)));
  }
  return [...seen].sort();
};

test('Daggerheart compares the Hope and Fear dice, and equal dice always succeed', async () => {
  const seen = await outcomes('匕首之心', ['-1', '14'], ([hope, fear]) => {
    const total = hope! + fear! - 1;
    if (hope === fear) return [total, '大成功'];
    return [total, `${total >= 14 ? '成功' : '失败'}（${hope! > fear! ? '希望' : '恐惧'}）`];
  });
  assert.equal(seen.length, 5);
  assert.deepEqual((await roll('匕首之心', ['-1', '14'], 1)).summary[4], '- 1');
});

test('PbtA has three results', async () => {
  const seen = await outcomes('PbtA', ['1'], ([a, b]) => {
    const total = a! + b! + 1;
    return [total, total >= 10 ? '完全成功' : total >= 7 ? '部分成功' : '失败'];
  });
  assert.equal(seen.length, 3);
});

test('Blades in the Dark keeps the highest die, or the lower of two without dice', async () => {
  const name = (value: number) => (value === 6 ? '完全成功' : value >= 4 ? '部分成功' : '失败');
  const seen = await outcomes('暗夜刀锋', ['3'], (dice) => {
    assert.equal(dice.length, 3);
    const highest = Math.max(...dice);
    return [highest, dice.filter((die) => die === 6).length > 1 ? '大成功' : name(highest)];
  });
  assert.equal(seen.length, 4);
  const withoutDice = await outcomes('暗夜刀锋', ['0'], (dice) => {
    assert.equal(dice.length, 2);
    return [Math.min(...dice), name(Math.min(...dice))];
  });
  assert.equal(withoutDice.length, 3);
});

test('12 always succeeds and 2 always fails in Shinobigami', async () => {
  for (const target of [1, 7, 13]) {
    const seen = await outcomes('忍神', [String(target)], ([a, b]) => {
      const total = a! + b!;
      if (total === 12) return [total, '大成功'];
      if (total === 2) return [total, '大失败'];
      return [total, total >= target ? '成功' : '失败'];
    });
    assert.equal(seen.length, target === 7 ? 4 : 3);
  }
});

// Old messages are calculated again from their seeds, so these must never change.
test('official scripts keep their results', async () => {
  assert.deepEqual(
    [
      await roll('V5', ['7', '2', '3'], 1),
      await roll('双十字', ['5', '8', '3'], 1),
      await roll('理智检定', ['1', '1d6'], 1),
      await roll('绿色三角洲', ['60'], 1),
    ],
    [
      {
        value: 5,
        summary: ['成功'],
        dice: [
          [9, 9, 9, 10, 1],
          [3, 7],
        ],
        changes: [],
      },
      {
        value: 20,
        summary: ['17 + 3'],
        dice: [
          [9, 9, 9, 10, 1],
          [3, 7, 3, 3],
        ],
        changes: [],
      },
      {
        value: 1,
        summary: [59, '> 50', '失败', '理智损失'],
        dice: [],
        changes: [{ type: 'Adjust', state: 'san', delta: -1 }],
      },
      { value: 59, summary: [59, '≤ 60', '成功'], dice: [], changes: [] },
    ],
  );
});
