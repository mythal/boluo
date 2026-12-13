import { type LaserState, type PeerLaser, decodeLaser } from '@boluo/grid-map';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import { useMemo } from 'react';
import { type AwarenessKey, useAwareness } from '../awareness/hooks';
import { colorOnLightMap, senderColor } from './pointer';

export const gridMapLaser: AwarenessKey<LaserState> = {
  name: 'grid-map/laser',
  parse: (state) => {
    if (decodeLaser(state) == null) return null;
    const { id, pt, done } = state as { id: number; pt: number[]; done?: boolean };
    return done === true ? { id, pt, done: true } : { id, pt };
  },
};

export const useGridMapPeerLasers = (spaceId: string, entryId: string): readonly PeerLaser[] => {
  const peers = useAwareness(entryId, gridMapLaser);
  const { data: members } = useQuerySpaceMembers(spaceId);
  return useMemo(
    () =>
      peers.flatMap(({ connectionId, sender, state }): PeerLaser[] => {
        const stroke = decodeLaser(state);
        if (stroke == null) return [];
        const user = members?.[sender]?.user;
        return [
          {
            id: connectionId,
            color: senderColor(user),
            label: user?.nickname ?? '',
            stroke,
          },
        ];
      }),
    [peers, members],
  );
};

export const useCurrentUserMapColor = (): string | undefined => {
  const { data: currentUser } = useQueryCurrentUser();
  return useMemo(
    () => (currentUser == null ? undefined : colorOnLightMap(currentUser)),
    [currentUser],
  );
};
