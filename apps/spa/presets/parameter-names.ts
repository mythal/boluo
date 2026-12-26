import type { IntlShape } from 'react-intl';

export const parameterNames = (intl: IntlShape) => ({
  dice: intl.formatMessage({
    defaultMessage: 'dice',
    description: 'Parameter of a dice preset. Letters, digits and underscores only.',
  }),
  difficulty: intl.formatMessage({
    defaultMessage: 'difficulty',
    description: 'Parameter of a dice preset. Letters, digits and underscores only.',
  }),
  target: intl.formatMessage({
    defaultMessage: 'target',
    description: 'Parameter of a dice preset. Letters, digits and underscores only.',
  }),
  modifier: intl.formatMessage({
    defaultMessage: 'modifier',
    description:
      'Parameter of a dice preset: added to the roll. Letters, digits and underscores only.',
  }),
});
