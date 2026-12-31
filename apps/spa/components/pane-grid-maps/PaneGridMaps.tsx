import type { DocumentListItem } from '@boluo/api';
import { type ReadGridMapFile } from '@boluo/grid-map';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQueryDocuments } from '@boluo/hooks/useQueryDocuments';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import Archive from '@boluo/icons/Archive';
import MoundShovel from '@boluo/icons/MoundShovel';
import Mountain from '@boluo/icons/Mountain';
import Plus from '@boluo/icons/Plus';
import { Badge } from '@boluo/ui/Badge';
import { Button } from '@boluo/ui/Button';
import { ChoiceField } from '@boluo/ui/Field';
import { Failed } from '@boluo/ui/Failed';
import Icon from '@boluo/ui/Icon';
import { Loading } from '@boluo/ui/Loading';
import clsx from 'clsx';
import { useAtomValue } from 'jotai';
import { type FC, useMemo, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { unusedName } from '../../grid-maps/names';
import { useOpenPane } from '../../hooks/useOpenPane';
import { isSamePane } from '../../state/panes';
import { openPanesAtom } from '../../state/view.atoms';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { CreateGridMapForm } from './CreateGridMapForm';
import { ImportGridMapButton } from './ImportGridMapButton';

interface Props {
  spaceId: string;
}

const NO_DOCUMENTS: readonly DocumentListItem[] = [];

const GridMapItem: FC<{ map: DocumentListItem; active: boolean; onSelect: () => void }> = ({
  map,
  active,
  onSelect,
}) => {
  const size = map.summary.kind === 'GRID_MAP' ? map.summary.map : null;
  const isArchived = map.archivedAt != null;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={clsx(
        'flex w-full cursor-pointer items-center gap-3 rounded border px-3 py-2.5 text-left transition-colors',
        active
          ? 'bg-surface-interactive-active border-border-strong'
          : 'bg-surface-default border-border-default hover:bg-surface-interactive-hover',
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <span
          className={clsx(
            'min-w-0 truncate text-sm font-semibold',
            isArchived && 'text-text-secondary',
          )}
        >
          {map.title}
        </span>
        {isArchived && (
          <Badge className="shrink-0" icon={<Icon icon={Archive} />}>
            <FormattedMessage defaultMessage="Archived" />
          </Badge>
        )}
      </div>
      {map.accessPolicy === 'COLLABORATIVE' && (
        <span className="text-text-muted shrink-0 text-xs">
          <FormattedMessage defaultMessage="All members can edit" />
        </span>
      )}
      {size != null ? (
        <span className="text-text-muted shrink-0 text-xs tabular-nums">
          {size.width}×{size.height}
        </span>
      ) : (
        <span className="text-state-danger-text shrink-0 text-xs">
          <FormattedMessage defaultMessage="Unreadable" />
        </span>
      )}
    </button>
  );
};

export const PaneGridMaps: FC<Props> = ({ spaceId }) => {
  const { data: documents = NO_DOCUMENTS, error, isLoading } = useQueryDocuments(spaceId);
  const { data: currentUser } = useQueryCurrentUser();
  const { data: mySpaceMember } = useMySpaceMember(spaceId);
  const [includesArchived, setIncludesArchived] = useState(false);
  const [creating, setCreating] = useState<
    { readonly kind: 'new' } | { readonly kind: 'import'; readonly file: ReadGridMapFile } | null
  >(null);
  const openPanes = useAtomValue(openPanesAtom);
  const openPane = useOpenPane();
  const canToggle = !useIsMobileViewport();

  const allMaps = useMemo(
    () =>
      documents
        .filter((doc) => doc.kind === 'GRID_MAP')
        .sort((a, b) => b.created.localeCompare(a.created)),
    [documents],
  );
  const hasArchived = allMaps.some(({ archivedAt }) => archivedAt != null);
  const maps = useMemo(
    () => (includesArchived ? allMaps : allMaps.filter(({ archivedAt }) => archivedAt == null)),
    [allMaps, includesArchived],
  );

  const canCreate = currentUser != null && mySpaceMember != null;

  const openMap = (documentId: string, allowToggle = true) =>
    openPane({ type: 'GRID_MAP', spaceId, documentId }, 'auto', {
      toggle: allowToggle && canToggle,
    });

  const openSandbox = () => openPane({ type: 'GRID_MAP_SANDBOX', spaceId });

  const handleCreated = (documentId: string) => {
    setCreating(null);
    openMap(documentId, false);
  };

  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<Mountain />}>
          <FormattedMessage defaultMessage="Atlas" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane flex flex-col gap-4">
        {canCreate && creating != null ? (
          <CreateGridMapForm
            spaceId={spaceId}
            imported={creating.kind === 'import' ? creating.file : undefined}
            onCreated={handleCreated}
            onCancel={() => setCreating(null)}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {canCreate && (
              <>
                <Button small onClick={() => setCreating({ kind: 'new' })}>
                  <Plus />
                  <FormattedMessage defaultMessage="New map" />
                </Button>
                <ImportGridMapButton
                  onRead={(file) => {
                    const name = unusedName(
                      file.name,
                      allMaps.map((map) => map.title),
                    );
                    setCreating({ kind: 'import', file: { ...file, name } });
                  }}
                />
              </>
            )}
            <Button small onClick={openSandbox}>
              <MoundShovel />
              <FormattedMessage defaultMessage="Sandbox" />
            </Button>
          </div>
        )}
        {hasArchived && (
          <ChoiceField
            small
            className="self-start select-none"
            label={<FormattedMessage defaultMessage="Show archived" />}
          >
            {(control) => (
              <input
                {...control}
                type="checkbox"
                checked={includesArchived}
                onChange={(event) => setIncludesArchived(event.target.checked)}
              />
            )}
          </ChoiceField>
        )}
        {error != null && (
          <Failed
            code={error.code}
            title={<FormattedMessage defaultMessage="Maps could not be loaded." />}
          />
        )}
        {isLoading ? (
          <Loading />
        ) : maps.length === 0 ? (
          error == null && (
            <div className="text-text-muted py-6 text-center text-sm">
              <FormattedMessage defaultMessage="No maps yet." />
              <p className="mt-1">
                <FormattedMessage defaultMessage="Try the sandbox. Your edits won’t be saved." />
              </p>
            </div>
          )
        ) : (
          <div className="card-columns grid gap-1.5">
            {maps.map((map) => (
              <GridMapItem
                key={map.id}
                map={map}
                active={openPanes.some((pane) =>
                  isSamePane(pane, {
                    type: 'GRID_MAP',
                    spaceId,
                    documentId: map.id,
                  }),
                )}
                onSelect={() => openMap(map.id)}
              />
            ))}
          </div>
        )}
      </div>
    </PaneBox>
  );
};

export default PaneGridMaps;
