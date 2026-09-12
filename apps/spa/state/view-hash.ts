import { Ok, type Result } from '@boluo/utils/result';
import { isUuid } from '@boluo/utils/id';
import { decodePaneLayoutQuery, encodePaneLayoutQuery } from './pane-layout-url';
import type { DecodedPaneLayout, PaneLayout, PaneLayoutError } from './pane-layout.types';
import type { Route } from './view.types';

export interface DecodedViewHash extends DecodedPaneLayout {
  route: Route;
}

export const routeFromViewHash = (raw: string): Route => {
  const query = raw.startsWith('#') ? raw.slice(1) : raw;
  const params = new URLSearchParams(query);
  let route = params.get('route') ?? '';
  if (route === '' || route === '/') return { type: 'ROOT' };
  if (route.startsWith('"') && route.endsWith('"')) route = route.slice(1, -1);
  return isUuid(route) ? { type: 'SPACE', spaceId: route } : { type: 'NOT_FOUND' };
};

export const decodeViewHash = (raw: string): Result<DecodedViewHash, PaneLayoutError> => {
  const query = raw.startsWith('#') ? raw.slice(1) : raw;
  const route = routeFromViewHash(query);
  const currentSpaceId = route.type === 'SPACE' ? route.spaceId : undefined;
  return decodePaneLayoutQuery(query, currentSpaceId).map(({ layout, source }) => ({
    route,
    layout,
    source,
  }));
};

const routeToHash = (route: Route): string | null => {
  switch (route.type) {
    case 'ROOT':
      return null;
    case 'SPACE':
    case 'INVITE':
      return route.spaceId;
    case 'NOT_FOUND':
      return '404';
  }
};

export const encodeViewHash = (
  route: Route,
  layout: PaneLayout,
): Result<string, PaneLayoutError> => {
  const routeValue = routeToHash(route);
  const currentSpaceId = route.type === 'SPACE' ? route.spaceId : undefined;
  const encodedLayout = encodePaneLayoutQuery(layout, currentSpaceId);
  if (encodedLayout.isErr) return encodedLayout;

  const parts: string[] = [];
  if (routeValue != null) parts.push(`route=${encodeURIComponent(routeValue)}`);
  if (layout.columns.length > 0 || layout.transient.length > 0) {
    parts.push(encodedLayout.some);
  }
  return new Ok(parts.join('&'));
};
