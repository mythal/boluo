import type { Operator } from '@boluo/api';
import { childNodes } from './child-nodes';
import { isTooComplex, MAX_DICE_COUNTER, MAX_EXPRESSION_LAYER } from './evaluate';
import { arithmetic, keepFilter, matchRoll } from './expression';
import type { Formula } from './formula';
import { createParserCombinators, Parser } from './parser-combinator';
import type { NameLog, StateNamePlace } from './name-log';

type Env = NameLog | undefined;

export interface SourceRange {
  start: number;
  len: number;
}

interface LocatedFormula {
  expr: Formula;
  exprRange: SourceRange;
}
type BoundedFormula = LocatedFormula & { max?: number };
type NamelessAssignment =
  (BoundedFormula & { type: 'Set' }) | (LocatedFormula & { type: 'Adjust'; sign: 1 | -1 });
export type StateAssignment = { name: string } & NamelessAssignment;

export type StateCommand =
  | { type: 'Show'; names?: [string, ...string[]] }
  | { type: 'Update'; assignments: [StateAssignment, ...StateAssignment[]] }
  | { type: 'Remove'; names: [string, ...string[]] };

const { choice, recursive, many, many1, maybe, regex, spaces, end } =
  createParserCombinators<Env>();

const prefix = spaces.with(regex(/^[.。]st/i, true));
const quoted = (pattern: RegExp) =>
  regex(pattern, true).then(([[, name], state]) => {
    const trimmed = name!.trim();
    return trimmed ? [trimmed, state] : null;
  });
const quotedName = choice([
  // match $[hp:满], $[hp-3]
  quoted(/^\$\[([^\]\r\n]+)\]/u),
  // match '力量123', '射击:手枪'. Phone keyboards may turn either quote into a curly one.
  quoted(/^['‘’]([^'‘’\r\n]+)['‘’]/u),
]);

const NAME_CHAR = String.raw`\p{L}\p{N}\p{M}\p{So}.。_%?？、・—`;

const matchText = (pattern: RegExp) => regex(pattern, true).map(([matched]) => matched);
const concat = (parts: Parser<string[], Env>) => parts.map((texts) => texts.join(''));

const nameChars = matchText(new RegExp(`^[${NAME_CHAR}]+`, 'u'));
const compactNameChars = matchText(/^[\p{L}\p{M}_]+/u);
// Dice win over a sub-name, so hp:d6 rolls instead of naming hp:d.
const subNameStart = matchText(/^(?!d[\d%]|dF(?![\p{L}\p{N}\p{M}_]))[\p{L}\p{M}_]/iu);
const parenthesized = matchText(
  new RegExp(String.raw`^(?:\([${NAME_CHAR}-]+\)|（[${NAME_CHAR}-]+）)`, 'u'),
);
const namespaceColon = matchText(/^[:：]/);

const nameSegment = (start: Parser<string, Env>, chars: Parser<string, Env>) =>
  concat(start.and(concat(many(choice([chars, parenthesized])))));
const subName = (segment: Parser<string, Env>) => concat(namespaceColon.and(segment));

// Quotes are needed for a name containing dice, as in 力量3d6, or starting like a command, as in .r
const unambiguous = (name: Parser<string, Env>) =>
  name.then(([matched, state]) => (/\dd[\d%]|^[.。]/i.test(matched) ? null : [matched, state]));
// match hp, hp2, 艺术(摄影)
const unquotedName = unambiguous(nameSegment(nameChars, nameChars));
// match 射击:手枪; a sub-name cannot start with a digit, so hp:12 stays an assignment
const namespacedName = unambiguous(
  concat(unquotedName.and(concat(many1(subName(nameSegment(subNameStart, nameChars)))))),
);
const anyName = choice([quotedName, namespacedName, unquotedName]);
const nameAt = (place: StateNamePlace) =>
  new Parser<string, Env>((state, log) => {
    const result = anyName.run(state, log);
    if (result) {
      log?.push({
        place,
        restLengthAtStart: state.rest.length,
        restLengthAtEnd: result[1].rest.length,
        canBePreset: false,
      });
    }
    return result;
  });

