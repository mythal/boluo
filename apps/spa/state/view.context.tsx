import { atom, useAtomValue } from 'jotai';
import { createContext, type FC, type ReactNode, use, useMemo } from 'react';
import { isSamePaneSlot } from './panes';
import { effectiveFocusSlotAtom } from './view.atoms';
import type { PaneInstanceId, PaneSlot } from './view.types';

interface PaneSlotContextValue {
  instanceId: PaneInstanceId | null;
  isolated: boolean;
  slot: PaneSlot | null;
  focused: boolean;
}

const PaneSlotContext = createContext<PaneSlotContextValue>({
  instanceId: null,
  isolated: false,
  slot: null,
  focused: true,
});

export const usePaneSlotContext = (): PaneSlotContextValue => use(PaneSlotContext);

interface Props {
  children: ReactNode;
  instanceId: PaneInstanceId;
  isolated?: boolean;
  slot: PaneSlot;
}

export const PaneProvider: FC<Props> = ({ instanceId, isolated = false, slot, children }) => {
  const isFocusedAtom = useMemo(
    () => atom((get) => isSamePaneSlot(get(effectiveFocusSlotAtom), slot)),
    [slot],
  );
  const focused = useAtomValue(isFocusedAtom);

  const value = useMemo<PaneSlotContextValue>(
    () => ({ instanceId, isolated, slot, focused }),
    [focused, instanceId, isolated, slot],
  );

  return <PaneSlotContext value={value}>{children}</PaneSlotContext>;
};
