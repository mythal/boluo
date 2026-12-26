import BrickWall from '@boluo/icons/BrickWall';
import Circle from '@boluo/icons/Circle';
import Cone from '@boluo/icons/Cone';
import Eraser from '@boluo/icons/Eraser';
import Hand from '@boluo/icons/Hand';
import Hexagon from '@boluo/icons/Hexagon';
import Layers from '@boluo/icons/Layers';
import LineSquiggle from '@boluo/icons/LineSquiggle';
import Minus from '@boluo/icons/Minus';
import Move from '@boluo/icons/Move';
import PaintBucket from '@boluo/icons/PaintBucket';
import Paintbrush from '@boluo/icons/Paintbrush';
import Pipette from '@boluo/icons/Pipette';
import Plus from '@boluo/icons/Plus';
import Redo2 from '@boluo/icons/Redo2';
import Ruler from '@boluo/icons/Ruler';
import ScrollText from '@boluo/icons/ScrollText';
import Square from '@boluo/icons/Square';
import SquareDashed from '@boluo/icons/SquareDashed';
import SquaresExclude from '@boluo/icons/SquaresExclude';
import SquaresSubtract from '@boluo/icons/SquaresSubtract';
import SquaresUnite from '@boluo/icons/SquaresUnite';
import Type from '@boluo/icons/Type';
import Undo2 from '@boluo/icons/Undo2';
import X from '@boluo/icons/X';
import ZoomIn from '@boluo/icons/ZoomIn';
import ZoomOut from '@boluo/icons/ZoomOut';
import ChevronDown from '@boluo/icons/ChevronDown';
import PanelLeftClose from '@boluo/icons/PanelLeftClose';
import PanelLeftOpen from '@boluo/icons/PanelLeftOpen';
import Pin from '@boluo/icons/Pin';
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useMergeRefs,
  useRole,
  type Placement,
} from '@floating-ui/react';
import { Button } from '@boluo/ui/Button';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { TextArea, TextInput } from '@boluo/ui/TextInput';
import clsx from 'clsx';
import {
  type ComponentPropsWithRef,
  type ComponentType,
  type Dispatch,
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEventHandler,
  type ReactNode,
  type RefObject,
  type Ref,
  type SVGProps,
  memo,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type MessageDescriptor, useIntl } from 'react-intl';
import type { WallStyle } from '../boxDrawing';
import { formatCoordinate } from '../coordinates';
import { type Color, type Layer, type LayerId, type Point, topmostLayerAt } from '../model';
import { type SymbolTarget } from '../presets';
import {
  MAX_TEXT_GRAPHEMES,
  isWallText,
  MAX_TEXT_INPUT_LENGTH,
  cellTextLength,
  nextBadge,
  splitCellText,
} from '../text';
import { isHexGrid } from '../geometry';
import { type BrushShape, MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '../operations';
import { SELECTION_MODES, type SelectionMode } from '../selection';
import {
  commandMessages,
  formatLayerName,
  formatMultilineTextPlaceholder,
  formatToolDescription,
  helpMessages,
  laserMessages,
  layerManageMessages,
  noteMessages,
  optionMessages,
  selectionActionMessages,
  toolMessages,
  uiMessages,
  wallMessages,
} from './messages';
import { type LaserMode, LASER_MODES } from './laser';
import { MAX_CONE_ANGLE, MIN_CONE_ANGLE } from './laserCoverage';
import {
  type EditorAction,
  type EditorState,
  type Modifiers,
  type MoveLayerMode,
  MOVE_LAYER_MODES,
  type PaintTarget,
  type TextMode,
  type Tool,
  TOOLS,
  VIEW_TOOLS,
  DEFAULT_CELL_SIZE,
  TOOL_SHORTCUTS,
  effectivePaintTarget,
  effectiveSelectionMode,
  effectiveTool,
  nextRedoCommand,
  nextUndoCommand,
  textMode,
} from './state';
import { ColorPalette, type SwatchSize } from './ColorPalette';
import { FacingPicker } from './FacingPicker';
import { KEY, keyCombo } from './keys';
import { SymbolGrid, SymbolToggle, type SymbolPositions } from './SymbolPicker';
import { LAYER_KIND_ICONS, layerIconComponent } from './layerIcons';
import { LayerList, LayerPicker } from './LayerPicker';
import { GraphemeCounter } from './GraphemeCounter';
import { syncTextareaHeight } from './textarea';
import { Tooltip } from './Tooltip';
import type { WallOperation } from './wall';

const TOOL_ICONS: Record<Tool, ComponentType<SVGProps<SVGSVGElement>>> = {
  brush: Paintbrush,
  text: Type,
  eraser: Eraser,
  select: SquareDashed,
  move: Move,
  picker: Pipette,
  pan: Hand,
  laser: LineSquiggle,
};

const LASER_MODE_ICONS: Record<LaserMode, ComponentType<SVGProps<SVGSVGElement>>> = {
  freehand: LineSquiggle,
  ruler: Ruler,
  cone: Cone,
  circle: Circle,
};

export const Card: FC<ComponentPropsWithRef<'div'>> = ({ className, ...props }) => (
  <div
    {...props}
    className={clsx(
      'bg-surface-unit border-border-subtle pointer-events-auto rounded-md border shadow-md',
      className,
    )}
  />
);

export const Separator: FC = () => (
  <span aria-hidden className="bg-border-subtle mx-0.5 h-5 w-px" />
);

interface IconButtonProps {
  label: string;
  shortcut?: string;
  description?: string;
  tooltipPlacement?: Placement;
  onClick: () => void;
  on?: boolean;
  disabled?: boolean;
  children: ReactNode;
}

export const IconButton: FC<IconButtonProps> = ({
  label,
  shortcut,
  description,
  tooltipPlacement,
  onClick,
  on = false,
  disabled,
  children,
}) => (
  <Tooltip
    label={label}
    shortcut={shortcut}
    description={description}
    placement={tooltipPlacement}
    disabled={disabled}
  >
    <PaneHeaderButton
      aria-label={shortcut == null ? label : `${label} (${shortcut})`}
      active={on}
      disabled={disabled}
      onClick={onClick}
      className="disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </PaneHeaderButton>
  </Tooltip>
);

export type PanelMode = 'none' | 'tabs' | 'side-open' | 'side-closed';

interface ToolbarProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  panelMode: PanelMode;
  onTogglePanel: () => void;
  onToggleGmMode: () => void;
  onDone?: () => void;
  readOnly?: boolean;
}

