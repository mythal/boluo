import { createParserCombinators, type Parser } from './parser-combinator';

export type StateAssignment =
  | { type: 'Set'; name: string; value: number; max?: number }
  | { type: 'Adjust'; name: string; value: number };

export type StateCommand =
  | { type: 'Show'; names?: [string, ...string[]] }
  | { type: 'Update'; assignments: [StateAssignment, ...StateAssignment[]] }
  | { type: 'Remove'; names: [string, ...string[]] };

const { choice, many, many1, maybe, regex, spaces, end } = createParserCombinators<void>();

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
const concat = (parts: Parser<string[], void>) => parts.map((texts) => texts.join(''));

const nameChars = matchText(new RegExp(`^[${NAME_CHAR}]+`, 'u'));
const compactNameChars = matchText(/^[\p{L}\p{M}_]+/u);
const subNameStart = matchText(/^[\p{L}\p{M}_]/u);
const parenthesized = matchText(
  new RegExp(String.raw`^(?:\([${NAME_CHAR}-]+\)|（[${NAME_CHAR}-]+）)`, 'u'),
);
const namespaceColon = matchText(/^[:：]/);

const nameSegment = (start: Parser<string, void>, chars: Parser<string, void>) =>
  concat(start.and(concat(many(choice([chars, parenthesized])))));
const subName = (segment: Parser<string, void>) => concat(namespaceColon.and(segment));

// match hp, hp2, 艺术(摄影)
const unquotedName = nameSegment(nameChars, nameChars);
// match 射击:手枪; a sub-name cannot start with a digit, so hp:12 stays an assignment
const namespacedName = concat(
  unquotedName.and(concat(many1(subName(nameSegment(subNameStart, nameChars))))),
);
const anyName = choice([quotedName, namespacedName, unquotedName]);

const unsignedNumber = regex(/^(?:\d+(?:\.\d+)?|\.\d+)/, true).map(([value]) => Number(value));
const sign = regex(/^[+＋－−-]/, true).map(([char]) => (char === '+' || char === '＋' ? 1 : -1));
const number = maybe(sign)
  .and(unsignedNumber)
  .map(([sign, value]) => (sign ?? 1) * value);
const assignmentOperator = regex(/^[=＝:：]/, true);
const adjustmentOperator = sign.skip(regex(/^[=＝]?/, true));
const requiredSpaces = regex(/^\s+/, true);
const maxSuffix = maybe(regex(/^[^\S\r\n]*[/／][^\S\r\n]*/, true).with(number));
const makeSetAssignment = (name: string, value: number, max: number | null): StateAssignment =>
  max == null ? { type: 'Set', name, value } : { type: 'Set', name, value, max };

// Digits end a compact name: 力量60, 艺术(摄影)40, 射击:手枪60
const compactSegment = nameSegment(compactNameChars, compactNameChars);
const compactAssignmentName = concat(compactSegment.and(concat(many(subName(compactSegment)))));

// Explicit and spaced assignments need a separator before the next item.
// This prevents hp=1d6 from becoming two assignments: hp=1 and d=6.
const itemBoundary = regex(/^(?=[\s,，;；|]|$)/);
const assignment = choice<StateAssignment>([
  // match hp:12, hp:12/20, hp=-2, hp＝12, hp：12, '力量123':50, 射击:手枪:60/80
  anyName
    .skip(spaces)
    .skip(assignmentOperator)
    .skip(spaces)
    .and(number)
    .and(maxSuffix)
    .skip(itemBoundary)
    .map(([[name, value], max]) => makeSetAssignment(name, value, max)),
  // match hp-3, hp + 2, hp-=3, hp＋＝2, 射击:手枪+5, '力量123'+=3
  anyName
    .skip(spaces)
    .and(adjustmentOperator)
    .skip(spaces)
    .and(number)
    .skip(itemBoundary)
    .map(([[name, sign], value]) => ({ type: 'Adjust', name, value: sign * value })),
  // match hp 12, hp 12/20, 射击:手枪 60
  anyName
    .skip(requiredSpaces)
    .and(number)
    .and(maxSuffix)
    .skip(itemBoundary)
    .map(([[name, value], max]) => makeSetAssignment(name, value, max)),
  // match 力量60, 生命值12/10, 艺术(摄影)40, 射击:手枪60
  // A sign belongs to an adjustment; do not reinterpret it as a compact assignment on backtracking.
  compactAssignmentName
    .and(unsignedNumber)
    .and(maxSuffix)
    .map(([[name, value], max]) => makeSetAssignment(name, value, max)),
]);

const assignmentSeparator = regex(/^(?:[^\S\n]*[,，;；|])?(?:\s*\n[^\S\n]*[.。]st)*\s*/i, true);
const nameListSeparator = regex(/^(?:[^\S\n]*[,，;；|]\s*|\s+)/, true);
const nameList = anyName
  .and(many(nameListSeparator.with(anyName)))
  .map(([first, rest]): [string, ...string[]] => [first, ...rest]);

const SUBCOMMAND_RE = /^(?:show|list|del|rm)$/i;
const bareShowName = choice([
  quotedName,
  namespacedName,
  unquotedName.then(([name, state]) => (SUBCOMMAND_RE.test(name) ? null : [name, state])),
]);

const commands: Parser<StateCommand, void>[] = [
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
  many1(assignment.skip(assignmentSeparator)).map((assignments) => ({
    type: 'Update',
    assignments,
  })),
  bareShowName.map((name) => ({ type: 'Show', names: [name] })), // match .st hp, .st 射击:手枪
];
const commandBody = choice(commands.map((command) => command.skip(end)));

export interface SourceRange {
  start: number;
  len: number;
}

export type ParsedStateCommand = {
  prefix: SourceRange;
  body: SourceRange;
} & (
  | { command: StateCommand; diagnostic?: never }
  | { command: null; diagnostic: { type: 'InvalidStateCommand' } }
);

// Called on the remainder after message modifiers. Ranges use original source offsets.
export const parseStateCommandSyntax = (
  source: string,
  offset: number,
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
  const command = commandBody.run({ text: '', rest: body }, undefined)?.[0];
  // Without a space after .st, only recognize a complete update, not words like .status.
  if (rest !== '' && !/^\s/.test(rest) && command?.type !== 'Update') return undefined;
  // Check for safe integers here to prevent backtracking into a name query.
  // For example, .st hp2.5 is an invalid assignment, not a query for "hp2.5".
  if (
    !command ||
    (command.type === 'Update' &&
      command.assignments.some(
        (assignment) =>
          !Number.isSafeInteger(assignment.value) ||
          (assignment.type === 'Set' &&
            assignment.max !== undefined &&
            !Number.isSafeInteger(assignment.max)),
      ))
  ) {
    return { ...ranges, command: null, diagnostic: { type: 'InvalidStateCommand' } };
  }
  return { ...ranges, command };
};

const completeUnquotedName = unquotedName.skip(end);
// `.st show all` lists every state, so a state named "all" needs quoting too.
const RESERVED_NAME_RE = /^(?:show|list|del|rm|all)$/i;

export const formatStIdentifier = (identifier: string): string => {
  const trimmed = identifier.trim();
  return completeUnquotedName.run({ text: '', rest: trimmed }, undefined) &&
    !RESERVED_NAME_RE.test(trimmed)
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
