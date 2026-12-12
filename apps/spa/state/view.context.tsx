import { atom, useAtomValue } from 'jotai';
import { createContext, type FC, type ReactNode, use, useMemo } from 'react';
import { isSamePaneSlot } from './panes';
import { effectiveFocusSlotAtom } from './view.atoms';
import type { DraftScope, PaneInstanceId, PaneSlot } from './view.types';

interface PaneSlotContextValue {
  instanceId: PaneInstanceId | null;
  draftScope?: DraftScope;
  slot: PaneSlot | null;
  focused: boolean;
}

const PaneSlotContext = createContext<PaneSlotContextValue>({
  instanceId: null,
  slot: null,
  focused: true,
});

export const usePaneSlotContext = (): PaneSlotContextValue => use(PaneSlotContext);

interface Props {
  children: ReactNode;
  instanceId: PaneInstanceId;
  draftScope?: DraftScope;
  slot: PaneSlot;
}

export const PaneProvider: FC<Props> = ({ instanceId, draftScope, slot, children }) => {
  const slotKind = slot.kind;
  const slotColId = slot.kind === 'column' ? slot.columnId : undefined;
  const slotColPos = slot.kind === 'column' ? slot.position : undefined;
  const slotFloatId = slot.kind === 'floating' ? slot.floatId : undefined;

  const stableSlot = useMemo<PaneSlot>(() => {
    if (slotKind === 'column') {
      return { kind: 'column', columnId: slotColId!, position: slotColPos! };
    }
    if (slotKind === 'floating') {
      return { kind: 'floating', floatId: slotFloatId! };
    }
    return { kind: slotKind };
  }, [slotColId, slotColPos, slotFloatId, slotKind]);

  const isFocusedAtom = useMemo(
    () => atom((get) => isSamePaneSlot(get(effectiveFocusSlotAtom), stableSlot)),
    [stableSlot],
  );
  const focused = useAtomValue(isFocusedAtom);

  const value = useMemo<PaneSlotContextValue>(
    () => ({ instanceId, draftScope, slot: stableSlot, focused }),
    [draftScope, focused, instanceId, stableSlot],
  );

  return <PaneSlotContext value={value}>{children}</PaneSlotContext>;
};
