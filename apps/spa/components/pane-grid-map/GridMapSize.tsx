import type { GridMap } from '@boluo/grid-map';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';

export const GridMapSize: FC<{ map: Pick<GridMap, 'grid' | 'width' | 'height'> }> = ({
  map: { grid, width, height },
}) =>
  grid === 'hex' ? (
    <FormattedMessage defaultMessage="{width}×{height} hex grid" values={{ width, height }} />
  ) : (
    <FormattedMessage defaultMessage="{width}×{height} square grid" values={{ width, height }} />
  );
