import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addParam,
  blankPresetDraft,
  draftFromPreset,
  hasDraftChanged,
  isValidPresetKey,
  moveParamUp,
  paramNameIssue,
  type PresetDraft,
  readPresetDraft,
  removeParam,
  renameParam,
  setParamType,
  splitVariables,
  turnIntoScript,
} from './draft';
import {
  editFields,
  editFormulaText,
  type FormulaDraft,
  newRule,
  readFields,
  readFormulaDraft,
} from './formula-draft';
import { intl } from '../test-helpers/intl';
import { blankScript, convertToScript, switchToScript } from './convert-to-script';
import { formatRollFormula, parseRollFormula } from '@boluo/interpreter';

const draft = (params: string[], source: string): PresetDraft =>
  draftFromPreset(
    { key: '共鸣判定', aliases: [] },
    {
      kind: 'formula',
      params: params.map((name) => ({ name })),
      formula: parseRollFormula(source)!,
    },
  );
const resonance = () => draft(['等级', '判定值'], '(等级)d10s<=(判定值) s=1 f=10');
const text = ({ text }: FormulaDraft) => text;
const fields = ({ fields }: FormulaDraft) => {
  assert.ok(fields?.type === 'Pool');
  return fields;
};

test('the form and the text describe the same formula', () => {
  const { formula } = resonance();
  assert.deepEqual(
    fields(formula).rules.map(({ score, op, value }) => [score, op, value]),
    [
      [1, '<=', '判定值'],
      [1, '=', '1'],
      [-1, '=', '10'],
    ],
  );
  const edited = editFields(formula, { ...fields(formula), counter: '等级 + 1', again: '10' });
  assert.equal(text(edited), '(等级+1)d10e10s<=(判定值) s=1 f=10');
  assert.deepEqual(readFormulaDraft(edited), parseRollFormula(text(edited)));

  const typed = editFormulaText(edited, '8d10e10s>=8 m6');
  assert.equal(readFormulaDraft(typed), null);
  assert.equal(typed.fields, edited.fields);
  const pool = editFormulaText(typed, '8d10e10s>=8');
  assert.deepEqual(
    fields(pool).rules.map(({ op, value }) => [op, value]),
    [['>=', '8']],
  );
});

test('a blank draft is a complete pool that only needs a name', () => {
  const blank = blankPresetDraft();
  assert.equal(formatRollFormula(readFormulaDraft(blank.formula)!), blank.formula.text);
  assert.ok(readPresetDraft(blank));
});

test('invalid fields leave the draft without a formula', () => {
  const { formula } = resonance();
  const base = fields(formula);
  for (const change of [
    { counter: '' },
    { counter: '1d6' },
    { face: '0' },
    { face: '4', again: '5' },
    { again: '1' },
    { again: 'x' },
    { rules: [] },
    { rules: [newRule(-1, '=', '1')] },
    { rules: [newRule(1, '=', '')] },
  ]) {
    const edited = editFields(formula, { ...base, ...change });
    assert.equal(readFormulaDraft(edited), null, JSON.stringify(change));
  }
  assert.ok(readFields({ ...base, rules: [newRule(0, '=', '1')] }).invalid.has('success'));
});

test('a formula without a form can still be edited as text', () => {
  const single = draft(['x'], '2d6+1d4+x');
  assert.equal(single.formula.fields, null);
  const edited = { ...single, formula: editFormulaText(single.formula, '2d6+1d8+x') };
  assert.ok(readPresetDraft(edited));
  const pool = editFormulaText(edited.formula, '8d10e10s>=8');
  const back = editFormulaText(pool, '2d6+1d4');
  assert.equal(editFormulaText(back, '2d6+1d4+').fields, null);
  assert.equal(hasDraftChanged(edited, single), true);
});

test('renaming a parameter renames it in the formula, even through unusable names', () => {
  let current = resonance();
  const { id } = current.params[0]!;
  for (const name of ['等', '', '1', 'd', 'L', 'Lv']) current = renameParam(current, id, name);
  assert.equal(text(current.formula), '(Lv)d10s<=(判定值) s=1 f=10');
  assert.equal(fields(current.formula).counter, 'Lv');
});

test('a formula survives turning into a script, renaming a parameter there and switching back', () => {
  const original = resonance();
  const data = readPresetDraft(original);
  assert.ok(data?.kind === 'formula');
  const converted = convertToScript(intl, data);
  assert.ok(converted);
  const script = turnIntoScript(original, converted.data, converted.source);
  assert.deepEqual(readPresetDraft(script), converted.data);
  const renamed = renameParam(script, script.params[0]!.id, 'Lv');
  const back = readPresetDraft({ ...renamed, kind: 'formula' });
  assert.ok(back?.kind === 'formula');
  assert.equal(formatRollFormula(back.formula), '(Lv)d10s<=(判定值) s=1 f=10');
  assert.deepEqual(splitVariables(back.formula, back.params), { unusedParams: [], states: [] });
});

test('renaming never merges a parameter with a state or another parameter', () => {
  const original = draft(['x', 'y'], '(x+力量)d10s<=(y)');
  const { id } = original.params[0]!;
  const passing = renameParam(original, id, '力量');
  assert.equal(text(passing.formula), text(original.formula));
  assert.equal(text(renameParam(passing, id, '力量加值').formula), '(力量加值+力量)d10s<=(y)');
  const duplicate = renameParam(original, id, 'Y');
  assert.equal(paramNameIssue(duplicate.params, duplicate.params[0]!), 'Duplicate');
  assert.equal(text(duplicate.formula), text(original.formula));
  assert.equal(readPresetDraft(duplicate), null);
});

