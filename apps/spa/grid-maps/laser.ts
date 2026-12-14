import { type LaserState, type PeerLaser, decodeLaser, encodeLaser } from '@boluo/grid-map';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import { useMemo } from 'react';
import { type AwarenessKey, useAwareness } from '../awareness/hooks';
import { colorOnLightMap, senderColor } from './pointer';

export const gridMapLaser: AwarenessKey<LaserState> = {
  name: 'grid-map/laser',
  parse: (state) => {
    const stroke = decodeLaser(state);
    return stroke == null ? null : encodeLaser(stroke);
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