/** The bars are as high as each other, whatever is in them. */
const BAR_HEIGHT = 'min-h-12';

export const Toolbar: FC<ToolbarProps> = memo(
  ({ state, dispatch, panelMode, onTogglePanel, onToggleGmMode, onDone, readOnly = false }) => {
    const intl = useIntl();
    const activeTool = effectiveTool(state, readOnly);
    const { map, history, gmMode } = state;
    const lastCommand = useMemo(
      () => (readOnly ? null : nextUndoCommand({ map, history, gmMode })),
      [readOnly, map, history, gmMode],
    );
    const nextCommand = useMemo(
      () => (readOnly ? null : nextRedoCommand({ map, history, gmMode })),
      [readOnly, map, history, gmMode],
    );
    const toolButtons = (tools: readonly Tool[]) =>
      tools.map((tool) => (
        <IconButton
          key={tool}
          label={intl.formatMessage(toolMessages[tool])}
          shortcut={TOOL_SHORTCUTS[tool]}
          description={formatToolDescription(intl, tool, KEY.mod, KEY.alt)}
          on={activeTool === tool}
          onClick={() => dispatch({ type: 'setTool', tool })}
        >
          <Icon icon={TOOL_ICONS[tool]} />
        </IconButton>
      ));
    if (readOnly) {
      return (
        <Card className={clsx(BAR_HEIGHT, 'flex flex-wrap items-center gap-0.5 p-1')}>
          {toolButtons(VIEW_TOOLS)}
        </Card>
      );
    }
    const undoLabel =
      lastCommand == null
        ? intl.formatMessage(uiMessages.undo)
        : intl.formatMessage(
            { defaultMessage: 'Undo {command}' },
            { command: intl.formatMessage(commandMessages[lastCommand.kind]) },
          );
    const redoLabel =
      nextCommand == null
        ? intl.formatMessage(uiMessages.redo)
        : intl.formatMessage(
            { defaultMessage: 'Redo {command}' },
            { command: intl.formatMessage(commandMessages[nextCommand.kind]) },
          );
    const hasSidePanel = panelMode === 'side-open' || panelMode === 'side-closed';
    const sidePanelOpen = panelMode === 'side-open';
    return (
      <Card className={clsx(BAR_HEIGHT, 'flex flex-wrap items-center gap-0.5 p-1')}>
        {hasSidePanel && (
          <IconButton
            label={intl.formatMessage(sidePanelOpen ? uiMessages.hidePanel : uiMessages.showPanel)}
            on={sidePanelOpen}
            onClick={onTogglePanel}
          >
            <Icon icon={sidePanelOpen ? PanelLeftClose : PanelLeftOpen} />
          </IconButton>
        )}
        {panelMode === 'side-closed' && (
          <>
            <Separator />
            <LayerPicker
              state={state}
              dispatch={dispatch}
              onToggleGmMode={onToggleGmMode}
              onDone={onDone}
            />
          </>
        )}
        {hasSidePanel && <Separator />}
        {toolButtons(TOOLS)}
        <Separator />
        <IconButton
          label={undoLabel}
          shortcut={keyCombo(KEY.mod, 'Z')}
          disabled={lastCommand == null}
          onClick={() => dispatch({ type: 'edit', edit: { type: 'undo' } })}
        >
          <Icon icon={Undo2} />
        </IconButton>
        <IconButton
          label={redoLabel}
          shortcut={keyCombo(KEY.mod, KEY.shift, 'Z')}
          disabled={nextCommand == null}
          onClick={() => dispatch({ type: 'edit', edit: { type: 'redo' } })}
        >
          <Icon icon={Redo2} />
        </IconButton>
      </Card>
    );
  },
);

interface ZoomControlsProps {
  cellSize: number;
  onZoom: (factor: number) => void;
  onFit: () => void;
  children?: ReactNode;
}

export const ZoomControls: FC<ZoomControlsProps> = ({ cellSize, onZoom, onFit, children }) => {
  const intl = useIntl();
  const fitLabel = intl.formatMessage(uiMessages.fitView);
  const zoomLabel = intl.formatNumber(cellSize / DEFAULT_CELL_SIZE, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
  return (
    <Card className="flex items-center gap-0.5 p-1">
      <IconButton
        label={intl.formatMessage(uiMessages.zoomOut)}
        tooltipPlacement="top-end"
        onClick={() => onZoom(1 / 1.25)}
      >
        <Icon icon={ZoomOut} />
      </IconButton>
      <Tooltip label={fitLabel} placement="top-end">
        <PaneHeaderButton
          aria-label={`${fitLabel} (${zoomLabel})`}
          aria-pressed={undefined}
          onClick={onFit}
          className="w-12 px-1 text-xs tabular-nums"
        >
          {zoomLabel}
        </PaneHeaderButton>
      </Tooltip>
      <IconButton
        label={intl.formatMessage(uiMessages.zoomIn)}
        tooltipPlacement="top-end"
        onClick={() => onZoom(1.25)}
      >
        <Icon icon={ZoomIn} />
      </IconButton>
      {children != null && (
        <>
          <Separator />
          {children}
        </>
      )}
    </Card>
  );
};

interface NotesButtonProps {
  readonly count: number;
  readonly compact?: boolean;
  readonly onClick: () => void;
}

export const NotesButton: FC<NotesButtonProps> = ({ count, compact = false, onClick }) => {
  const intl = useIntl();
  const label = intl.formatMessage(noteMessages.notes);
  return (
    <Card className="flex shrink-0 items-center p-1">
      <PaneHeaderButton
        size="small"
        aria-label={`${label} (${count})`}
        aria-pressed={undefined}
        onClick={onClick}
        className="focus-visible:ring-border-focus gap-1.5 whitespace-nowrap focus-visible:ring-2"
      >
        <Icon icon={ScrollText} />
        {!compact && <span className="font-medium">{label}</span>}
        <span className="text-text-muted tabular-nums">{count}</span>
      </PaneHeaderButton>
    </Card>
  );
};

interface PaletteControlsProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  onColor: (color: Color, other: boolean) => void;
  swatchSize?: SwatchSize;
}

