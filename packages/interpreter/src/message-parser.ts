import { Err, type Result } from '@boluo/utils/result';
import { createParserCombinators, type Parser, type State } from './parser-combinator';
/* eslint-disable @typescript-eslint/no-unused-vars */
import type {
  CountRoll,
  CountRule,
  CountRuleOp,
  DiceExprNode,
  ExprOf,
  EntityOf,
  Entity,
  ExprNode,
  PureExprNode,
  PureExprOf,
  ScriptArg,
} from '@boluo/api';
import type { PureRollFormula, RollFormula, ScriptRollParam } from '@boluo/components/roll';
import { childNodes } from './child-nodes';
import { isTooComplex, MAX_DICE_COUNTER, MAX_EXPRESSION_LAYER } from './evaluate';
import { arithmetic, keepFilter, matchRoll } from './expression';
import type { NameLog } from './name-log';
import type { AsTarget, PartialCall } from './parse-result';
import { callScript, expandPreset, type Preset, type PresetIssue, type Presets } from './preset';
import { lookupVariable, readVariable, type Variables } from './variables';

// Infrastructure

export interface MessageParseEnv {
  defaultDiceFace: number;
  variables?: Variables;
  /** Callable by name in roll commands and in braces. */
  presets?: Presets;
}

export interface PresetCall {
  preset: string;
  issue: PresetIssue | null;
  partial?: {
    params: PartialCall['params'];
    restLengthAtStart: number;
    restLengthAtEnd: number;
  };
}

export interface PresetCalls {
  /** Every name that would be a call if there were a preset for it. */
  names: Set<string>;
  /** The node each call was read as. Backtracking may leave nodes that are not in the message. */
  nodes: Map<ExprNode, PresetCall>;
}

interface ParseEnv extends MessageParseEnv {
  variableMode?: 'resolve' | 'probe';
  calls?: PresetCalls;
  /** Whether a name can call a preset here. Always so in braces. */
  canCall?: boolean;
  /**
   * Arguments may have signs, such as `-1`. With `split`, more arguments follow, so ` -1` starts
   * the next one, while ` - 1` and `-1` right after a value subtract.
   */
  signs?: 'read' | 'split';
  nameLog?: NameLog;
  /** How much of the message follows the text being read, as when reading what is in braces. */
  outerRestLength?: number;
  /** After the start of a roll command, where words are most likely just text. */
  isReason?: boolean;
  dotCommandRestLength?: number;
  expressionEnd?: RegExp;
}

export type LoggingParseEnv = MessageParseEnv & Pick<ParseEnv, 'nameLog'>;

export const defaultMessageParseEnv: MessageParseEnv = {
  defaultDiceFace: 20,
};

// Parser
const { P, recursive, maybe, many, choice, regex, spaces, smallSpaces } =
  createParserCombinators<ParseEnv>();
type P<T> = Parser<T, ParseEnv>;

// Parsers

const EM_REGEX = /^\*(.+?)\*/;

const emphasis: P<Entity> = regex(EM_REGEX).then(([match, { text, rest }]) => {
  const [entire, content = ''] = match;
  const entity: EntityOf<'Emphasis'> = {
    type: 'Emphasis',
    start: text.length,
    len: entire.length,
    child: {
      type: 'Text',
      start: text.length + 1,
      len: content.length,
    },
  };
  text += entire;
  return [entity, { text, rest }];
});

const CODE_REGEX = /^`([^`\n]+)`/;
const code: P<Entity> = regex(CODE_REGEX).then(([match, { text, rest }]) => {
  const [entire, content = ''] = match;
  const entity: EntityOf<'Code'> = {
    type: 'Code',
    start: text.length,
    child: {
      type: 'Text',
      start: text.length + 1,
      len: content.length,
    },
    len: entire.length,
  };
  text += entire;
  return [entity, { text, rest }];
});

const FENCED_CODE_BLOCK_REGEX =
  /^```([^`\n]*)\n(?:((?:(?!```)[\s\S])*?)\n)?[ \t]*```(?=[ \t]*(?:\n|$))/;
const INLINE_CODE_BLOCK_REGEX = /^```\n?([\s\S]*?)\n?```/;

const codeBlock: P<Entity> = new P(({ text, rest }) => {
  if (!rest.startsWith('```') || rest.indexOf('```', 3) === -1) return null;

  // Multi-line fenced code block at line start: skips optional info string on the opening fence.
  if (/(?:^|\n)[ \t]*$/.test(text)) {
    const fenced = FENCED_CODE_BLOCK_REGEX.exec(rest);
    if (fenced != null) {
      const [entire, info = '', content = ''] = fenced;
      if (content.length === 0) return null;
      const openLen = 3 + info.length + 1;
      const entity: EntityOf<'CodeBlock'> = {
        type: 'CodeBlock',
        start: text.length,
        len: entire.length,
        child: {
          type: 'Text',
          start: text.length + openLen,
          len: content.length,
        },
      };
      return [entity, { text: text + entire, rest: rest.slice(entire.length) }];
    }
  }

  const match = INLINE_CODE_BLOCK_REGEX.exec(rest);
  if (match == null) return null;
  const [entire, content = ''] = match;
  if (content.length === 0) return null;
  const openLen = entire.startsWith('```\n') ? 4 : 3;
  const entity: EntityOf<'CodeBlock'> = {
    type: 'CodeBlock',
    start: text.length,
    len: entire.length,
    child: {
      type: 'Text',
      start: text.length + openLen,
      len: content.length,
    },
  };
  return [entity, { text: text + entire, rest: rest.slice(entire.length) }];
});

const STRONG_REGEX = /^\*\*(.+?)\*\*/;

const strong: P<Entity> = regex(STRONG_REGEX).then(([match, { text, rest }]) => {
  const [entire, content = ''] = match;
  const entity: EntityOf<'Strong'> = {
    type: 'Strong',
    start: text.length,
    len: entire.length,
    child: {
      type: 'Text',
      start: text.length + 2,
      len: content.length,
    },
  };
  text += entire;
  return [entity, { text, rest }];
});

const STRONG_EM_REGEX = /^\*\*\*(.+?)\*\*\*/;

const strongEmphasis: P<Entity> = regex(STRONG_EM_REGEX).then(([match, { text, rest }]) => {
  const [entire, content = ''] = match;

  const entity: EntityOf<'StrongEmphasis'> = {
    type: 'StrongEmphasis',
    start: text.length,
    len: entire.length,

    child: {
      type: 'Text',
      start: text.length + 3,
      len: content.length,
    },
  };

  text += entire;
  return [entity, { text, rest }];
});

