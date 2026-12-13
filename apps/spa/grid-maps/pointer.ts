import type { User } from '@boluo/api';
import { computeColors, parseGameColor } from '@boluo/color';
import { type PeerCursor } from '@boluo/grid-map/editor';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import { useMemo } from 'react';
import { type AwarenessKey, useAwareness } from '../awareness/hooks';

export type PointerState = { readonly x: number; readonly y: number };

export const gridMapPointer: AwarenessKey<PointerState> = {
  name: 'grid-map/pointer',
  parse: (state) => {
    if (typeof state !== 'object' || state == null || Array.isArray(state)) return null;
    const { x, y } = state;
    return Number.isInteger(x) && Number.isInteger(y) ? { x: x as number, y: y as number } : null;
  },
};

const UNKNOWN_SENDER_COLOR = '#4b5563';

export const colorOnLightMap = (user: User) =>
  computeColors(user.id, parseGameColor(user.defaultColor)).light;

export const senderColor = (user: User | undefined) =>
  user == null ? UNKNOWN_SENDER_COLOR : colorOnLightMap(user);

export const useGridMapPeers = (spaceId: string, entryId: string): readonly PeerCursor[] => {
  const peers = useAwareness(entryId, gridMapPointer);
  const { data: members } = useQuerySpaceMembers(spaceId);
  return useMemo(
    () =>
      peers.map(({ connectionId, sender, state }): PeerCursor => {
        const user = members?.[sender]?.user;
        return {
          id: connectionId,
          x: state.x,
          y: state.y,
          color: senderColor(user),
          label: user?.nickname ?? '',
        };
      }),
    [peers, members],
  );
};
