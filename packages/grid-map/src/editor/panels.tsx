import Eraser from '@boluo/icons/Eraser';
import Hand from '@boluo/icons/Hand';
import Minus from '@boluo/icons/Minus';
import Move from '@boluo/icons/Move';
import Paintbrush from '@boluo/icons/Paintbrush';
import Pipette from '@boluo/icons/Pipette';
import Plus from '@boluo/icons/Plus';
import Redo2 from '@boluo/icons/Redo2';
import Scaling from '@boluo/icons/Scaling';
import SquareDashed from '@boluo/icons/SquareDashed';
import Type from '@boluo/icons/Type';
import Undo2 from '@boluo/icons/Undo2';
import ZoomIn from '@boluo/icons/ZoomIn';
import ZoomOut from '@boluo/icons/ZoomOut';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import { TextInput } from '@boluo/ui/TextInput';
import clsx from 'clsx';
import {
  type ComponentType,
  type Dispatch,
  type FC,
  type ReactNode,
  type RefObject,
  type SVGProps,
} from 'react';
import { type MessageDescriptor, useIntl } from 'react-intl';
import { type Color, LAYERS, type Point } from '../model';
import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '../operations';
import { EMOJI_GROUPS, PALETTE, PALETTE_DIGITS } from '../presets';
import { type SelectionMode } from '../selection';
import { isSingleEmoji } from '../text';
import {
  commandMessages,
  emojiGroupMessages,
  hintMessages,
  layerMessages,
  optionMessages,
  selectionActionMessages,
  toolMessages,
  uiMessages,
} from './messages';
import { readableOn } from './halo';
import {
  type EditorAction,
  type EditorState,
  type EraseScope,
  type Modifiers,
  type PaintTarget,
  type Tool,
  TOOLS,
  TOOL_SHORTCUTS,
  effectiveEraseScope,
  effectivePaintTarget,
  effectiveSelectionMode,
} from './state';
import { twemojiUrl } from './twemoji';

const TOOL_ICONS: Record<Tool, ComponentType<SVGProps<SVGSVGElement>>> = {
  brush: Paintbrush,
  text: Type,
  eraser: Eraser,
  select: SquareDashed,
  move: Move,
  picker: Pipette,
  pan: Hand,
};

interface ToolbarProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  onZoom: (factor: number) => void;
  onFit: () => void;
}

export const Toolbar: FC<ToolbarProps> = ({ state, dispatch, onZoom, onFit }) => {
  const intl = useIntl();
  const lastCommand = state.history.past.at(-1);
  const nextCommand = state.history.future[0];
  const undoLabel =
    lastCommand == null
      ? intl.formatMessage(uiMessages.undo)
      : intl.formatMessage(
          { defaultMessage: 'Undo {command}' },
          {
            command: intl.formatMessage(commandMessages[lastCommand.kind]),
          },
        );
  const redoLabel =
    nextCommand == null
      ? intl.formatMessage(uiMessages.redo)
      : intl.formatMessage(
          { defaultMessage: 'Redo {command}' },
          {
            command: intl.formatMessage(commandMessages[nextCommand.kind]),
          },
        );
  return (
    <div className="border-border-subtle flex flex-wrap items-center gap-1 border-b p-1.5">
      <ButtonGroup>
        {TOOLS.map((tool) => {
          const label = `${intl.formatMessage(toolMessages[tool])} (${TOOL_SHORTCUTS[tool]})`;
          return (
            <IconButton
              key={tool}
              label={label}
              on={state.tool === tool}
              onClick={() => dispatch({ type: 'setTool', tool })}
            >
              <Icon icon={TOOL_ICONS[tool]} />
            </IconButton>
          );
        })}
      </ButtonGroup>
      <ButtonGroup>
        <IconButton
          label={undoLabel}
          disabled={lastCommand == null}
          onClick={() => dispatch({ type: 'undo' })}
        >
          <Icon icon={Undo2} />
        </IconButton>
        <IconButton
          label={redoLabel}
          disabled={nextCommand == null}
          onClick={() => dispatch({ type: 'redo' })}
        >
          <Icon icon={Redo2} />
        </IconButton>
      </ButtonGroup>
      <ButtonGroup>
        <IconButton label={intl.formatMessage(uiMessages.zoomOut)} onClick={() => onZoom(1 / 1.25)}>
          <Icon icon={ZoomOut} />
        </IconButton>
        <IconButton label={intl.formatMessage(uiMessages.zoomIn)} onClick={() => onZoom(1.25)}>
          <Icon icon={ZoomIn} />
        </IconButton>
        <IconButton label={intl.formatMessage(uiMessages.fitView)} onClick={onFit}>
          <Icon icon={Scaling} />
        </IconButton>
      </ButtonGroup>
    </div>
  );
};

