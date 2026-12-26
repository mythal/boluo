import ChevronDown from '@boluo/icons/ChevronDown';
import ChevronUp from '@boluo/icons/ChevronUp';
import Ellipsis from '@boluo/icons/Ellipsis';
import Eye from '@boluo/icons/Eye';
import EyeOff from '@boluo/icons/EyeOff';
import Gamemaster from '@boluo/icons/Gamemaster';
import Pin from '@boluo/icons/Pin';
import Plus from '@boluo/icons/Plus';
import Trash from '@boluo/icons/Trash';
import { Button } from '@boluo/ui/Button';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { TextArea, TextInput } from '@boluo/ui/TextInput';
import {
  FloatingFocusManager,
  FloatingNode,
  FloatingPortal,
  FloatingTree,
  type Middleware,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFloatingNodeId,
  useFloatingParentNodeId,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import clsx from 'clsx';
import {
  type Dispatch,
  type FC,
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { type MessageDescriptor, useIntl } from 'react-intl';
import { type Command } from '../command';
import {
  LAYER_ICONS,
  LAYER_KINDS,
  type Layer,
  type LayerIcon,
  type LayerId,
  type LayerKind,
  MAX_CUSTOM_LAYER_NAME_LENGTH,
  MAX_LAYERS,
  MAX_LAYER_DESCRIPTION_LENGTH,
  defaultLayerOf,
  getLayer,
  viewableLayers,
} from '../model';
import {
  canRemoveLayer,
  canSetLayerKind,
  createLayerCommand,
  removeLayerCommand,
  reorderLayerCommand,
  setDefaultLayerCommand,
  updateLayerCommand,
} from '../operations';
import {
  LAYER_ICON_COMPONENTS,
  LAYER_KIND_ICONS,
  defaultIconForKind,
  layerIconComponent,
  resolveLayerIcon,
} from './layerIcons';
import {
  formatLayerName,
  gmModeMessages,
  layerIconMessages,
  layerManageMessages,
  uiMessages,
} from './messages';
import { type EditorAction, type EditorState, canHideLayer, isLayerHidden } from './state';
import { Tooltip } from './Tooltip';

const executorFor =
  (state: EditorState, dispatch: Dispatch<EditorAction>) =>
  (command: Command | null, layer?: LayerId) => {
    if (command == null) return;
    dispatch({
      type: 'edit',
      edit: { type: 'execute', revision: state.mapRevision, command, layer },
    });
  };

const DEFAULT_LAYER_HINTS: Record<LayerKind, MessageDescriptor> = {
  normal: layerManageMessages.defaultLayerHint,
  draft: layerManageMessages.defaultLayerDraftHint,
  mask: layerManageMessages.defaultLayerMaskHint,
};

const defaultColumnClassName = 'flex w-5 shrink-0 items-center justify-center';

const headerButtonClassName =
  'focus-visible:ring-border-focus min-h-6 cursor-pointer rounded-sm px-1.5 text-xs focus-visible:ring-2';

const MaybeTree: FC<{ children: ReactNode }> = ({ children }) => {
  const parentId = useFloatingParentNodeId();
  return parentId == null ? <FloatingTree>{children}</FloatingTree> : <>{children}</>;
};

const kindLabel = (intl: ReturnType<typeof useIntl>, kind: LayerKind): string => {
  switch (kind) {
    case 'normal':
      return intl.formatMessage(layerManageMessages.kindNormal);
    case 'draft':
      return intl.formatMessage(layerManageMessages.kindDraft);
    case 'mask':
      return intl.formatMessage(layerManageMessages.kindMask);
  }
};

const kindHint = (intl: ReturnType<typeof useIntl>, kind: LayerKind): string => {
  switch (kind) {
    case 'normal':
      return intl.formatMessage(layerManageMessages.kindNormalHint);
    case 'draft':
      return intl.formatMessage(layerManageMessages.kindDraftHint);
    case 'mask':
      return intl.formatMessage(layerManageMessages.kindMaskHint);
  }
};

const defaultLayerNameForKind = (
  intl: ReturnType<typeof useIntl>,
  kind: LayerKind,
  number: number,
): string => {
  switch (kind) {
    case 'draft':
      return intl.formatMessage({ defaultMessage: 'Draft {number}' }, { number });
    case 'mask':
      return intl.formatMessage({ defaultMessage: 'Mask {number}' }, { number });
    case 'normal':
      return intl.formatMessage({ defaultMessage: 'Layer {number}' }, { number });
  }
};

interface KindSelectorProps {
  readonly value: LayerKind;
  readonly isAllowed?: (kind: LayerKind) => boolean;
  readonly onChange: (kind: LayerKind) => void;
}

const KindSelector: FC<KindSelectorProps> = ({ value, isAllowed, onChange }) => {
  const intl = useIntl();
  return (
    <div className="flex flex-col gap-1">
      <span className="text-text-secondary text-xs font-medium">
        {intl.formatMessage(layerManageMessages.kind)}
      </span>
      <div
        role="radiogroup"
        aria-label={intl.formatMessage(layerManageMessages.kind)}
        className="grid grid-cols-3 gap-1"
      >
        {LAYER_KINDS.map((kind) => {
          const selected = value === kind;
          const allowed = isAllowed == null || isAllowed(kind);
          return (
            <Tooltip
              key={kind}
              label={intl.formatMessage(layerManageMessages.kindDraftDisabled)}
              disabled={allowed}
              className="flex w-full"
            >
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!allowed}
                onClick={() => onChange(kind)}
                className={clsx(
                  'focus-visible:ring-border-focus inline-flex w-full items-center justify-center gap-1 rounded-sm border px-1.5 py-1 text-xs whitespace-nowrap transition-colors focus-visible:ring-2',
                  selected
                    ? 'border-border-strong bg-surface-selectable-selected text-text-primary font-medium'
                    : allowed
                      ? 'border-border-default text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary cursor-pointer'
                      : 'border-border-default text-text-muted cursor-not-allowed opacity-45',
                )}
              >
                <Icon icon={LAYER_KIND_ICONS[kind]} className="h-3.5 w-3.5 shrink-0" />
                <span>{kindLabel(intl, kind)}</span>
              </button>
            </Tooltip>
          );
        })}
      </div>
      <p className="text-text-muted text-xs leading-snug">{kindHint(intl, value)}</p>
    </div>
  );
};

interface IconGridProps {
  readonly value: LayerIcon;
  readonly onChange: (icon: LayerIcon) => void;
}

const IconGrid: FC<IconGridProps> = ({ value, onChange }) => {
  const intl = useIntl();
  return (
    <div className="flex flex-col gap-1">
      <span className="text-text-secondary text-xs font-medium">
        {intl.formatMessage(layerManageMessages.icon)}
      </span>
      <div className="grid grid-cols-7 gap-1">
        {LAYER_ICONS.map((iconId) => {
          const selected = value === iconId;
          const IconComp = LAYER_ICON_COMPONENTS[iconId];
          const iconLabel = intl.formatMessage(layerIconMessages[iconId]);
          return (
            <Tooltip key={iconId} label={iconLabel}>
              <button
                type="button"
                aria-label={iconLabel}
                aria-pressed={selected}
                onClick={() => onChange(iconId)}
                className={clsx(
                  'focus-visible:ring-border-focus flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm border focus-visible:ring-2',
                  selected
                    ? 'border-border-strong bg-surface-selectable-selected text-text-primary'
                    : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary border-transparent',
                )}
              >
                <Icon icon={IconComp} />
              </button>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
};

const LIST_POPOVER_MIDDLEWARE: readonly Middleware[] = [
  offset(16),
  flip({ padding: 8 }),
  shift({ padding: 8, crossAxis: true }),
];

const ARROW_EDGE_PADDING = 14;
const REORDER_ANIMATION_ID = 'layer-reorder';
const REORDER_ANIMATION_MS = 150;

interface RowArrowData {
  readonly side: 'left' | 'right' | null;
  readonly top: number | null;
}

const offsetTopWithin = (element: HTMLElement, ancestor: HTMLElement): number | null => {
  let top = 0;
  let node: HTMLElement | null = element;
  while (node != null && node !== ancestor) {
    top += node.offsetTop;
    node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
  }
  return node === ancestor ? top : null;
};

const rowArrow = (trigger: HTMLElement | null, anchor: HTMLElement | null): Middleware => ({
  name: 'rowArrow',
  options: trigger != null && anchor != null,
  fn({ rects, y, placement }) {
    const side = placement.startsWith('right')
      ? 'right'
      : placement.startsWith('left')
        ? 'left'
        : null;
    const maxTop = rects.floating.height - ARROW_EDGE_PADDING;
    if (side == null || trigger == null || anchor == null || maxTop < ARROW_EDGE_PADDING) {
      return { data: { side: null, top: null } satisfies RowArrowData };
    }
    const layoutTop = offsetTopWithin(trigger, anchor);
    if (layoutTop == null) {
      return { data: { side: null, top: null } satisfies RowArrowData };
    }
    const rawTop = rects.reference.y - y + layoutTop + trigger.offsetHeight / 2 - 1;
    const top = Math.max(ARROW_EDGE_PADDING, Math.min(maxTop, rawTop));
    return { data: { side, top } satisfies RowArrowData };
  },
});

interface AddLayerMenuProps {
  readonly state: EditorState;
  readonly anchor: HTMLElement | null;
  readonly dispatch: Dispatch<EditorAction>;
  readonly onDone?: () => void;
}

const AddLayerMenu: FC<AddLayerMenuProps> = ({ state, anchor, dispatch, onDone }) => {
  const intl = useIntl();
  const execute = executorFor(state, dispatch);
  const nameId = useId();
  const descId = useId();
  const fillId = useId();
  const nodeId = useFloatingNodeId();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<LayerKind>('normal');
  const [editedName, setEditedName] = useState<string | null>(null);
  const [icon, setIcon] = useState<LayerIcon | null>(null);
  const [descText, setDescText] = useState('');
  const [fillMask, setFillMask] = useState(true);
  const disabled = state.map.layers.length >= MAX_LAYERS;

  const nameText = editedName ?? defaultLayerNameForKind(intl, kind, state.map.layers.length + 1);

  const resetForm = () => {
    setKind('normal');
    setEditedName(null);
    setIcon(null);
    setDescText('');
    setFillMask(true);
  };

  const changeOpen = (next: boolean) => {
    if (next) {
      resetForm();
    } else {
      onDone?.();
    }
    setOpen(next);
  };

  const { refs, floatingStyles, context } = useFloating({
    nodeId,
    open,
    onOpenChange: changeOpen,
    placement: 'right-start',
    middleware: [...LIST_POPOVER_MIDDLEWARE],
    whileElementsMounted: autoUpdate,
  });
  useLayoutEffect(() => {
    if (anchor != null) refs.setPositionReference(anchor);
  }, [anchor, refs]);
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context, { enabled: !disabled }),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);

  const trimmedName = nameText.trim();
  const canCreate = !disabled && trimmedName !== '';
  const selectedIcon = icon ?? defaultIconForKind(kind);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canCreate) return;
    const created = createLayerCommand(state.map, {
      kind,
      name: { kind: 'custom', text: trimmedName },
      afterLayerId: kind === 'mask' ? undefined : state.layer,
      icon,
      description: descText,
      fillMask,
    });
    if (created != null) execute(created.command, created.layerId);
    setOpen(false);
    onDone?.();
  };

  const label = disabled
    ? intl.formatMessage(layerManageMessages.maxLayersReached)
    : intl.formatMessage(layerManageMessages.addLayer);

  return (
    <FloatingNode id={nodeId}>
      <Tooltip label={label} disabled={open}>
        <button
          ref={setReference}
          type="button"
          disabled={disabled}
          aria-label={label}
          aria-expanded={open}
          className={clsx(
            'focus-visible:ring-border-focus flex h-6 w-6 shrink-0 items-center justify-center rounded-sm focus-visible:ring-2',
            disabled
              ? 'text-text-muted cursor-not-allowed opacity-40'
              : open
                ? 'bg-surface-selectable-selected text-text-primary cursor-pointer'
                : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary cursor-pointer',
          )}
          {...getReferenceProps()}
        >
          <Icon icon={Plus} />
        </button>
      </Tooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={intl.formatMessage(layerManageMessages.addLayer)}
              className="z-overlay max-h-[calc(100dvh-16px)] w-68 max-w-[calc(100vw-16px)] overflow-y-auto p-3 text-sm"
              {...getFloatingProps()}
            >
              <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                <h3 className="text-text-primary text-xs font-semibold">
                  {intl.formatMessage(layerManageMessages.addLayer)}
                </h3>

                <KindSelector value={kind} onChange={setKind} />

                <div className="flex flex-col gap-1">
                  <label htmlFor={nameId} className="text-text-secondary text-xs font-medium">
                    {intl.formatMessage(layerManageMessages.name)}
                  </label>
                  <TextInput
                    id={nameId}
                    autoFocus
                    value={nameText}
                    maxLength={MAX_CUSTOM_LAYER_NAME_LENGTH}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setEditedName(event.target.value)}
                    className="w-full py-1! text-sm"
                  />
                </div>

                <IconGrid value={selectedIcon} onChange={setIcon} />

                <div className="flex flex-col gap-1">
                  <label htmlFor={descId} className="text-text-secondary text-xs font-medium">
                    {intl.formatMessage(layerManageMessages.description)}
                  </label>
                  <TextArea
                    id={descId}
                    rows={2}
                    value={descText}
                    maxLength={MAX_LAYER_DESCRIPTION_LENGTH}
                    placeholder={intl.formatMessage(layerManageMessages.descriptionPlaceholder)}
                    onChange={(event) => setDescText(event.target.value)}
                    className="w-full resize-none py-1! text-xs"
                  />
                </div>

                {kind === 'mask' && (
                  <label
                    htmlFor={fillId}
                    className="text-text-secondary flex cursor-pointer items-center gap-2 text-xs select-none"
                  >
                    <input
                      id={fillId}
                      type="checkbox"
                      checked={fillMask}
                      onChange={(event) => setFillMask(event.target.checked)}
                    />
                    <span>{intl.formatMessage(layerManageMessages.fillMapWithFog)}</span>
                  </label>
                )}

                <div className="border-border-default flex justify-end gap-1.5 border-t pt-2">
                  <Button small type="button" onClick={() => changeOpen(false)}>
                    {intl.formatMessage(layerManageMessages.cancel)}
                  </Button>
                  <Button small variant="primary" type="submit" disabled={!canCreate}>
                    {intl.formatMessage(layerManageMessages.create)}
                  </Button>
                </div>
              </form>
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </FloatingNode>
  );
};

interface LayerSettingsMenuProps {
  readonly state: EditorState;
  readonly layer: Layer;
  readonly index: number;
  readonly anchor: HTMLElement | null;
  readonly dispatch: Dispatch<EditorAction>;
  readonly onDone?: () => void;
}

const LayerSettingsMenu: FC<LayerSettingsMenuProps> = ({
  state,
  layer,
  index,
  anchor,
  dispatch,
  onDone,
}) => {
  const intl = useIntl();
  const execute = executorFor(state, dispatch);
  const nameId = useId();
  const descId = useId();
  const nodeId = useFloatingNodeId();
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const formattedName = formatLayerName(intl, layer.name);
  // Null until edited, so that others' changes keep showing and are not reverted on close.
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [descDraft, setDescDraft] = useState<string | null>(null);

  const resetDrafts = () => {
    setNameDraft(null);
    setDescDraft(null);
  };

  /** Closing also blurs, which can commit twice in one render. The second is stale and ignored. */
  const commitMeta = () => {
    const name = nameDraft?.trim() ?? '';
    const nameChanged = name !== '' && name !== formattedName;
    resetDrafts();
    execute(
      updateLayerCommand(state.map, layer.id, {
        ...(nameChanged && { name: { kind: 'custom', text: name } }),
        ...(descDraft != null && { description: descDraft }),
      }),
    );
  };

  const changeOpen = (next: boolean) => {
    if (next) {
      resetDrafts();
    } else {
      commitMeta();
      onDone?.();
    }
    setOpen(next);
  };

  const { refs, floatingStyles, middlewareData, update, context } = useFloating({
    nodeId,
    open,
    onOpenChange: changeOpen,
    placement: 'right-start',
    middleware: [...LIST_POPOVER_MIDDLEWARE, rowArrow(trigger, anchor)],
    whileElementsMounted: autoUpdate,
  });
  useLayoutEffect(() => {
    if (anchor != null) refs.setPositionReference(anchor);
  }, [anchor, refs]);
  useLayoutEffect(() => {
    if (open) update();
  }, [open, index, state.map.layers.length, update]);
  const { setReference, setFloating } = useFloatingSetters(refs);
  const setTriggerRef = useCallback(
    (node: HTMLButtonElement | null) => {
      setReference(node);
      setTrigger(node);
    },
    [setReference],
  );
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);

  const activeIcon = resolveLayerIcon(layer);
  const canUp = index < state.map.layers.length - 1;
  const canDown = index > 0;
  const removable = canRemoveLayer(state.map, layer.id);
  const settingsLabel = intl.formatMessage(layerManageMessages.settings);
  const arrowData = middlewareData.rowArrow as RowArrowData | undefined;

  const updateKind = (kind: LayerKind) => {
    execute(updateLayerCommand(state.map, layer.id, { kind }));
  };

  const updateIcon = (icon: LayerIcon) => {
    execute(updateLayerCommand(state.map, layer.id, { icon }));
  };

  const reorder = (delta: 1 | -1) => {
    execute(reorderLayerCommand(state.map, layer.id, index + delta));
  };

  const remove = () => {
    execute(removeLayerCommand(state.map, layer.id));
    setOpen(false);
    onDone?.();
  };

  return (
    <FloatingNode id={nodeId}>
      <Tooltip label={settingsLabel} placement="right" disabled={open}>
        <button
          ref={setTriggerRef}
          type="button"
          aria-label={`${settingsLabel}: ${formattedName}`}
          aria-expanded={open}
          onClick={(event) => event.stopPropagation()}
          className={clsx(
            'flex h-7 w-6 shrink-0 cursor-pointer items-center justify-center rounded-sm',
            open
              ? 'bg-surface-selectable-selected text-text-primary'
              : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
          )}
          {...getReferenceProps()}
        >
          <Icon icon={Ellipsis} />
        </button>
      </Tooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={settingsLabel}
              className="z-overlay w-68 max-w-[calc(100vw-16px)] text-sm"
              {...getFloatingProps()}
            >
              {arrowData?.side != null && arrowData.top != null && (
                <span
                  aria-hidden
                  style={{ top: arrowData.top }}
                  className={clsx(
                    'bg-surface-unit border-border-strong pointer-events-none absolute h-2.5 w-2.5 -translate-y-1/2 rotate-45 transition-[top] duration-150 ease-out motion-reduce:transition-none',
                    arrowData.side === 'right'
                      ? '-left-[5.5px] border-b border-l'
                      : '-right-[5.5px] border-t border-r',
                  )}
                />
              )}
              <div className="flex max-h-[calc(100dvh-16px)] flex-col gap-3 overflow-y-auto p-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor={nameId} className="text-text-secondary text-xs font-medium">
                    {intl.formatMessage(layerManageMessages.name)}
                  </label>
                  <TextInput
                    id={nameId}
                    value={nameDraft ?? formattedName}
                    maxLength={MAX_CUSTOM_LAYER_NAME_LENGTH}
                    onChange={(event) => setNameDraft(event.target.value)}
                    onBlur={commitMeta}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return;
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                    }}
                    className="w-full py-1! text-sm"
                  />
                </div>

                <KindSelector
                  value={layer.kind}
                  isAllowed={(kind) => canSetLayerKind(state.map, layer.id, kind)}
                  onChange={updateKind}
                />

                <IconGrid value={activeIcon} onChange={updateIcon} />

                <div className="flex flex-col gap-1">
                  <label htmlFor={descId} className="text-text-secondary text-xs font-medium">
                    {intl.formatMessage(layerManageMessages.description)}
                  </label>
                  <TextArea
                    id={descId}
                    rows={2}
                    value={descDraft ?? layer.description}
                    maxLength={MAX_LAYER_DESCRIPTION_LENGTH}
                    placeholder={intl.formatMessage(layerManageMessages.descriptionPlaceholder)}
                    onChange={(event) => setDescDraft(event.target.value)}
                    onBlur={commitMeta}
                    className="w-full resize-none py-1! text-xs"
                  />
                </div>

                <div className="border-border-default flex items-center justify-between gap-2 border-t pt-2">
                  <div className="flex items-center gap-1">
                    <Tooltip label={intl.formatMessage(layerManageMessages.moveUp)}>
                      <Button
                        small
                        disabled={!canUp}
                        aria-label={intl.formatMessage(layerManageMessages.moveUp)}
                        onClick={() => reorder(1)}
                      >
                        <Icon icon={ChevronUp} />
                      </Button>
                    </Tooltip>
                    <Tooltip label={intl.formatMessage(layerManageMessages.moveDown)}>
                      <Button
                        small
                        disabled={!canDown}
                        aria-label={intl.formatMessage(layerManageMessages.moveDown)}
                        onClick={() => reorder(-1)}
                      >
                        <Icon icon={ChevronDown} />
                      </Button>
                    </Tooltip>
                  </div>
                  <Tooltip
                    label={intl.formatMessage(layerManageMessages.kindDraftDisabled)}
                    disabled={removable}
                  >
                    <Button small variant="danger" disabled={!removable} onClick={remove}>
                      <Icon icon={Trash} />
                      <span>{intl.formatMessage(layerManageMessages.deleteLayer)}</span>
                    </Button>
                  </Tooltip>
                </div>
              </div>
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </FloatingNode>
  );
};

