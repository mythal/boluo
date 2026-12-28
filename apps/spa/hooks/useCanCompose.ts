import type { Channel, MemberWithUser } from '@boluo/api';
import { useChannel } from './useChannel';
import { useMember } from './useMember';

export const canCompose = (
  member: MemberWithUser | null,
  channel: Channel | null,
): member is MemberWithUser => member != null && !channel?.isArchived;

export const useCanCompose = (): boolean => canCompose(useMember(), useChannel());