// Avoids matching chat tone waves like `好耶~~ 太棒了~~`, `嗯~~，好像~~`, or `~~~波浪~~~`.
const STRIKE_REGEX = /^~~(?![\s~，。、！？；：）》」』】.,!?;:)\]}])([^\n]*?[^\s~\n])~~(?!~)/;

const strike: P<Entity> = new P(({ text, rest }) => {
  if (text.endsWith('~')) return null;
  const match = STRIKE_REGEX.exec(rest);
  if (match == null) return null;
  const [entire, content = ''] = match;
  const entity: EntityOf<'Strike'> = {
    type: 'Strike',
    start: text.length,
    len: entire.length,
    child: {
      type: 'Text',
      start: text.length + 2,
      len: content.length,
    },
  };
  return [entity, { text: text + entire, rest: rest.slice(entire.length) }];
});

const SPOILER_REGEX = /^\|\|([^|\n](?:[^\n]*?[^|\n])?)\|\|(?!\|)/;

const spoiler: P<Entity> = new P(({ text, rest }) => {
  if (text.endsWith('|')) return null;
  const match = SPOILER_REGEX.exec(rest);
  if (match == null) return null;
  const [entire, content = ''] = match;
  if (content.trim().length === 0) return null;
  const entity: EntityOf<'Spoiler'> = {
    type: 'Spoiler',
    start: text.length,
    len: entire.length,
    child: {
      type: 'Text',
      start: text.length + 2,
      len: content.length,
    },
  };
  return [entity, { text: text + entire, rest: rest.slice(entire.length) }];
});

const URL_REGEX =
  /^https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&/=]*)/;

const autoUrl: P<Entity> = regex(URL_REGEX).then(([match, { text, rest }]) => {
  const [content] = match;
  const entity: EntityOf<'Link'> = {
    type: 'Link',
    child: {
      type: 'Text',
      start: text.length,
      len: content.length,
    },
    href: {
      start: text.length,
      len: content.length,
    },
    start: text.length,
    len: content.length,
  };
  text += content;
  return [entity, { text, rest }];
});

// \d+ match digits and stop.
// \s(?=\S) match single space and stop.
// [^...]: stop characters.
const TEXT_REGEX =
  /^(?:\d+|\s(?=\S)|[，。、)）」】\]：！？]+\s*|[\s\S][^\d*`~|{【｛@[(/（#\s，。、）)」】\]：！？]*\s*)/;

const span: P<EntityOf<'Text'>> = regex(TEXT_REGEX).then(([match, { text, rest }]) => {
  const [content] = match;
  const offset = content.length;
  const entity: EntityOf<'Text'> = {
    type: 'Text',
    start: text.length,
    len: offset,
  };
  text += content;
  return [entity, { text, rest }];
});

const LINK_REGEX = /^\[(.+?)]\(([^)]+?)\)/;
const link: P<Entity> = regex(LINK_REGEX).then(([match, { text, rest }]) => {
  const [entire, content = '', link = ''] = match;
  let href: EntityOf<'Link'>['href'];
  if (link.length === 0) {
    href = link;
  } else {
    try {
      new URL(link);
      href = {
        start: text.length + entire.lastIndexOf(link),
        len: link.length,
      };
    } catch {
      href = `http://${link}`;
    }
  }

  const entity: EntityOf<'Link'> = {
    type: 'Link',
    start: text.length,
    len: entire.length,
    child: {
      type: 'Text',
      start: text.length + 1,
      len: content.length,
    },
    href,
  };
  text += entire;
  return [entity, { text, rest }];
});

const fateRoll: P<ExprOf<'FateRoll'>> = regex(/^([Ff][Aa][Tt][Ee]|dF)\b/).map(() => {
  return { type: 'FateRoll' };
});

const srRoll: P<ExprOf<'DicePool'>> = regex(/^sr(p?) {0,2}(\d+)\b/).then(([match, state]) => {
  const push = Boolean(match[1]);
  const counterStr = match[2];
  if (!counterStr) {
    return null;
  }
  const counter = parseInt(counterStr);
  if (counter < 1) {
    return null;
  }
  const node: ExprOf<'DicePool'> = {
    type: 'DicePool',
    counter,
    face: 6,
    min: 5,
    addition: push ? 6 : 0,
    fumble: 1,
    critical: 6,
  };
  return [node, state];
});

const wodRoll: P<ExprOf<'DicePool'>> = regex(/^[wW](?:_(\d))? {0,2}(\d{1,3})\b/).then(
  ([match, state], env) => {
    const addStr = match[1] || '10';
    const counterStr = match[2];
    if (!counterStr) {
      return null;
    }
    const counter = parseInt(counterStr);
    const addition = parseInt(addStr);
    if (counter < 1 || addition < 4) {
      return null;
    }
    const node: ExprOf<'DicePool'> = {
      type: 'DicePool',
      counter,
      face: 10,
      min: 8,
      addition,
      fumble: 1,
      critical: 10,
    };
    return [node, state];
  },
);

const cocRoll: P<ExprOf<'CocRoll'>> = regex(/^[Cc][Oo][Cc]([Bb][Bb]?|[Pp][Pp]?)?\b/).then(
  ([[entire, modifier], state], env) => {
    modifier = (modifier || '').toLowerCase();
    let subType: ExprOf<'CocRoll'>['subType'] = 'NORMAL';
    switch (modifier) {
      case 'p':
        subType = 'PENALTY';
        break;
      case 'pp':
        subType = 'PENALTY_2';
        break;
      case 'b':
        subType = 'BONUS';
        break;
      case 'bb':
        subType = 'BONUS_2';
        break;
    }
    const node: ExprOf<'CocRoll'> = {
      type: 'CocRoll',
      subType,
    };
    const right = smallSpaces.with(atomPure).run(state, env);
    if (right) {
      const [target, state] = right;
      node.target = target;
      return [node, state];
    }
    return [node, state];
  },
);

const roll: P<ExprOf<'Roll'>> = new P((state, env) => {
  const syntax = matchRoll(state.rest);
  if (syntax == null) return null;
  const node: ExprOf<'Roll'> = {
    type: 'Roll',
    counter: Math.max(syntax.counter ?? 1, 1),
    face: syntax.face || env.defaultDiceFace,
  };
  if (syntax.filter) {
    const filter = keepFilter(syntax.filter, node.counter);
    if (filter == null) return null;
    node.filter = filter;
  }
  return [node, { ...state, rest: state.rest.slice(syntax.text.length) }];
});

const str = (s: string, appendText = false): P<string> =>
  new P(({ text, rest }) => {
    if (!rest.startsWith(s)) {
      return null;
    }
    rest = rest.substring(s.length);
    if (appendText) {
      text += s;
    }
    return [s, { text, rest }];
  });

