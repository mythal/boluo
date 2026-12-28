import type { DndContextProps, Over } from '@dnd-kit/core';
import { hasSortableData, useSortable } from '@dnd-kit/sortable';
import { useMemo } from 'react';
import { useIntl } from 'react-intl';

const placeInList = (over: Over | null) => {
  if (!hasSortableData(over)) return undefined;
  const { index, items } = over.data.current.sortable;
  return { position: index + 1, total: items.length };
};

export const useLocalizedDndAccessibility = (): DndContextProps['accessibility'] => {
  const intl = useIntl();
  return useMemo(
    () => ({
      screenReaderInstructions: {
        draggable: intl.formatMessage({
          defaultMessage:
            'Press space to pick up, the arrow keys to move, and space again to drop.',
        }),
      },
      announcements: {
        onDragStart: () => intl.formatMessage({ defaultMessage: 'Picked up' }),
        onDragOver: ({ over }) => {
          const place = placeInList(over);
          return (
            place && intl.formatMessage({ defaultMessage: 'Position {position} of {total}' }, place)
          );
        },
        onDragEnd: () => intl.formatMessage({ defaultMessage: 'Dropped' }),
        onDragCancel: () => intl.formatMessage({ defaultMessage: 'Move cancelled' }),
      },
    }),
    [intl],
  );
};

export const useLocalizedSortable: typeof useSortable = (options) => {
  const intl = useIntl();
  return useSortable({
    ...options,
    attributes: { roleDescription: intl.formatMessage({ defaultMessage: 'sortable' }) },
  });
};
