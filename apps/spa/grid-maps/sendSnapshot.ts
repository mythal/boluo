import type { AccessPolicy, ApiErrorCode, ChannelWithMaybeMember, Entities } from '@boluo/api';
import { isOpenToPlayers } from '../access/permissions';
import { paneHrefWithRoute } from '../href';

export const sortSnapshotChannels = <T extends ChannelWithMaybeMember>(
  channels: readonly T[],
  visibleChannelIds: readonly string[],
  openChannelIds: readonly string[],
): T[] => {
  const visibleSet = new Set(visibleChannelIds);
  const openSet = new Set(openChannelIds);
  const rank = ({ channel }: T): number =>
    visibleSet.has(channel.id) ? 0 : openSet.has(channel.id) ? 1 : 2;
  return [...channels].sort((a, b) => rank(a) - rank(b));
};

export interface InferSnapshotChannelOptions {
  readonly accessChannelId: string | null;
  readonly joinedChannels: readonly ChannelWithMaybeMember[];
  readonly visibleChannelIds: readonly string[];
}

/**
 * Preselects a joined channel that is currently visible on screen. When the map is scoped to a
 * specific channel, only that channel is preselected (if visible), avoiding cross-channel slips.
 */
export const inferSnapshotChannelId = ({
  accessChannelId,
  joinedChannels,
  visibleChannelIds,
}: InferSnapshotChannelOptions): string => {
  const eligibleIds = new Set(
    joinedChannels
      .filter(({ channel, member }) => member != null && !channel.isArchived)
      .map(({ channel }) => channel.id),
  );
  if (accessChannelId != null) {
    return eligibleIds.has(accessChannelId) && visibleChannelIds.includes(accessChannelId)
      ? accessChannelId
      : '';
  }
  return visibleChannelIds.find((id) => eligibleIds.has(id)) ?? '';
};

export interface BuildMapSnapshotMessageOptions {
  readonly spaceId: string;
  readonly documentId: string;
  readonly title: string;
  readonly fallbackTitle: string;
  readonly accessPolicy: AccessPolicy;
  readonly accessChannelId: string | null;
  readonly targetChannelId: string;
  readonly rawCaption: string;
  readonly origin: string;
}

export interface BuiltSnapshotMessage {
  readonly text: string;
  readonly entities: Entities;
}

export const buildMapSnapshotMessage = ({
  spaceId,
  documentId,
  title,
  fallbackTitle,
  accessPolicy,
  accessChannelId,
  targetChannelId,
  rawCaption,
  origin,
}: BuildMapSnapshotMessageOptions): BuiltSnapshotMessage => {
  const resolvedTitle = title.trim() || fallbackTitle;
  const caption = rawCaption.trim();

  const canLinkInChannel =
    isOpenToPlayers(accessPolicy) &&
    (accessChannelId == null || accessChannelId === targetChannelId);

  if (!canLinkInChannel) {
    const text = caption || resolvedTitle;
    return {
      text,
      entities: [{ type: 'Text', start: 0, len: text.length }],
    };
  }

  const normalizedOrigin = origin.endsWith('/') ? origin.slice(0, -1) : origin;
  const href = `${normalizedOrigin}/${paneHrefWithRoute(spaceId, { type: 'GRID_MAP', spaceId, documentId })}`;
  const linkEntity = {
    type: 'Link' as const,
    start: 0,
    len: resolvedTitle.length,
    href,
    child: { type: 'Text' as const, start: 0, len: resolvedTitle.length },
  };

  if (caption === '' || caption === resolvedTitle) {
    return {
      text: resolvedTitle,
      entities: [linkEntity],
    };
  }

  const suffix = ` · ${caption}`;
  return {
    text: `${resolvedTitle}${suffix}`,
    entities: [linkEntity, { type: 'Text', start: resolvedTitle.length, len: suffix.length }],
  };
};

export const isUncertainSendError = (code: ApiErrorCode): boolean =>
  code === 'REQUEST_TIMEOUT' || code === 'FETCH_FAIL' || code === 'NOT_JSON';
