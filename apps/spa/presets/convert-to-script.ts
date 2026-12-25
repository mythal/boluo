import type { IntlShape } from 'react-intl';
import type { CountRuleOp } from '@boluo/api';
import type {
  CountRollFormula,
  FormulaRollData,
  PureRollFormula,
  RollFormula,
  ScriptRollSpec,
} from '@boluo/components/roll';
import { SCRIPT_API_VERSION } from '@boluo/components/roll';
import { childNodes, normalizeVariableLookupKey } from '@boluo/interpreter';
import {
  blankPresetDraft,
  type PresetDraft,
  readPresetDraft,
  type ScriptDraft,
  splitVariables,
  turnIntoScript,
} from './draft';

const withoutGroup = (formula: RollFormula): RollFormula =>
  formula.type === 'SubExpr' ? withoutGroup(formula.node) : formula;

const IDENTIFIER = /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u;

const property = (object: string, name: string): string =>
  IDENTIFIER.test(name) ? `${object}.${name}` : `${object}[${JSON.stringify(name)}]`;

const helperSources = (intl: IntlShape) => ({
  sum: `// ${intl.formatMessage({ defaultMessage: 'Adds up numbers' })}
function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}`,
  highest: `// ${intl.formatMessage({ defaultMessage: 'Keeps the highest dice' })}
function highest(dice, count) {
  return dice.sort((a, b) => b - a).slice(0, count);
}`,
  lowest: `// ${intl.formatMessage({ defaultMessage: 'Keeps the lowest dice' })}
function lowest(dice, count) {
  return dice.sort((a, b) => a - b).slice(0, count);
}`,
  divide: `// ${intl.formatMessage({ defaultMessage: 'Rounds down. Dividing by zero gives zero' })}
function divide(a, b) {
  return b === 0 ? 0 : Math.floor(a / b);
}`,
});
type Helper = keyof ReturnType<typeof helperSources>;

const COMPARISON: Record<CountRuleOp, string> = {
  '=': '===',
  '!=': '!==',
  '>': '>',
  '<': '<',
  '>=': '>=',
  '<=': '<=',
};

class Writer {
  readonly helpers = new Set<Helper>();
  private readonly names: ReadonlyMap<string, string>;

  constructor(params: readonly string[], states: readonly string[]) {
    this.names = new Map([
      ...states.map(
        (name) => [normalizeVariableLookupKey(name), property('states', name)] as const,
      ),
      ...params.map((name) => [normalizeVariableLookupKey(name), property('args', name)] as const),
    ]);
  }

  private call(helper: Helper, ...args: string[]): string {
    this.helpers.add(helper);
    return `${helper}(${args.join(', ')})`;
  }

  /** Returns null for the kinds of dice that only stand on their own. */
  expression(node: RollFormula): string | null {
    switch (node.type) {
      case 'Num':
        return String(node.value);
      case 'Variable':
        return this.names.get(normalizeVariableLookupKey(node.name)) ?? null;
      case 'SubExpr': {
        const inner = this.expression(node.node);
        return inner && `(${inner})`;
      }
      case 'Binary': {
        const l = this.expression(node.l);
        const r = this.expression(node.r);
        if (l === null || r === null) return null;
        if (node.op === '÷') return this.call('divide', l, r);
        return `${l} ${node.op === '×' ? '*' : node.op} ${r}`;
      }
      case 'Roll': {
        const dice = `rollDice(${node.counter}, ${node.face})`;
        if (!node.filter) {
          return node.counter === 1 ? `${dice}[0]` : this.call('sum', dice);
        }
        const [type, count] = node.filter;
        return this.call(
          'sum',
          this.call(type === 'HIGH' ? 'highest' : 'lowest', dice, String(count)),
        );
      }
      case 'FateRoll':
        return `(${this.call('sum', 'rollDice(4, 3)')} - 8)`;
      default:
        return null;
    }
  }

  private pure(node: PureRollFormula): string {
    return this.expression(withoutGroup(node)) ?? '0';
  }

