import type { IntlShape } from 'react-intl';
import {
  type FormulaRollData,
  SCRIPT_API_VERSION,
  type ScriptParamType,
  type ScriptRollSpec,
} from '@boluo/components/roll';
import { SWORD_WORLD_NOTICE, SWORD_WORLD_POWER_TABLE } from './sword-world-table';
import { parameterNames } from './parameter-names';

interface TemplateInfo {
  label: string;
  key: string;
  /** Short and the same in every language, so they can be typed without an input method. */
  aliases: string[];
}

export type FormulaTemplate = TemplateInfo & { data: FormulaRollData; source?: undefined };
export type ScriptTemplate = TemplateInfo & { data: ScriptRollSpec; source: string };

const scriptData = (
  params: ReadonlyArray<[name: string, type: ScriptParamType]>,
  states: string[] = [],
): ScriptRollSpec => ({
  kind: 'script',
  apiVersion: SCRIPT_API_VERSION,
  params: params.map(([name, type]) => ({ name, type })),
  states,
});

const quote = (text: string): string => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

/*
 * Official scripts. Names are translated, and the comments explain the rules to copy from.
 */

export const vampire = (intl: IntlShape): ScriptTemplate => {
  const { dice: pool, difficulty } = parameterNames(intl);
  const hunger = intl.formatMessage({
    defaultMessage: 'hunger',
    description:
      'Parameter of a dice preset for Vampire 5th edition. Letters, digits and underscores only.',
  });
  const text = {
    replace: intl.formatMessage({
      defaultMessage: 'Hunger dice replace ordinary dice, so the total stays the same',
    }),
    pairs: intl.formatMessage({
      defaultMessage: 'Each die of 6 or more is a success. Each pair of tens adds two more',
    }),
    winWithTens: intl.formatMessage({
      defaultMessage: 'A win with a pair of tens is critical, or messy if a hunger die shows 10',
    }),
    lossWithOne: intl.formatMessage({
      defaultMessage: 'A loss is bestial if a hunger die shows 1',
    }),
    critical: intl.formatMessage({ defaultMessage: 'Critical win' }),
    messy: intl.formatMessage({ defaultMessage: 'Messy critical' }),
    bestial: intl.formatMessage({ defaultMessage: 'Bestial failure' }),
    success: intl.formatMessage({ defaultMessage: 'Success' }),
    failure: intl.formatMessage({ defaultMessage: 'Failure' }),
    ordinaryDice: intl.formatMessage({ defaultMessage: 'Ordinary dice' }),
    hungerDice: intl.formatMessage({ defaultMessage: 'Hunger dice' }),
  };
  return {
    label: intl.formatMessage({ defaultMessage: 'Vampire V5' }),
    key: 'V5',
    aliases: ['vtm'],
    data: scriptData([
      [pool, 'number'],
      [hunger, 'number'],
      [difficulty, 'number'],
    ]),
    source: `function roll({ args }) {
  // ${text.replace}
  const total = Math.max(0, args.${pool});
  const hungerCount = Math.min(Math.max(0, args.${hunger}), total);
  const ordinary = rollDice(total - hungerCount, 10);
  const hunger = rollDice(hungerCount, 10);
  const all = [...ordinary, ...hunger];

  // ${text.pairs}
  const tens = all.filter((value) => value === 10).length;
  const successes = all.filter((value) => value >= 6).length + Math.floor(tens / 2) * 2;
  const won = successes >= args.${difficulty};

  let result = won ? ${quote(text.success)} : ${quote(text.failure)};
  if (won && tens >= 2) {
    // ${text.winWithTens}
    result = hunger.includes(10) ? ${quote(text.messy)} : ${quote(text.critical)};
  } else if (!won && hunger.includes(1)) {
    // ${text.lossWithOne}
    result = ${quote(text.bestial)};
  }

  return {
    value: successes,
    summary: [{ type: 'tag', text: result, tone: won ? 'positive' : 'negative' }],
    detail: [
      { type: 'group', title: ${quote(text.ordinaryDice)}, lines: [ordinary.map(showDie)] },
      { type: 'group', title: ${quote(text.hungerDice)}, lines: [hunger.map(showDie)] },
    ].filter(({ lines }) => lines[0].length > 0),
  };
}

function showDie(value) {
  const tone = value === 10 ? 'special' : value >= 6 ? 'positive' : undefined;
  return { type: 'die', value, faces: 10, tone };
}
`,
  };
};

