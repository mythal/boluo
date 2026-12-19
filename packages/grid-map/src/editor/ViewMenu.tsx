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
} from '@floating-ui/react';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { type FC, type Ref, useState } from 'react';
import { useIntl } from 'react-intl';
import { LayerShiftModeIcon, LayerShiftOptions } from './LayerShiftOptions';
import { helpMessages, layerShiftMessages } from './messages';
import { type LayerShiftMode } from './state';
import { Tooltip } from './Tooltip';

interface Props {
  readonly buttonRef: Ref<HTMLButtonElement>;
  readonly readOnly: boolean;
  readonly layerShift: LayerShiftMode;
  readonly onLayerShiftChange: (mode: LayerShiftMode) => void;
  readonly onOpen3D: () => void;
  readonly onClose: () => void;
}

export const ViewMenu: FC<Props> = ({
  buttonRef,
  readOnly,
  layerShift,
  onLayerShiftChange,
  onOpen3D,
  onClose,
}) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) onClose();
  };
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: changeOpen,
    placement: 'top-end',
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const mergedButtonRef = useMergeRefs([setReference, buttonRef]);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);
  const view = intl.formatMessage(helpMessages.view);
  const label = readOnly
    ? view
    : `${view} · ${intl.formatMessage(layerShiftMessages.title)}: ${intl.formatMessage(layerShiftMessages[layerShift])}`;

  return (
    <>
      <Tooltip label={label} placement="top-end" disabled={open}>
        <PaneHeaderButton
          ref={mergedButtonRef}
          active={open}
          aria-label={label}
          {...getReferenceProps()}
        >
          <LayerShiftModeIcon mode={layerShift} />
        </PaneHeaderButton>
      </Tooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={view}
              className="flex w-72 max-w-[calc(100vw-16px)] flex-col gap-1.5 p-2 text-sm"
              {...getFloatingProps()}
            >
              {!readOnly && (
                <>
                  <LayerShiftOptions
                    mode={layerShift}
                    onChange={(mode) => {
                      onLayerShiftChange(mode);
                      changeOpen(false);
                    }}
                  />
                  <hr className="opacity-20" />
                </>
              )}
              <button
                type="button"
                className="hover:bg-surface-selectable-hover cursor-pointer rounded-sm px-2 py-2 text-left font-medium"
                onClick={() => {
                  changeOpen(false);
                  onOpen3D();
                }}
              >
                {intl.formatMessage({ defaultMessage: '3D Diorama' })}
              </button>
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
};
