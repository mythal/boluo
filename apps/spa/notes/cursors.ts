import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import { type NoteCursor, parseNoteCursor } from '@boluo/note';
import type { RemoteCursor } from '@boluo/note/editor';
import { classifyLightOrDark } from '@boluo/theme';
import { useMemo } from 'react';
import { type AwarenessKey, useAwareness } from '../awareness/hooks';
import { resolveUserDisplayColor } from '../characters/color';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import { useNameColorMapper } from '../state/colorVision';

/** Holds only positions, never text, because everyone in the Space receives it. */
export const noteCursor: AwarenessKey<NoteCursor> = { name: 'note/cursor', parse: parseNoteCursor };

const UNKNOWN_SENDER_COLOR = 'var(--color-text-secondary)';

export const useRemoteCursors = (spaceId: string, documentId: string): readonly RemoteCursor[] => {
  const peers = useAwareness(documentId, noteCursor);
  const { data: members } = useQuerySpaceMembers(spaceId);
  const theme = classifyLightOrDark(useResolvedTheme());
  const mapNameColor = useNameColorMapper();
  return useMemo(() => {
    return peers.map(({ connectionId, sender, state }): RemoteCursor => {
      const user = members?.[sender]?.user;
      return {
        id: connectionId,
        name: user?.nickname ?? '',
        color:
          user == null ? UNKNOWN_SENDER_COLOR : mapNameColor(resolveUserDisplayColor(user, theme)),
        cursor: state,
      };
    });
  }, [peers, members, theme, mapNameColor]);
};
