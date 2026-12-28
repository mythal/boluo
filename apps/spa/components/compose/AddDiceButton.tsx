import {
  autoUpdate,
  FloatingPortal,
  offset,
  safePolygon,
  shift,
  size,
  useDismiss,
  useFloating,
  useHover,
  useInteractions,
} from '@floating-ui/react';
import Dice from '@boluo/icons/Dice';
import type { UsablePreset } from '@boluo/interpreter';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { CircleIndicator } from '@boluo/ui/CircleIndicator';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useStore } from 'jotai';
import { type FC, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { loadedEntries } from '../../entries/scope-entries';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useDefaultRollCommand } from '../../hooks/useDefaultRollCommand';
import { LONG_PRESS_DURATION_MS, useLongPressProgress } from '../../hooks/useLongPressProgress';
import { useOpenPane } from '../../hooks/useOpenPane';
import { presetCommandName } from '../../presets/command';
import { buildPresets, needsArguments } from '../../presets/lookup';
import { DiceMenuItem } from './DiceMenuItem';
import { DicePresetItems } from './DicePresetItems';
import { InComposeButton } from './InComposeButton';

/**
 * With a mouse, a click adds the default roll and hovering shows the presets.
 * A finger cannot hover, so a tap opens a menu that has the default roll too, as does the
 * layout for phones whatever the pointer is. A long press adds the default roll.
 */
export const AddDiceButton: FC<{ spaceId: string }> = ({ spaceId }) => {
  const intl = useIntl();
  const store = useStore();
  const isMobile = useIsMobileViewport();
  const openPane = useOpenPane();
  const defaultRollCommand = useDefaultRollCommand();
  const { composeAtom, speakerCountersAtom, spacePresetsAtom } = useChannelAtoms();
  const [openedBy, setOpenedBy] = useState<'hover' | 'tap' | null>(null);
  /** After a click, until the mouse leaves, so that the menu does not cover the preview. */
  const [isHoverPaused, setHoverPaused] = useState(false);
  const isOpen = openedBy !== null;
  // A long press acts when it ends, since iOS only shows the keyboard in response to that.
  const pressedAtRef = useRef<number | null>(null);
  const [longPressStart, setLongPressStart] = useState<number | null>(null);
  const { progress } = useLongPressProgress(
    longPressStart,
    LONG_PRESS_DURATION_MS,
    longPressStart !== null,
  );
  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: (open) => setOpenedBy((openedBy) => (open ? (openedBy ?? 'hover') : null)),
    placement: 'top-end',
    middleware: [
      offset(4),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply: ({ availableHeight, elements }) => {
          elements.floating.style.maxHeight = `${Math.min(availableHeight, 384)}px`;
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const hover = useHover(context, {
    enabled: !isMobile && openedBy !== 'tap' && !isHoverPaused,
    mouseOnly: true,
    move: false,
    delay: { open: 150, close: 0 },
    // Moving slowly to the menu must not close it.
    handleClose: safePolygon({ requireIntent: false, buffer: 8 }),
  });
  const dismiss = useDismiss(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, dismiss]);

  const addDefaultDice = () => {
    const presets = buildPresets(
      loadedEntries(store.get(speakerCountersAtom)),
      loadedEntries(store.get(spacePresetsAtom)),
    );
    const space = needsArguments(presets, defaultRollCommand) ? ' ' : '';
    store.set(composeAtom, {
      type: 'addDice',
      payload: { command: `${defaultRollCommand}${space}` },
    });
    setOpenedBy(null);
  };
  const addPreset = ({ name, data: { params } }: UsablePreset) => {
    const space = params.length > 0 ? ' ' : '';
    store.set(composeAtom, {
      type: 'addDice',
      payload: {
        command: `${name}${space}`,
        // Reads better without brackets if there is nothing around it.
        wholeMessage: `${presetCommandName(name, params)}${space}`,
      },
    });
    setOpenedBy(null);
  };
  const handleClick = (isTouch: boolean) => {
    const pressedAt = pressedAtRef.current;
    pressedAtRef.current = null;
    const opensMenu = isTouch || isMobile;
    if (!opensMenu) setHoverPaused(true);
    const isLongPress =
      pressedAt !== null && performance.now() - pressedAt >= LONG_PRESS_DURATION_MS;
    if (opensMenu && !isLongPress) setOpenedBy(isOpen ? null : 'tap');
    else addDefaultDice();
  };

  return (
    <div
      className="AddDiceButton shrink-0 self-end py-1 select-none [-webkit-touch-callout:none]"
      ref={setReference}
      onPointerLeave={() => setHoverPaused(false)}
      onPointerDownCapture={({ pointerType }) => {
        const isLongPressable = isMobile || pointerType === 'touch';
        pressedAtRef.current = isLongPressable ? performance.now() : null;
        setLongPressStart(pressedAtRef.current);
      }}
      onPointerUpCapture={() => setLongPressStart(null)}
      onPointerCancelCapture={() => setLongPressStart(null)}
      onContextMenu={(event) => {
        if (pressedAtRef.current !== null) event.preventDefault();
      }}
      {...getReferenceProps()}
    >
      <InComposeButton
        onClick={handleClick}
        pressed={openedBy === 'tap'}
        label={intl.formatMessage({ defaultMessage: 'Add a dice roll' })}
      >
        {/* A press must land on the button, because replacing its target would lose the release. */}
        <span className="pointer-events-none">
          {/* Not at once, so that a tap does not flash. */}
          {progress > 0.4 ? (
            <CircleIndicator className="h-[1em] w-[1em]" progress={progress} />
          ) : (
            <Dice />
          )}
        </span>
      </InComposeButton>
      {isOpen && (
        <FloatingPortal>
          <FloatingBox
            ref={setFloating}
            style={floatingStyles}
            className="flex w-80 max-w-[calc(100vw-1rem)] flex-col"
            {...getFloatingProps({
              // Keeps the focus, and the keyboard of a phone, in the text box.
              onMouseDown: (event) => event.preventDefault(),
            })}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-2 pb-1">
              <h3 className="font-bold">
                <FormattedMessage defaultMessage="Dice presets" />
              </h3>
              <ButtonInline
                small
                onClick={() => {
                  setOpenedBy(null);
                  openPane({ type: 'DICE_PRESETS', spaceId });
                }}
              >
                <FormattedMessage defaultMessage="Manage" />
              </ButtonInline>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain p-1">
              <DicePresetItems onPick={addPreset} />
            </div>
            <div className="border-border-subtle shrink-0 border-t p-1">
              {openedBy === 'tap' ? (
                <DiceMenuItem onClick={addDefaultDice}>
                  <Dice className="text-text-secondary" />
                  <span className="min-w-0 flex-1">
                    <FormattedMessage defaultMessage="Insert default dice" />
                    <span className="text-text-muted block">
                      <FormattedMessage defaultMessage="Or long-press the icon. Set the command in the channel settings." />
                    </span>
                  </span>
                </DiceMenuItem>
              ) : (
                <p className="text-text-muted px-2 py-0.5">
                  <FormattedMessage defaultMessage="Click the icon to insert the default dice, which can be set in the channel settings." />
                </p>
              )}
            </div>
          </FloatingBox>
        </FloatingPortal>
      )}
    </div>
  );
};
