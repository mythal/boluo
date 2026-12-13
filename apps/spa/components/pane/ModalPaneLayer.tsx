import {
  ESCAPE_LAYER_PRIORITY,
  useEscapeLayer,
  useHasHigherEscapeLayer,
} from '@boluo/hooks/useEscapeLayer';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { FloatingFocusManager, FloatingPortal, useFloating } from '@floating-ui/react';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  createContext,
  type FC,
  type MouseEvent,
  type PointerEvent,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getPaneDescriptor } from '../../state/pane-specs';
import { modalPaneAtom, paneWorkspaceAtom } from '../../state/view.atoms';
import type { ModalSlot, PaneNode } from '../../state/view.types';
import { PaneFrameContext, type PaneFrameContextValue } from './PaneFrameContext';
import { PaneTitleMeta, PaneView } from './PaneRegistry';

const MODAL_SLOT: ModalSlot = { kind: 'modal' };

const ModalDismissLockContext = createContext<((locked: boolean) => void) | null>(null);

export const usePreventModalDismiss = (locked: boolean): void => {
  const setLocked = use(ModalDismissLockContext);
  useEffect(() => {
    if (!setLocked || !locked) return undefined;
    setLocked(true);
    return () => setLocked(false);
  }, [locked, setLocked]);
};

const ModalDialog: FC<{ modal: PaneNode }> = ({ modal }) => {
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const backdropPointerDownRef = useRef(false);
  const [dismissLocked, setDismissLocked] = useState(false);

  const handleClose = useCallback(() => {
    if (dismissLocked) return;
    dispatch({
      type: 'CLOSE_SLOT',
      slot: MODAL_SLOT,
      expectedInstanceId: modal.instanceId,
    });
  }, [dismissLocked, dispatch, modal.instanceId]);

  useEscapeLayer(ESCAPE_LAYER_PRIORITY.MODAL, handleClose);
  const hasHigherEscapeLayer = useHasHigherEscapeLayer(ESCAPE_LAYER_PRIORITY.MODAL);

  const { refs, context } = useFloating({ open: true });
  const { setFloating } = useFloatingSetters(refs);

  const handleBackdropPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    backdropPointerDownRef.current = event.target === event.currentTarget;
  }, []);

  const handleBackdropClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const startedOnBackdrop = backdropPointerDownRef.current;
      backdropPointerDownRef.current = false;
      if (startedOnBackdrop && event.target === event.currentTarget) {
        handleClose();
      }
    },
    [handleClose],
  );

  const frameContext = useMemo<PaneFrameContextValue>(
    () => ({
      focusIndicator: 'none',
      sizing: 'content',
      onClose: dismissLocked ? undefined : handleClose,
    }),
    [dismissLocked, handleClose],
  );

  const descriptor = getPaneDescriptor(modal.data.type);
  const maxWidth = descriptor.size.maxWidth ?? descriptor.size.preferredWidth;
  const dialogRole = descriptor.role === 'alert' ? 'alertdialog' : 'dialog';

  return (
    <FloatingPortal>
      <div
        onPointerDown={handleBackdropPointerDown}
        onClick={handleBackdropClick}
        className="ModalPaneLayer z-modal bg-surface-backdrop fixed inset-0 backdrop-blur-[1px]"
      >
        <div className="pointer-events-none flex h-[var(--view-height,100dvh)] w-full items-center justify-center p-2 sm:p-6">
          <PaneTitleMeta pane={modal.data}>
            {(meta) => (
              <FloatingFocusManager
                context={context}
                modal
                disabled={hasHigherEscapeLayer}
                returnFocus
              >
                <div
                  ref={setFloating}
                  role={dialogRole}
                  aria-modal="true"
                  aria-label={meta.title}
                  tabIndex={-1}
                  style={{ maxWidth }}
                  className="bg-pane-bg border-border-strong animate-pane-pop-in pane-padding-compact pointer-events-auto relative flex max-h-[calc(var(--view-height,100dvh)-1rem)] w-full flex-col overflow-hidden rounded-md border shadow-2xl focus:outline-none sm:max-h-[min(85dvh,calc(var(--view-height,100dvh)-3rem))]"
                >
                  <ModalDismissLockContext value={setDismissLocked}>
                    <PaneFrameContext value={frameContext}>
                      <PaneView key={modal.instanceId} node={modal} slot={MODAL_SLOT} />
                    </PaneFrameContext>
                  </ModalDismissLockContext>
                </div>
              </FloatingFocusManager>
            )}
          </PaneTitleMeta>
        </div>
      </div>
    </FloatingPortal>
  );
};

export const ModalPaneLayer: FC = () => {
  const modal = useAtomValue(modalPaneAtom);
  if (!modal) return null;
  return <ModalDialog modal={modal} />;
};
