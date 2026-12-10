import type { AccessPolicy, ApiError } from '@boluo/api';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { canEditResource } from '../access/permissions';
import { blockingError } from './queryError';
import { findSharedScope, useSpaceScopes } from './scopes';

/** `main` maps only managers and GMs can edit; `shared` maps all members can. */
export type CreateTarget = 'main' | 'shared';

export interface GridMapAccess {
  readonly mainScopeId: string;
  /** `null` until a member creates the shared Scope. */
  readonly sharedScopeId: string | null;
  /** Empty for those who are not members. */
  readonly createTargets: readonly CreateTarget[];
  readonly canEditScope: (scopeId: string) => boolean;
}

export type GridMapAccessState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: ApiError }
  | { readonly status: 'ready'; readonly access: GridMapAccess };

export const useGridMapAccess = (spaceId: string): GridMapAccessState => {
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