const num: P<ExprOf<'Num'>> = regex(/^\d{1,5}/).map(([n]): ExprOf<'Num'> => ({
  type: 'Num',
  value: Number(n),
}));

export const BARE_NAME = /^[\p{L}_][\p{L}\p{N}\p{M}_]*/u;

const variable: P<ExprOf<'Variable'>> = new P((state, env) => {
  const explicit = state.rest.match(/^\$\[([^\]\r\n]+)\]/u);
  const bare = state.rest.match(BARE_NAME);
  const match = explicit ?? bare;
  if (match == null) return null;
  const name = explicit ? explicit[1]! : match[0];
  if (!env.isReason) {
    const restLengthAtStart = state.rest.length + (env.outerRestLength ?? 0);
    env.nameLog?.push({
      place: 'Value',
      restLengthAtStart,
      restLengthAtEnd: restLengthAtStart - match[0].length,
      canBePreset: env.canCall ?? false,
    });
  }
  // Probe values only identify references in the resulting AST; they are never evaluated.
  const value =
    env.variableMode === 'probe' ? 0 : env.variables && readVariable(env.variables, name);
  if (value === undefined) return null;
  return [
    { type: 'Variable', name, value },
    { ...state, rest: state.rest.slice(match[0].length) },
  ];
});

const BRACKETS = [
  [/^\(\s*/, /^\s*\)/],
  [/^（\s*/, /^\s*）/],
  [/^\[\s*/, /^\s*]/],
] as const;

const insideBrackets = <T>(inner: P<T>, expressionEnd: RegExp): P<T> =>
  new P((state, env) =>
    inner.run(state, {
      ...env,
      ...(env.signs === 'split' ? { signs: 'read' } : {}),
      dotCommandRestLength: undefined,
      expressionEnd,
    }),
  );

const isUnnamedGroup = (node: ExprNode): boolean => node.type === 'SubExpr' && !node.name;

const grouped = <T extends ExprNode>(inner: P<T>, group: (node: T) => T): P<T> =>
  choice(
    BRACKETS.map(([open, close]) =>
      regex(open)
        .with(insideBrackets(inner, close))
        .skip(regex(close))
        .map((node) => (isUnnamedGroup(node) ? node : group(node))),
    ),
  );

const atom: P<ExprNode> = recursive(MAX_EXPRESSION_LAYER, () => {
  // A group is the number of dice if a pool follows, as in (力量+敏捷)d10s>=8.
  const groupOrPool = grouped<ExprNode>(expr, (node) => ({ type: 'SubExpr', node })).then(
    ([node, state], env): [ExprNode, State] => {
      const counter = node.type === 'SubExpr' ? node.node : node;
      if (!isPure(counter)) return [node, state];
      const pool = poolSuffix.run(state, env);
      return pool ? [{ type: 'CountRoll', counter, ...pool[0] }, pool[1]] : [node, state];
    },
  );
  return choice([
    srRoll,
    // Before ordinary dice, which would stop at the space in `6d4 s=3`.
    numberPool,
    roll,
    cocRoll,
    fateRoll,
    wodRoll,
    repeat,
    // Not the 8 of `8d10a8`, which cannot be read as dice.
    num.skip(regex(/^(?!d\d)/i)),
    groupOrPool,
    presetCall,
    variable,
  ]);
});

const SIGN = /^[-+](?=[^\s+-])/;

const signed = <T extends ExprNode>(
  operand: () => P<T>,
  negate: (node: T) => T,
): P<T | ExprOf<'Num'>> =>
  new P((state, env) => {
    const sign = env.signs && state.rest.match(SIGN)?.[0];
    const result = sign && operand().run(advance(state, 1), env);
    if (!result) return null;
    const [node, next] = result;
    if (sign === '+') return [node, next];
    return [node.type === 'Num' ? { type: 'Num', value: -node.value } : negate(node), next];
  });

const ZERO: ExprOf<'Num'> = { type: 'Num', value: 0 };

const nextArgument = new P((state, env) =>
  env.signs === 'split' && /^\s+[-+]\S/.test(state.rest) ? null : [null, state],
);

const atomPure: P<PureExprNode> = recursive(MAX_EXPRESSION_LAYER, () => {
  const subExpr = grouped<PureExprNode>(exprPure, (node) => ({ type: 'SubExpr', node }));
  const negative = signed<PureExprNode>(
    () => atomPure,
    (node) => ({ type: 'SubExpr', node: { type: 'Binary', op: '-', l: ZERO, r: node } }),
  );
  return choice<PureExprNode>([num, subExpr, variable, negative]);
});

const repeat: P<ExprNode> = regex(/^(\d{1,2})#/).then(([match, state], env) => {
  const count = parseInt(match[1]!);
  if (count === 0) {
    return null;
  }
  const result = expr.run(state, env);
  if (result == null) {
    return null;
  }
  const [node, next] = result;
  return [
    {
      type: 'Repeat',
      node,
      count,
    },
    next,
  ];
});

const lastCocRoll = (node: ExprNode): ExprOf<'CocRoll'> | null => {
  if (node.type === 'Binary') return lastCocRoll(node.r);
  const isPreset = node.type === 'SubExpr' && node.name;
  if (isPreset && node.node.type === 'CocRoll') return node.node;
  return node.type === 'CocRoll' ? node : null;
};

const isAdditive = (op: ExprOf<'Binary'>['op']): boolean => op === '+' || op === '-';
const isSum = (node: ExprNode): boolean => node.type === 'Binary' && isAdditive(node.op);

const { expr }: { expr: P<ExprNode> } = arithmetic<ExprNode, ParseEnv>(atom, (op, l, r) => {
  const coc = lastCocRoll(l);
  if (!coc?.target || !isPure(r)) return { type: 'Binary', l, r, op };
  // Only the target of a preset can already be a sum here.
  const isScaledSum = isSum(coc.target) && !isAdditive(op);
  const target: PureExprNode = isScaledSum ? { type: 'SubExpr', node: coc.target } : coc.target;
  // Preset calls are found by their node, so it has to stay the same object.
  coc.target = { type: 'Binary', l: target, r, op };
  return l;
});

const { expr: exprPure }: { expr: P<PureExprNode> } = arithmetic<PureExprNode, ParseEnv>(
  atomPure,
  (op, l, r) => ({ type: 'Binary', l, r, op }),
  { beforeAdditive: nextArgument },
);