const unsignedNumber = regex(/^(?:\d+(?:\.\d+)?|\.\d+)/, true).map(([value]) => Number(value));
const sign = regex(/^[+＋－−-]/, true).map(([char]): 1 | -1 =>
  char === '+' || char === '＋' ? 1 : -1,
);
const number = maybe(sign)
  .and(unsignedNumber)
  .map(([sign, value]) => (sign ?? 1) * value);
const requiredSpaces = regex(/^\s+/, true);

const roll = new Parser<Formula, Env>((state) => {
  const syntax = matchRoll(state.rest);
  if (syntax?.face == null) return null;
  const { text, face, counter: explicitCounter } = syntax;
  const counter = explicitCounter ?? 1;
  if (counter < 1 || counter > MAX_DICE_COUNTER || face < 1) return null;
  const filter = syntax.filter && keepFilter(syntax.filter, counter);
  if (filter === null || (filter && filter[1] < 1)) return null;
  return [
    { type: 'Roll', counter, face, ...(filter ? { filter } : {}) },
    { text: state.text + text, rest: state.rest.slice(text.length) },
  ];
});
const fateRoll = regex(/^dF(?![\p{L}\p{N}\p{M}_])/u, true).map((): Formula => ({
  type: 'FateRoll',
}));
const dice = choice<Formula>([roll, fateRoll]);

const binary = (op: Operator, l: Formula, r: Formula): Formula => ({ type: 'Binary', op, l, r });
const makeFormula = (space: RegExp) => {
  const atom: Parser<Formula, Env> = recursive<Formula>(MAX_EXPRESSION_LAYER, () => {
    const gap = regex(space, true);
    const group = (open: RegExp, close: RegExp): Parser<Formula, Env> =>
      regex(open, true).skip(gap).with(formula.expr).skip(gap).skip(regex(close, true));
    return choice<Formula>([
      dice,
      unsignedNumber.map((value) => ({ type: 'Num', value })),
      choice<Formula>([group(/^\(/, /^\)/), group(/^（/, /^）/)]).map((node) =>
        node.type === 'SubExpr' ? node : { type: 'SubExpr', node },
      ),
      sign.and(atom).map(([sign, node]) => {
        if (sign > 0) return node;
        if (node.type === 'Num') return { type: 'Num', value: 0 - node.value };
        return { type: 'SubExpr', node: binary('-', { type: 'Num', value: 0 }, node) };
      }),
      nameAt('Value').map((name) => ({ type: 'Variable', name })),
    ]);
  });
  const formula = arithmetic<Formula, Env>(atom, binary, {
    additive: /^[-+＋－−]/,
    multiplicative: /^[*×÷/＊／]/,
    space,
  });
  return formula;
};
// Line breaks separate assignments, so a formula never continues on the next line.
const formula = makeFormula(/^[^\S\r\n]*/);
// In 力量3d6*5敏捷70 a formula ends at the first character that cannot continue it.
const tightFormula = makeFormula(/^/);

const located = (expr: Parser<Formula, Env>) =>
  new Parser<LocatedFormula, Env>((state, env) => {
    const result = expr.run(state, env);
    if (result == null) return null;
    const [node, next] = result;
    const start = state.text.length;
    return [{ expr: node, exprRange: { start, len: next.text.length - start } }, next];
  });

// match 12/20, but read 10/2 + 3 as a formula, and leave 12/20/2 to be rejected
const slash = regex(/^[^\S\r\n]*[/／][^\S\r\n]*/, true);
const boundedValue = located(number.map((value) => ({ type: 'Num', value })))
  .skip(slash)
  .and(number)
  .skip(regex(/^(?![^\S\r\n]*[-+＋－−*×÷/＊／])/))
  .map(([value, max]) => ({ ...value, max }));