export const PaletteControls: FC<PaletteControlsProps> = ({
  state,
  dispatch,
  onColor,
  swatchSize,
}) => (
  <>
    <PaintTargetPicker state={state} dispatch={dispatch} fill context="palette" />
    <ColorPalette
      current={state.colors[state.paintTarget]}
      recent={state.recentColors}
      onColor={onColor}
      onCustomColor={(color) => dispatch({ type: 'rememberColor', color })}
      swatchSize={swatchSize}
    />
  </>
);

interface PropertiesPanelProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  twemojiBaseUrl: string | undefined;
  textInputRef: Ref<HTMLTextAreaElement>;
  onColor: (color: Color, other: boolean) => void;
  onToggleGmMode: () => void;
  onDone: () => void;
}

export const PropertiesPanel: FC<PropertiesPanelProps> = memo(
  ({ state, dispatch, twemojiBaseUrl, textInputRef, onColor, onToggleGmMode, onDone }) => {
    const intl = useIntl();
    return (
      <Card className="flex max-h-full w-60 flex-col gap-4 overflow-y-auto p-3 text-sm">
        <LayerList
          state={state}
          dispatch={dispatch}
          onToggleGmMode={onToggleGmMode}
          onDone={onDone}
        />

        <Section title={intl.formatMessage(uiMessages.palette)}>
          <PaletteControls state={state} dispatch={dispatch} onColor={onColor} />
        </Section>

        {(state.tool !== 'text' || textMode(state) === 'text') && (
          <Section title={intl.formatMessage(uiMessages.textInput)}>
            <TextControls
              state={state}
              dispatch={dispatch}
              twemojiBaseUrl={twemojiBaseUrl}
              textInputRef={textInputRef}
              onDone={onDone}
            />
          </Section>
        )}
      </Card>
    );
  },
);