const hasAnyCell = (cells: Readonly<Record<string, unknown>>): boolean => {
  for (const key in cells) {
    if (Object.hasOwn(cells, key)) return true;
  }
  return false;
};

interface LayerListProps {
  readonly state: EditorState;
  readonly dispatch: Dispatch<EditorAction>;
  readonly onToggleGmMode: () => void;
  readonly onSelect?: () => void;
  readonly onDone?: () => void;
}

export const LayerList: FC<LayerListProps> = ({
  state,
  dispatch,
  onToggleGmMode,
  onSelect,
  onDone,
}) => {
  const intl = useIntl();
  const execute = executorFor(state, dispatch);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [listElement, setListElement] = useState<HTMLDivElement | null>(null);
  const renameClosedRef = useRef(false);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const prevRowTopsRef = useRef(new Map<LayerId, number>());
  const listed = viewableLayers(state.map, state.gmMode);
  const layerOrderKey = listed.map((layer) => layer.id).join(',');
  const activeLayer = getLayer(state.map, state.layer);
  const defaultLayerId = defaultLayerOf(state.map).id;
  const defaultRadioId = useId();
  const hiddenVisibleCount = listed.filter((layer) => isLayerHidden(state, layer)).length;

  useLayoutEffect(() => {
    const container = rowsRef.current;
    if (container == null) return;
    const prevTops = prevRowTopsRef.current;
    const nextTops = new Map<LayerId, number>();
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    for (const child of container.children) {
      if (!(child instanceof HTMLElement)) continue;
      const id = child.dataset.layerId;
      if (id == null) continue;
      const nextTop = child.offsetTop;
      nextTops.set(id, nextTop);
      const prevTop = prevTops.get(id);
      if (prevTop == null || prevTop === nextTop) continue;

      const currentTransform = getComputedStyle(child).transform;
      const inFlightY =
        currentTransform !== 'none' ? new DOMMatrixReadOnly(currentTransform).m42 : 0;
      for (const animation of child.getAnimations()) {
        if (animation.id === REORDER_ANIMATION_ID) animation.cancel();
      }

      const delta = prevTop - nextTop + inFlightY;
      if (reduceMotion || Math.abs(delta) < 0.5 || typeof child.animate !== 'function') continue;

      child.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], {
        id: REORDER_ANIMATION_ID,
        duration: REORDER_ANIMATION_MS,
        easing: 'ease-out',
      });
    }

    prevRowTopsRef.current = nextTops;
  }, [layerOrderKey]);

  // Closing the list under the pointer fires no leave event.
  useEffect(() => () => dispatch({ type: 'setHoveredLayer', layer: null }), [dispatch]);

  const commitInlineRename = (layer: Layer) => {
    if (renameClosedRef.current) return;
    renameClosedRef.current = true;
    const trimmed = renameText.trim();
    setRenamingId(null);
    if (trimmed === '' || trimmed === formatLayerName(intl, layer.name)) return;
    const command = updateLayerCommand(state.map, layer.id, {
      name: { kind: 'custom', text: trimmed },
    });
    execute(command);
    onDone?.();
  };

  return (
    <MaybeTree>
      <div ref={setListElement} className="relative flex flex-col gap-1.5">
        <div className="flex min-h-6 items-center justify-between gap-1">
          <div className="flex items-center gap-0.5">
            {state.gmMode && (
              <Tooltip
                label={intl.formatMessage(layerManageMessages.defaultLayer)}
                description={intl.formatMessage(layerManageMessages.defaultLayerHint)}
                placement="right"
                className={defaultColumnClassName}
              >
                <Icon icon={Pin} className="text-text-muted h-3.5 w-3.5" />
              </Tooltip>
            )}
            <h3 className="text-text-secondary text-xs font-semibold">
              {intl.formatMessage(uiMessages.layer)}
            </h3>
          </div>
          <div className="flex items-center gap-1">
            {hiddenVisibleCount > 0 && !state.gmMode && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'showAllLayers' })}
                className={clsx(
                  headerButtonClassName,
                  'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
                )}
              >
                {intl.formatMessage(uiMessages.showAllLayers)}
              </button>
            )}
            <Tooltip
              label={intl.formatMessage(gmModeMessages.toggle)}
              description={intl.formatMessage(
                state.gmMode ? gmModeMessages.disableTip : gmModeMessages.enableTip,
              )}
            >
              <button
                type="button"
                aria-pressed={state.gmMode}
                onClick={onToggleGmMode}
                className={clsx(
                  headerButtonClassName,
                  'inline-flex items-center gap-1 border transition-colors',
                  state.gmMode
                    ? 'border-border-strong bg-action-primary-bg text-action-primary-text font-medium'
                    : 'border-border-default text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
                )}
              >
                <Icon icon={Gamemaster} className="h-3.5 w-3.5 shrink-0" />
                <span>GM</span>
              </button>
            </Tooltip>
            {state.gmMode && (
              <AddLayerMenu
                state={state}
                anchor={listElement}
                dispatch={dispatch}
                onDone={onDone}
              />
            )}
          </div>
        </div>
        <div
          ref={rowsRef}
          role="radiogroup"
          aria-label={intl.formatMessage(uiMessages.layer)}
          className="flex flex-col gap-0.5"
          onPointerLeave={(event) => {
            if (event.pointerType !== 'touch') dispatch({ type: 'setHoveredLayer', layer: null });
          }}
        >
          {[...listed].reverse().map((layer) => {
            const name = formatLayerName(intl, layer.name);
            const active = state.layer === layer.id;
            const canToggleVisibility = canHideLayer(layer, state.gmMode);
            const hidden = isLayerHidden(state, layer);
            const isEmpty = !hasAnyCell(layer.cells);
            const kindTag =
              state.gmMode && layer.kind !== 'normal' ? kindLabel(intl, layer.kind) : undefined;
            const emptyHint = isEmpty
              ? intl.formatMessage(layerManageMessages.emptyLayer)
              : undefined;
            const isDefault = defaultLayerId === layer.id;
            const defaultTag = isDefault
              ? intl.formatMessage(layerManageMessages.defaultLayer)
              : undefined;
            const tooltipDescription =
              [kindTag, defaultTag, layer.description, emptyHint].filter(Boolean).join(' · ') ||
              undefined;
            const visibilityLabel = hidden
              ? intl.formatMessage({ defaultMessage: 'Show {layer}' }, { layer: name })
              : intl.formatMessage({ defaultMessage: 'Hide {layer}' }, { layer: name });
            const mapIndex = state.map.layers.findIndex((item) => item.id === layer.id);
            const isRenaming = state.gmMode && renamingId === layer.id;

            return (
              <div
                key={layer.id}
                data-layer-id={layer.id}
                className="flex items-center gap-0.5"
                onPointerEnter={(event) => {
                  if (event.pointerType !== 'touch') {
                    dispatch({ type: 'setHoveredLayer', layer: layer.id });
                  }
                }}
              >
                {state.gmMode && (
                  <Tooltip
                    label={intl.formatMessage(layerManageMessages.defaultLayer)}
                    description={intl.formatMessage(DEFAULT_LAYER_HINTS[layer.kind])}
                    placement="right"
                    className={defaultColumnClassName}
                  >
                    <input
                      type="radio"
                      name={defaultRadioId}
                      aria-label={intl.formatMessage(
                        { defaultMessage: 'Make {layer} the default layer' },
                        { layer: name },
                      )}
                      checked={isDefault}
                      disabled={layer.kind === 'mask'}
                      onChange={() => execute(setDefaultLayerCommand(state.map, layer.id))}
                      // A layer that is the default only for want of a choice can be chosen.
                      onClick={() => {
                        if (isDefault && state.map.defaultLayer !== layer.id) {
                          execute(setDefaultLayerCommand(state.map, layer.id));
                        }
                      }}
                      className="cursor-pointer disabled:cursor-not-allowed"
                    />
                  </Tooltip>
                )}
                {isRenaming ? (
                  <div className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-0.5">
                    <Icon icon={layerIconComponent(layer)} className="shrink-0" />
                    <TextInput
                      autoFocus
                      aria-label={intl.formatMessage(layerManageMessages.name)}
                      value={renameText}
                      maxLength={MAX_CUSTOM_LAYER_NAME_LENGTH}
                      onChange={(event) => setRenameText(event.target.value)}
                      onBlur={() => commitInlineRename(layer)}
                      onKeyDown={(event) => {
                        if (event.nativeEvent.isComposing) return;
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          commitInlineRename(layer);
                        } else if (event.key === 'Escape') {
                          event.preventDefault();
                          renameClosedRef.current = true;
                          setRenamingId(null);
                          onDone?.();
                        }
                      }}
                      className="min-w-0 flex-1 py-0.5! text-xs"
                    />
                  </div>
                ) : (
                  <Tooltip
                    label={name}
                    description={tooltipDescription}
                    placement="right"
                    className="flex min-w-0 flex-1 shrink"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        dispatch({ type: 'setLayer', layer: layer.id });
                        onSelect?.();
                      }}
                      onDoubleClick={() => {
                        if (state.gmMode) {
                          renameClosedRef.current = false;
                          setRenameText(name);
                          setRenamingId(layer.id);
                        }
                      }}
                      className={clsx(
                        'flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-sm px-2 py-1 text-left',
                        active
                          ? 'bg-surface-selectable-selected text-text-primary'
                          : 'hover:bg-surface-selectable-hover text-text-secondary',
                        hidden && 'opacity-50',
                      )}
                    >
                      <Icon icon={layerIconComponent(layer)} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      {state.gmMode && layer.kind !== 'normal' && (
                        <>
                          <Icon
                            icon={LAYER_KIND_ICONS[layer.kind]}
                            className="text-text-muted h-3.5 w-3.5 shrink-0"
                          />
                          <span className="sr-only"> ({kindLabel(intl, layer.kind)})</span>
                        </>
                      )}
                    </button>
                  </Tooltip>
                )}
                {state.gmMode && (
                  <LayerSettingsMenu
                    state={state}
                    layer={layer}
                    index={mapIndex}
                    anchor={listElement}
                    dispatch={dispatch}
                    onDone={onDone}
                  />
                )}
                {canToggleVisibility ? (
                  <Tooltip label={visibilityLabel} placement="right">
                    <button
                      type="button"
                      aria-label={visibilityLabel}
                      aria-pressed={hidden}
                      onClick={() => dispatch({ type: 'toggleLayerVisibility', layer: layer.id })}
                      className={clsx(
                        'flex h-7 w-6 shrink-0 cursor-pointer items-center justify-center rounded-sm',
                        hidden
                          ? 'bg-surface-selectable-selected text-text-primary'
                          : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
                      )}
                    >
                      <Icon icon={hidden ? EyeOff : Eye} />
                    </button>
                  </Tooltip>
                ) : (
                  <Tooltip
                    label={intl.formatMessage(layerManageMessages.maskLayerTitle)}
                    description={intl.formatMessage(layerManageMessages.maskLockedVisibility)}
                    placement="right"
                  >
                    <span
                      aria-label={intl.formatMessage(layerManageMessages.maskLayerTitle)}
                      className="text-text-secondary flex h-7 w-6 shrink-0 items-center justify-center rounded-sm"
                    >
                      <Icon icon={LAYER_KIND_ICONS.mask} />
                    </span>
                  </Tooltip>
                )}
              </div>
            );
          })}
        </div>
        {hiddenVisibleCount > 0 && state.gmMode && (
          <button
            type="button"
            onClick={() => dispatch({ type: 'showAllLayers' })}
            className="text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary cursor-pointer self-end rounded-sm px-1.5 py-0.5 text-xs"
          >
            {intl.formatMessage(uiMessages.showAllLayers)}
          </button>
        )}
        {activeLayer.description !== '' && (
          <p className="text-text-muted border-border-default/60 border-t pt-1.5 text-xs leading-snug break-words">
            {activeLayer.description}
          </p>
        )}
      </div>
    </MaybeTree>
  );
};

