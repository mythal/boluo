import { useMapVision } from '../../state/colorVision';
import { type GridMap, createLocalGridMapStore, riverCrossing } from '@boluo/grid-map';
import { GridMapEditor, type GridMapEditorHandle } from '@boluo/grid-map/editor';
import MoundShovel from '@boluo/icons/MoundShovel';
import RotateCcw from '@boluo/icons/RotateCcw';
import X from '@boluo/icons/X';
import { Button } from '@boluo/ui/Button';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { type FC, useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { TWEMOJI_BASE_URL } from '../../grid-maps/download';
import type { GridMapSandboxPane } from '../../state/pane-specs';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneHeaderMoreButton } from '../PaneHeaderMoreButton';
import { GridMapHeaderMore } from './GridMapHeaderMore';

// Sub-pane navigation unmounts the editor but keeps the pane data in history.
const sessions = new WeakMap<GridMapSandboxPane, GridMap>();

const PaneGridMapSandbox: FC<{ pane: GridMapSandboxPane }> = ({ pane }) => {
  const intl = useIntl();
  const name = intl.formatMessage({ defaultMessage: 'Two-Copper Crossing' });
  const [store, setStore] = useState(() =>
    createLocalGridMapStore(sessions.get(pane) ?? riverCrossing(intl), {
      onChange: (next) => sessions.set(pane, next),
    }),
  );
  const { map } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [generation, setGeneration] = useState(0);
  const [gmMode, setGmMode] = useState(false);
  const [menu, setMenu] = useState<'reset' | 'more' | null>(null);
  const [showHint, setShowHint] = useState(true);
  const colorVision = useMapVision();
  const editorRef = useRef<GridMapEditorHandle>(null);
  const readLocalMap = useCallback(() => store.getSnapshot().map, [store]);

  const reset = () => {
    const next = riverCrossing(intl);
    sessions.set(pane, next);
    setStore(createLocalGridMapStore(next, { onChange: (updated) => sessions.set(pane, updated) }));
    setGeneration((value) => value + 1);
    setGmMode(false);
    setMenu(null);
    setShowHint(true);
  };

  return (
    <PaneBox
      scroll="children"
      header={
        <PaneHeaderBox
          icon={<MoundShovel />}
          operators={
            <>
              <PaneHeaderButton
                aria-label={intl.formatMessage({ defaultMessage: 'Reset sandbox' })}
                active={menu === 'reset'}
                onClick={() => setMenu(menu === 'reset' ? null : 'reset')}
              >
                <RotateCcw />
                <span className="hidden @xl:inline">
                  <FormattedMessage defaultMessage="Reset" />
                </span>
              </PaneHeaderButton>
              <PaneHeaderMoreButton
                on={menu === 'more'}
                toggle={() => setMenu(menu === 'more' ? null : 'more')}
              />
            </>
          }
          subheader={
            menu === 'reset' ? (
              <div className="px-pane flex flex-wrap items-center gap-2 py-2 text-sm">
                <FormattedMessage defaultMessage="Reset the sandbox and discard your edits?" />
                <Button small onClick={() => setMenu(null)}>
                  <FormattedMessage defaultMessage="Cancel" />
                </Button>
                <Button small variant="danger" onClick={reset}>
                  <FormattedMessage defaultMessage="Reset" />
                </Button>
              </div>
            ) : (
              menu === 'more' && (
                <GridMapHeaderMore
                  name={name}
                  gmMode={gmMode}
                  map={map}
                  readLocalMap={readLocalMap}
                  editorRef={editorRef}
                />
              )
            )
          }
        >
          <FormattedMessage defaultMessage="Sandbox" />
          <span className="hidden @lg:inline"> · {name}</span>
          <span className="text-text-muted ml-2 text-xs font-normal">
            <FormattedMessage defaultMessage="Edits won’t be saved" />
          </span>
        </PaneHeaderBox>
      }
    >
      <GridMapEditor
        colorVision={colorVision}
        ref={editorRef}
        key={generation}
        store={store}
        initialLayer="creature"
        onGmModeChange={setGmMode}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
        overlayClassName="pt-pane-header-fade"
        banner={
          showHint ? (
            <div className="bg-surface-default border-border-default flex items-center gap-2 rounded-sm border py-1.5 pr-1.5 pl-3 text-xs">
              <span className="flex-1">
                <strong className="@lg:hidden">{name} · </strong>
                <FormattedMessage defaultMessage="The bridge is burning and the toll went up. Drag tokens, switch to 3D, or toggle GM mode to see behind the locked door." />
              </span>
              <button
                type="button"
                aria-label={intl.formatMessage({ defaultMessage: 'Close' })}
                className="hover:bg-surface-muted inline-flex shrink-0 cursor-pointer rounded-sm p-1"
                onClick={() => setShowHint(false)}
              >
                <X />
              </button>
            </div>
          ) : null
        }
      />
    </PaneBox>
  );
};

export default PaneGridMapSandbox;