interface PinnablePopoverProps {
  /** `null` while there is nothing to float under. */
  anchor: HTMLElement | null;
  title: string;
  pinned: boolean;
  onPinnedChange: (pinned: boolean) => void;
  onClose: () => void;
  /** A press in here leaves it open, as one in itself does. */
  companion?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/**
 * Holds what the side panel would, while that is closed. A press on the map both closes it
 * and reaches the map, unless it is pinned: then choosing and placing can take turns.
 */
const PinnablePopover: FC<PinnablePopoverProps> = ({
  anchor,
  title,
  pinned,
  onPinnedChange,
  onClose,
  companion,
  children,
}) => {
  const intl = useIntl();
  const { refs, floatingStyles, context } = useFloating({
    open: true,
    onOpenChange: (open, _event, reason) => {
      if (open) return;
      // Escape would leave the focus nowhere, if it is in here.
      const hasFocus = refs.floating.current?.contains(document.activeElement);
      if (reason === 'escape-key' && hasFocus) anchor?.focus();
      onClose();
    },
    elements: { reference: anchor },
    placement: 'bottom-start',
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setFloating } = useFloatingSetters(refs);
  const { getFloatingProps } = useInteractions([
    useDismiss(context, {
      outsidePress: (event) =>
        !pinned && !(event.target instanceof Node && companion?.current?.contains(event.target)),
    }),
    useRole(context, { role: 'dialog' }),
  ]);
  const keepOpen = intl.formatMessage(uiMessages.keepOpen);
  return (
    <FloatingPortal>
      <FloatingFocusManager
        context={context}
        modal={false}
        returnFocus={false}
        closeOnFocusOut={false}
      >
        <FloatingBox
          ref={setFloating}
          style={floatingStyles}
          aria-label={title}
          className="flex flex-col gap-1 p-2"
          {...getFloatingProps()}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-text-secondary text-xs font-semibold">{title}</h3>
            <Tooltip label={keepOpen} description={intl.formatMessage(uiMessages.keepOpenTip)}>
              <button
                type="button"
                aria-label={keepOpen}
                aria-pressed={pinned}
                onClick={() => onPinnedChange(!pinned)}
                className={clsx(
                  'flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm',
                  pinned
                    ? 'bg-surface-selectable-selected text-text-primary'
                    : 'text-text-secondary hover:bg-surface-selectable-hover',
                )}
              >
                <Icon icon={Pin} />
              </button>
            </Tooltip>
          </div>
          {children}
        </FloatingBox>
      </FloatingFocusManager>
    </FloatingPortal>
  );
};

/** The colors of the side panel, for when that is closed. */
const ColorPopoverButton: FC<{
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  onColor: (color: Color, other: boolean) => void;
  onDone: () => void;
  /** Where nothing beside the button says which of the two colors is chosen. */
  withTarget?: boolean;
}> = ({ state, dispatch, onColor, onDone, withTarget = false }) => {
  const intl = useIntl();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const title = intl.formatMessage(uiMessages.palette);
  const close = () => {
    if (pinned) return;
    setOpen(false);
    onDone();
  };
  return (
    <>
      <Tooltip label={title} disabled={open}>
        <Button
          ref={setAnchor}
          small
          on={open}
          aria-label={title}
          aria-expanded={open}
          className="gap-1 px-2"
          onClick={() => setOpen((current) => !current)}
        >
          <ColorChip color={state.colors[state.paintTarget]} />
          <Icon icon={ChevronDown} className="text-text-secondary" />
        </Button>
      </Tooltip>
      {open && (
        <PinnablePopover
          anchor={anchor}
          title={title}
          pinned={pinned}
          onPinnedChange={setPinned}
          onClose={() => setOpen(false)}
        >
          <div className="flex w-52 flex-col gap-1.5">
            {withTarget && (
              <PaintTargetPicker state={state} dispatch={dispatch} fill context="palette" />
            )}
            <ColorPalette
              current={state.colors[state.paintTarget]}
              recent={state.recentColors}
              onColor={onColor}
              onCustomColor={(color) => dispatch({ type: 'rememberColor', color })}
              onChosen={close}
            />
          </div>
        </PinnablePopover>
      )}
    </>
  );
};

interface TextControlsProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  twemojiBaseUrl: string | undefined;
  textInputRef: Ref<HTMLTextAreaElement>;
  onDone: () => void;
  layout?: 'toolbar' | 'panel' | 'tab';
  /** Leaves out what the toolbar can do without. */
  dense?: boolean;
}

const MAX_TEXTAREA_HEIGHT = 96;

export const TextControls: FC<TextControlsProps> = ({
  state,
  dispatch,
  twemojiBaseUrl,
  textInputRef,
  onDone,
  layout = 'panel',
  dense = false,
}) => {
  const intl = useIntl();
  const compact = layout === 'toolbar';
  const [symbolTarget, setSymbolTarget] = useState<SymbolTarget | null>(null);
  const showsOnlyPickedRow = layout === 'tab' && symbolTarget != null;
  const showsTextRow = !showsOnlyPickedRow || symbolTarget === 'text';
  const showsBadgeRow = !showsOnlyPickedRow || symbolTarget === 'badge';
  const symbolGridId = useId();
  const closeSymbols = () => setSymbolTarget(null);
  /** With the symbols open, they follow the field that is being written in. */
  const retarget = (target: SymbolTarget) =>
    setSymbolTarget((current) => (current == null || layout === 'tab' ? current : target));
  // In the toolbar the symbols float under their button, so the bar and the map stay put.
  const [symbolsPinned, setSymbolsPinned] = useState(false);
  const [symbolAnchor, setSymbolAnchor] = useState<HTMLButtonElement | null>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const positionsRef = useRef<SymbolPositions>({});
  const localTextRef = useRef<HTMLTextAreaElement>(null);
  const mergedTextRef = useMergeRefs([localTextRef, textInputRef]);
  useLayoutEffect(() => {
    syncTextareaHeight(localTextRef.current, MAX_TEXTAREA_HEIGHT);
  }, [state.text, compact]);
  const symbolToggle = (target: SymbolTarget, label: string) => (
    <SymbolToggle
      ref={compact && symbolTarget === target ? setSymbolAnchor : undefined}
      grid={state.map.grid}
      target={target}
      label={label}
      value={state[target]}
      open={symbolTarget === target}
      controls={symbolGridId}
      twemojiBaseUrl={twemojiBaseUrl}
      onToggle={() => setSymbolTarget((current) => (current === target ? null : target))}
    />
  );
  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      onDone();
    }
  };
  const handleTextKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onDone();
    }
  };
  const textGraphemeCount = useMemo(() => cellTextLength(state.text), [state.text]);
  const textOverLimit = textGraphemeCount > MAX_TEXT_GRAPHEMES;
  const currentFacing = splitCellText(state.text, state.map.grid).facing;
  const facingDisabled = isWallText(state.text);

  const mainRow = (
    <div
      className={showsTextRow ? 'flex items-start gap-1.5' : 'sr-only'}
      onFocus={showsTextRow ? undefined : closeSymbols}
    >
      {symbolToggle('text', intl.formatMessage(uiMessages.chooseSymbol))}
      <div className={clsx('relative', compact ? 'h-9.5 w-40 sm:w-52' : 'min-w-0 flex-1')}>
        {/* In the toolbar more lines hang over the map, and the bar keeps its height. */}
        <div className={clsx(compact && 'absolute inset-x-0 top-0 z-10 flex flex-col items-end')}>
          <TextArea
            ref={mergedTextRef}
            rows={compact ? 1 : 2}
            value={state.text}
            maxLength={MAX_TEXT_INPUT_LENGTH}
            placeholder={
              compact
                ? intl.formatMessage(uiMessages.textPlaceholder)
                : formatMultilineTextPlaceholder(intl)
            }
            aria-label={intl.formatMessage(uiMessages.textInput)}
            aria-invalid={textOverLimit || undefined}
            className={clsx(
              'block w-full resize-none py-2! leading-5',
              state.text !== '' && 'pr-7!',
              textOverLimit && 'border-state-danger-border!',
            )}
            onChange={(event) => dispatch({ type: 'setText', text: event.target.value })}
            onFocus={() => {
              dispatch({ type: 'setTextMode', mode: 'text' });
              retarget('text');
            }}
            onKeyDown={handleTextKeyDown}
          />
          {state.text !== '' && (
            <button
              type="button"
              aria-label={intl.formatMessage(uiMessages.clearText)}
              onClick={() => {
                dispatch({ type: 'setText', text: '' });
                localTextRef.current?.focus();
              }}
              className="text-text-muted hover:text-text-primary focus-visible:ring-border-focus absolute top-1.5 right-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm outline-none focus-visible:ring-2"
            >
              <Icon icon={X} className="h-3.5 w-3.5" />
            </button>
          )}
          <GraphemeCounter
            count={textGraphemeCount}
            className={clsx(
              'mt-0.5 block text-right',
              compact && 'bg-surface-unit rounded-sm px-1 shadow-sm',
            )}
          />
        </div>
      </div>
      <FacingPicker
        grid={state.map.grid}
        value={currentFacing}
        disabled={facingDisabled}
        onChange={(facing) => dispatch({ type: 'setFacing', facing })}
        onDone={onDone}
      />
    </div>
  );
  const symbolGrid = symbolTarget != null && (
    <SymbolGrid
      id={symbolGridId}
      grid={state.map.grid}
      target={symbolTarget}
      current={state[symbolTarget]}
      recent={state.recentSymbols}
      positionsRef={positionsRef}
      twemojiBaseUrl={twemojiBaseUrl}
      onPick={(symbol) => {
        dispatch({ type: 'pickSymbol', symbol, target: symbolTarget });
        if (!compact || symbolsPinned) return;
        closeSymbols();
        onDone();
      }}
      className={compact ? 'w-56' : layout === 'tab' ? 'min-h-0' : undefined}
    />
  );
  const floatingSymbols = compact && symbolGrid && (
    <PinnablePopover
      anchor={symbolAnchor}
      title={intl.formatMessage(
        symbolTarget === 'badge' ? uiMessages.chooseBadgeSymbol : uiMessages.chooseSymbol,
      )}
      pinned={symbolsPinned}
      onPinnedChange={setSymbolsPinned}
      onClose={closeSymbols}
      companion={fieldsRef}
    >
      {symbolGrid}
    </PinnablePopover>
  );
  const badgeLabel = intl.formatMessage(uiMessages.badge);
  const badgeInput = (
    <div className="flex items-center gap-1.5">
      {symbolToggle('badge', intl.formatMessage(uiMessages.chooseBadgeSymbol))}
      <TextInput
        value={state.badge}
        placeholder="1 / A"
        aria-label={badgeLabel}
        className={compact ? 'w-14' : 'min-w-0 flex-1'}
        onChange={(event) => dispatch({ type: 'setBadge', badge: event.target.value })}
        onFocus={() => {
          dispatch({ type: 'setTextMode', mode: 'text' });
          retarget('badge');
        }}
        onKeyDown={handleInputKeyDown}
      />
      {!dense && (
        <Tooltip
          label={intl.formatMessage(uiMessages.incrementBadge)}
          description={intl.formatMessage(uiMessages.incrementBadgeTip)}
          disabled={nextBadge(state.badge) == null}
          className="self-stretch"
        >
          <Button
            small
            aria-label={intl.formatMessage(uiMessages.incrementBadge)}
            disabled={nextBadge(state.badge) == null}
            onClick={() => dispatch({ type: 'incrementBadge' })}
            className="shrink-0 self-stretch px-2 font-mono text-xs"
          >
            +1
          </Button>
        </Tooltip>
      )}
    </div>
  );
  if (compact) {
    return (
      <div ref={fieldsRef} className="flex flex-wrap items-center gap-2">
        {mainRow}
        <div className="flex items-center gap-1.5">
          {!dense && <span className="text-text-secondary shrink-0 text-xs">{badgeLabel}</span>}
          {badgeInput}
        </div>
        {floatingSymbols}
      </div>
    );
  }
  return (
    <div className={clsx('flex flex-col gap-1.5', layout === 'tab' && 'min-h-0')}>
      {mainRow}
      {showsBadgeRow && (
        <>
          <span className="text-text-secondary mt-1 text-xs font-semibold">{badgeLabel}</span>
          {badgeInput}
        </>
      )}
      {symbolGrid}
    </div>
  );
};

