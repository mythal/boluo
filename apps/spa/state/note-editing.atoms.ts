import { atom } from 'jotai';
import { atomFamily } from 'jotai-family';
import type { PaneInstanceId, PaneNode } from './view.types';

export const isNoteEditingAtomFamily = atomFamily((_instanceId: PaneInstanceId) => atom(false));

export const releaseNoteEditing = (removedNodes: readonly PaneNode[]): void => {
  for (const { instanceId } of removedNodes) isNoteEditingAtomFamily.remove(instanceId);
};