const atomDice: P<DiceExprNode> = recursive(MAX_EXPRESSION_LAYER, () => {
  const dice = roll.then(([node, state]): [DiceExprNode, State] | null =>
    node.counter > MAX_DICE_COUNTER ? null : [node, state],
  );
  return choice<DiceExprNode>([
    dice,
    fateRoll,
    num,
    grouped<DiceExprNode>(exprDice, (node) => ({ type: 'SubExpr', node })),
    variable,
    signed<DiceExprNode>(
      () => atomDice,
      (node) => ({ type: 'SubExpr', node: { type: 'Binary', op: '-', l: ZERO, r: node } }),
    ),
  ]);
});

/** The value of a `dice` parameter. */
const { expr: exprDice }: { expr: P<DiceExprNode> } = arithmetic<DiceExprNode, ParseEnv>(
  atomDice,
  (op, l, r) => ({ type: 'Binary', l, r, op }),
  { beforeAdditive: nextArgument },
);

const advance = (state: State, length: number): State => ({
  ...state,
  rest: state.rest.slice(length),
});

interface ArgumentParser<Arg> {
  name: string;
  parser: P<Arg>;
}

const scriptArgument = ({ name, type }: ScriptRollParam): ArgumentParser<ScriptArg> => ({
  name,
  parser:
    type === 'dice'
      ? exprDice.map((value) => ({ type, name, value }))
      : exprPure.map((value) => ({ type, name, value })),
});