interface SectionProps {
  title: string;
  children: ReactNode;
}

const Section: FC<SectionProps> = ({ title, children }) => (
  <section className="flex flex-col gap-1.5">
    <h3 className="text-text-secondary text-xs font-semibold">{title}</h3>
    {children}
  </section>
);

interface StatusHintProps {
  state: EditorState;
  layers: readonly Layer[];
  hover: Point | null;
  modifiers: Modifiers;
  readOnly?: boolean;
}

export const StatusHint: FC<StatusHintProps> = memo(
  ({ state, layers, hover, modifiers, readOnly = false }) => {
    const intl = useIntl();
    const hoverLayer = hover == null ? null : topmostLayerAt(layers, hover.x, hover.y);
    const hoverCoord = hover == null ? null : formatCoordinate(state.map.grid, hover);
    const selectionSize = readOnly ? 0 : state.selection.size;
    const modified = readOnly ? null : modifiedAction(state, modifiers);
    if (hoverCoord == null && selectionSize === 0 && modified == null) return <span />;
    return (
      <div
        className={clsx(
          'text-text-secondary bg-surface-unit/80 flex min-w-0 items-center gap-3 rounded-md px-2 py-1 text-xs',
          readOnly ? 'pointer-events-none' : 'pointer-events-auto',
        )}
      >
        {hoverCoord != null && (
          <span className="shrink-0 tabular-nums">
            {hoverLayer == null
              ? hoverCoord
              : `${hoverCoord} · ${formatLayerName(intl, hoverLayer.name)}`}
          </span>
        )}
        {selectionSize > 0 && (
          <span className="shrink-0">
            {intl.formatMessage(
              { defaultMessage: '{count, plural, one {# cell} other {# cells}} selected' },
              { count: selectionSize },
            )}
          </span>
        )}
        {modified != null && (
          <span className="text-text-primary shrink-0 font-medium">
            {intl.formatMessage(modified)}
          </span>
        )}
      </div>
    );
  },
);

const SELECTION_MODE_MESSAGES: Record<Exclude<SelectionMode, 'replace'>, MessageDescriptor> = {
  add: optionMessages.modeAdd,
  subtract: optionMessages.modeSubtract,
  xor: optionMessages.modeXor,
};

const modifiedAction = (state: EditorState, modifiers: Modifiers): MessageDescriptor | null => {
  switch (state.tool) {
    case 'text':
      return textMode(state) === 'wall' && modifiers.shift ? wallMessages.lockDirection : null;
    case 'brush':
      if (!modifiers.shift) return null;
      return effectivePaintTarget(state, modifiers) === 'bg'
        ? optionMessages.targetBg
        : optionMessages.targetFg;
    case 'select': {
      const mode = effectiveSelectionMode(state, modifiers);
      return mode === 'replace' || mode === state.selectionMode
        ? null
        : SELECTION_MODE_MESSAGES[mode];
    }
    case 'move':
      if (modifiers.ctrl) return commandMessages.copy;
      return modifiers.alt ? optionMessages.setFacing : null;
    default:
      return null;
  }
};

interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly shortLabel?: string;
  readonly description?: string;
  readonly icon?: ReactNode;
  readonly shortcut?: string;
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  fill?: boolean;
  iconOnly?: boolean;
  className?: string;
}

const Segmented = <T extends string>({
  label,
  value,
  options,
  onChange,
  fill = false,
  iconOnly = false,
  className,
}: SegmentedProps<T>) => (
  <div
    role="radiogroup"
    aria-label={label}
    className={clsx('flex items-center gap-0.5', fill && '[&>*]:min-w-0 [&>*]:flex-1', className)}
  >
    {options.map((option) => {
      const hasTooltip =
        iconOnly ||
        option.shortcut != null ||
        option.description != null ||
        (option.shortLabel != null && option.shortLabel !== option.label);
      const button = (
        <Button
          key={option.value}
          small
          role="radio"
          aria-checked={value === option.value}
          on={value === option.value}
          aria-label={option.label}
          className={clsx('px-2 whitespace-nowrap', fill && 'min-w-0 flex-1')}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          {!iconOnly && (option.shortLabel ?? option.label)}
        </Button>
      );
      if (!hasTooltip) return button;
      return (
        <Tooltip
          key={option.value}
          label={option.label}
          shortcut={option.shortcut}
          description={option.description}
        >
          {button}
        </Tooltip>
      );
    })}
  </div>
);

export const ColorChip: FC<{ color: string }> = ({ color }) => (
  <span
    className="border-border-strong inline-block h-3.5 w-3.5 shrink-0 rounded-xs border"
    style={{ backgroundColor: color }}
  />
);

