import type { AccessPolicy, ApiError } from '@boluo/api';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { canEditResource } from '../access/permissions';
import { blockingError } from './queryError';
import { findSharedScope, useSpaceScopes } from './space-scopes';

export type CreateTarget = 'main' | 'shared';

export interface SpaceScopeAccess {
  readonly mainScopeId: string;
  readonly sharedScopeId: string | null;
  readonly createTargets: readonly CreateTarget[];
  readonly canEditScope: (scopeId: string) => boolean;
}

export type SpaceScopeAccessState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: ApiError }
  | { readonly status: 'ready'; readonly access: SpaceScopeAccess };

export const useSpaceScopeAccess = (spaceId: string): SpaceScopeAccessState => {
  const currentUser = useQueryCurrentUser();
  const space = useQuerySpace(spaceId);
  const member = useMySpaceMember(spaceId);
  const scopes = useSpaceScopes(spaceId);
  const error = blockingError(space) ?? blockingError(scopes) ?? blockingError(member);
  if (error != null) return { status: 'error', error };
  const spaceData = space.data;
  const spaceScopes = scopes.data;
  if (spaceData == null || spaceScopes == null) return { status: 'loading' };
  const userId = currentUser.data?.id;
  const mySpaceMember = member.data ?? null;
  const canEdit = (accessPolicy: AccessPolicy) =>
    canEditResource({
      accessPolicy,
      ownerId: null,
      userId,
      isResourceMember: mySpaceMember != null,
      isGameMaster: mySpaceMember?.isGameMaster === true,
      canManageSpace:
        mySpaceMember?.isAdmin === true || (userId != null && userId === spaceData.ownerId),
    });
  const { main } = spaceScopes;
  const allScopes = [main, ...spaceScopes.purposes.map(({ scope }) => scope)];
  const createTargets: CreateTarget[] =
    mySpaceMember == null ? [] : canEdit(main.accessPolicy) ? ['main', 'shared'] : ['shared'];
  return {
    status: 'ready',
    access: {
      mainScopeId: main.id,
      sharedScopeId: findSharedScope(spaceScopes)?.scope.id ?? null,
      createTargets,
      canEditScope: (scopeId) => {
        const scope = allScopes.find(({ id }) => id === scopeId);
        return scope != null && canEdit(scope.accessPolicy);
      },
    },
  };
};
