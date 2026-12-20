import Type from '@boluo/icons/Type';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import {
  type Dispatch,
  type FC,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  memo,
  useId,
} from 'react';
import { useIntl } from 'react-intl';
import { type Color, getLayer } from '../model';
import { CellSwatch } from './CellSwatch';
import { layerIconComponent } from './layerIcons';
import { LayerList, LayerStatusMarks } from './LayerPicker';
import { formatLayerName, toolMessages, uiMessages } from './messages';
import { Card, ColorChip, PaletteControls, TextControls } from './panels';
import { type EditorAction, type EditorState } from './state';
import { type PanelTab } from './usePanelTabs';

interface Props {
  readonly state: EditorState;
  readonly dispatch: Dispatch<EditorAction>;
  readonly tab: PanelTab | null;
  readonly onTabChange: (tab: PanelTab | null) => void;
  readonly maxHeight: number;
  readonly twemojiBaseUrl: string | undefined;
  readonly textInputRef: Ref<HTMLTextAreaElement>;
  readonly onColor: (color: Color, other: boolean) => void;
  readonly onToggleGmMode: () => void;
  readonly onDone: () => void;
}

export const PanelTabs: FC<Props> = memo(
  ({
    state,
    dispatch,
    tab,
    onTabChange,
    maxHeight,
    twemojiBaseUrl,
    textInputRef,
    onColor,
    onToggleGmMode,
    onDone,
  }) => {
    const intl = useIntl();
    const contentId = useId();

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'Escape' || tab == null) return;
      if (event.defaultPrevented || event.nativeEvent.isComposing) return;
      // React also bubbles events from menus opened here, which close on their own.
      if (!event.currentTarget.contains(event.target as Node)) return;
      event.preventDefault();
      onTabChange(null);
      onDone();
    };

    const tabButton = (value: PanelTab, label: string, children: ReactNode) => (
      <PaneHeaderButton
        active={tab === value}
        aria-label={label}
        aria-pressed={undefined}
        aria-expanded={tab === value}
        aria-controls={tab === value ? contentId : undefined}
        onClick={() => onTabChange(tab === value ? null : value)}
        className="focus-visible:ring-border-focus h-9 min-w-0 flex-1 justify-center gap-1.5 focus-visible:ring-2"
      >
        {children}
      </PaneHeaderButton>
    );
    const activeLayer = getLayer(state.map, state.layer);
    const layerName = formatLayerName(intl, activeLayer.name);

    return (
      <div className="relative z-10" onKeyDown={handleKeyDown}>
        <Card className="@container flex items-center gap-0.5 p-1">
          {tabButton(
            'layer',
            `${intl.formatMessage(uiMessages.layer)}: ${layerName}`,
            <>
              <Icon icon={layerIconComponent(activeLayer)} className="shrink-0" />
              {/* A name such as "Creatures" would read as the panel's subject. */}
              <span className="truncate">{intl.formatMessage(uiMessages.layer)}</span>
              <LayerStatusMarks state={state} />
            </>,
          )}
          {tabButton(
            'colors',
            intl.formatMessage(uiMessages.palette),
            <>
              <span aria-hidden className="flex shrink-0 gap-0.5">
                <ColorChip color={state.colors.bg} />
                <ColorChip color={state.colors.fg} />
              </span>
              <span className="hidden truncate @xs:inline">
                {intl.formatMessage(uiMessages.palette)}
              </span>
            </>,
          )}
          {tabButton(
            'text',
            intl.formatMessage(uiMessages.textInput),
            <>
              {state.text !== '' || state.badge !== '' ? (
                <CellSwatch
                  grid={state.map.grid}
                  cell={{ text: state.text, badge: state.badge, fg: state.colors.fg, bg: null }}
                  twemojiBaseUrl={twemojiBaseUrl}
                  size={20}
                />
              ) : (
                <Icon icon={Type} className="shrink-0" />
              )}
              <span className="truncate">{intl.formatMessage(toolMessages.text)}</span>
            </>,
          )}
        </Card>
        {tab != null && (
          <Card
            id={contentId}
            style={{ maxHeight }}
            className="absolute top-full left-0 mt-1 flex w-full flex-col gap-2 overflow-y-auto overscroll-contain p-3 text-sm"
          >
            {tab === 'layer' && (
              <LayerList
                state={state}
                dispatch={dispatch}
                onToggleGmMode={onToggleGmMode}
                onDone={onDone}
              />
            )}
            {tab === 'colors' && (
              <PaletteControls
                state={state}
                dispatch={dispatch}
                onColor={onColor}
                swatchSize="touch"
              />
            )}
            {tab === 'text' && (
              <TextControls
                state={state}
                dispatch={dispatch}
                twemojiBaseUrl={twemojiBaseUrl}
                textInputRef={textInputRef}
                onDone={onDone}
                layout="tab"
              />
            )}
          </Card>
        )}
      </div>
    );
  },
);
PanelTabs.displayName = 'PanelTabs';