test('names in the formula are states until they become parameters', () => {
  const original = draft(['x'], '(x+力量)d10e10s>=8');
  const formula = readFormulaDraft(original.formula)!;
  assert.deepEqual(splitVariables(formula, original.params), {
    unusedParams: [],
    states: ['力量'],
  });
  const spare = addParam(addParam(original, ' y '), '');
  assert.deepEqual(splitVariables(formula, spare.params).unusedParams, ['y']);
  const added = addParam(original, '力量');
  assert.deepEqual(splitVariables(formula, added.params).states, []);
  const removed = removeParam(added, added.params[0]!.id);
  assert.deepEqual(splitVariables(formula, removed.params).states, ['x']);
  assert.deepEqual(
    moveParamUp(added, added.params[1]!.id).params.map(({ name }) => name),
    ['力量', 'x'],
  );
});

test('only a difference that would be saved counts as a change', () => {
  const original = resonance();
  const respaced = editFormulaText(original.formula, '(等级) d10s<=(判定值) s=1 f=10');
  assert.equal(readFormulaDraft(respaced), null);
  const sameTree = editFormulaText(original.formula, '（等级）d10 s<=(判定值) s = 1');
  assert.equal(hasDraftChanged({ ...original, formula: sameTree }, original), true);
  const spelled = editFormulaText(original.formula, '（等级）D10 S≤(判定值)s＝1f=10');
  assert.equal(hasDraftChanged({ ...original, formula: spelled }, original), false);
  assert.equal(hasDraftChanged({ ...original, aliases: ['gm'] }, original), true);
  assert.equal(hasDraftChanged(addParam(original, 'x'), original), true);
});

test('preset names must be callable', () => {
  for (const name of ['共鸣判定', 'WoD', 'level_2'])
    assert.equal(isValidPresetKey(name), true, name);
  for (const name of ['', 'w8', 'coc', 'd20', '2x', 'hp:满', 'a b', 'x'.repeat(65)]) {
    assert.equal(isValidPresetKey(name), false, name);
  }
});

test('a script keeps its parameters, states and source through the draft', () => {
  const data = {
    kind: 'script',
    apiVersion: 1,
    params: [
      { name: '成功', type: 'number' },
      { name: '失败', type: 'dice' },
    ],
    states: ['san', 'hp'],
  } as const;
  const original = draftFromPreset(
    { key: '理智检定', aliases: [] },
    { ...data, params: [...data.params], states: [...data.states] },
    'source',
  );
  assert.deepEqual(readPresetDraft(original), data);
  assert.equal(hasDraftChanged(original, original), false);
  const [first] = original.params;
  assert.ok(first);
  const changes: PresetDraft[] = [
    { ...original, script: { ...original.script, source: 'other' } },
    { ...original, script: { ...original.script, statesText: 'san' } },
    setParamType(original, first.id, 'dice'),
  ];
  for (const change of changes) assert.equal(hasDraftChanged(change, original), true);
});

test('a script cannot be saved without source, or with unusable states', () => {
  const blank: PresetDraft = switchToScript(intl, blankPresetDraft());
  const read = (script: Partial<PresetDraft['script']>) =>
    readPresetDraft({ ...blank, script: { ...blank.script, ...script } });
  assert.ok(read({}));
  assert.deepEqual(read({ statesText: ' hp，san、力量 ' }), {
    ...read({}),
    states: ['hp', 'san', '力量'],
  });
  assert.equal(read({ statesText: 'hp HP' }), null);
  assert.equal(read({ statesText: 'hp, HP' }), null);
  assert.equal(read({ source: ' ' }), null);
  assert.equal(read({ source: '。'.repeat(22_000) }), null);
});

test('parameters are numbers in code written from the formula', () => {
  const blank = blankPresetDraft();
  const formula = editFormulaText(blank.formula, '1d20+dmg');
  const script = switchToScript(intl, addParam({ ...blank, formula }, 'dmg'));
  const dice = setParamType(script, script.params[0]!.id, 'dice');
  const again = switchToScript(intl, { ...dice, kind: 'formula' });
  assert.match(again.script.source, /args\.dmg/);
  assert.deepEqual(
    again.params.map(({ id, name, type }) => ({ id, name, type })),
    [{ id: script.params[0]!.id, name: 'dmg', type: 'number' }],
  );
});

test('switching to a script shows the formula as code until the code is edited', () => {
  const blank = blankPresetDraft();
  assert.deepEqual(switchToScript(intl, blank).script, blankScript(intl));

  const original = resonance();
  const script = switchToScript(intl, original);
  const data = readPresetDraft(original);
  assert.ok(data?.kind === 'formula');
  assert.equal(script.script.source, convertToScript(intl, data)?.source);
  assert.deepEqual(readPresetDraft(script), convertToScript(intl, data)?.data);

  const changed: PresetDraft = {
    ...script,
    kind: 'formula',
    formula: editFormulaText(script.formula, '(等级)d6s>=5'),
  };
  const followed = switchToScript(intl, changed);
  assert.notEqual(followed.script.source, script.script.source);

  const written = { ...followed.script, source: 'mine', isGenerated: false };
  assert.equal(switchToScript(intl, { ...changed, script: written }).script, written);

  const unreadable = { ...changed, formula: editFormulaText(changed.formula, 'coc 50') };
  assert.equal(switchToScript(intl, unreadable).script.source, blankScript(intl).source);
});
