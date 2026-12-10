import type { CharacterPane, ChildPaneRatio, NewPanePosition, Pane, PaneData } from './view.types';

export interface ChildPaneToggleContext {
  paneLimit: number;
  paneKey: number | null;
  isChildPane: boolean;
  ratio: ChildPaneRatio;
}

export const isSamePane = (pane: PaneData, target: PaneData): boolean => {
  if (pane.type !== target.type) {
    return false;
  }
  if (pane.type === 'CHANNEL' && target.type === 'CHANNEL') {
    return pane.channelId === target.channelId;
  }
  if (pane.type === 'PROFILE' && target.type === 'PROFILE') {
    return pane.userId === target.userId;
  }
  if (pane.type === 'SPACE_MEMBERS' && target.type === 'SPACE_MEMBERS') {
    return pane.spaceId === target.spaceId;
  }
  if (pane.type === 'CHARACTER' && target.type === 'CHARACTER') {
    return pane.spaceId === target.spaceId && pane.characterId === target.characterId;
  }
  if (pane.type === 'CHARACTERS' && target.type === 'CHARACTERS') {
    return pane.spaceId === target.spaceId;
  }
  if (pane.type === 'GRID_MAPS' && target.type === 'GRID_MAPS') {
    return pane.spaceId === target.spaceId;
  }
  if (pane.type === 'GRID_MAP' && target.type === 'GRID_MAP') {
    return pane.spaceId === target.spaceId && pane.entryId === target.entryId;
  }
  if (pane.type === 'SPACE_SETTINGS' && target.type === 'SPACE_SETTINGS') {
    return pane.spaceId === target.spaceId;
  }
  return true;
};

export const listOpenPaneData = (panes: readonly Pane[]): PaneData[] => {
  const openPanes: PaneData[] = [];
  for (const pane of panes) {
    openPanes.push(pane);
    if (pane.child != null) {
      openPanes.push(pane.child.pane);
    }
  }
  return openPanes;
};

export const hasOpenPane = (panes: readonly Pane[], target: PaneData): boolean =>
  listOpenPaneData(panes).some((pane) => isSamePane(pane, target));

export const findNextPaneKey = (panes: readonly Pane[]): number => {
  if (panes.length === 0) {
    return 0;
  }
  for (let i = 0; i <= panes.length; i++) {
    if (panes.findIndex((pane) => pane.key === i) === -1) {
      return i;
    }
  }
  return Math.max(...panes.map((pane) => pane.key)) + 1;
};

export const insertPaneByPosition = (
  panes: Pane[],
  pane: Pane,
  position: NewPanePosition,
): Pane[] => {
  const nextPanes = [...panes];
  if (position === 'HEAD') {
    nextPanes.unshift(pane);
    return nextPanes;
  } else if (position === 'TAIL') {
    nextPanes.push(pane);
    return nextPanes;
  }

  const { refKey, before } = position;
  const refIndex = nextPanes.findIndex((pane) => pane.key === refKey);
  if (refIndex !== -1) {
    nextPanes.splice(before ? refIndex : refIndex + 1, 0, pane);
    return nextPanes;
  }
  nextPanes.push(pane);
  return nextPanes;
};

const findPane = (panes: readonly Pane[], pane: PaneData) => {
  for (let i = 0; i < panes.length; i++) {
    const current = panes[i]!;
    if (isSamePane(current, pane)) {
      return { index: i, isChild: false };
    }
    if (current.child && isSamePane(current.child.pane, pane)) {
      return { index: i, isChild: true };
    }
  }
  return null;
};

export const findPaneLocation = (
  panes: readonly Pane[],
  target: PaneData,
): { key: number; isChild: boolean } | null => {
  const existing = findPane(panes, target);
  if (existing == null) return null;
  return { key: panes[existing.index]!.key, isChild: existing.isChild };
};

export const isPaneAtSlot = (
  panes: readonly Pane[],
  { paneKey, isChildPane }: { paneKey: number | null; isChildPane: boolean },
  expectedPane: PaneData,
): boolean => {
  if (paneKey == null) return false;
  const currentPane = panes.find((pane) => pane.key === paneKey);
  if (currentPane == null) return false;
  const target = isChildPane ? currentPane.child?.pane : currentPane;
  return target != null && isSamePane(target, expectedPane);
};

export const closePane = (panes: Pane[], target: PaneData): Pane[] => {
  const existing = findPane(panes, target);
  if (existing == null) return panes;
  const nextPanes = [...panes];
  const pane = nextPanes[existing.index]!;
  if (existing.isChild) {
    nextPanes[existing.index] = { ...pane, child: undefined };
  } else if (pane.child) {
    nextPanes[existing.index] = { ...pane.child.pane, key: pane.key };
  } else {
    nextPanes.splice(existing.index, 1);
  }
  return nextPanes;
};

export const toggleChildPane = (
  panes: Pane[],
  pane: PaneData,
  { paneLimit, paneKey, isChildPane, ratio }: ChildPaneToggleContext,
): Pane[] => {
  const index = panes.findIndex((x) => x.key === paneKey);
  if (index === -1) return panes;
  const currentPane = panes[index]!;
  if (isChildPane && currentPane.child) {
    if (paneLimit === 1) {
      return [{ ...currentPane.child.pane, key: 0, child: { pane, ratio } }];
    }
    const nextPanes = [...panes];
    const promotedPane: Pane = { ...currentPane.child.pane, key: findNextPaneKey(panes) };
    nextPanes[index] = { ...currentPane, child: undefined };
    nextPanes.splice(index + 1, 0, {
      ...promotedPane,
      child: { pane, ratio },
    });
    return nextPanes;
  }
  const nextPanes = [...panes];
  if (currentPane.child && isSamePane(currentPane.child.pane, pane)) {
    nextPanes[index] = { ...currentPane, child: undefined };
  } else {
    nextPanes[index] = { ...currentPane, child: { pane, ratio } };
  }
  return nextPanes;
};

export const toggleTopLevelPane = (
  panes: Pane[],
  pane: PaneData,
  { paneLimit, position = 'HEAD' }: { paneLimit: number; position?: NewPanePosition },
): Pane[] => {
  if (pane.type === 'EMPTY') return panes;
  if (paneLimit === 1) {
    return [{ ...pane, key: 0 }];
  }
  if (findPane(panes, pane) != null) {
    return closePane(panes, pane);
  }
  return insertPaneByPosition(panes, { ...pane, key: findNextPaneKey(panes) }, position);
};

export const toggleCharacterDetailsPane = (
  panes: Pane[],
  characterPane: CharacterPane,
  context: ChildPaneToggleContext,
): Pane[] => {
  const visiblePanes = panes.slice(0, context.paneLimit);
  if (hasOpenPane(visiblePanes, characterPane)) {
    return closePane(panes, characterPane);
  }
  return toggleChildPane(panes, characterPane, context);
};
