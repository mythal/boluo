import type { Entry, EntryComponentMatch } from '@boluo/api';
import { type ReadGridMapFile } from '@boluo/grid-map';
import { useQueryEntriesByComponent } from '@boluo/hooks/useQueryEntriesByComponent';
import Flag from '@boluo/icons/Flag';
import Mountain from '@boluo/icons/Mountain';
import Plus from '@boluo/icons/Plus';
import { Button } from '@boluo/ui/Button';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import clsx from 'clsx';
import { useAtomValue } from 'jotai';
import { type FC, useMemo, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSWRConfig } from 'swr';
import { matchesEntryComponentQueries } from '@boluo/hooks/entryQueryKeys';
import { useSpaceScopeAccess } from '../../scopes/access';
import { GRID_MAP_COMPONENT_TYPE, readGridMapSize } from '../../grid-maps/payload';
import { unusedName } from '../../grid-maps/names';
import { spaceScopesKey } from '../../scopes/space-scopes';
import { useIsMobileViewport } from '../../breakpoint';
import { useOpenPane } from '../../hooks/useOpenPane';
import { isSamePane } from '../../state/panes';
import { openPanesAtom } from '../../state/view.atoms';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { CreateGridMapForm } from './CreateGridMapForm';
import { ExperimentalNotice } from './ExperimentalNotice';
import { ImportGridMapButton } from './ImportGridMapButton';

interface Props {
  spaceId: string;
}

interface ListedMap {
  entry: EntryComponentMatch;
  collaborative: boolean;
}

const GridMapItem: FC<{ map: ListedMap; active: boolean; onSelect: () => void }> = ({
  map: { entry, collaborative },
  active,
  onSelect,
}) => {
  const size = readGridMapSize(entry.component);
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
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{entry.displayName}</span>
      {collaborative && (
        <span className="text-text-muted text-xs">
          <FormattedMessage defaultMessage="All members can edit" />
        </span>
      )}
      {size != null && (
        <span className="text-text-muted text-xs tabular-nums">
          {size.width}×{size.height}
        </span>
      )}
    </button>
  );
};

export const PaneGridMaps: FC<Props> = ({ spaceId }) => {
  const accessState = useSpaceScopeAccess(spaceId);
  const access = accessState.status === 'ready' ? accessState.access : null;
  const sharedScopeId = access?.sharedScopeId ?? undefined;
  const mainMaps = useQueryEntriesByComponent(
    spaceId,
    access?.mainScopeId,
    GRID_MAP_COMPONENT_TYPE,
  );
  const sharedMaps = useQueryEntriesByComponent(spaceId, sharedScopeId, GRID_MAP_COMPONENT_TYPE);
  const [creating, setCreating] = useState<
    { readonly kind: 'new' } | { readonly kind: 'import'; readonly file: ReadGridMapFile } | null
  >(null);
  const openPanes = useAtomValue(openPanesAtom);
  const openPane = useOpenPane();
  const canToggle = !useIsMobileViewport();
  const { mutate } = useSWRConfig();

  const maps = useMemo((): ListedMap[] => {
    const listed = [
      ...(mainMaps.data ?? []).map((entry) => ({ entry, collaborative: false })),
      ...(sharedMaps.data ?? []).map((entry) => ({ entry, collaborative: true })),
    ];
    return listed.sort((a, b) => b.entry.created.localeCompare(a.entry.created));
  }, [mainMaps.data, sharedMaps.data]);

  const error =
    (accessState.status === 'error' ? accessState.error : null) ??
    mainMaps.error ??
    sharedMaps.error;
  const loading =
    accessState.status === 'loading' ||
    mainMaps.isLoading ||
    (sharedScopeId != null && sharedMaps.isLoading);

  const openMap = (entry: { id: string; scopeId: string }, allowToggle = true) =>
    openPane({ type: 'GRID_MAP', spaceId, scopeId: entry.scopeId, entryId: entry.id }, 'auto', {
      toggle: allowToggle && canToggle,
    });

  const openSandbox = () => openPane({ type: 'GRID_MAP_SANDBOX', spaceId });

  const handleCreated = (entry: Entry) => {
    setCreating(null);
    void mutate(spaceScopesKey(spaceId));
    void mutate(matchesEntryComponentQueries(spaceId, entry.scopeId));
    openMap(entry, false);
  };

  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<Mountain />}>
          <FormattedMessage defaultMessage="Maps" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane flex max-w-md flex-col gap-4">
        <ExperimentalNotice />
        {access != null && access.createTargets.length > 0 && creating != null ? (
          <CreateGridMapForm
            spaceId={spaceId}
            access={access}
            imported={creating.kind === 'import' ? creating.file : undefined}
            onCreated={handleCreated}
            onCancel={() => setCreating(null)}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {access != null && access.createTargets.length > 0 && (
              <>
                <Button small onClick={() => setCreating({ kind: 'new' })}>
                  <Plus />
                  <FormattedMessage defaultMessage="New map" />
                </Button>
                <ImportGridMapButton
                  onRead={(file) => {
                    const name = unusedName(
                      file.name,
                      maps.map((map) => map.entry.displayName),
                    );
                    setCreating({ kind: 'import', file: { ...file, name } });
                  }}
                />
              </>
            )}
            <Button small onClick={openSandbox}>
              <Flag />
              <FormattedMessage defaultMessage="Sandbox" />
            </Button>
          </div>
        )}
        {error != null && (
          <Failed
            code={error.code}
            title={<FormattedMessage defaultMessage="Maps could not be loaded." />}
          />
        )}
        {loading ? (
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
          <div className="flex flex-col gap-1.5">
            {maps.map((map) => (
              <GridMapItem
                key={map.entry.id}
                map={map}
                active={openPanes.some((pane) =>
                  isSamePane(pane, {
                    type: 'GRID_MAP',
                    spaceId,
                    scopeId: map.entry.scopeId,
                    entryId: map.entry.id,
                  }),
                )}
                onSelect={() => openMap(map.entry)}
              />
            ))}
          </div>
        )}
      </div>
    </PaneBox>
  );
};

export default PaneGridMaps;
