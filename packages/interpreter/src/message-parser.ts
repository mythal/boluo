import { createParserCombinators, type Parser, type State } from './parser-combinator';
/* eslint-disable @typescript-eslint/no-unused-vars */
import type { ExprOf, EntityOf, Entity, ExprNode, PureExprNode, PureExprOf } from '@boluo/api';
import { isTooDeep, MAX_EXPRESSION_LAYER } from './eval';
import { arithmetic, keepFilter, matchRoll } from './expression';
import type { AsTarget } from './parse-result';
import { lookupVariable, type Variables } from './variables';

// Infrastructure

export interface MessageParseEnv {
  defaultDiceFace: number;
  variables?: Variables;
}

interface ParseEnv extends MessageParseEnv {
  variableMode?: 'resolve' | 'probe';
}

export const defaultMessageParseEnv: MessageParseEnv = {
  defaultDiceFace: 20,
};

// Parser
const { P, recursive, many, choice, regex, spaces, smallSpaces } =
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
      start: text.length + entire.indexOf(content),
      len: content.length,
    },
  };
  text += entire;
  return [entity, { text, rest }];
});

const CODE_REGEX = /^`(.+?)`/;
const code: P<Entity> = regex(CODE_REGEX).then(([match, { text, rest }]) => {
  const [entire, content = ''] = match;
  const entity: EntityOf<'Code'> = {
    type: 'Code',
    start: text.length,
    child: {
      type: 'Text',
      start: text.length + entire.indexOf(content),
      len: content.length,
    },
    len: entire.length,
  };
  text += entire;
  return [entity, { text, rest }];
});