const literalChain = number.skip(slash).skip(number).skip(slash).skip(number);
const assignedValue = (formula: Parser<Formula, Env>, after: Parser<unknown, Env>) =>
  new Parser<BoundedFormula, Env>((state, env) => {
    if (literalChain.run(state, env)) return null;
    return boundedValue.skip(after).run(state, env) ?? located(formula).skip(after).run(state, env);
  });

// Digits end a compact name: 力量60, 艺术(摄影)40, 射击:手枪60
const compactSegment = nameSegment(compactNameChars, compactNameChars);
const compactSubName = subName(nameSegment(subNameStart, compactNameChars));
const compactAssignmentName = concat(compactSegment.and(concat(many(compactSubName))));

// Explicit and spaced assignments need a separator before the next item.
// This prevents hp=2mp=3 from becoming two assignments.
const itemBoundary = regex(/^(?=[\s,，;；|]|$)/);
// After a colon or a space, a bare word is more likely a name than a variable: 射击:手枪, hp mp.
const formulaStart = choice<unknown>([dice, regex(/^[\d.+＋－−\-(（'‘’]|^\$\[/)]);
const lookahead = (parser: Parser<unknown, Env>) =>
  new Parser<null, Env>((state, env) => (parser.run(state, env) ? [null, state] : null));

const set = (value: BoundedFormula): NamelessAssignment[] => [{ type: 'Set', ...value }];
const adjustment = located(formula.term);
// Reads the name once and then tries each form, since a pasted sheet may hold dozens of items.
const named = (name: Parser<string, Env>, forms: Parser<NamelessAssignment[], Env>) =>
  name.and(forms).map(([name, items]) => items.map((item): StateAssignment => ({ name, ...item })));
const assignment = choice<StateAssignment[]>([
  named(
    nameAt('Update'),
    choice<NamelessAssignment[]>([
      // match hp:12, hp:12/20, hp=-2, 闪避=敏捷/2, hp:3d6*5, '力量123':50, 射击:手枪:60/80
      spaces
        .with(
          choice<unknown>([
            regex(/^[=＝]\s*/, true),
            regex(/^[:：]\s*/, true).skip(lookahead(formulaStart)),
          ]),
        )
        .with(assignedValue(formula.expr, itemBoundary))
        .map(set),
      // match hp+2, hp += 1d6-1, hp-=1d6+2; the whole formula is added or subtracted
      spaces
        .with(
          choice<1 | -1>([
            regex(/^[+＋][=＝]?/, true).map(() => 1),
            regex(/^[-－−][=＝]/, true).map(() => -1),
          ]),
        )
        .skip(spaces)
        .and(located(formula.expr))
        .skip(itemBoundary)
        .map(([sign, value]) => [{ type: 'Adjust', sign, ...value }]),
      // match hp-3, hp - 1d6+2; like in arithmetic, each term applies on its own
      spaces
        .with(regex(/^[-－−]/, true))
        .skip(spaces)
        .with(adjustment)
        .and(many(formula.additiveOperator.and(adjustment)))
        .skip(itemBoundary)
        .map(([first, rest]) => [
          { type: 'Adjust', sign: -1, ...first },
          ...rest.map(([op, value]): NamelessAssignment => ({
            type: 'Adjust',
            sign: op === '+' ? 1 : -1,
            ...value,
          })),
        ]),
      // match hp 12, hp 12/20, 射击:手枪 3d6
      requiredSpaces
        .skip(lookahead(formulaStart))
        .with(assignedValue(formula.expr, itemBoundary))
        .map(set),
    ]),
  ),
  // match 力量60, 力量3d6*5, 生命值12/10, 艺术(摄影)40, 射击:手枪60
  // A sign belongs to an adjustment; do not reinterpret it as a compact assignment on backtracking.
  // str3d6dex3d6 is ambiguous, so reject it instead of splitting it into str3 d6 dex3 d6.
  named(
    compactAssignmentName,
    lookahead(regex(/^[\d.]/))
      .with(assignedValue(tightFormula.expr, regex(/^(?!d[\d%])/i)))
      .map(set),
  ),
]);

const assignmentSeparator = regex(/^(?:[^\S\n]*[,，;；|])?(?:\s*\n[^\S\n]*[.。]st)*\s*/i, true);
const nameListSeparator = regex(/^(?:[^\S\n]*[,，;；|]\s*|\s+)/, true);
const nameList = nameAt('Existing')
  .and(many(nameListSeparator.with(nameAt('Existing'))))
  .map(([first, rest]): [string, ...string[]] => [first, ...rest]);

const SUBCOMMAND_RE = /^(?:show|list|del|rm)$/i;
const bareShowName = choice([
  quotedName,
  namespacedName,
  unquotedName.then(([name, state]) => (SUBCOMMAND_RE.test(name) ? null : [name, state])),
]);

const commands: Parser<StateCommand, Env>[] = [
  // match .st, .st show, .st list, .st show all, .st list all
  regex(/^(?:(?:show|list)(?:\s+all)?)?$/i, true).map(() => ({ type: 'Show' })),
  // match .st show hp mp, .st list hp, .st del hp mp, .st rm hp mp
  regex(/^(show|list|del|rm)/i, true)
    .skip(requiredSpaces)
    .and(nameList)
    .map(([[, subcommand], names]) => {
      const normalized = subcommand!.toLowerCase();
      return {
        type: normalized === 'show' || normalized === 'list' ? 'Show' : 'Remove',
        names,
      };
    }),
  // match .sthp12, .st 力量60敏捷70, .st hp:12, mp-3
  many1(assignment.skip(assignmentSeparator)).map(([first, ...rest]) => ({
    type: 'Update',
    assignments: [first, ...rest].flat() as [StateAssignment, ...StateAssignment[]],
  })),
  bareShowName.map((name) => ({ type: 'Show', names: [name] })), // match .st hp, .st 射击:手枪
];

const assignmentWithoutValue = anyName
  .skip(spaces)
  .and(matchText(/^(?:[=＝:：]|[+＋\-－−][=＝]?)/))
  .skip(end)
  .map(([name, operator]) => ({ name, operator }));
const notAssignmentWithoutValue = new Parser<null, Env>((state, env) =>
  assignmentWithoutValue.run(state, env) ? null : [null, state],
);
const updateWithoutLastValue = many(
  notAssignmentWithoutValue.with(assignment).skip(assignmentSeparator),
).with(assignmentWithoutValue);

const commandBody = choice(commands.map((command) => command.skip(end)));

export type StateCommandDiagnostic =
  { type: 'InvalidStateCommand' } | { type: 'MissingStateValue'; name: string; operator: string };

export type ParsedStateCommand = {
  prefix: SourceRange;
  body: SourceRange;
} & (
  | { command: StateCommand; diagnostic?: never }
  | { command: null; diagnostic: StateCommandDiagnostic }
);

const hasSafeNumbers = (node: Formula): boolean =>
  node.type === 'Num' ? Number.isSafeInteger(node.value) : childNodes(node).every(hasSafeNumbers);

/** The number an assignment sets or adds, or null if it needs evaluating. */
export const readLiteralAssignmentValue = (assignment: StateAssignment): number | null => {
  if (assignment.expr.type !== 'Num') return null;
  return assignment.type === 'Adjust' && assignment.sign < 0
    ? -assignment.expr.value
    : assignment.expr.value;
};

/** Ranges of an update body without the `.st` prefixes repeated on later lines. */
export const stateCommandBodyRanges = (source: string, body: SourceRange): SourceRange[] => {
  const text = source.slice(body.start, body.start + body.len);
  const ranges: SourceRange[] = [];
  let start = 0;
  for (const match of text.matchAll(/\n[^\S\n]*[.。]st[^\S\n]*/gi)) {
    ranges.push({ start: body.start + start, len: match.index + 1 - start });
    start = match.index + match[0].length;
  }
  ranges.push({ start: body.start + start, len: text.length - start });
  return ranges.filter(({ len }) => len > 0);
};

// Called on the remainder after message modifiers. Ranges use original source offsets.
export const parseStateCommandSyntax = (
  source: string,
  offset: number,
  nameLog?: NameLog,
): ParsedStateCommand | undefined => {
  const prefixResult = prefix.run({ text: '', rest: source }, undefined);
  if (!prefixResult) return undefined;
  const [[matched], state] = prefixResult;
  const rest = state.rest;
  const body = rest.trim();
  const ranges = {
    prefix: { start: offset + state.text.length - matched.length, len: matched.length },
    body: {
      start: offset + state.text.length + rest.length - rest.trimStart().length,
      len: body.length,
    },
  };
  const bodyNameLog: NameLog = [];
  const command = commandBody.run({ text: '', rest: body }, bodyNameLog)?.[0];
  const trimmedLength = rest.length - rest.trimEnd().length;
  for (const name of bodyNameLog) {
    nameLog?.push({
      ...name,
      restLengthAtStart: name.restLengthAtStart + trimmedLength,
      restLengthAtEnd: name.restLengthAtEnd + trimmedLength,
    });
  }
  // Without a space after .st, only recognize a complete update, not words like .status.
  if (rest !== '' && !/^\s/.test(rest) && command?.type !== 'Update') return undefined;
  if (!command) {
    const missing = updateWithoutLastValue.run({ text: '', rest: body }, undefined)?.[0];
    return {
      ...ranges,
      command: null,
      diagnostic: missing
        ? { type: 'MissingStateValue', ...missing }
        : { type: 'InvalidStateCommand' },
    };
  }
  // Check for safe integers here to prevent backtracking into a name query.
  // For example, .st hp2.5 is an invalid assignment, not a query for "hp2.5".
  if (
    command.type === 'Update' &&
    command.assignments.some(
      (assignment) =>
        isTooComplex(assignment.expr) ||
        !hasSafeNumbers(assignment.expr) ||
        (assignment.type === 'Set' &&
          assignment.max !== undefined &&
          !Number.isSafeInteger(assignment.max)),
    )
  ) {
    return { ...ranges, command: null, diagnostic: { type: 'InvalidStateCommand' } };
  }
  if (command.type === 'Update') {
    // The parser counts from the start of the body.
    for (const { exprRange } of command.assignments) exprRange.start += ranges.body.start;
  }
  return { ...ranges, command };
};

const completeUnquotedName = unquotedName.skip(end);
// `.st show all` lists every state, so a state named "all" needs quoting too.
const RESERVED_NAME_RE = /^(?:show|list|del|rm|all)$/i;
export const isStateCommandWord = (word: string): boolean => RESERVED_NAME_RE.test(word);

export const formatStIdentifier = (identifier: string): string => {
  const trimmed = identifier.trim();
  return completeUnquotedName.run({ text: '', rest: trimmed }, undefined) &&
    !isStateCommandWord(trimmed)
    ? trimmed
    : `$[${trimmed}]`;
};

export const formatStAssignment = (
  identifier: string,
  assignment: { mode: 'adjust'; delta: number } | { mode: 'set'; value: number; max?: number },
): string => {
  const id = formatStIdentifier(identifier);
  if (assignment.mode === 'adjust') {
    return assignment.delta >= 0 ? `${id}+${assignment.delta}` : `${id}${assignment.delta}`;
  }
  const suffix = assignment.max !== undefined ? `/${assignment.max}` : '';
  return assignment.value < 0
    ? `${id}=${assignment.value}${suffix}`
    : `${id}:${assignment.value}${suffix}`;
};
