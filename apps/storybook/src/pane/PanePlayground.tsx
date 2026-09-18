import { useCallback, useState } from 'react';
import {
  applyPaneWorkspaceCommandsOrThrow,
  emptyPaneWorkspace,
  findPanePlacement,
  type PaneId,
  type PaneWorkspace,
  type PaneWorkspaceCommand,
} from '@boluo/pane/workspace';
import {
  PaneViewport,
  PaneWorkspaceCanvas,
  usePaneDrag,
  type PaneRenderArgs,
} from '@boluo/pane/react';
import { planPaneDropCommands, type PaneDragSource, type PaneDropTarget } from '@boluo/pane/drag';
import { Button } from '@boluo/ui/Button';
import { TextArea } from '@boluo/ui/TextInput';

type Target = { kind: 'notes' | 'counter'; title: string };
type Command = PaneWorkspaceCommand<Target>;
type Arrangement = 'columns' | 'stacked' | 'empty';

const createWorkspace = (arrangement: Arrangement): PaneWorkspace<Target> => {
  const targets: Target[] = [
    { kind: 'notes', title: 'Campaign notes' },
    { kind: 'counter', title: 'Session clock' },
    { kind: 'notes', title: 'Clues' },
  ];
  return applyPaneWorkspaceCommandsOrThrow(
    emptyPaneWorkspace<Target>(),
    arrangement === 'empty'
      ? []
      : targets.map((target, index) => ({
          type: 'OPEN_PANE',
          pane: { id: `sample-${index}`, target },
          destination:
            index === 0 || (arrangement === 'columns' && index === 1)
              ? { type: 'NEW_COLUMN', columnId: `column-${index}` }
              : { type: 'COLUMN', columnId: arrangement === 'columns' ? 'column-1' : 'column-0' },
        })),
  );
};

function Counter() {
  const [count, setCount] = useState(0);
  return (
    <div className="flex items-center gap-4">
      <Button aria-label="Decrease count" onClick={() => setCount((n) => n - 1)}>
        −
      </Button>
      <output aria-label="Count" className="text-3xl tabular-nums">
        {count}
      </output>
      <Button aria-label="Increase count" onClick={() => setCount((n) => n + 1)}>
        +
      </Button>
    </div>
  );
}

function SamplePane({
  pane,
  columnId,
  isFocused,
  onClose,
}: PaneRenderArgs<Target> & { onClose: (id: PaneId) => void }) {
  const { canDrag, dragSource, onHandlePointerDown } = usePaneDrag();
  const dragging = dragSource?.paneId === pane.id;
  return (
    <section
      aria-label={pane.target.title}
      className={`bg-pane-bg border-border-default flex h-full min-h-0 flex-col border ${dragging ? 'opacity-50' : ''}`}
    >
      <header
        className={`flex shrink-0 items-center gap-2 border-b p-2 ${isFocused ? 'border-border-focus bg-surface-strong' : 'border-border-subtle'}`}
      >
        <button
          type="button"
          aria-label={`Move pane: ${pane.target.title}`}
          disabled={!canDrag}
          className="cursor-grab touch-none rounded px-2 py-1 disabled:cursor-default disabled:opacity-30"
          onPointerDown={(event) => onHandlePointerDown?.({ paneId: pane.id, columnId }, event)}
        >
          ⠿
        </button>
        <h2 className="min-w-0 grow truncate font-semibold">{pane.target.title}</h2>
        <Button
          small
          aria-label={`Close ${pane.target.title}`}
          onClick={(event) => {
            event.stopPropagation();
            onClose(pane.id);
          }}
        >
          ×
        </Button>
      </header>
      <div className="min-h-0 grow overflow-auto p-4">
        {pane.target.kind === 'notes' ? (
          <TextArea
            aria-label={`${pane.target.title} text`}
            className="h-full min-h-20 w-full resize-none"
            placeholder="Write something here…"
          />
        ) : (
          <Counter />
        )}
      </div>
    </section>
  );
}