const ButtonGroup: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="border-border-subtle flex items-center gap-1 border-r pr-1">{children}</div>
);

interface IconButtonProps {
  label: string;
  onClick: () => void;
  on?: boolean;
  disabled?: boolean;
  children: ReactNode;
}

const IconButton: FC<IconButtonProps> = ({ label, onClick, on, disabled, children }) => (
  <Button
    small
    className="px-2"
    aria-label={label}
    title={label}
    on={on}
    disabled={disabled}
    onClick={onClick}
  >
    {children}
  </Button>
);

interface SidePanelProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  twemojiBaseUrl: string | undefined;
  textInputRef: RefObject<HTMLInputElement | null>;
  /** `other`: set the color that is not the current paint target (Shift-click). */
  onColor: (color: Color, other: boolean) => void;
  onDone: () => void;
}

export const SidePanel: FC<SidePanelProps> = ({
  state,
  dispatch,
  twemojiBaseUrl,
  textInputRef,
  onColor,
  onDone,
}) => {
  const intl = useIntl();
  return (
    <div className="border-border-subtle flex max-h-[40%] flex-col gap-4 overflow-y-auto border-t p-3 text-sm md:max-h-none md:w-60 md:border-t-0 md:border-r">
      <Section title={intl.formatMessage(uiMessages.layer)}>
        <div className="flex flex-col gap-0.5" role="radiogroup">
          {[...LAYERS].reverse().map((layer) => (
            <button
              key={layer}
              type="button"
              role="radio"
              aria-checked={state.layer === layer}
              onClick={() => dispatch({ type: 'setLayer', layer })}
              className={clsx(
                'rounded-sm px-2 py-1 text-left',
                state.layer === layer
                  ? 'bg-surface-selectable-selected text-text-primary'
                  : 'hover:bg-surface-selectable-hover text-text-secondary',
              )}
            >
              {intl.formatMessage(layerMessages[layer])}
            </button>
          ))}
        </div>
      </Section>

      <Section title={intl.formatMessage(uiMessages.palette)}>
        <PaintTargetPicker state={state} dispatch={dispatch} fill />
        <div className="grid grid-cols-8 gap-1">
          {PALETTE.map((color, index) => {
            const digit = PALETTE_DIGITS[index];
            const current = state.colors[state.paintTarget] === color;
            return (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={current}
                title={digit == null ? color : `${color} (${digit})`}
                onClick={(event) => onColor(color, event.shiftKey)}
                className={clsx(
                  'border-border-strong relative h-6 rounded-sm border',
                  current && 'ring-border-focus ring-2 ring-offset-1',
                )}
                style={{ backgroundColor: color }}
              >
                {digit != null && (
                  <span
                    className="absolute right-0.5 bottom-0 text-[9px] leading-none"
                    style={{ color: readableOn(color) }}
                  >
                    {digit}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title={intl.formatMessage(uiMessages.textInput)}>
        <TextInput
          ref={textInputRef}
          value={state.text}
          placeholder="🚪 / A1++"
          className="w-full"
          onChange={(event) => dispatch({ type: 'setText', text: event.target.value })}
          onFocus={() => dispatch({ type: 'setTool', tool: 'text' })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault();
              onDone();
            }
          }}
        />
      </Section>

      {EMOJI_GROUPS.map((group) => (
        <Section key={group.id} title={intl.formatMessage(emojiGroupMessages[group.id])}>
          <div className="grid grid-cols-6 gap-1">
            {group.emojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-pressed={state.text === emoji}
                onClick={() => {
                  dispatch({ type: 'setText', text: emoji });
                  dispatch({ type: 'setTool', tool: 'text' });
                }}
                className={clsx(
                  'flex h-8 items-center justify-center rounded-sm',
                  state.text === emoji
                    ? 'bg-surface-selectable-selected'
                    : 'hover:bg-surface-selectable-hover',
                )}
              >
                <EmojiImage emoji={emoji} baseUrl={twemojiBaseUrl} />
              </button>
            ))}
          </div>
        </Section>
      ))}
    </div>
  );
};

const Section: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <section className="flex flex-col gap-1.5">
    <h3 className="text-text-secondary text-xs font-semibold">{title}</h3>
    {children}
  </section>
);

const EmojiImage: FC<{ emoji: string; baseUrl: string | undefined }> = ({ emoji, baseUrl }) => {
  if (baseUrl == null || !isSingleEmoji(emoji)) {
    return <span className="text-xl leading-none">{emoji}</span>;
  }
  return (
    <img
      src={twemojiUrl(baseUrl, emoji)}
      alt={emoji}
      draggable={false}
      className="h-6 w-6"
      loading="lazy"
    />
  );
};

interface StatusBarProps {
  state: EditorState;
  hover: Point | null;
  modifiers: Modifiers;
}

export const StatusBar: FC<StatusBarProps> = ({ state, hover, modifiers }) => {
  const intl = useIntl();
  const hint = hintFor(state, modifiers)
    .map((message) => intl.formatMessage(message))
    .join(' ');
  return (
    <div className="border-border-subtle text-text-secondary flex items-center gap-3 border-t px-3 py-1 text-xs">
      <span className="w-14 shrink-0 tabular-nums">
        {hover == null ? '' : `${hover.x}, ${hover.y}`}
      </span>
      {state.selection.size > 0 && (
        <span className="shrink-0">
          {intl.formatMessage(
            { defaultMessage: '{count, plural, one {# cell} other {# cells}} selected' },
            { count: state.selection.size },
          )}
        </span>
      )}
      <span className="truncate" title={hint}>
        {hint}
      </span>
    </div>
  );
};

const SELECTION_MODE_HINTS: Record<Exclude<SelectionMode, 'replace'>, MessageDescriptor> = {
  add: hintMessages.selectAdd,
  subtract: hintMessages.selectSubtract,
  xor: hintMessages.selectXor,
};

const hintFor = (state: EditorState, modifiers: Modifiers): MessageDescriptor[] => {
  const held = modifiers.shift || modifiers.ctrl;
  const withTip = (main: MessageDescriptor, tip: MessageDescriptor) =>
    held ? [main] : [main, tip];
  switch (state.tool) {
    case 'brush':
      return withTip(
        effectivePaintTarget(state, modifiers) === 'bg'
          ? hintMessages.brushBg
          : hintMessages.brushFg,
        hintMessages.brushTip,
      );
    case 'text':
      return [hintMessages.text];
    case 'eraser':
      return withTip(
        effectiveEraseScope(state, modifiers) === 'all'
          ? hintMessages.eraserAll
          : hintMessages.eraserLayer,
        hintMessages.eraserTip,
      );
    case 'select': {
      const mode = effectiveSelectionMode(state, modifiers);
      return mode === 'replace'
        ? withTip(hintMessages.select, hintMessages.selectTip)
        : [SELECTION_MODE_HINTS[mode]];
    }
    case 'move':
      if (state.selection.size === 0) return [hintMessages.moveEmpty];
      return modifiers.ctrl
        ? [hintMessages.moveCtrl]
        : withTip(hintMessages.move, hintMessages.moveTip);
    case 'picker':
      return [hintMessages.picker];
    case 'pan':
      return [hintMessages.pan];
  }
};

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly { readonly value: T; readonly label: ReactNode; readonly title?: string }[];
  onChange: (value: T) => void;
  /** Stretch the buttons to share the available width. */
  fill?: boolean;
}