export const LayerStatusMarks: FC<{ state: EditorState }> = ({ state }) => {
  const anyHidden =
    state.hiddenLayers.size > 0 &&
    viewableLayers(state.map, state.gmMode).some((layer) => isLayerHidden(state, layer));
  return (
    <>
      {state.gmMode && (
        <span className="bg-action-primary-bg text-action-primary-text shrink-0 rounded-sm px-1 text-[10px] leading-4 font-semibold">
          GM
        </span>
      )}
      {isLayerHidden(state, getLayer(state.map, state.layer)) ? (
        <Icon icon={EyeOff} className="text-text-secondary shrink-0" />
      ) : (
        anyHidden && (
          <span aria-hidden className="bg-action-primary-bg h-1.5 w-1.5 shrink-0 rounded-full" />
        )
      )}
    </>
  );
};

interface PickerProps {
  readonly state: EditorState;
  readonly dispatch: Dispatch<EditorAction>;
  readonly onToggleGmMode: () => void;
  readonly onDone?: () => void;
}

const LayerPickerInner: FC<PickerProps> = ({ state, dispatch, onToggleGmMode, onDone }) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) onDone?.();
  };
  const nodeId = useFloatingNodeId();
  const { refs, floatingStyles, context } = useFloating({
    nodeId,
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
    useRole(context),
  ]);

  const activeLayer = getLayer(state.map, state.layer);
  const activeName = formatLayerName(intl, activeLayer.name);
  const triggerLabel = `${intl.formatMessage(uiMessages.layer)}: ${activeName}`;

  return (
    <FloatingNode id={nodeId}>
      <Tooltip
        label={triggerLabel}
        shortcut="[ / ]"
        description={activeLayer.description || undefined}
        disabled={open}
      >
        <PaneHeaderButton
          ref={setReference}
          active={open}
          aria-label={`${triggerLabel} ([ / ])`}
          className="gap-1.5"
          {...getReferenceProps()}
        >
          <Icon icon={layerIconComponent(activeLayer)} className="shrink-0" />
          <span
            className={clsx(
              'max-w-24 truncate',
              isLayerHidden(state, activeLayer) && 'line-through opacity-60',
            )}
          >
            {activeName}
          </span>
          <LayerStatusMarks state={state} />
          <Icon icon={ChevronDown} className="text-text-secondary" />
        </PaneHeaderButton>
      </Tooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              className="flex max-h-[calc(100dvh-16px)] w-60 flex-col gap-1.5 overflow-y-auto p-2 text-sm"
              {...getFloatingProps()}
            >
              <LayerList
                state={state}
                dispatch={dispatch}
                onToggleGmMode={() => {
                  if (!state.gmMode) setOpen(false);
                  onToggleGmMode();
                }}
                onSelect={() => changeOpen(false)}
                onDone={onDone}
              />
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </FloatingNode>
  );
};

export const LayerPicker: FC<PickerProps> = (props) => (
  <MaybeTree>
    <LayerPickerInner {...props} />
  </MaybeTree>
);
