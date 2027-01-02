import type { EntityOf } from '@boluo/api';
import Mountain from '@boluo/icons/Mountain';
import NotebookText from '@boluo/icons/NotebookText';
import { EntityLink, EntityLinkText, linkHref } from '@boluo/ui/entities/EntityLink';
import Icon from '@boluo/ui/Icon';
import type { FC } from 'react';
import { useOpenPane } from '../../hooks/useOpenPane';
import { paneHrefWithRoute } from '../../href';
import { parseInternalPaneLink } from '../../state/internal-pane-link';

/** Opens a link to a pane of this space in the workspace instead of a new tab. */
export const ChatLink: FC<{
  source: string;
  entity: EntityOf<'Link'>;
  spaceId: string | undefined;
}> = ({ source, entity, spaceId }) => {
  const openPane = useOpenPane();
  const rawHref = linkHref(source, entity);
  const internalPane =
    typeof window === 'undefined'
      ? null
      : parseInternalPaneLink(rawHref, window.location.origin, spaceId);

  if (internalPane == null || spaceId == null) {
    return <EntityLink source={source} entity={entity} />;
  }

  const localHref = paneHrefWithRoute(spaceId, internalPane);
  const icon =
    internalPane.type === 'GRID_MAP' ? (
      <span className="mr-0.5">
        <Icon icon={Mountain} />
      </span>
    ) : internalPane.type === 'NOTE' ? (
      <span className="mr-0.5">
        <Icon icon={NotebookText} />
      </span>
    ) : null;

  return (
    <a
      href={localHref}
      title={entity.title ?? undefined}
      className="EntityLink underline underline-offset-2"
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        openPane(internalPane);
      }}
    >
      {icon}
      <EntityLinkText source={source} entity={entity} />
    </a>
  );
};