export const doubleCross = (intl: IntlShape): ScriptTemplate => {
  const name = intl.formatMessage({
    defaultMessage: 'DoubleCross',
    description: 'Name of a dice preset for Double Cross. Letters, digits and underscores only.',
  });
  const { dice: pool } = parameterNames(intl);
  const critical = intl.formatMessage({
    defaultMessage: 'critical',
    description:
      'Parameter of a dice preset for Double Cross: the critical value. Letters, digits and underscores only.',
  });
  const skill = intl.formatMessage({
    defaultMessage: 'skill',
    description:
      'Parameter of a dice preset for Double Cross: added to the result. Letters, digits and underscores only.',
  });
  const text = {
    tooLow: intl.formatMessage({ defaultMessage: 'The critical value must be 2 or more' }),
    again: intl.formatMessage({
      defaultMessage: 'A round with criticals counts as 10, and those dice are rolled again',
    }),
    last: intl.formatMessage({
      defaultMessage: 'A round without criticals counts as its highest die, and is the last',
    }),
    fumble: intl.formatMessage({ defaultMessage: 'Fumble' }),
    allOnes: intl.formatMessage({
      defaultMessage: 'If every die of the first round is 1, the check fails with a result of 0',
    }),
    noDice: intl.formatMessage({ defaultMessage: 'No dice: automatic failure' }),
  };
  return {
    label: intl.formatMessage({ defaultMessage: 'Double Cross' }),
    key: name,
    aliases: ['dx'],
    data: scriptData([
      [pool, 'number'],
      [critical, 'number'],
      [skill, 'number'],
    ]),
    source: `function roll({ args }) {
  if (args.${critical} < 2) throw new Error(${quote(text.tooLow)});
  if (args.${pool} < 1) {
    return { value: 0, summary: [{ type: 'tag', text: ${quote(text.noDice)}, tone: 'negative' }] };
  }

  const rounds = [];
  let count = args.${pool};
  let score = 0;
  while (count > 0) {
    const dice = rollDice(count, 10);
    rounds.push(dice);
    // ${text.again}
    count = dice.filter((value) => value >= args.${critical}).length;
    // ${text.last}
    score += count > 0 ? 10 : Math.max(...dice);
  }

  const detail = rounds.map((dice, index) => ({
    type: 'line',
    content: [
      { type: 'text', text: \`\${index + 1}.\`, muted: true },
      ...dice.map((value) => ({
        type: 'die',
        value,
        faces: 10,
        tone: value >= args.${critical} ? 'positive' : undefined,
      })),
    ],
  }));

  // ${text.allOnes}
  if (rounds[0].every((value) => value === 1)) {
    return { value: 0, summary: [{ type: 'tag', text: ${quote(text.fumble)}, tone: 'negative' }], detail };
  }
  return { value: score + args.${skill}, summary: [\`\${score} + \${args.${skill}}\`], detail };
}
`,
  };
};

export const sanityCheck = (intl: IntlShape): ScriptTemplate => {
  const name = intl.formatMessage({
    defaultMessage: 'SanityCheck',
    description: 'Name of a dice preset for Call of Cthulhu. Letters, digits and underscores only.',
  });
  const success = intl.formatMessage({
    defaultMessage: 'on_success',
    description:
      'Parameter of a sanity check: the loss on a success. Letters, digits and underscores only.',
  });
  const failure = intl.formatMessage({
    defaultMessage: 'on_failure',
    description:
      'Parameter of a sanity check: the loss on a failure. Letters, digits and underscores only.',
  });
  const text = {
    fumble: intl.formatMessage({
      defaultMessage: '100 is a fumble, and so is 96 or more if sanity is below 50',
    }),
    most: intl.formatMessage({
      defaultMessage: 'A fumble loses the most that the failure could lose',
    }),
    rollLoss: intl.formatMessage({
      defaultMessage: 'Rolls what was given for the parameter, such as 1d6',
    }),
    rest: intl.formatMessage({ defaultMessage: 'Sanity never drops below 0' }),
    change: intl.formatMessage({
      defaultMessage: 'Takes the loss off the state san once the message is sent',
    }),
    lost: intl.formatMessage({ defaultMessage: 'sanity lost' }),
    tagFumble: intl.formatMessage({ defaultMessage: 'Fumble' }),
    tagSuccess: intl.formatMessage({ defaultMessage: 'Success' }),
    tagFailure: intl.formatMessage({ defaultMessage: 'Failure' }),
  };
  return {
    label: intl.formatMessage({ defaultMessage: 'CoC sanity check' }),
    key: name,
    aliases: ['sc'],
    data: scriptData(
      [
        [success, 'dice'],
        [failure, 'dice'],
      ],
      ['san'],
    ),
    source: `function roll({ args, states }) {
  const { san } = states;
  const [value] = rollDice(1, 100);
  // ${text.fumble}
  const fumble = value === 100 || (san < 50 && value >= 96);
  const success = !fumble && value <= san;

  let loss;
  if (fumble) {
    // ${text.most}
    loss = maxArg(args.${failure});
  } else {
    // ${text.rollLoss}
    loss = rollArg(success ? args.${success} : args.${failure}).total;
  }
  // ${text.rest}
  loss = Math.max(0, Math.min(loss, san));

  const result = fumble ? ${quote(text.tagFumble)} : success ? ${quote(text.tagSuccess)} : ${quote(text.tagFailure)};
  return {
    value: loss,
    summary: [
      { type: 'die', value, faces: 100 },
      \`\${value <= san ? '≤' : '>'} \${san}\`,
      { type: 'tag', text: result, tone: success ? 'positive' : 'negative' },
      ${quote(text.lost)},
    ],
    // ${text.change}
    changes: [{ state: 'san', delta: -loss }],
  };
}
`,
  };
};