const PaintTargetPicker: FC<{
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  fill?: boolean;
  context?: 'brush' | 'palette';
}> = ({ state, dispatch, fill, context = 'brush' }) => {
  const intl = useIntl();
  const bgTip = context === 'palette' ? optionMessages.paletteBgTip : optionMessages.targetBgTip;
  const fgTip = context === 'palette' ? optionMessages.paletteFgTip : optionMessages.targetFgTip;
  return (
    <Segmented<PaintTarget>
      label={intl.formatMessage(optionMessages.paintTarget)}
      value={state.paintTarget}
      fill={fill}
      onChange={(target) => dispatch({ type: 'setPaintTarget', target })}
      options={(['bg', 'fg'] as const).map((target) => ({
        value: target,
        label: intl.formatMessage(
          target === 'bg' ? optionMessages.targetBg : optionMessages.targetFg,
        ),
        shortLabel: intl.formatMessage(
          target === 'bg' ? optionMessages.targetBgShort : optionMessages.targetFgShort,
        ),
        description: intl.formatMessage(target === 'bg' ? bgTip : fgTip),
        icon: <ColorChip color={state.colors[target]} />,
      }))}
    />
  );
};

const BrushOptions: FC<{
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  onDone: () => void;
}> = ({ state, dispatch, onDone }) => {
  const intl = useIntl();
  const { grid } = state.map;
  const hex = isHexGrid(grid);
  const sizeId = useId();
  const [empty, setEmpty] = useState(false);
  const changeSize = (size: number) => {
    setEmpty(false);
    dispatch({ type: 'setBrushSize', size });
  };
  return (
    <>
      <Segmented<BrushShape>
        label={intl.formatMessage(uiMessages.brushShape)}
        value={state.brushShape}
        onChange={(shape) => dispatch({ type: 'setBrushShape', shape })}
        iconOnly
        options={[
          {
            value: 'grid',
            label: intl.formatMessage(hex ? uiMessages.hexBrush : uiMessages.squareBrush),
            icon: (
              <Icon
                icon={hex ? Hexagon : Square}
                className={grid === 'flat-hex' ? 'rotate-90' : undefined}
              />
            ),
          },
          {
            value: 'circle',
            label: intl.formatMessage(uiMessages.circleBrush),
            icon: <Icon icon={Circle} />,
          },
        ]}
      />
      <div className="flex min-w-0 items-center gap-1.5">
        <label htmlFor={sizeId} className="text-text-secondary shrink-0">
          {intl.formatMessage(uiMessages.brushSizeShort)}
        </label>
        <IconButton
          label={intl.formatMessage(uiMessages.smallerBrush)}
          shortcut="-"
          disabled={state.brushSize <= MIN_BRUSH_SIZE}
          onClick={() => changeSize(state.brushSize - 1)}
        >
          <Icon icon={Minus} />
        </IconButton>
        <TextInput
          id={sizeId}
          type="number"
          inputMode="numeric"
          min={MIN_BRUSH_SIZE}
          max={MAX_BRUSH_SIZE}
          value={empty ? '' : state.brushSize}
          aria-label={intl.formatMessage(uiMessages.brushSize)}
          title={intl.formatMessage(uiMessages.brushSize)}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={() => setEmpty(false)}
          onChange={({ currentTarget: input }) => {
            if (input.value === '') setEmpty(true);
            else if (input.validity.valid) changeSize(input.valueAsNumber);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault();
              onDone();
            } else if (event.key === '+' || event.key === '=' || event.key === '-') {
              event.preventDefault();
              changeSize(state.brushSize + (event.key === '-' ? -1 : 1));
            }
          }}
          className="h-7 w-9 [appearance:textfield] px-1! py-0! text-center tabular-nums [&::-webkit-inner-spin-button]:appearance-none"
        />
        <IconButton
          label={intl.formatMessage(uiMessages.largerBrush)}
          shortcut="+"
          disabled={state.brushSize >= MAX_BRUSH_SIZE}
          onClick={() => changeSize(state.brushSize + 1)}
        >
          <Icon icon={Plus} />
        </IconButton>
      </div>
    </>
  );
};

interface SelectionModeInfo {
  readonly icon: ComponentType<SVGProps<SVGSVGElement>>;
  readonly message: MessageDescriptor;
  readonly shortcut?: string;
}

const MOVE_LAYER_MODE_INFO: Readonly<
  Record<MoveLayerMode, { readonly label: MessageDescriptor; readonly tip: MessageDescriptor }>
> = {
  auto: { label: optionMessages.moveLayerAuto, tip: optionMessages.moveLayerAutoTip },
  current: { label: optionMessages.moveLayerCurrent, tip: optionMessages.moveLayerCurrentTip },
  all: { label: optionMessages.moveLayerAll, tip: optionMessages.moveLayerAllTip },
};

const SELECTION_MODE_INFO: Readonly<Record<SelectionMode, SelectionModeInfo>> = {
  replace: { icon: SquareDashed, message: optionMessages.modeReplace },
  add: { icon: SquaresUnite, message: optionMessages.modeAdd, shortcut: KEY.shift },
  subtract: { icon: SquaresSubtract, message: optionMessages.modeSubtract, shortcut: KEY.alt },
  xor: {
    icon: SquaresExclude,
    message: optionMessages.modeXor,
    shortcut: keyCombo(KEY.shift, KEY.alt),
  },
};

interface ToolOptionsProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  panelMode: PanelMode;
  onColor: (color: Color, other: boolean) => void;
  /** The options do not fit beside the toolbar, and get a row of their own to fit in. */
  dense: boolean;
  twemojiBaseUrl: string | undefined;
  textInputRef: Ref<HTMLTextAreaElement>;
  onDone: () => void;
}

const WALL_STYLE_ICONS: Record<WallStyle, string> = {
  light: '┌',
  heavy: '┏',
  double: '╔',
  rounded: '╭',
};

const WallOptions: FC<Pick<ToolOptionsProps, 'state' | 'dispatch'>> = ({ state, dispatch }) => {
  const intl = useIntl();
  return (
    <>
      <Segmented<WallStyle>
        label={intl.formatMessage(wallMessages.style)}
        value={state.wallStyle}
        onChange={(style) => dispatch({ type: 'setWallStyle', style })}
        iconOnly
        options={(['light', 'heavy', 'double', 'rounded'] as const).map((style) => ({
          value: style,
          label: intl.formatMessage(wallMessages[style]),
          icon: <span className="font-mono">{WALL_STYLE_ICONS[style]}</span>,
        }))}
      />
      <Segmented<WallOperation>
        label={intl.formatMessage(wallMessages.operation)}
        value={state.wallOperation}
        onChange={(operation) => dispatch({ type: 'setWallOperation', operation })}
        options={(['draw', 'remove'] as const).map((operation) => ({
          value: operation,
          label: intl.formatMessage(wallMessages[operation]),
        }))}
      />
    </>
  );
};