/** A row of buttons of which exactly one is on. */
const Segmented = <T extends string>({
  label,
  value,
  options,
  onChange,
  fill = false,
}: SegmentedProps<T>) => (
  <div
    role="radiogroup"
    aria-label={label}
    className={clsx('flex items-center gap-0.5', fill && '[&>*]:min-w-0 [&>*]:flex-1')}
  >
    {options.map((option) => (
      <Button
        key={option.value}
        small
        role="radio"
        aria-checked={value === option.value}
        on={value === option.value}
        title={option.title}
        className="px-2 whitespace-nowrap"
        onClick={() => onChange(option.value)}
      >
        {option.label}
      </Button>
    ))}
  </div>
);

const Swatch: FC<{ color: string }> = ({ color }) => (
  <span
    className="border-border-strong inline-block h-3.5 w-3.5 shrink-0 rounded-xs border"
    style={{ backgroundColor: color }}
  />
);

/** Which color the brush paints and palette clicks set. Shift swaps them temporarily. */
const PaintTargetPicker: FC<{
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  fill?: boolean;
}> = ({ state, dispatch, fill }) => {
  const intl = useIntl();
  return (
    <Segmented<PaintTarget>
      label={intl.formatMessage(optionMessages.paintTarget)}
      value={state.paintTarget}
      fill={fill}
      onChange={(target) => dispatch({ type: 'setPaintTarget', target })}
      options={(['bg', 'fg'] as const).map((target) => ({
        value: target,
        label: (
          <>
            <Swatch color={state.colors[target]} />
            {intl.formatMessage(
              target === 'bg' ? optionMessages.targetBg : optionMessages.targetFg,
            )}
          </>
        ),
      }))}
    />
  );
};

