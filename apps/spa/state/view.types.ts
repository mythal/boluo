interface RootRoute {
  type: 'ROOT';
}

interface SpaceRoute {
  type: 'SPACE';
  spaceId: string;
}

interface InviteRoute {
  type: 'INVITE';
  spaceId: string;
  token: string;
}

interface NotFoundRoute {
  type: 'NOT_FOUND';
}

export type Route = RootRoute | SpaceRoute | NotFoundRoute | InviteRoute;