const CODE_BLOCK_REGEX = /^```\n?([\s\S]*?)\n?```\s*/;
const codeBlock: P<Entity> = regex(CODE_BLOCK_REGEX).then(([match, { text, rest }]) => {
  const [entire, content = ''] = match;
  const entity: EntityOf<'CodeBlock'> = {
    type: 'CodeBlock',
    start: text.length,
    len: entire.length,
    child: {
      type: 'Text',
      start: text.length + entire.indexOf(content),
      len: content.length,
    },
  };
  text += entire;
  return [entity, { text, rest }];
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
      start: text.length + entire.indexOf(content),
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
      start: text.length + entire.indexOf(content),
      len: content.length,
    },
  };

  text += entire;
  return [entity, { text, rest }];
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
  /\d+|\s(?=\S)|[，。、)）」】\]：！？]+\s*|[\s\S][^\d*{【@[(/（#\s，。、）)」】\]：！？]*\s*/;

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

const mention: P<string> = regex(/^@([\w_\d]{3,32})\s*/).then(([match, { text, rest }]) => {
  const [entire, username] = match;
  if (!username) {
    return null;
  }
  return [username, { text: text + entire, rest }];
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
      start: text.length + entire.indexOf(content),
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

const roll: P<ExprNode> = new P((state, env) => {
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

const variable: P<ExprOf<'Variable'>> = new P((state, env) => {
  const explicit = state.rest.match(/^\$\[([^\]\r\n]+)\]/u);
  const bare = state.rest.match(/^[\p{L}_][\p{L}\p{N}\p{M}_]*/u);
  const match = explicit ?? bare;
  if (match == null) return null;
  const name = explicit ? explicit[1]! : match[0];
  // Probe values only identify references in the resulting AST; they are never evaluated.
  const value =
    env.variableMode === 'probe' ? 0 : env.variables && lookupVariable(env.variables, name);
  if (value == null || !Number.isFinite(value)) return null;
  return [
    { type: 'Variable', name, value },
    { ...state, rest: state.rest.slice(match[0].length) },
  ];
});

const ExprMinMax = (node: ExprNode, type: 'Min' | 'Max'): ExprNode => {
  if (node.type === 'Roll') {
    return { type, node };
  } else if (node.type === 'Min') {
    return ExprMinMax(node.node, 'Min');
  } else if (node.type === 'Max') {
    return ExprMinMax(node.node, 'Max');
  } else if (node.type === 'Binary') {
    const l = ExprMinMax(node.l, type);
    const r = ExprMinMax(node.r, type);
    return { type: 'Binary', l, r, op: node.op };
  } else if (node.type === 'SubExpr') {
    if (node.node.type !== 'Binary') {
      return ExprMinMax(node.node, type);
    }
    const innerNode = ExprMinMax(node.node, type);
    return { type: 'SubExpr', node: innerNode };
  } else {
    return node;
  }
};

const min: P<ExprNode> = regex(/^[Mm][Ii][Nn]\s*/)
  .then(([_, state], env) => atom.run(state, env))
  .map((node) => ExprMinMax(node, 'Min'));

const max: P<ExprNode> = regex(/^[Mm][Aa][Xx]\s*/)
  .then(([_, state], env) => atom.run(state, env))
  .map((node) => ExprMinMax(node, 'Max'));

const subExprMapper = (node: ExprNode): ExprOf<'SubExpr'> =>
  node.type === 'SubExpr' ? node : { type: 'SubExpr', node };

const subExprPureMapper = (node: PureExprNode): PureExprOf<'SubExpr'> =>
  node.type === 'SubExpr' ? node : { type: 'SubExpr', node };

const atom: P<ExprNode> = recursive(MAX_EXPRESSION_LAYER, () => {
  const subExpr = choice([
    regex(/^\(\s*/)
      .with(expr)
      .skip(regex(/^\s*\)/))
      .map(subExprMapper), // match (...)
    regex(/^（\s*/)
      .with(expr)
      .skip(regex(/^\s*）/))
      .map(subExprMapper), // match （...）
    regex(/^\[\s*/)
      .with(expr)
      .skip(regex(/^\s*]/))
      .map(subExprMapper), // match [...]
  ]);
  return choice([srRoll, roll, cocRoll, fateRoll, wodRoll, repeat, num, subExpr, variable]);
});

const atomPure: P<PureExprNode> = recursive(MAX_EXPRESSION_LAYER, () => {
  const subExpr = choice<PureExprNode>([
    regex(/^\(\s*/)
      .with(exprPure)
      .skip(regex(/^\s*\)/))
      .map(subExprPureMapper), // match (...)
    regex(/^（\s*/)
      .with(exprPure)
      .skip(regex(/^\s*）/))
      .map(subExprPureMapper), // match （...）
    regex(/^\[\s*/)
      .with(exprPure)
      .skip(regex(/^\s*]/))
      .map(subExprPureMapper), // match [...]
  ]);
  return choice<PureExprNode>([num, subExpr, variable]);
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

const { expr }: { expr: P<ExprNode> } = arithmetic<ExprNode, ParseEnv>(atom, (op, l, r) => ({
  type: 'Binary',
  l,
  r,
  op,
}));

const { expr: exprPure }: { expr: P<PureExprNode> } = arithmetic<PureExprNode, ParseEnv>(
  atomPure,
  (op, l, r) => ({ type: 'Binary', l, r, op }),
);

const EXPRESSION = /^{(.+?)}|^【(.+?)】|^｛(.+?)｝/;
const expression: P<Entity> = regex(EXPRESSION).then(([match, { text, rest }], env) => {
  const [entire, a, b, c] = match;
  const content = a || b || c;
  if (!content) {
    return null;
  }
  const exprResult = expr.run({ text: '', rest: content }, env);
  if (!exprResult) {
    return null;
  }
  const [node, exprState] = exprResult;
  if (exprState.rest !== '' || isTooDeep(node)) {
    return null;
  }
  const entity: EntityOf<'Expr'> = {
    type: 'Expr',
    start: text.length,
    len: entire.length,
    node,
  };
  return [entity, { text: text + entire, rest }];
});

const exprNodeToEntity =
  (state: State) =>
  ([node, next]: [ExprNode, State]): [Entity, State] => {
    const offset = state.rest.length - next.rest.length;
    const consumed = state.rest.substring(0, offset);
    const span = { start: state.text.length, len: offset };
    // Skip the whole expression, since evaluating only its tail would show a wrong result.
    const entity: Entity = isTooDeep(node)
      ? { type: 'Text', ...span }
      : { type: 'Expr', ...span, node };
    return [entity, { text: state.text + consumed, rest: next.rest }];
  };

const entity = choice<Entity>([
  codeBlock,
  code,
  strongEmphasis,
  strong,
  emphasis,
  link,
  autoUrl,
  expression,
  span,
]);

const message: P<Entity[]> = many(entity).map((entityList) =>
  entityList.reduce(mergeTextEntitiesReducer, []),
);

const checkCommand: P<Entity[]> = new P((state, env) => {
  const result = exprPure.run(state, env);
  if (result == null) {
    return message.run(state, env);
  }
  const [target, next] = result;
  const [entity, after] = exprNodeToEntity(state)([
    { type: 'CocRoll', subType: 'NORMAL', target },
    next,
  ]);
  const remainder = message.run(after, env);
  return remainder == null ? [[entity], after] : [[entity, ...remainder[0]], remainder[1]];
});

const exprEntity: P<Entity> = new P((state, env) => {
  const result = expr.run(state, env);
  return result == null ? null : exprNodeToEntity(state)(result);
});

const rollCommand: P<Entity[]> = many(
  choice<Entity>([
    codeBlock,
    code,
    strongEmphasis,
    strong,
    emphasis,
    link,
    autoUrl,
    expression,
    exprEntity,
    span,
  ]),
).map((entityList) => entityList.reduce(mergeTextEntitiesReducer, []));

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
  mode: 'message' | 'roll' | 'check',
  env: MessageParseEnv = defaultMessageParseEnv,
  variableMode: 'resolve' | 'probe' = 'resolve',
): [Entity[], State] | null => {
  const parser = mode === 'check' ? checkCommand : mode === 'roll' ? rollCommand : message;
  return parser.run(state, { ...env, variableMode });
};

// Quote names the expression parser would read differently, such as d20 or hp-cur.
export const formatVariableReference = (name: string): string => {
  const trimmed = name.trim();
  const result = expr.run(
    { text: '', rest: trimmed },
    { ...defaultMessageParseEnv, variableMode: 'probe' },
  );
  return result?.[0].type === 'Variable' && result[1].rest === '' ? trimmed : `$[${trimmed}]`;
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
interface WhisperModifier {
  type: 'Whisper';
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

const checkModifier: P<Modifier> = regex(/^[.。]ra/i).then(([match, { text, rest }]) => {
  const entire = match[0];
  return [
    { type: 'Check', start: text.length, len: entire.length },
    { text: text + entire, rest },
  ];
});

const mentionList: P<{ start: number; len: number; usernames: string[] }> = regex(
  /^\(\s*(.*?)\)\s*|^（\s*(.*?)）\s*/,
).then(([match, { text, rest }], env) => {
  const [entire, a, b] = match;
  const content = a || b;
  if (!content) {
    return [
      { start: text.length, len: entire.length, usernames: [] },
      { text: text + entire, rest },
    ];
  }
  const result = many(mention).run({ text: '', rest: content }, env);
  if (!result) {
    return null;
  }
  const [usernames] = result;
  return [
    { start: text.length, len: entire.length, usernames },
    { text: text + entire, rest },
  ];
});

const whisperModifier: P<WhisperModifier> = regex(/^[.。](r)h\b|^[.。]h(r)?\b/i).then(
  ([match, state], env) => {
    const [entire, g1, g2] = match;
    const rollMatch = g1 || g2 || '';
    const roll = rollMatch.toLowerCase() === 'r';
    const memtionListResult = mentionList.run({ text: state.text + entire, rest: state.rest }, env);
    if (!memtionListResult) {
      const modifier: WhisperModifier = {
        type: 'Whisper',
        start: state.text.length,
        usernames: [],
        roll,
        len: entire.length,
      };
      return [modifier, { text: state.text + entire, rest: state.rest }];
    } else {
      const [mentionList, state2] = memtionListResult;
      const modifier: WhisperModifier = {
        type: 'Whisper',
        start: state.text.length,
        usernames: mentionList.usernames,
        roll,
        len: entire.length + mentionList.len,
      };
      return [modifier, state2];
    }
  },
);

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
  if (!matchName || characterName === '' || characterName.length > maxLength) {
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
