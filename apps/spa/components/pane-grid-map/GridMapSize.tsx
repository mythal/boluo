import type { GridMap } from '@boluo/grid-map';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';

export const GridMapSize: FC<{ map: Pick<GridMap, 'grid' | 'width' | 'height'> }> = ({
  map: { grid, width, height },
}) => {
  switch (grid) {
    case 'square':
      return (
        <FormattedMessage
          defaultMessage="{width}×{height} square grid"
          values={{ width, height }}
        />
      );
    case 'hex':
      return (
        <FormattedMessage
          defaultMessage="{width}×{height} pointy-top hex grid"
          values={{ width, height }}
        />
      );
    case 'flat-hex':
      return (
        <FormattedMessage
          defaultMessage="{width}×{height} flat-top hex grid"
          values={{ width, height }}
        />
      );
  }
};