  countRoll(intl: IntlShape, { counter, face, again, rules }: CountRollFormula): string {
    const text = {
      start: intl.formatMessage({ defaultMessage: 'Start with at most 64 dice' }),
      rounds: intl.formatMessage({
        defaultMessage: 'Each round rolls the dice that the last one added',
      }),
      score: intl.formatMessage({
        defaultMessage: 'Every condition that the die meets changes its score',
      }),
      tone: intl.formatMessage({ defaultMessage: 'How the die is highlighted' }),
      again: intl.formatMessage({ defaultMessage: 'A high enough die adds another one' }),
      limit: intl.formatMessage({ defaultMessage: 'At most 256 dice in total' }),
    };
    const ruleLines = rules.map(({ op, value, score }) => {
      const effect = score === 0 ? 'marked = true' : `score ${score > 0 ? '+' : '-'}= 1`;
      return `      if (value ${COMPARISON[op]} ${this.pure(value)}) ${effect};`;
    });
    const hasMark = rules.some(({ score }) => score === 0);
    const tones = `score > 0 ? 'positive' : score < 0 ? 'negative' : ${hasMark ? "marked ? 'special' : undefined" : 'undefined'}`;
    return `function roll({ args, states }) {
  const summary = [];
  let successes = 0;
  let rolled = 0;
  // ${text.start}
  let count = Math.max(0, Math.min(Math.floor(${this.pure(counter)}), 64));
${again > 0 ? `  // ${text.rounds}\n` : ''}  while (count > 0) {
    if (rolled > 0) summary.push('+');
    rolled += count;
    let added = 0;
    for (const value of rollDice(count, ${face})) {
      // ${text.score}
      let score = 0;
${hasMark ? '      let marked = false;\n' : ''}${ruleLines.join('\n')}
      // ${text.tone}
      const tone = ${tones};
      summary.push({ type: 'die', value, faces: ${face}, tone });
      successes += score;
${again > 0 ? `      // ${text.again}\n      if (value >= ${again}) added += 1;\n` : ''}    }
    // ${text.limit}
    count = Math.min(added, 256 - rolled);
  }
  return { value: successes, summary };
}`;
  }
}

const containsFudgeDice = (node: RollFormula): boolean =>
  node.type === 'FateRoll' || childNodes(node).some(containsFudgeDice);

export interface ConvertedScript {
  data: ScriptRollSpec;
  source: string;
}

/** Returns null for formulas that do not make a readable script. */
export const convertToScript = (
  intl: IntlShape,
  { params, formula }: FormulaRollData,
): ConvertedScript | null => {
  const { states } = splitVariables(formula, params);
  const writer = new Writer(
    params.map(({ name }) => name),
    states,
  );
  const root = withoutGroup(formula);
  let main: string;
  if (root.type === 'CountRoll') {
    main = writer.countRoll(intl, root);
  } else {
    const value = writer.expression(root);
    if (value === null) return null;
    const fudge = intl.formatMessage({
      defaultMessage: 'Each of the 4 Fudge dice is 1 to 3 minus 2, so take 8 off their sum',
    });
    main = `function roll({ args, states }) {
${containsFudgeDice(root) ? `  // ${fudge}\n` : ''}  const value = ${value};
  return { value };
}`;
  }
  const sources = helperSources(intl);
  const helpers = [...writer.helpers].map((helper) => sources[helper]);
  return {
    data: {
      kind: 'script',
      apiVersion: SCRIPT_API_VERSION,
      params: params.map(({ name }) => ({ name, type: 'number' })),
      states,
    },
    source: `${[main, ...helpers].join('\n\n')}\n`,
  };
};

export const blankScript = (intl: IntlShape): ScriptDraft => {
  const text = {
    input: intl.formatMessage({
      defaultMessage: 'args has the parameters, and states has the states listed above',
    }),
    output: intl.formatMessage({
      defaultMessage:
        'value is the result. Add summary for notes beside it, or detail for lines below',
    }),
  };
  return {
    statesText: '',
    source: `function roll({ args, states }) {
  // ${text.input}
  const [value] = rollDice(1, 20);
  // ${text.output}
  return { value };
}
`,
    isGenerated: true,
  };
};

export const switchToScript = (intl: IntlShape, draft: PresetDraft): PresetDraft => {
  const switched: PresetDraft = { ...draft, kind: 'script' };
  if (draft.kind === 'script' || !draft.script.isGenerated) return switched;
  const blank = blankPresetDraft();
  if (draft.params.length === 0 && draft.formula.text === blank.formula.text) {
    return { ...switched, script: blankScript(intl) };
  }
  const data = readPresetDraft(draft);
  const converted = data?.kind === 'formula' ? convertToScript(intl, data) : null;
  return converted
    ? turnIntoScript(draft, converted.data, converted.source)
    : { ...switched, script: blankScript(intl) };
};
