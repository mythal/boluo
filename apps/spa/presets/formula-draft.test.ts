import assert from 'node:assert/strict';
import test from 'node:test';
import { formatRollFormula, parseRollFormula } from '@boluo/interpreter';
import {
  blankFormula,
  draftFormula,
  editFields,
  editFormulaText,
  fieldSyntax,
  type FormulaDraft,
  type FormulaFields,
  formulaType,
  formulaUses,
  isFormOutdated,
  readFields,
  readFormulaDraft,
  renameInFormula,
  suggestParentheses,
  switchFormulaType,
} from './formula-draft';

const draft = (source: string): FormulaDraft => {
  const formula = parseRollFormula(source);
  assert.ok(formula, source);
  return draftFormula(formula);
};

const fieldsAs = <T extends FormulaFields['type']>(
  { fields }: FormulaDraft,
  type: T,
): Extract<FormulaFields, { type: T }> => {
  assert.equal(fields?.type, type);
  return fields as Extract<FormulaFields, { type: T }>;
};

test('each form writes back the expression it was read from, piece by piece', () => {
  for (const [source, type] of [
    ['(mu)d10e10s>=8', 'Pool'],
    ['5d6s>=5 f=1', 'Pool'],
    ['1d20', 'Dice'],
    ['4d6kh3+mu', 'Dice'],
    ['2d20kl1-1', 'Dice'],
    ['1d20+a-b*2', 'Dice'],
    ['coc', 'Coc'],
    ['coc 60', 'Coc'],
    ['cocb (skill+20)', 'Coc'],
    ['coc skill+20', 'Coc'],
    ['cocpp skill', 'Coc'],
  ] as const) {
    const formula = draft(source);
    assert.equal(formulaType(formula), type, source);
    assert.ok(formula.fields);
    const written = readFields(formula.fields).formula;
    assert.ok(written, source);
    assert.deepEqual(written, parseRollFormula(formula.text), source);
    const pieces = Object.values(fieldSyntax(formula.fields)).join('');
    assert.equal(pieces.replace(/ /g, ''), formula.text.replace(/ /g, ''), source);
  }
});

test('the letters of a coc check belong to its type and its bonus or penalty dice', () => {
  const syntax = (source: string) => fieldSyntax(fieldsAs(draft(source), 'Coc'));
  assert.deepEqual(syntax('coc'), { type: 'coc', subType: '', target: '' });
  assert.deepEqual(syntax('cocbb 50'), { type: 'coc', subType: 'bb', target: '50' });
  assert.deepEqual(syntax('cocp (skill+20)'), { type: 'coc', subType: 'p', target: '(skill+20)' });
});

test('expressions that no form can write are of the other type', () => {
  for (const source of [
    '2d6+1d4',
    '3#1d20',
    '(1d6+2)*5',
    '(mu)d10e10s>=8-1',
    '1d20*2',
    '60',
    'dF+1',
  ]) {
    assert.equal(formulaType(draft(source)), 'Other', source);
  }
});

test('fields that cannot be used are named', () => {
  const dice = fieldsAs(draft('4d6kh3+1'), 'Dice');
  for (const [change, name] of [
    [{ count: 'mu' }, 'count'],
    [{ count: '65' }, 'count'],
    [{ face: '0' }, 'face'],
    [{ keepCount: '5' }, 'keepCount'],
    [{ modifier: '1d4' }, 'modifier'],
    [{ modifier: '2)' }, 'modifier'],
  ] as const) {
    const { formula, invalid } = readFields({ ...dice, ...change });
    assert.equal(formula, null, JSON.stringify(change));
    assert.deepEqual([...invalid], [name], JSON.stringify(change));
  }
  const coc = fieldsAs(draft('coc 60'), 'Coc');
  assert.deepEqual([...readFields({ ...coc, target: '1d6' }).invalid], ['target']);
});

test('the target of a coc check may be a sum', () => {
  const formula = draft('coc skill');
  const edited = editFields(formula, { ...fieldsAs(formula, 'Coc'), target: 'skill+20' });
  assert.equal(edited.text, 'coc skill+20');
  assert.equal(fieldsAs(editFormulaText(edited, edited.text), 'Coc').target, 'skill+20');
});

test('typing an expression switches to its form, and keeps the form while it is unreadable', () => {
  const number = editFormulaText(blankFormula(), '1');
  assert.equal(formulaType(number), 'Pool');
  assert.ok(isFormOutdated(number));
  const typing = editFormulaText(number, '1d');
  const dice = editFormulaText(typing, '1d20');
  assert.equal(formulaType(dice), 'Dice');
  const unreadable = editFormulaText(dice, '1d20+');
  assert.equal(formulaType(unreadable), 'Dice');
  assert.equal(readFormulaDraft(unreadable), null);
});

test('switching the type starts from a parameter and comes back to the last text', () => {
  const pool = draft('(mu)d10e10s>=8');
  const dice = switchFormulaType(pool, 'Dice', 'mu');
  assert.equal(dice.text, '1d20+mu');
  const edited = editFormulaText(dice, '2d6+mu');
  const back = switchFormulaType(edited, 'Pool', 'mu');
  assert.equal(back.text, pool.text);
  assert.equal(switchFormulaType(back, 'Dice', 'mu').text, '2d6+mu');
  assert.equal(formulaType(switchFormulaType(back, 'Other')), 'Other');
  const unreadable = editFormulaText(pool, '{mu}d10s>=8');
  const returned = switchFormulaType(switchFormulaType(unreadable, 'Coc'), 'Pool');
  assert.ok(readFormulaDraft(returned));
});

test('every type starts from an expression of its own', () => {
  for (const type of ['Dice', 'Coc', 'Pool'] as const) {
    for (const param of [undefined, 'mu', '力量', 'dF', 'coc']) {
      const formula = switchFormulaType(draft('2d6+1d4'), type, param);
      assert.equal(formulaType(formula), type, `${type} ${param}`);
      assert.ok(readFormulaDraft(formula));
    }
  }
});

test('renaming reaches the form and the remembered texts', () => {
  const formula = switchFormulaType(draft('(mu)d10e10s>=8'), 'Dice');
  const signed = editFormulaText(formula, '1d20-mu');
  assert.ok(formulaUses(signed, 'mu'));
  const renamed = renameInFormula(signed, 'mu', 'lv');
  assert.equal(renamed.text, '1d20-lv');
  assert.equal(fieldsAs(renamed, 'Dice').modifier, '-lv');
  assert.equal(switchFormulaType(renamed, 'Pool').text, '(lv)d10e10s>=8');
});

test('other brackets are corrected to parentheses only if that can be read', () => {
  assert.equal(suggestParentheses('{mu}d10s>=8'), '(mu)d10s>=8');
  assert.equal(
    suggestParentheses('1d20+【力量】'),
    formatRollFormula(parseRollFormula('1d20+(力量)')!),
  );
  assert.equal(suggestParentheses('(mu)d10s>=8+'), null);
  assert.equal(suggestParentheses('{mu}d10s>=8+'), null);
});