interface PanePlaygroundProps {
  arrangement: Arrangement;
  maxWidth: number;
}

export function PanePlayground({ arrangement, maxWidth }: PanePlaygroundProps) {
  const [workspace, setWorkspace] = useState(() => createWorkspace(arrangement));
  const [generation, setGeneration] = useState(0);
  const dispatch = useCallback((commands: readonly Command[]) => {
    setWorkspace((current) => applyPaneWorkspaceCommandsOrThrow(current, commands));
  }, []);
  const focusPane = useCallback(
    (paneId: PaneId) => dispatch([{ type: 'FOCUS_PANE', paneId }]),
    [dispatch],
  );
  const closePane = useCallback(
    (paneId: PaneId) => dispatch([{ type: 'CLOSE_PANE', paneId }]),
    [dispatch],
  );
  const dropPane = useCallback((source: PaneDragSource, target: PaneDropTarget) => {
    setWorkspace((current) =>
      applyPaneWorkspaceCommandsOrThrow(
        current,
        planPaneDropCommands(current, source, target, current.columns.length) ?? [],
      ),
    );
  }, []);
  const renderPane = useCallback(
    (args: PaneRenderArgs<Target>) => <SamplePane {...args} onClose={closePane} />,
    [closePane],
  );

  const focusedId = workspace.focusedPaneId;
  const focusedPane = focusedId == null ? undefined : workspace.panes[focusedId];
  const placement = focusedId == null ? null : findPanePlacement(workspace, focusedId);

  const addPane = (kind: Target['kind'], below = false) => {
    const id = crypto.randomUUID();
    dispatch([
      {
        type: 'OPEN_PANE',
        pane: { id, target: { kind, title: kind === 'notes' ? 'New notes' : 'New counter' } },
        destination:
          below && placement?.type === 'COLUMN'
            ? { type: 'COLUMN', columnId: placement.columnId, index: placement.tileIndex + 1 }
            : { type: 'NEW_COLUMN', columnId: crypto.randomUUID() },
      },
    ]);
  };

  return (
    <main
      className="bg-surface-canvas text-text-primary mx-auto flex h-dvh min-h-96 flex-col gap-3 py-4 sm:px-4"
      style={{ maxWidth }}
    >
      <div className="flex flex-wrap items-center gap-2 px-3 sm:px-0">
        <Button onClick={() => addPane('notes')}>Add notes</Button>
        <Button onClick={() => addPane('counter')}>Add counter</Button>
        <Button disabled={focusedPane == null} onClick={() => addPane('notes', true)}>
          Add below
        </Button>
        <Button
          onClick={() => {
            setWorkspace(createWorkspace(arrangement));
            setGeneration((n) => n + 1);
          }}
        >
          Reset
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-4 px-3 text-sm sm:px-0">
        <output aria-label="Focused pane">Focus: {focusedPane?.target.title ?? 'None'}</output>
      </div>
      <p className="text-text-secondary px-3 text-sm sm:px-0">
        Drag any handle to move its pane. Drop over the upper or lower half of a pane to insert
        above or below it; use the column edges for horizontal moves. Drag the separators to resize.
      </p>
      <PaneViewport className="flex min-h-0 grow gap-3 overflow-x-auto overflow-y-hidden">
        {workspace.columns.length === 0 ? (
          <div className="border-border-default text-text-secondary flex grow items-center justify-center rounded border border-dashed p-8">
            Add a pane to start arranging your workspace.
          </div>
        ) : (
          <PaneWorkspaceCanvas
            key={generation}
            workspace={workspace}
            columnLimit={workspace.columns.length}
            onFocusPane={focusPane}
            onDrop={dropPane}
            onResize={dispatch}
            renderPane={renderPane}
          />
        )}
      </PaneViewport>
    </main>
  );
}