const ARGUMENT_GAP = /^(?:\s+|(?=[(（[]))/;

// Arguments are read without looking up states, so a missing one is reported by name
// instead of ending the call early.
const readArguments = <Arg>(
  preset: string,
  params: ReadonlyArray<ArgumentParser<Arg>>,
  state: State,
  env: ParseEnv,
): { args: Arg[]; texts: string[]; next: State; issue: PresetIssue | null } => {
  const args: Arg[] = [];
  const texts: string[] = [];
  const stop = (issue: PresetIssue | null) => ({ args, texts, next: state, issue });
  for (const [index, { name: parameter, parser }] of params.entries()) {
    const gap = state.rest.match(ARGUMENT_GAP);
    const result =
      gap &&
      parser.run(advance(state, gap[0].length), {
        defaultDiceFace: env.defaultDiceFace,
        variableMode: 'probe',
        nameLog: env.nameLog,
        outerRestLength: env.outerRestLength,
        isReason: env.isReason,
        signs: index < params.length - 1 ? 'split' : 'read',
      });
    if (result == null) return stop({ type: 'MissingArgument', preset, parameter });
    if (!argumentEnd.run(result[1], env))
      return stop({ type: 'InvalidArgument', preset, parameter });
    args.push(result[0]);
    texts.push(state.rest.slice(0, state.rest.length - result[1].rest.length).trim());
    state = result[1];
  }
  return stop(null);
};

const bindArguments = (
  preset: string,
  params: ReadonlyArray<{ name: string }>,
  args: readonly ExprNode[],
  env: ParseEnv,
): PresetIssue | null => {
  const bind = (node: ExprNode, parameter: string): PresetIssue | null => {
    if (node.type === 'Variable') {
      const value = env.variables && readVariable(env.variables, node.name);
      if (value !== undefined) {
        node.value = value;
        return null;
      }
      const isState = isPlainName(node.name) && !lookupVariable(env.presets ?? {}, node.name);
      return isState
        ? { type: 'MissingPresetState', preset, state: node.name, parameter }
        : { type: 'InvalidArgument', preset, parameter };
    }
    for (const child of childNodes(node)) {
      const issue = bind(child, parameter);
      if (issue) return issue;
    }
    return null;
  };
  for (const [index, arg] of args.entries()) {
    const issue = bind(arg, params[index]!.name);
    if (issue) return issue;
  }
  return null;
};

interface CallReading {
  result: Result<[ExprNode, State], PresetIssue>;
  partial?: Omit<NonNullable<PresetCall['partial']>, 'restLengthAtStart'>;
  hasBoundFirstArg: boolean;
}

const readCallWith = <Arg>(
  name: string,
  parsers: ReadonlyArray<ArgumentParser<Arg>>,
  nodeOf: (arg: Arg) => ExprNode,
  call: (args: Arg[]) => Result<ExprNode, PresetIssue>,
  state: State,
  env: ParseEnv,
): CallReading => {
  const { args, texts, next, issue: unread } = readArguments(name, parsers, state, env);
  const firstNode = args[0] === undefined ? undefined : nodeOf(args[0]);
  const hasBoundFirstArg =
    firstNode !== undefined && bindArguments(name, [parsers[0]!], [firstNode], env) === null;
  const issue = unread ?? bindArguments(name, parsers, args.map(nodeOf), env);
  if (issue) {
    const failed = 'parameter' in issue ? issue.parameter : null;
    const params = parsers.map((param, index) => ({
      name: param.name,
      text: param.name === failed ? null : (texts[index] ?? null),
    }));
    return {
      result: new Err(issue),
      partial: { params, restLengthAtEnd: next.rest.length },
      hasBoundFirstArg,
    };
  }
  return { result: call(args).map((node) => [node, next]), hasBoundFirstArg };
};

const UNKNOWN_PRESET_ARG: ReadonlyArray<ArgumentParser<DiceExprNode>> = [
  { name: '', parser: exprDice },
];

const readCall = ({ name, data }: Preset, state: State, env: ParseEnv): CallReading => {
  if (data == null) {
    const { args } = readArguments(name, UNKNOWN_PRESET_ARG, state, {
      ...env,
      nameLog: undefined,
    });
    const first = args[0];
    const hasBoundFirstArg =
      first !== undefined && bindArguments(name, UNKNOWN_PRESET_ARG, [first], env) === null;
    return {
      result: new Err({ type: 'UnsupportedPreset', preset: name }),
      hasBoundFirstArg,
    };
  }
  const variables = env.variables ?? {};
  return data.kind === 'script'
    ? readCallWith(
        name,
        data.params.map(scriptArgument),
        ({ value }) => value,
        (args) => callScript(name, data, args, variables),
        state,
        env,
      )
    : readCallWith(
        name,
        data.params.map((param) => ({ name: param.name, parser: exprPure })),
        (node) => node,
        (args) => expandPreset(name, data, args, variables),
        state,
        env,
      );
};

const CLOSING = /[)）\]]/;
const OPENING = /[(（[]/;
// An unreadable call takes everything up to the bracket around it, so the bracket still closes.
const unreadableLength = (rest: string): number => {
  let depth = 0;
  for (let index = 0; index < rest.length; index += 1) {
    if (OPENING.test(rest[index]!)) depth += 1;
    else if (CLOSING.test(rest[index]!) && (depth -= 1) < 0) return index;
  }
  return rest.length;
};

const fitsAsStateExpression = (state: State, env: ParseEnv): boolean => {
  if (env.expressionEnd === undefined) return true;
  const result = expr.run(state, { ...env, canCall: false, calls: undefined, nameLog: undefined });
  return result != null && env.expressionEnd.test(result[1].rest);
};

const yieldsBeforeReadingArgs = (
  preset: Preset | undefined,
  name: string,
  state: State,
  env: ParseEnv,
): boolean =>
  (preset?.data != null && preset.data.params.length === 0) ||
  fitsAsStateExpression(state, env) ||
  !ARGUMENT_GAP.test(state.rest.slice(name.length));

const presetCall: P<ExprNode> = new P((state, env) => {
  const name = state.rest.match(BARE_NAME)?.[0];
  if (name === undefined || !env.canCall || env.calls === undefined) return null;
  const isDotCommand = state.rest.length === env.dotCommandRestLength;
  const hasState = env.variables !== undefined && readVariable(env.variables, name) !== undefined;
  const preset = lookupVariable(env.presets ?? {}, name);
  const yieldsToState = !isDotCommand && hasState && (preset === undefined || preset.yieldsToState);
  if (yieldsToState && yieldsBeforeReadingArgs(preset, name, state, env)) return null;
  if (preset === undefined) {
    env.calls.names.add(name);
    return null;
  }
  const { result, partial, hasBoundFirstArg } = readCall(preset, advance(state, name.length), env);
  if (yieldsToState && !result.isOk && !hasBoundFirstArg) return null;
  env.calls.names.add(name);
  const node: ExprNode = result.isOk ? result.some[0] : { type: 'Unknown' };
  const issue = result.isOk ? null : result.err;
  env.calls.nodes.set(node, {
    preset: preset.name,
    issue,
    ...(partial && { partial: { ...partial, restLengthAtStart: state.rest.length } }),
  });
  return [node, result.isOk ? result.some[1] : advance(state, unreadableLength(state.rest))];
});

const DEFAULT_POOL_FACE = 10;
const DEFAULT_SUCCESS = 8;

// A number, or a parenthesized expression that may use character states.
const poolValue: P<PureExprNode> = choice<PureExprNode>([
  num,
  regex(/^(?=[(（[])/)
    .with(atomPure)
    .map((node) => (node.type === 'SubExpr' ? node.node : node)),
]);

// Keyed by the NFKC form, which turns fullwidth symbols into ASCII.
const COUNT_RULE_OP: Record<string, CountRuleOp> = {
  '=': '=',
  '!=': '!=',
  '≠': '!=',
  '>': '>',
  '<': '<',
  '>=': '>=',
  '≥': '>=',
  '<=': '<=',
  '≤': '<=',
};

const RULE_SCORE: Record<string, CountRule['score']> = { s: 1, f: -1, b: 0 };

const countRule: P<CountRule> = regex(/^\s*([sfb])([!！][=＝]|[>＞<＜][=＝]?|[=＝≠≥≤])/i)
  .and(poolValue)
  .map(([[, letter, symbol], value]) => ({
    op: COUNT_RULE_OP[symbol!.normalize('NFKC')]!,
    value,
    score: RULE_SCORE[letter!.toLowerCase()]!,
  }));

const wordEnd: P<unknown> = regex(/^(?![a-z\d])/i);
/** Not in the middle of 3d6 or 1.5, which would pass 3 or 1. */
const argumentEnd: P<unknown> = regex(/^(?![a-z\d]|[.．]\d)/i);

const DEFAULT_COUNT_RULE: CountRule = {
  op: '>=',
  value: { type: 'Num', value: DEFAULT_SUCCESS },
  score: 1,
};

const PURE_TYPES: ReadonlySet<ExprNode['type']> = new Set(['Num', 'Variable', 'Binary', 'SubExpr']);

export function isPure(node: ExprNode): node is PureExprNode;
export function isPure(node: RollFormula): node is PureRollFormula;
export function isPure(node: ExprNode | RollFormula): boolean;
export function isPure(node: ExprNode | RollFormula): boolean {
  return PURE_TYPES.has(node.type) && childNodes(node).every((child) => isPure(child));
}

type PoolSuffix = Pick<CountRoll, 'face' | 'again' | 'rules'>;

// Chat text may look like a pool, as in "3a12 房间", so anything doubtful is not a roll.
const isUsablePool = ({ face, again }: PoolSuffix): boolean =>
  face >= 1 && again !== 1 && again <= face;

const diceSuffix: P<PoolSuffix> = regex(/^d(\d{1,4})(?:e(\d{1,4}))?/i)
  .and(many(countRule))
  .then(([[[, face, again], rules], state]) => {
    // Without a success condition, these are ordinary dice.
    if (!rules.some(({ score }) => score > 0)) return null;
    const pool = { face: Number(face), again: Number(again ?? 0), rules };
    return isUsablePool(pool) ? [pool, state] : null;
  });

const botFace: P<number> = regex(/^\s*m(\d{1,4})/i).map(([, face]) => Number(face));

const botSuccess: P<CountRule> = regex(/^\s*([kq])/i)
  .and(poolValue)
  .map(([[, letter], value]) => ({
    op: letter!.toLowerCase() === 'k' ? '>=' : '<=',
    value,
    score: 1,
  }));

const botSuffix: P<PoolSuffix> = regex(/^a(\d{1,4})/i)
  .and(maybe(botFace))
  .and(maybe(botSuccess))
  .and(maybe(botFace))
  .then(([[[[[, again], faceBefore], success], faceAfter], state]) => {
    if (faceBefore !== null && faceAfter !== null) return null;
    const face = faceBefore ?? faceAfter ?? DEFAULT_POOL_FACE;
    if (success === null && face < DEFAULT_SUCCESS) return null;
    const pool = { face, again: Number(again), rules: [success ?? DEFAULT_COUNT_RULE] };
    return isUsablePool(pool) ? [pool, state] : null;
  });

const poolSuffix: P<PoolSuffix> = choice([diceSuffix, botSuffix]).skip(wordEnd);

const numberPool: P<ExprOf<'CountRoll'>> = choice<ExprOf<'Num'>>([
  num,
  // `d10s>=7` is a single die, like `d10`.
  regex(/^(?=d)/i).map(() => ({ type: 'Num', value: 1 })),
])
  .and(poolSuffix)
  .map(([counter, pool]) => ({ type: 'CountRoll', counter, ...pool }));

const EXPRESSION = /^{(.+?)}|^【(.+?)】|^｛(.+?)｝/;
const expression: P<Entity> = regex(EXPRESSION).then(([match, { text, rest }], env) => {
  const [entire, a, b, c] = match;
  const content = a || b || c;
  if (!content) {
    return null;
  }
  const calls: PresetCalls | undefined = env.calls && { names: env.calls.names, nodes: new Map() };
  const exprResult = expr.run(
    { text: '', rest: content },
    {
      ...env,
      calls,
      canCall: true,
      isReason: false,
      outerRestLength: rest.length + 1,
      dotCommandRestLength: undefined,
      expressionEnd: /^\s*$/,
    },
  );
  calls?.nodes.forEach(({ partial }) => {
    if (!partial) return;
    partial.restLengthAtStart += rest.length + 1;
    partial.restLengthAtEnd += rest.length + 1;
  });
  let node = exprResult?.[0];
  if (node === undefined || exprResult?.[1].rest.trim() !== '' || isTooComplex(node)) {
    const [call] = calls?.nodes.values() ?? [];
    if (call === undefined) return null;
    // Braces that call a preset are meant to be a roll, so say why they are not.
    const type = node && isTooComplex(node) ? 'TooComplexPreset' : 'UnreadableCall';
    node = { type: 'Unknown' };
    const issue = call.issue ?? { type, preset: call.preset };
    env.calls?.nodes.set(node, { ...call, issue });
  } else {
    calls?.nodes.forEach((call, node) => env.calls?.nodes.set(node, call));
  }
  const entity: EntityOf<'Expr'> = {
    type: 'Expr',
    start: text.length,
    len: entire.length,
    node,
  };
  return [entity, { text: text + entire, rest }];
});

const findCall = (node: ExprNode, calls: PresetCalls | undefined): PresetCall | undefined => {
  const call = calls?.nodes.get(node);
  if (call) return call;
  for (const child of childNodes(node)) {
    const inner = findCall(child, calls);
    if (inner) return inner;
  }
  return undefined;
};

const asEntity = (parser: P<ExprNode>): P<Entity> =>
  new P<Entity>((state, env) => {
    const result = parser.run(state, env);
    if (result == null) return null;
    const [node, { rest }] = result;
    const len = state.rest.length - rest.length;
    const span = { start: state.text.length, len };
    // Skip the whole expression, since evaluating only its tail would show a wrong result.
    const next = { text: state.text + state.rest.slice(0, len), rest };
    if (!isTooComplex(node)) return [{ type: 'Expr', ...span, node }, next];
    const call = findCall(node, env.calls);
    if (call === undefined) return [{ type: 'Text', ...span }, next];
    const unknown: ExprNode = { type: 'Unknown' };
    const issue: PresetIssue = call.issue ?? { type: 'TooComplexPreset', preset: call.preset };
    env.calls?.nodes.set(unknown, { ...call, issue });
    return [{ type: 'Expr', ...span, node: unknown }, next];
  });

const markup = choice<Entity>([
  codeBlock,
  code,
  strongEmphasis,
  strong,
  emphasis,
  strike,
  spoiler,
  link,
  autoUrl,
]);

const entity = choice<Entity>([markup, expression, span]);

const message: P<Entity[]> = many(entity).map((entityList) =>
  entityList.reduce(mergeTextEntitiesReducer, []),
);

// The rest of the message is the reason for the roll.
const rollThenMessage = (roll: P<ExprNode>): P<Entity[]> =>
  asEntity(roll)
    .and(message)
    .map(([entity, reason]) => [entity, ...reason]);

const cocCheck: P<ExprNode> = new P((state, env) =>
  atomPure.run(state, env) ? expr.run({ ...state, rest: `coc ${state.rest}` }, env) : null,
);

const checkCommand: P<Entity[]> = choice([rollThenMessage(cocCheck), message]);

// Dice with something unknown attached, as in `8d10a8`. Reading on from the middle would roll `10a8`.
const unreadableDice: P<Entity> = regex(/^\d*d\d+[a-z][a-z\d<>=≤≥≠!:]*/i).then(
  ([[text], { text: before, rest }]) => [
    { type: 'Text', start: before.length, len: text.length },
    { text: before + text, rest },
  ],
);

const rollEntity = choice<Entity>([markup, expression, asEntity(expr), unreadableDice, span]);

const rollCommand: P<Entity[]> = new P((state, env) => {
  const entities: Entity[] = [];
  for (;;) {
    const result = rollEntity.run(state, env);
    if (result == null) break;
    const [entity, next] = result;
    entities.push(entity);
    const text = state.rest.slice(0, state.rest.length - next.rest.length);
    state = next;
    const isBlank = entity.type === 'Text' && text.trim() === '';
    if (!isBlank) env = { ...env, isReason: true };
    // After a roll comes its reason, which may well mention a preset.
    if (entity.type === 'Expr' && !isPure(entity.node)) env = { ...env, canCall: false };
  }
  return [entities.reduce(mergeTextEntitiesReducer, []), state];
});

const bareCount: P<PureExprNode> = expr
  .skip(wordEnd)
  .then(([node, state]) => (isPure(node) ? [node, state] : null));

const poolCommand: P<Entity[]> = choice([
  rollThenMessage(
    bareCount.map((counter) => ({
      type: 'CountRoll',
      counter,
      face: DEFAULT_POOL_FACE,
      again: 10,
      rules: [DEFAULT_COUNT_RULE],
    })),
  ),
  rollCommand,
]);

const mergeTextEntitiesReducer = (entities: Entity[], entity: Entity) => {
  if (entity.type !== 'Text') {
    entities.push(entity);
  } else if (entities.length === 0) {
    entities.push(entity);
    return entities;
  } else {
    const last = entities[entities.length - 1]!;
    if (last.type === 'Text') {
      last.len += entity.len;
    } else {
      entities.push(entity);
    }
  }
  return entities;
};

export const parseMessageContent = (
  state: State,
  mode: 'message' | 'roll' | 'check' | 'pool' | 'preset',
  env: LoggingParseEnv = defaultMessageParseEnv,
  variableMode: 'resolve' | 'probe' = 'resolve',
  calls?: PresetCalls,
): [Entity[], State] | null => {
  const parsers = {
    message,
    roll: rollCommand,
    check: checkCommand,
    pool: poolCommand,
    preset: rollCommand,
  };
  return parsers[mode].run(state, {
    ...env,
    variableMode,
    calls,
    canCall: mode === 'roll' || mode === 'pool' || mode === 'preset',
    dotCommandRestLength: mode === 'preset' ? state.rest.length : undefined,
  });
};

const textWithMarkup: P<Entity[]> = many(choice<Entity>([markup, span]));

/** Reads a message without modifiers, commands and rolls. Text may come in several pieces. */
export const parseMarkup = (source: string): Entity[] =>
  textWithMarkup.run({ text: '', rest: source }, defaultMessageParseEnv)?.[0] ?? [];

/** Masks unclosed `||...` runs up to end-of-line as spoilers for live typing previews. */
export const closeUnclosedSpoilers = (source: string, entities: readonly Entity[]): Entity[] => {
  const result: Entity[] = [];
  let index = 0;
  let resumeAt = -1;

  while (index < entities.length) {
    const entity = entities[index]!;
    const entityEnd = entity.start + entity.len;
    if (entity.type !== 'Text') {
      result.push(entity);
      index += 1;
      resumeAt = -1;
      continue;
    }

    let cursor = resumeAt >= entity.start ? resumeAt : entity.start;
    resumeAt = -1;

    while (cursor < entityEnd) {
      const open = source.indexOf('||', cursor);
      if (open === -1 || open >= entityEnd - 1) {
        result.push({ type: 'Text', start: cursor, len: entityEnd - cursor });
        break;
      }

      if (source[open - 1] === '|' || source[open + 2] === '|') {
        let pipeEnd = open + 2;
        while (pipeEnd < entityEnd && source[pipeEnd] === '|') pipeEnd += 1;
        result.push({ type: 'Text', start: cursor, len: pipeEnd - cursor });
        cursor = pipeEnd;
        continue;
      }

      const lineBreak = source.indexOf('\n', open + 2);
      let spoilerEnd = lineBreak === -1 ? source.length : lineBreak;
      for (let look = index + 1; look < entities.length; look += 1) {
        const next = entities[look]!;
        if (next.start >= spoilerEnd) break;
        if (next.type === 'CodeBlock' || next.type === 'ComponentReport') {
          spoilerEnd = next.start;
          break;
        }
      }

      const contentStart = open + 2;
      const content = source.slice(contentStart, spoilerEnd);
      if (!/[^|\s]/.test(content)) {
        const skipTo = Math.min(entityEnd, spoilerEnd);
        result.push({ type: 'Text', start: cursor, len: skipTo - cursor });
        cursor = skipTo;
        continue;
      }

      if (open > cursor) {
        result.push({ type: 'Text', start: cursor, len: open - cursor });
      }
      result.push({
        type: 'Spoiler',
        start: open,
        len: spoilerEnd - open,
        child: { type: 'Text', start: contentStart, len: spoilerEnd - contentStart },
      });

      if (spoilerEnd <= entityEnd) {
        cursor = spoilerEnd;
      } else {
        let nextIndex = index + 1;
        while (nextIndex < entities.length) {
          const next = entities[nextIndex]!;
          if (next.start + next.len > spoilerEnd) break;
          nextIndex += 1;
        }
        index = nextIndex - 1;
        if (nextIndex < entities.length && entities[nextIndex]!.start < spoilerEnd) {
          resumeAt = spoilerEnd;
        }
        cursor = entityEnd;
      }
    }

    index += 1;
  }

  return result.reduce(mergeTextEntitiesReducer, []);
};

const UNBOUND_ENV: ParseEnv = { ...defaultMessageParseEnv, variableMode: 'probe' };

/** Reads a whole expression. The values of its variables are placeholders. */
export const parseUnboundExpression = (source: string): ExprNode | null => {
  const result = expr.run({ text: '', rest: source }, UNBOUND_ENV);
  return result?.[1].rest === '' ? result[0] : null;
};

/** Reads the value of a `dice` parameter. The values of its variables are placeholders. */
export const parseDiceArgument = (source: string): DiceExprNode | null => {
  const result = exprDice.run({ text: '', rest: source.trim() }, { ...UNBOUND_ENV, signs: 'read' });
  return result?.[1].rest === '' && !isTooComplex(result[0]) ? result[0] : null;
};

export const isPlainName = (name: string): boolean => {
  const result = expr.run({ text: '', rest: `${name} 1` }, UNBOUND_ENV);
  return result?.[0].type === 'Variable' && result[0].name === name && result[1].rest === ' 1';
};

// Quote names the expression parser would read differently, such as d20 or hp-cur.
export const formatVariableReference = (name: string): string => {
  const trimmed = name.trim();
  return parseUnboundExpression(trimmed)?.type === 'Variable' ? trimmed : `$[${trimmed}]`;
};

interface MeModifier {
  type: 'Me';
  start: number;
  len: number;
}

interface RollModifier {
  type: 'Roll';
  start: number;
  len: number;
}
interface CheckModifier {
  type: 'Check';
  start: number;
  len: number;
}
interface PoolModifier {
  type: 'Pool';
  start: number;
  len: number;
}
interface WhisperModifier {
  type: 'Whisper';
  excludesMaster: boolean;
  hasList: boolean;
  usernames: string[];
  roll?: boolean;
  start: number;
  len: number;
}

interface InGameModifier {
  type: 'InGame';
  start: number;
  len: number;
  inGame: boolean;
  characterName: string;
}

interface AsModifier {
  type: 'As';
  start: number;
  len: number;
  inGame: true;
  target: AsTarget | null;
}

interface MuteModifier {
  type: 'Mute';
  start: number;
  len: number;
}

export type Modifier =
  | MeModifier
  | RollModifier
  | CheckModifier
  | PoolModifier
  | WhisperModifier
  | MuteModifier
  | InGameModifier
  | AsModifier;

const MAX_CHARACTER_NAME_LENGTH = 32;
export const MAX_CHARACTER_IDENTIFIER_LENGTH = 64;

const meModifier: P<Modifier> = regex(/^[.。]me\b/i).then(([match, { text, rest }]) => {
  const [entire] = match;
  const modifier: MeModifier = {
    type: 'Me',
    start: text.length,
    len: entire.length,
  };
  text += entire;
  return [modifier, { text, rest }];
});

const rollModifier: P<Modifier> = regex(/^[.。]r/i).then(([match, { text, rest }]) => {
  const [entire] = match;
  const modifier: RollModifier = {
    type: 'Roll',
    start: text.length,
    len: entire.length,
  };
  text += entire;
  return [modifier, { text, rest }];
});

const checkModifier: P<Modifier> = regex(/^[.。]r(?:a|c(?![a-z_]))/i).then(
  ([match, { text, rest }]) => {
    const entire = match[0];
    return [
      { type: 'Check', start: text.length, len: entire.length },
      { text: text + entire, rest },
    ];
  },
);

const poolModifier: P<Modifier> = regex(/^[.。]ww(?![a-z_])/i).then(([match, { text, rest }]) => {
  const entire = match[0];
  return [
    { type: 'Pool', start: text.length, len: entire.length },
    { text: text + entire, rest },
  ];
});

const TARGET = String.raw`[@＠][^\s@＠;；,，()（）]+`;
// match @alice; and @alice; @bob;
const TARGET_LIST = new RegExp(`^((?:[^\\S\\n]*${TARGET}[^\\S\\n]*[;；])+)\\s*`);
// The earlier syntax, which messages written with it still have when they are edited.
const BRACKETED_TARGET_LIST = /^\(\s*((?:@\w{3,32}\s*)*)\)\s*|^（\s*((?:@\w{3,32}\s*)*)）\s*/;

const readTargetList = (text: string): { usernames: string[]; len: number } | null => {
  const match = TARGET_LIST.exec(text) ?? BRACKETED_TARGET_LIST.exec(text);
  if (match == null) return null;
  const [entire, list = '', wideList = ''] = match;
  return { usernames: (list || wideList).match(/[^\s@＠;；]+/g) ?? [], len: entire.length };
};

const WHISPER = /^[.。](?:(r)h|h(r)?)\b([!！](?=[\s@＠]|[(（]\s*[@＠]|[.。][a-z]|$))?/i;

const whisperModifier: P<WhisperModifier> = regex(WHISPER).then(([match, state]) => {
  const [entire, g1, g2, exclusion] = match;
  const rollMatch = g1 || g2 || '';
  const roll = rollMatch.toLowerCase() === 'r';
  const list = readTargetList(state.rest);
  const len = list?.len ?? 0;
  return [
    {
      type: 'Whisper',
      start: state.text.length,
      excludesMaster: exclusion != null,
      hasList: list != null,
      usernames: list?.usernames ?? [],
      roll,
      len: entire.length + len,
    },
    { text: state.text + entire + state.rest.slice(0, len), rest: state.rest.slice(len) },
  ];
});

const muteModifier: P<Modifier> = regex(/^[.。]mute\b/i).then(([match, { text, rest }]) => {
  const [entire] = match;
  const modifier: MuteModifier = {
    type: 'Mute',
    start: text.length,
    len: entire.length,
  };
  text += entire;
  return [modifier, { text, rest }];
});

const inGameModifier: P<Modifier> = regex(/^[.。]in\b/i).then(([match, { text, rest }]) => {
  const [entire] = match;

  const modifier: InGameModifier = {
    type: 'InGame',
    start: text.length,
    len: entire.length,
    inGame: true,
    characterName: '',
  };
  text += entire;
  return [modifier, { text, rest }];
});

const outGameModifier: P<Modifier> = regex(/^[.。]out\b/i).then(([match, { text, rest }]) => {
  const [entire] = match;

  const modifier: InGameModifier = {
    type: 'InGame',
    start: text.length,
    len: entire.length,
    inGame: false,
    characterName: '',
  };
  text += entire;
  return [modifier, { text, rest }];
});

const asModifier: P<Modifier> = new P(({ text, rest }) => {
  const start = text.length;
  const prefix = rest.match(/^[.。]as\b/i);
  if (!prefix) return null;
  const afterPrefix = rest.slice(prefix[0].length);
  const matchName = afterPrefix.match(/^[^\S\r\n]*([^;；\r\n]+?)[^\S\r\n]*?(?:[;；]|\r?\n)/);
  const characterName = matchName?.[1]?.trim() ?? '';
  const maxLength = characterName.startsWith('@')
    ? MAX_CHARACTER_IDENTIFIER_LENGTH + 1
    : MAX_CHARACTER_NAME_LENGTH;
  if (
    !matchName ||
    characterName === '' ||
    characterName.length > maxLength ||
    /^[.。]/.test(characterName)
  ) {
    const consumedLen = prefix[0].length;
    const modifier: AsModifier = {
      type: 'As',
      start,
      len: consumedLen,
      inGame: true,
      target: null,
    };
    return [
      modifier,
      {
        text: text + rest.slice(0, consumedLen),
        rest: rest.slice(consumedLen),
      },
    ];
  }
  const consumedLen = prefix[0].length + matchName[0].length;
  const modifier: AsModifier = {
    type: 'As',
    start,
    len: consumedLen,
    inGame: true,
    target:
      characterName === '@'
        ? { type: 'DefaultCharacter' }
        : characterName.startsWith('@')
          ? { type: 'CharacterReference', identifier: characterName.slice(1) }
          : { type: 'TemporaryName', name: characterName },
  };
  return [
    modifier,
    {
      text: text + rest.slice(0, consumedLen),
      rest: rest.slice(consumedLen),
    },
  ];
});

interface ParseModifersResult {
  text: string;
  rest: string;
  action: MeModifier | false;
  mute: MuteModifier | false;
  whisper: WhisperModifier | false;
  isRoll: boolean;
  isCheck: boolean;
  isPool: boolean;
  inGame: InGameModifier | AsModifier | false;
  isWhisper: boolean;
  as: AsModifier | false;
  characterName: string;
  asTarget: AsTarget | null;
  modifiers: Modifier[];
}

const modifiersParser: P<Modifier[]> = many(
  spaces
    .with(
      choice([
        meModifier,
        whisperModifier,
        checkModifier,
        rollModifier,
        poolModifier,
        inGameModifier,
        outGameModifier,
        asModifier,
        muteModifier,
      ]),
    )
    .skip(spaces),
);

export const parseModifiers = (
  source: string,
  env: MessageParseEnv = defaultMessageParseEnv,
): ParseModifersResult => {
  const state: State = { text: '', rest: source };

  const result = modifiersParser.run(state, env);

  if (!result) {
    throw Error('Failed to parse the source: ' + source);
  }
  const [modifiers, { text, rest }] = result;
  const action = modifiers.find((modifier) => modifier.type === 'Me') || false;
  const mute = modifiers.find((modifier) => modifier.type === 'Mute') || false;
  const asCommand = modifiers.find((modifier) => modifier.type === 'As') || false;
  const inGame = asCommand || modifiers.find((modifier) => modifier.type === 'InGame') || false;
  const isRoll = modifiers.some(
    (modifier) =>
      modifier.type === 'Roll' ||
      modifier.type === 'Check' ||
      modifier.type === 'Pool' ||
      (modifier.type === 'Whisper' && modifier.roll),
  );
  const whisper = modifiers.find((modifier) => modifier.type === 'Whisper') || false;
  const isWhisper = modifiers.some((modifier) => modifier.type === 'Whisper');
  return {
    text,
    rest,
    action,
    isRoll,
    isCheck: modifiers.some((modifier) => modifier.type === 'Check'),
    isPool: modifiers.some((modifier) => modifier.type === 'Pool'),
    isWhisper,
    mute,
    whisper,
    inGame,
    as: asCommand,
    characterName:
      asCommand && asCommand.target?.type === 'TemporaryName' ? asCommand.target.name : '',
    asTarget: asCommand ? asCommand.target : null,
    modifiers,
  };
};