const CONE_ANGLE_PRESETS = [53, 60, 90, 120] as const;

const ConeAnglePicker: FC<{
  readonly angle: number;
  readonly onChange: (angle: number) => void;
  readonly onDone: () => void;
}> = ({ angle, onChange, onDone }) => {
  const intl = useIntl();
  const angleId = useId();
  const [open, setOpen] = useState(false);
  const [angleEmpty, setAngleEmpty] = useState(false);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setAngleEmpty(false);
      onDone();
    }
  };
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: changeOpen,
    placement: 'bottom-start',
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);
  const title = intl.formatMessage(laserMessages.angle);
  const label = `${title}: ${angle}°`;

  return (
    <>
      <Tooltip label={title} disabled={open}>
        <Button
          ref={setReference}
          small
          variant="detail"
          on={open}
          aria-label={label}
          aria-expanded={open}
          className="px-2 whitespace-nowrap tabular-nums"
          {...getReferenceProps()}
        >
          {angle}°
        </Button>
      </Tooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={title}
              className="flex flex-col gap-2 p-2 text-xs"
              {...getFloatingProps()}
            >
              <div className="flex items-center gap-1">
                {CONE_ANGLE_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    small
                    on={angle === preset}
                    onClick={() => {
                      onChange(preset);
                      changeOpen(false);
                    }}
                    className="px-2 tabular-nums"
                  >
                    {preset}°
                  </Button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={angleId} className="text-text-secondary">
                  {title}
                </label>
                <div className="flex items-center gap-1">
                  <TextInput
                    id={angleId}
                    type="number"
                    inputMode="decimal"
                    min={MIN_CONE_ANGLE}
                    max={MAX_CONE_ANGLE}
                    step="any"
                    value={angleEmpty ? '' : angle}
                    onFocus={(event) => event.currentTarget.select()}
                    onBlur={() => setAngleEmpty(false)}
                    onChange={({ currentTarget: input }) => {
                      if (input.value === '') setAngleEmpty(true);
                      else if (input.validity.valid) {
                        setAngleEmpty(false);
                        onChange(input.valueAsNumber);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        changeOpen(false);
                      }
                    }}
                    className="h-7 w-16 [appearance:textfield] px-1! py-0! text-center tabular-nums [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <span aria-hidden>°</span>
                </div>
              </div>
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};

const LaserOptions: FC<Pick<ToolOptionsProps, 'state' | 'dispatch' | 'onDone'>> = ({
  state,
  dispatch,
  onDone,
}) => {
  const intl = useIntl();
  return (
    <>
      <Segmented<LaserMode>
        label={intl.formatMessage(laserMessages.mode)}
        className="flex-wrap"
        value={state.laserMode}
        onChange={(mode) => dispatch({ type: 'setLaserMode', mode })}
        options={LASER_MODES.map((mode) => ({
          value: mode,
          label: intl.formatMessage(laserMessages[mode]),
          icon: <Icon icon={LASER_MODE_ICONS[mode]} />,
        }))}
      />
      {state.laserMode === 'cone' && (
        <ConeAnglePicker
          angle={state.laserConeAngle}
          onChange={(angle) => dispatch({ type: 'setLaserConeAngle', angle })}
          onDone={onDone}
        />
      )}
    </>
  );
};

export const ToolOptions: FC<ToolOptionsProps> = memo(
  ({ state, dispatch, panelMode, onColor, dense, twemojiBaseUrl, textInputRef, onDone }) => {
    const intl = useIntl();
    let options: ReactNode = null;
    switch (state.tool) {
      case 'laser':
        options = <LaserOptions state={state} dispatch={dispatch} onDone={onDone} />;
        break;
      case 'brush':
        options = (
          <>
            <div className="flex items-center gap-1.5">
              <PaintTargetPicker state={state} dispatch={dispatch} />
              {panelMode === 'side-closed' && (
                <ColorPopoverButton
                  state={state}
                  dispatch={dispatch}
                  onColor={onColor}
                  onDone={onDone}
                />
              )}
            </div>
            <BrushOptions state={state} dispatch={dispatch} onDone={onDone} />
          </>
        );
        break;
      case 'text':
        options = (
          <>
            <Segmented<TextMode>
              label={intl.formatMessage(wallMessages.textMode)}
              value={textMode(state)}
              onChange={(mode) => dispatch({ type: 'setTextMode', mode })}
              iconOnly={dense && panelMode !== 'side-open'}
              options={[
                {
                  value: 'text',
                  label: intl.formatMessage(toolMessages.text),
                  icon: <Icon icon={Type} />,
                },
                {
                  value: 'wall',
                  label: intl.formatMessage(wallMessages.wall),
                  description: intl.formatMessage(wallMessages.wallTip),
                  icon: <Icon icon={BrickWall} />,
                },
              ]}
            />
            {panelMode === 'side-closed' && (
              <ColorPopoverButton
                state={state}
                dispatch={dispatch}
                onColor={onColor}
                onDone={onDone}
                withTarget
              />
            )}
            {textMode(state) === 'wall' ? (
              <WallOptions state={state} dispatch={dispatch} />
            ) : panelMode === 'side-closed' ? (
              <TextControls
                state={state}
                dispatch={dispatch}
                twemojiBaseUrl={twemojiBaseUrl}
                textInputRef={textInputRef}
                onDone={onDone}
                layout="toolbar"
                dense={dense}
              />
            ) : null}
          </>
        );
        break;
      case 'eraser':
        options = <BrushOptions state={state} dispatch={dispatch} onDone={onDone} />;
        break;
      case 'select':
        options = (
          <div className="flex items-center gap-2">
            <Segmented<SelectionMode>
              label={intl.formatMessage(optionMessages.selectionMode)}
              value={state.selectionMode}
              onChange={(mode) => dispatch({ type: 'setSelectionMode', mode })}
              iconOnly
              options={SELECTION_MODES.map((mode) => {
                const { icon, message, shortcut } = SELECTION_MODE_INFO[mode];
                return {
                  value: mode,
                  label: intl.formatMessage(message),
                  icon: <Icon icon={icon} />,
                  shortcut,
                };
              })}
            />
            <span aria-hidden className="text-text-secondary">
              {intl.formatMessage(SELECTION_MODE_INFO[state.selectionMode].message)}
            </span>
          </div>
        );
        break;
      case 'move':
        options = (
          <div className="flex items-center gap-1.5">
            <span className="text-text-secondary shrink-0">
              {intl.formatMessage(optionMessages.moveLayerMode)}
            </span>
            <Segmented<MoveLayerMode>
              label={intl.formatMessage(optionMessages.moveLayerMode)}
              value={state.moveLayerMode}
              onChange={(mode) => dispatch({ type: 'setMoveLayerMode', mode })}
              options={MOVE_LAYER_MODES.map((mode) => ({
                value: mode,
                label: intl.formatMessage(MOVE_LAYER_MODE_INFO[mode].label),
                description: intl.formatMessage(MOVE_LAYER_MODE_INFO[mode].tip),
              }))}
            />
          </div>
        );
        break;
    }
    // Beside the map the row stays, so that the map does not jump from one tool to the next.
    if (options == null) {
      return dense && panelMode !== 'tabs' ? <div aria-hidden className={BAR_HEIGHT} /> : null;
    }
    return (
      <Card
        className={clsx(
          BAR_HEIGHT,
          'flex flex-wrap items-center gap-x-4 gap-y-1 px-2 py-1 text-sm',
        )}
      >
        {options}
      </Card>
    );
  },
);

interface SelectionActionsProps {
  bgColor: Color;
  fgColor: Color;
  targetLayers: readonly Layer[];
  onDuplicate: () => void;
  onFill: (target: PaintTarget) => void;
  onMoveToLayer: (layerId: LayerId) => void;
  onClear: () => void;
  onDeselect: () => void;
  onClick: MouseEventHandler<HTMLDivElement>;
  onDone: () => void;
}

const MoveToLayerButton: FC<{
  layers: readonly Layer[];
  onMoveToLayer: (layerId: LayerId) => void;
  onDone: () => void;
}> = ({ layers, onMoveToLayer, onDone }) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) onDone();
  };
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: changeOpen,
    placement: 'top-start',
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);
  const label = intl.formatMessage(selectionActionMessages.moveToLayer);

  return (
    <>
      <Button ref={setReference} small on={open} aria-expanded={open} {...getReferenceProps()}>
        <Icon icon={Layers} />
        {label}
      </Button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={label}
              className="flex max-h-60 flex-col gap-0.5 overflow-y-auto p-1 text-sm"
              {...getFloatingProps()}
            >
              {[...layers].reverse().map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => {
                    onMoveToLayer(layer.id);
                    changeOpen(false);
                  }}
                  className="hover:bg-surface-selectable-hover focus-visible:ring-border-focus flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left whitespace-nowrap focus-visible:ring-2"
                >
                  <Icon icon={layerIconComponent(layer)} className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">
                    {formatLayerName(intl, layer.name)}
                  </span>
                  {layer.kind !== 'normal' && (
                    <>
                      <Icon
                        icon={LAYER_KIND_ICONS[layer.kind]}
                        className="text-text-muted h-3.5 w-3.5 shrink-0"
                      />
                      <span className="sr-only">
                        {' '}
                        (
                        {intl.formatMessage(
                          layer.kind === 'draft'
                            ? layerManageMessages.kindDraft
                            : layerManageMessages.kindMask,
                        )}
                        )
                      </span>
                    </>
                  )}
                </button>
              ))}
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};

