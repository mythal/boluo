import ChevronDown from '@boluo/icons/ChevronDown';
import Eye from '@boluo/icons/Eye';
import EyeOff from '@boluo/icons/EyeOff';
import Flag from '@boluo/icons/Flag';
import Layers from '@boluo/icons/Layers';
import Mountain from '@boluo/icons/Mountain';
import Package from '@boluo/icons/Package';
import PawPrint from '@boluo/icons/PawPrint';
import Sparkles from '@boluo/icons/Sparkles';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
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
  useRole,
} from '@floating-ui/react';
import clsx from 'clsx';
import { type ComponentType, type Dispatch, type FC, type SVGProps, useState } from 'react';
import { useIntl } from 'react-intl';
import { type LayerName, type PresetLayer, getLayer } from '../model';
import { formatLayerName, uiMessages } from './messages';
import { type EditorAction, type EditorState } from './state';

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>;

const PRESET_ICONS: Record<PresetLayer, IconComponent> = {
  terrain: Mountain,
  object: Package,
  effect: Sparkles,
  creature: PawPrint,
  overlay: Flag,
};

const layerIcon = (name: LayerName): IconComponent =>
  name.kind === 'preset' ? PRESET_ICONS[name.preset] : Layers;

const headerButtonClassName =
  'focus-visible:ring-border-focus min-h-6 cursor-pointer rounded-sm px-1.5 text-xs focus-visible:ring-2';

interface LayerListProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  onSelect?: () => void;
}

export const LayerList: FC<LayerListProps> = ({ state, dispatch, onSelect }) => {
  const intl = useIntl();
  const dimLabel = intl.formatMessage(uiMessages.dimOtherLayers);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-text-secondary text-xs font-semibold">
          {intl.formatMessage(uiMessages.layer)}
        </h3>
        <div className="flex items-center gap-1">
          {state.hiddenLayers.size > 0 && (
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
          <button
            type="button"
            aria-label={dimLabel}
            aria-pressed={state.dimOtherLayers}
            title={dimLabel}
            onClick={() => dispatch({ type: 'toggleDimOtherLayers' })}
            className={clsx(
              headerButtonClassName,
              state.dimOtherLayers
                ? 'bg-surface-selectable-selected text-text-primary'
                : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
            )}
          >
            {intl.formatMessage(uiMessages.dimShort)}
          </button>
        </div>
      </div>
      <div
        role="radiogroup"
        aria-label={intl.formatMessage(uiMessages.layer)}
        className="flex flex-col gap-0.5"
        onPointerLeave={(event) => {
          if (event.pointerType !== 'touch') dispatch({ type: 'setHoveredLayer', layer: null });
        }}
      >
        {[...state.map.layers].reverse().map(({ id: layer, name: layerName, cells }) => {
          const name = formatLayerName(intl, layerName);
          const active = state.layer === layer;
          const hidden = state.hiddenLayers.has(layer);
          const hasContent = Object.keys(cells).length > 0;
          const visibilityLabel = hidden
            ? intl.formatMessage({ defaultMessage: 'Show {layer}' }, { layer: name })
            : intl.formatMessage({ defaultMessage: 'Hide {layer}' }, { layer: name });
          return (
            <div
              key={layer}
              className="flex items-center gap-1"
              onPointerEnter={(event) => {
                if (event.pointerType !== 'touch') dispatch({ type: 'setHoveredLayer', layer });
              }}
            >
              <button
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  dispatch({ type: 'setLayer', layer });
                  onSelect?.();
                }}
                className={clsx(
                  'flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-left',
                  active
                    ? 'bg-surface-selectable-selected text-text-primary'
                    : 'hover:bg-surface-selectable-hover text-text-secondary',
                  hidden && 'opacity-50',
                )}
              >
                <Icon icon={layerIcon(layerName)} />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                {hasContent && (
                  <span
                    aria-hidden
                    className="bg-text-secondary/50 h-1.5 w-1.5 shrink-0 rounded-full"
                  />
                )}
              </button>
              <button
                type="button"
                aria-label={visibilityLabel}
                title={visibilityLabel}
                aria-pressed={hidden}
                onClick={() => dispatch({ type: 'toggleLayerVisibility', layer })}
                className={clsx(
                  'flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-sm',
                  hidden
                    ? 'bg-surface-selectable-selected text-text-primary'
                    : 'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
                )}
              >
                <Icon icon={hidden ? EyeOff : Eye} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface PickerProps {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
}

export const LayerPicker: FC<PickerProps> = ({ state, dispatch }) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const changeOpen = (open: boolean) => {
    if (!open) dispatch({ type: 'setHoveredLayer', layer: null });
    setOpen(open);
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
    useRole(context),
  ]);

  const activeLayer = getLayer(state.map, state.layer);
  const activeName = formatLayerName(intl, activeLayer.name);
  const activeHidden = state.hiddenLayers.has(state.layer);
  const triggerLabel = `${intl.formatMessage(uiMessages.layer)}: ${activeName}`;

  return (
    <>
      <PaneHeaderButton
        ref={setReference}
        active={open}
        aria-label={triggerLabel}
        title={`${triggerLabel} ([ / ])`}
        className="gap-1.5"
        {...getReferenceProps()}
      >
        <Icon icon={layerIcon(activeLayer.name)} />
        <span className={clsx('max-w-24 truncate', activeHidden && 'line-through opacity-60')}>
          {activeName}
        </span>
        {activeHidden ? (
          <Icon icon={EyeOff} className="text-text-secondary" />
        ) : (
          (state.hiddenLayers.size > 0 || state.dimOtherLayers) && (
            <span aria-hidden className="bg-action-primary-bg h-1.5 w-1.5 shrink-0 rounded-full" />
          )
        )}
        <Icon icon={ChevronDown} className="text-text-secondary" />
      </PaneHeaderButton>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              className="z-10 flex w-56 flex-col gap-1.5 p-2 text-sm"
              {...getFloatingProps()}
            >
              <LayerList state={state} dispatch={dispatch} onSelect={() => changeOpen(false)} />
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