const BrushSize: FC<{ state: EditorState; dispatch: Dispatch<EditorAction> }> = ({
  state,
  dispatch,
}) => {
  const intl = useIntl();
  return (
    <div className="flex items-center gap-1.5">
      <IconButton
        label={`${intl.formatMessage(uiMessages.smallerBrush)} (-)`}
        disabled={state.brushSize <= MIN_BRUSH_SIZE}
        onClick={() => dispatch({ type: 'setBrushSize', size: state.brushSize - 1 })}
      >
        <Icon icon={Minus} />
      </IconButton>
      <input
        type="range"
        min={MIN_BRUSH_SIZE}
        max={MAX_BRUSH_SIZE}
        value={state.brushSize}
        aria-label={intl.formatMessage(uiMessages.brushSize)}
        title={intl.formatMessage(uiMessages.brushSize)}
        onChange={(event) => dispatch({ type: 'setBrushSize', size: Number(event.target.value) })}
        className="w-24"
      />
      <IconButton
        label={`${intl.formatMessage(uiMessages.largerBrush)} (+)`}
        disabled={state.brushSize >= MAX_BRUSH_SIZE}
        onClick={() => dispatch({ type: 'setBrushSize', size: state.brushSize + 1 })}
      >
        <Icon icon={Plus} />
      </IconButton>
      <span className="w-3 text-right text-sm tabular-nums">{state.brushSize}</span>
    </div>
  );
};

/**
 * Options of the current tool. Modifier keys only flip these temporarily, so everything
 * stays reachable on touch screens.
 */
export const ToolOptions: FC<{ state: EditorState; dispatch: Dispatch<EditorAction> }> = ({
  state,
  dispatch,
}) => {
  const intl = useIntl();
  let options: ReactNode = null;
  switch (state.tool) {
    case 'brush':
      options = (
        <>
          <PaintTargetPicker state={state} dispatch={dispatch} />
          <BrushSize state={state} dispatch={dispatch} />
        </>
      );
      break;
    case 'eraser':
      options = (
        <>
          <Segmented<EraseScope>
            label={intl.formatMessage(optionMessages.eraseScope)}
            value={state.eraseScope}
            onChange={(scope) => dispatch({ type: 'setEraseScope', scope })}
            options={[
              { value: 'layer', label: intl.formatMessage(optionMessages.scopeLayer) },
              { value: 'all', label: intl.formatMessage(optionMessages.scopeAll) },
            ]}
          />
          <BrushSize state={state} dispatch={dispatch} />
        </>
      );
      break;
    case 'select':
      options = (
        <Segmented<SelectionMode>
          label={intl.formatMessage(optionMessages.selectionMode)}
          value={state.selectionMode}
          onChange={(mode) => dispatch({ type: 'setSelectionMode', mode })}
          options={[
            { value: 'replace', label: intl.formatMessage(optionMessages.modeReplace) },
            { value: 'add', label: intl.formatMessage(optionMessages.modeAdd), title: 'Ctrl' },
            {
              value: 'subtract',
              label: intl.formatMessage(optionMessages.modeSubtract),
              title: 'Shift',
            },
            {
              value: 'xor',
              label: intl.formatMessage(optionMessages.modeXor),
              title: 'Ctrl + Shift',
            },
          ]}
        />
      );
      break;
  }
  return (
    <div className="border-border-subtle flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-1 text-sm">
      <span className="text-text-secondary font-semibold">
        {intl.formatMessage(toolMessages[state.tool])}
      </span>
      {options}
    </div>
  );
};

interface SelectionActionsProps {
  fillColor: string;
  onDuplicate: () => void;
  onFill: () => void;
  onClear: () => void;
  onDeselect: () => void;
}

/** Floating actions next to the selection, so that touch screens need no keyboard. */
export const SelectionActions: FC<SelectionActionsProps> = ({
  fillColor,
  onDuplicate,
  onFill,
  onClear,
  onDeselect,
}) => {
  const intl = useIntl();
  return (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(selectionActionMessages.group)}
      className="bg-surface-floating border-border-raised flex flex-wrap items-center gap-1 rounded-md border p-1 shadow-md"
    >
      <Button small onClick={onDuplicate} title="Ctrl + drag">
        {intl.formatMessage(selectionActionMessages.duplicate)}
      </Button>
      <Button small onClick={onFill}>
        <Swatch color={fillColor} />
        {intl.formatMessage(selectionActionMessages.fill)}
      </Button>
      <Button small onClick={onClear} title="Delete">
        {intl.formatMessage(selectionActionMessages.clear)}
      </Button>
      <Button small onClick={onDeselect} title="Esc">
        {intl.formatMessage(selectionActionMessages.deselect)}
      </Button>
    </div>
  );
};
