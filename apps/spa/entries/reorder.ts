import type { EntryComponentMatch } from '@boluo/api';
import { arrayMove } from '@dnd-kit/sortable';

export interface EntryMovePlan {
  activeEntry: EntryComponentMatch;
  beforeEntryId: string | null;
  optimisticEntries: EntryComponentMatch[];
}

/** Returns `null` when the move is a no-op or either Entry is missing. */
export const planEntryMove = (
  sortedEntries: readonly EntryComponentMatch[],
  activeId: string,
  overId: string,
): EntryMovePlan | null => {
  const activeIndex = sortedEntries.findIndex((entry) => entry.id === activeId);
  const overIndex = sortedEntries.findIndex((entry) => entry.id === overId);
  const activeEntry = sortedEntries[activeIndex];
  if (activeEntry == null || overIndex === -1 || activeIndex === overIndex) return null;
  const reordered = arrayMove([...sortedEntries], activeIndex, overIndex);
  return {
    activeEntry,
    beforeEntryId: reordered[overIndex + 1]?.id ?? null,
    optimisticEntries: reordered.map((entry, index) => {
      const position = sortedEntries[index];
      return position == null
        ? entry
        : { ...entry, pos: position.pos, posP: position.posP, posQ: position.posQ };
    }),
  };
};
