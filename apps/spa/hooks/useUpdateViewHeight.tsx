import { getOS } from '@boluo/utils/browser';
import { useEffect } from 'react';

/** Height left by the browser UI and an on-screen keyboard. */
export const measureAvailableViewHeight = () => {
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
  const virtualKeyboard = navigator.virtualKeyboard;
  const keyboardHeight = virtualKeyboard?.overlaysContent ? virtualKeyboard.boundingRect.height : 0;
  return Math.max(0, viewportHeight - keyboardHeight);
};

const updateViewHeight = (): number => {
  const height = measureAvailableViewHeight();
  document.documentElement.style.setProperty('--view-height', `${height}px`);
  return height;
};

/** iOS scrolls a focused input above its keyboard on its own, so the app stays out of the way. */
export const browserKeepsInputAboveKeyboard = (): boolean => getOS() === 'iOS';

export const useUpdateViewHeight = () => {
  useEffect(() => {
    if (browserKeepsInputAboveKeyboard()) {
      return;
    }
    const viewport = window.visualViewport;
    const virtualKeyboard = navigator.virtualKeyboard;
    const previousOverlaysContent = virtualKeyboard?.overlaysContent;
    if (virtualKeyboard) {
      virtualKeyboard.overlaysContent = true;
    }

    let animationFrame: number | undefined;
    let settleTimer: number | undefined;
    const scheduleUpdate = () => {
      if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(() => {
        animationFrame = undefined;
        updateViewHeight();
      });
    };
    const updateOnInputFocus = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement)) {
        return;
      }
      const heightBeforeKeyboard = updateViewHeight();
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        const keyboardOpened = updateViewHeight() < heightBeforeKeyboard;
        if (keyboardOpened && document.activeElement === target) {
          target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }, 300);
    };

    updateViewHeight();
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('orientationchange', scheduleUpdate);
    document.addEventListener('focusin', updateOnInputFocus);
    document.addEventListener('focusout', updateOnInputFocus);
    viewport?.addEventListener('resize', scheduleUpdate);
    virtualKeyboard?.addEventListener('geometrychange', scheduleUpdate);
    return () => {
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
      document.removeEventListener('focusin', updateOnInputFocus);
      document.removeEventListener('focusout', updateOnInputFocus);
      viewport?.removeEventListener('resize', scheduleUpdate);
      virtualKeyboard?.removeEventListener('geometrychange', scheduleUpdate);
      if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
      window.clearTimeout(settleTimer);
      if (virtualKeyboard && previousOverlaysContent !== undefined) {
        virtualKeyboard.overlaysContent = previousOverlaysContent;
      }
    };
  }, []);
};
