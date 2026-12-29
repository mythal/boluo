import {
  autoUpdate,
  offset,
  safePolygon,
  shift,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
} from '@floating-ui/react';
import Mask from '@boluo/icons/Mask';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useDefaultInGame } from '../../hooks/useDefaultInGame';
import { InComposeButton } from './InComposeButton';
import { InGameKeySelect } from './InGameKeySelect';

export const InGameSwitchButton: FC = () => {
  const defaultInGame = useDefaultInGame();
  const { inGameAtom, composeAtom } = useChannelAtoms();
  const intl = useIntl();
  const inGame = useAtomValue(inGameAtom);
  const dispatch = useSetAtom(composeAtom);
  const title = intl.formatMessage({ defaultMessage: 'Toggle In Game' });

  const [isOpen, setOpen] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);
  const focusedBeforeSelectRef = useRef<HTMLElement | null>(null);
  const close = () => {
    // Otherwise the focus would be lost together with the select.
    if (selectRef.current != null && document.activeElement === selectRef.current) {
      focusedBeforeSelectRef.current?.focus();
    }
    setOpen(false);
  };
  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: (open, event, reason) => {
      if (open) {
        setOpen(true);
        return;
      }
      const isSelecting = selectRef.current != null && document.activeElement === selectRef.current;
      if (isSelecting && reason === 'escape-key') event?.preventDefault();
      close();
    },
    placement: 'top-start',
    middleware: [offset(4), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, {
      mouseOnly: true,
      move: false,
      delay: { open: 200, close: 0 },
      // Moving slowly to the box must not close it.
      handleClose: safePolygon({ requireIntent: false, buffer: 8 }),
    }),
    useFocus(context),
    useDismiss(context, { referencePress: true }),
  ]);

  return (
    <>
      <div ref={setReference} {...getReferenceProps()} className="shrink-0 py-1">
        <InComposeButton
          pressed={inGame}
          onClick={() => dispatch({ type: 'toggleInGame', payload: { defaultInGame } })}
          label={title}
        >
          <Mask className={inGame ? '' : 'text-text-muted'} />
        </InComposeButton>
      </div>
      {/* Outside the reference, or a press in the tooltip would count as a press on the button. */}
      <TooltipBox
        show={isOpen}
        ref={setFloating}
        style={floatingStyles}
        className="pointer-events-auto! flex items-center gap-2"
        {...getFloatingProps()}
      >
        {title}
        <InGameKeySelect
          ref={selectRef}
          onFocus={(previous) => {
            focusedBeforeSelectRef.current = previous instanceof HTMLElement ? previous : null;
          }}
          onPress={(event) => {
            // `useHover` leaves alone what a press has opened, as the pointer moves to the list.
            context.onOpenChange(true, event, 'click');
          }}
          onPicked={close}
        />
      </TooltipBox>
    </>
  );
};