export const temporaryInsanity = (intl: IntlShape): ScriptTemplate => {
  const name = intl.formatMessage({
    defaultMessage: 'TemporaryInsanity',
    description: 'Name of a dice preset for Call of Cthulhu. Letters, digits and underscores only.',
  });
  const duration = intl.formatMessage({ defaultMessage: 'Duration (rounds)' });
  const symptoms: Array<{ name: string; description: string; extraTable?: string }> = [
    {
      name: intl.formatMessage({ defaultMessage: 'Amnesia' }),
      description: intl.formatMessage({
        defaultMessage:
          'The investigator remembers nothing since the last safe place. Lasts 1d10 rounds.',
      }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Psychosomatic disability' }),
      description: intl.formatMessage({
        defaultMessage:
          "The investigator suffers psychological blindness, deafness, or loss of a limb's use for 1d10 rounds.",
      }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Violence' }),
      description: intl.formatMessage({
        defaultMessage:
          'The investigator lashes out violently at friends and foes alike for 1d10 rounds.',
      }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Paranoia' }),
      description: intl.formatMessage({
        defaultMessage:
          'The investigator suffers severe paranoia for 1d10 rounds, believing everyone is out to betray or harm them.',
      }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Significant person' }),
      description: intl.formatMessage({
        defaultMessage:
          'The investigator mistakes someone nearby for a significant person from their backstory and acts accordingly for 1d10 rounds.',
      }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Faint' }),
      description: intl.formatMessage({
        defaultMessage: 'The investigator faints on the spot and recovers after 1d10 rounds.',
      }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Flee in panic' }),
      description: intl.formatMessage({
        defaultMessage:
          'The investigator tries to flee by any means available, even abandoning others, for 1d10 rounds.',
      }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Physical hysterics' }),
      description: intl.formatMessage({
        defaultMessage:
          'The investigator breaks into extreme emotion—laughing, crying, screaming, or trembling—for 1d10 rounds.',
      }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Phobia' }),
      description: intl.formatMessage({
        defaultMessage:
          'The investigator gains a new phobia (roll 1d100 or chosen by the Keeper) and imagines its source is present for 1d10 rounds.',
      }),
      extraTable: intl.formatMessage({ defaultMessage: 'Phobia table' }),
    },
    {
      name: intl.formatMessage({ defaultMessage: 'Mania' }),
      description: intl.formatMessage({
        defaultMessage:
          'The investigator gains a new mania (roll 1d100 or chosen by the Keeper) and seeks to indulge it for 1d10 rounds.',
      }),
      extraTable: intl.formatMessage({ defaultMessage: 'Mania table' }),
    },
  ];
  const rows = symptoms
    .map(({ name: symptomName, description, extraTable }) => {
      const extra = extraTable ? `, extraTable: ${quote(extraTable)}` : '';
      return `  { name: ${quote(symptomName)}, description: ${quote(description)}${extra} },`;
    })
    .join('\n');
  return {
    label: intl.formatMessage({ defaultMessage: 'CoC temporary insanity' }),
    key: name,
    aliases: ['ti'],
    data: scriptData([]),
    source: `function roll() {
  const [index] = rollDice(1, 10);
  const [rounds] = rollDice(1, 10);
  const symptom = SYMPTOMS[index - 1];

  const detail = [
    { type: 'line', content: [symptom.description] },
    {
      type: 'line',
      content: [
        { type: 'text', text: ${quote(duration)}, muted: true },
        { type: 'die', value: rounds, faces: 10 },
      ],
    },
  ];
  if (symptom.extraTable) {
    const [extra] = rollDice(1, 100);
    detail.push({
      type: 'line',
      content: [
        { type: 'text', text: symptom.extraTable, muted: true },
        { type: 'die', value: extra, faces: 100 },
      ],
    });
  }

  return {
    value: index,
    summary: [{ type: 'tag', text: symptom.name, tone: 'special' }],
    detail,
  };
}

const SYMPTOMS = [
${rows}
];
`,
  };
};

export const deltaGreen = (intl: IntlShape): ScriptTemplate => {
  const name = intl.formatMessage({
    defaultMessage: 'DeltaGreen',
    description: 'Name of a dice preset for Delta Green. Letters, digits and underscores only.',
  });
  const { target } = parameterNames(intl);
  const text = {
    always: intl.formatMessage({ defaultMessage: '100 always fails' }),
    critical: intl.formatMessage({
      defaultMessage: 'A success with 1 or two equal digits is a critical',
    }),
    fumble: intl.formatMessage({
      defaultMessage: 'A failure with 100 or two equal digits is a fumble',
    }),
    tagCritical: intl.formatMessage({ defaultMessage: 'Critical' }),
    tagSuccess: intl.formatMessage({ defaultMessage: 'Success' }),
    tagFailure: intl.formatMessage({ defaultMessage: 'Failure' }),
    tagFumble: intl.formatMessage({ defaultMessage: 'Fumble' }),
  };
  return {
    label: intl.formatMessage({ defaultMessage: 'Delta Green' }),
    key: name,
    aliases: ['dg'],
    data: scriptData([[target, 'number']]),
    source: `function roll({ args }) {
  const [value] = rollDice(1, 100);
  // ${text.always}
  const success = value <= args.${target} && value !== 100;
  const equalDigits = value % 11 === 0;

  let result = success ? ${quote(text.tagSuccess)} : ${quote(text.tagFailure)};
  // ${text.critical}
  if (success && (value === 1 || equalDigits)) result = ${quote(text.tagCritical)};
  // ${text.fumble}
  if (!success && (value === 100 || equalDigits)) result = ${quote(text.tagFumble)};

  return {
    value,
    summary: [
      { type: 'die', value, faces: 100 },
      \`\${value <= args.${target} ? '≤' : '>'} \${args.${target}}\`,
      { type: 'tag', text: result, tone: success ? 'positive' : 'negative' },
    ],
  };
}
`,
  };
};

export const daggerheart = (intl: IntlShape): ScriptTemplate => {
  const name = intl.formatMessage({
    defaultMessage: 'Daggerheart',
    description: 'Name of a dice preset for Daggerheart. Letters, digits and underscores only.',
  });
  const { modifier, difficulty } = parameterNames(intl);
  const text = {
    equal: intl.formatMessage({
      defaultMessage: 'Two equal dice are a critical success, whatever the difficulty',
    }),
    higher: intl.formatMessage({ defaultMessage: 'The higher die decides between Hope and Fear' }),
    hope: intl.formatMessage({ defaultMessage: 'Hope' }),
    fear: intl.formatMessage({ defaultMessage: 'Fear' }),
    critical: intl.formatMessage({ defaultMessage: 'Critical success' }),
    successHope: intl.formatMessage({ defaultMessage: 'Success with Hope' }),
    successFear: intl.formatMessage({ defaultMessage: 'Success with Fear' }),
    failureHope: intl.formatMessage({ defaultMessage: 'Failure with Hope' }),
    failureFear: intl.formatMessage({ defaultMessage: 'Failure with Fear' }),
  };
  return {
    label: intl.formatMessage({ defaultMessage: 'Daggerheart' }),
    key: name,
    aliases: ['dh'],
    data: scriptData([
      [modifier, 'number'],
      [difficulty, 'number'],
    ]),
    source: `function roll({ args }) {
  const [hope, fear] = rollDice(2, 12);
  const total = hope + fear + args.${modifier};
  // ${text.equal}
  const critical = hope === fear;
  const success = critical || total >= args.${difficulty};

  // ${text.higher}
  let result;
  if (critical) result = ${quote(text.critical)};
  else if (success) result = hope > fear ? ${quote(text.successHope)} : ${quote(text.successFear)};
  else result = hope > fear ? ${quote(text.failureHope)} : ${quote(text.failureFear)};

  return {
    value: total,
    summary: [
      ${quote(text.hope)},
      { type: 'die', value: hope, faces: 12 },
      ${quote(text.fear)},
      { type: 'die', value: fear, faces: 12 },
      \`\${args.${modifier} < 0 ? '-' : '+'} \${Math.abs(args.${modifier})}\`,
      { type: 'tag', text: result, tone: success ? 'positive' : 'negative' },
    ],
  };
}
`,
  };
};

export const apocalypse = (intl: IntlShape): ScriptTemplate => {
  const { modifier } = parameterNames(intl);
  const text = {
    ranges: intl.formatMessage({
      defaultMessage: '10 or more is a full success, 7 to 9 is a partial one',
    }),
    full: intl.formatMessage({ defaultMessage: 'Full success' }),
    partial: intl.formatMessage({ defaultMessage: 'Partial success' }),
    failure: intl.formatMessage({ defaultMessage: 'Failure' }),
  };
  return {
    label: 'PbtA',
    key: 'PbtA',
    aliases: ['aw', 'dw'],
    data: scriptData([[modifier, 'number']]),
    source: `function roll({ args }) {
  const dice = rollDice(2, 6);
  const total = dice[0] + dice[1] + args.${modifier};

  // ${text.ranges}
  let result = { type: 'tag', text: ${quote(text.failure)}, tone: 'negative' };
  if (total >= 10) result = { type: 'tag', text: ${quote(text.full)}, tone: 'positive' };
  else if (total >= 7) result = { type: 'tag', text: ${quote(text.partial)}, tone: 'special' };

  return {
    value: total,
    summary: [
      ...dice.map((value) => ({ type: 'die', value, faces: 6 })),
      \`\${args.${modifier} < 0 ? '-' : '+'} \${Math.abs(args.${modifier})}\`,
      result,
    ],
  };
}
`,
  };
};

export const blades = (intl: IntlShape): ScriptTemplate => {
  const name = intl.formatMessage({
    defaultMessage: 'Blades',
    description:
      'Name of a dice preset for Blades in the Dark. Letters, digits and underscores only.',
  });
  const { dice: pool } = parameterNames(intl);
  const text = {
    none: intl.formatMessage({
      defaultMessage: 'Without dice, roll two and keep the lower one. That is never a critical',
    }),
    ranges: intl.formatMessage({
      defaultMessage: 'The highest die decides: 6 is a full success, 4 or 5 is a partial one',
    }),
    sixes: intl.formatMessage({ defaultMessage: 'Two sixes are a critical' }),
    critical: intl.formatMessage({ defaultMessage: 'Critical' }),
    full: intl.formatMessage({ defaultMessage: 'Full success' }),
    partial: intl.formatMessage({ defaultMessage: 'Partial success' }),
    failure: intl.formatMessage({ defaultMessage: 'Failure' }),
  };
  return {
    label: intl.formatMessage({ defaultMessage: 'Blades in the Dark' }),
    key: name,
    aliases: ['bitd'],
    data: scriptData([[pool, 'number']]),
    source: `function roll({ args }) {
  // ${text.none}
  const noDice = args.${pool} < 1;
  const dice = rollDice(noDice ? 2 : args.${pool}, 6);
  // ${text.ranges}
  const value = noDice ? Math.min(...dice) : Math.max(...dice);
  // ${text.sixes}
  const critical = !noDice && dice.filter((die) => die === 6).length >= 2;

  let result = { type: 'tag', text: ${quote(text.failure)}, tone: 'negative' };
  if (critical) result = { type: 'tag', text: ${quote(text.critical)}, tone: 'positive' };
  else if (value === 6) result = { type: 'tag', text: ${quote(text.full)}, tone: 'positive' };
  else if (value >= 4) result = { type: 'tag', text: ${quote(text.partial)}, tone: 'special' };

  return {
    value,
    summary: [...dice.map((value) => ({ type: 'die', value, faces: 6 })), result],
  };
}
`,
  };
};

export const shinobigami = (intl: IntlShape): ScriptTemplate => {
  const name = intl.formatMessage({
    defaultMessage: 'Shinobigami',
    description: 'Name of a dice preset for Shinobigami. Letters, digits and underscores only.',
  });
  const { target } = parameterNames(intl);
  const text = {
    special: intl.formatMessage({ defaultMessage: '12 always succeeds, and 2 always fails' }),
    critical: intl.formatMessage({ defaultMessage: 'Critical' }),
    success: intl.formatMessage({ defaultMessage: 'Success' }),
    failure: intl.formatMessage({ defaultMessage: 'Failure' }),
    fumble: intl.formatMessage({ defaultMessage: 'Fumble' }),
  };
  return {
    label: intl.formatMessage({ defaultMessage: 'Shinobigami / Insane' }),
    key: name,
    aliases: ['sg', 'insane'],
    data: scriptData([[target, 'number']]),
    source: `function roll({ args }) {
  const dice = rollDice(2, 6);
  const total = dice[0] + dice[1];
  // ${text.special}
  const success = total === 12 || (total !== 2 && total >= args.${target});

  let result = success ? ${quote(text.success)} : ${quote(text.failure)};
  if (total === 12) result = ${quote(text.critical)};
  if (total === 2) result = ${quote(text.fumble)};

  return {
    value: total,
    summary: [
      ...dice.map((value) => ({ type: 'die', value, faces: 6 })),
      \`\${total >= args.${target} ? '≥' : '<'} \${args.${target}}\`,
      { type: 'tag', text: result, tone: success ? 'positive' : 'negative' },
    ],
  };
}
`,
  };
};

export const swordWorld = (intl: IntlShape): ScriptTemplate => {
  const name = intl.formatMessage({
    defaultMessage: 'SwordWorld',
    description: 'Name of a dice preset for Sword World. Letters, digits and underscores only.',
  });
  const power = intl.formatMessage({
    defaultMessage: 'power',
    description:
      'Parameter of a dice preset for Sword World: the row of the power table. Letters, digits and underscores only.',
  });
  const critical = intl.formatMessage({
    defaultMessage: 'critical',
    description:
      'Parameter of a dice preset for Sword World: the critical value. Letters, digits and underscores only.',
  });
  const { modifier } = parameterNames(intl);
  const text = {
    powerRange: intl.formatMessage({ defaultMessage: 'The power must be from 0 to 100' }),
    tooLow: intl.formatMessage({ defaultMessage: 'The critical value must be 3 or more' }),
    again: intl.formatMessage({
      defaultMessage: 'A roll that reaches the critical value adds another roll',
    }),
    two: intl.formatMessage({
      defaultMessage: 'A 2 adds nothing. On the first roll it is an automatic failure',
    }),
    failure: intl.formatMessage({ defaultMessage: 'Automatic failure' }),
    table: intl.formatMessage({
      defaultMessage: 'The power table: a row for each power from 0, a column for each roll from 3',
    }),
  };
  return {
    label: intl.formatMessage({ defaultMessage: 'Sword World 2.5' }),
    key: name,
    aliases: ['sw'],
    data: scriptData([
      [power, 'number'],
      [critical, 'number'],
      [modifier, 'number'],
    ]),
    source: `${SWORD_WORLD_NOTICE.map((line) => `// ${line}\n`).join('')}
function roll({ args }) {
  const row = POWER_TABLE[args.${power}];
  if (!row) throw new Error(${quote(text.powerRange)});
  if (args.${critical} < 3) throw new Error(${quote(text.tooLow)});

  const detail = [];
  let damage = 0;
  let total;
  do {
    const dice = rollDice(2, 6);
    total = dice[0] + dice[1];
    // ${text.two}
    const added = total === 2 ? 0 : row[total - 3];
    damage += added;
    const tone = total === 2 ? 'negative' : total >= args.${critical} ? 'positive' : undefined;
    detail.push({
      type: 'line',
      content: [...dice.map((value) => ({ type: 'die', value, faces: 6, tone })), \`→ \${added}\`],
    });
    // ${text.again}
  } while (total >= args.${critical});

  if (detail.length === 1 && total === 2) {
    return { value: 0, summary: [{ type: 'tag', text: ${quote(text.failure)}, tone: 'negative' }], detail };
  }
  const sign = args.${modifier} < 0 ? '-' : '+';
  return {
    value: damage + args.${modifier},
    summary: [\`\${damage} \${sign} \${Math.abs(args.${modifier})}\`],
    detail,
  };
}

// ${text.table}
const POWER_TABLE = \`
${SWORD_WORLD_POWER_TABLE}
\`.trim().split('\\n').map((row) => row.split(' ').map(Number));
`,
  };
};
