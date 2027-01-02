import { parseRollFormula } from '@boluo/interpreter';
import type { IntlShape } from 'react-intl';
import {
  apocalypse,
  blades,
  daggerheart,
  deltaGreen,
  doubleCross,
  type FormulaTemplate,
  sanityCheck,
  type ScriptTemplate,
  shinobigami,
  swordWorld,
  temporaryInsanity,
  vampire,
} from './script-templates';
import { parameterNames } from './parameter-names';

export type PresetTemplate = FormulaTemplate | ScriptTemplate;

const template = (
  label: string,
  key: string,
  aliases: string[],
  params: string[],
  source: string,
): FormulaTemplate => ({
  label,
  key,
  aliases,
  data: {
    kind: 'formula',
    params: params.map((name) => ({ name })),
    formula: parseRollFormula(source)!,
  },
});

export interface PresetTemplates {
  common: PresetTemplate[];
  others: PresetTemplate[];
}

/** Names and parameters are translated, since players type and read them. */
export const presetTemplates = (intl: IntlShape): PresetTemplates => {
  const advantage = intl.formatMessage({
    defaultMessage: 'Advantage',
    description: 'Name of a dice preset for D&D. Letters, digits and underscores only.',
  });
  const disadvantage = intl.formatMessage({
    defaultMessage: 'Disadvantage',
    description: 'Name of a dice preset for D&D. Letters, digits and underscores only.',
  });
  const { modifier, target, dice, difficulty } = parameterNames(intl);
  const resonance = intl.formatMessage({
    defaultMessage: 'Resonance',
    description: 'Name of a dice preset. Letters, digits and underscores only.',
  });
  const triangle = intl.formatMessage({
    defaultMessage: 'Triangle',
    description: 'Name of a dice preset for Triangle Agency. Letters, digits and underscores only.',
  });
  const oldWod = intl.formatMessage({
    defaultMessage: 'WoD_old',
    description: 'Name of a dice preset. Letters, digits and underscores only.',
  });
  const shadowrun = intl.formatMessage({
    defaultMessage: 'Shadowrun',
    description: 'Name of a dice preset. Letters, digits and underscores only.',
  });
  const level = intl.formatMessage({
    defaultMessage: 'level',
    description: 'Parameter of a dice preset. Letters, digits and underscores only.',
  });
  // Both are roughly from the most to the least played.
  return {
    common: [
      sanityCheck(intl),
      template(
        intl.formatMessage({ defaultMessage: 'D&D advantage' }),
        advantage,
        ['adv'],
        [modifier],
        `2d20kh1+${modifier}`,
      ),
      template(
        intl.formatMessage({ defaultMessage: 'D&D disadvantage' }),
        disadvantage,
        ['dis'],
        [modifier],
        `2d20kl1+${modifier}`,
      ),
      template(
        intl.formatMessage({ defaultMessage: 'Triangle Agency' }),
        triangle,
        ['ta'],
        [],
        '6d4s=3',
      ),
      template(
        intl.formatMessage({ defaultMessage: 'WoD (new)' }),
        'WoD',
        ['nwod'],
        [dice, difficulty],
        `(${dice})d10e10s>=(${difficulty})`,
      ),
    ],
    others: [
      temporaryInsanity(intl),
      template(
        intl.formatMessage({ defaultMessage: 'WoD (old)' }),
        oldWod,
        ['owod'],
        [dice, difficulty],
        `(${dice})d10s>=(${difficulty}) f=1`,
      ),
      vampire(intl),
      daggerheart(intl),
      apocalypse(intl),
      blades(intl),
      template(
        intl.formatMessage({ defaultMessage: 'Emoklore' }),
        resonance,
        ['emo'],
        [level, target],
        `(${level})d10s<=(${target}) s=1 f=10`,
      ),
      swordWorld(intl),
      shinobigami(intl),
      doubleCross(intl),
      template(shadowrun, shadowrun, ['srun'], [dice], `(${dice})d6s>=5 b=1`),
      deltaGreen(intl),
    ],
  };
};
