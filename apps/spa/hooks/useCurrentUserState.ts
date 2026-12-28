import type { User } from '@boluo/api';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';

export type CurrentUserState =
  | { status: 'loading' }
  | { status: 'failed'; isRetrying: boolean; retry: () => void }
  | { status: 'guest' }
  | { status: 'user'; user: User };

export const useCurrentUserState = (
  config?: Parameters<typeof useQueryCurrentUser>[0],
): CurrentUserState => {
  const { data: user, error, isValidating, mutate } = useQueryCurrentUser(config);
  if (user != null) return { status: 'user', user };
  // The server answers with null when nobody is logged in.
  if (user === null) return { status: 'guest' };
  if (error == null) return { status: 'loading' };
  return { status: 'failed', isRetrying: isValidating, retry: () => void mutate() };
};