const FillSelectionButton: FC<{
  bgColor: Color;
  fgColor: Color;
  onFill: (target: PaintTarget) => void;
  onDone: () => void;
}> = ({ bgColor, fgColor, onFill, onDone }) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) onDone();
  };
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: changeOpen,
    placement: 'top-start',
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);
  const fillLabel = intl.formatMessage(selectionActionMessages.fill);
  const options: readonly {
    readonly target: PaintTarget;
    readonly color: Color;
    readonly label: string;
  }[] = [
    { target: 'bg', color: bgColor, label: intl.formatMessage(optionMessages.targetBg) },
    { target: 'fg', color: fgColor, label: intl.formatMessage(optionMessages.targetFg) },
  ];

  return (
    <>
      <Button ref={setReference} small on={open} aria-expanded={open} {...getReferenceProps()}>
        <Icon icon={PaintBucket} />
        {fillLabel}
      </Button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={fillLabel}
              className="flex flex-col gap-0.5 p-1 text-sm"
              {...getFloatingProps()}
            >
              {options.map((option) => (
                <button
                  key={option.target}
                  type="button"
                  onClick={() => {
                    onFill(option.target);
                    changeOpen(false);
                  }}
                  className="hover:bg-surface-selectable-hover focus-visible:ring-border-focus flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left whitespace-nowrap focus-visible:ring-2"
                >
                  <ColorChip color={option.color} />
                  <span>{option.label}</span>
                </button>
              ))}
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};

export const SelectionActions: FC<SelectionActionsProps> = ({
  bgColor,
  fgColor,
  targetLayers,
  onDuplicate,
  onFill,
  onMoveToLayer,
  onClear,
  onDeselect,
  onClick,
  onDone,
}) => {
  const intl = useIntl();
  return (
    <Card
      role="toolbar"
      aria-label={intl.formatMessage(selectionActionMessages.group)}
      className="flex flex-wrap items-center gap-1 p-1"
      onClick={onClick}
    >
      <Tooltip
        label={intl.formatMessage(selectionActionMessages.duplicate)}
        shortcut={keyCombo(KEY.mod, intl.formatMessage(helpMessages.drag))}
        placement="top-start"
      >
        <Button small onClick={onDuplicate}>
          {intl.formatMessage(selectionActionMessages.duplicate)}
        </Button>
      </Tooltip>
      <FillSelectionButton bgColor={bgColor} fgColor={fgColor} onFill={onFill} onDone={onDone} />
      {targetLayers.length > 0 && (
        <MoveToLayerButton layers={targetLayers} onMoveToLayer={onMoveToLayer} onDone={onDone} />
      )}
      <Tooltip
        label={intl.formatMessage(selectionActionMessages.clear)}
        shortcut="Delete"
        placement="top-start"
      >
        <Button small onClick={onClear}>
          {intl.formatMessage(selectionActionMessages.clear)}
        </Button>
      </Tooltip>
      <Tooltip
        label={intl.formatMessage(selectionActionMessages.deselect)}
        shortcut="Esc"
        placement="top-start"
      >
        <Button small onClick={onDeselect}>
          {intl.formatMessage(selectionActionMessages.deselect)}
        </Button>
      </Tooltip>
    </Card>
  );
};
