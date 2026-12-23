import { useEffect, useEffectEvent, useId, useSyncExternalStore } from 'react';

export const ESCAPE_LAYER_PRIORITY = {
  SUB_SHEET: 10,
  IMAGE_CROP: 15,
  FOCUSED_IMAGE_CROP: 16,
  MOBILE_DRAWER: 20,
  MODAL: 30,
  LIGHTBOX: 40,
} as const;

export interface EscapeKeyEventLike {
  key: string;
  defaultPrevented: boolean;
  isComposing?: boolean;
  keyCode?: number;
  preventDefault: () => void;
}

interface EscapeLayerEntry {
  id: string;
  order: number;
  priority: number;
  onEscape: () => void;
}

export interface EscapeLayerRegistry {
  register: (id: string, priority: number, onEscape: () => void) => () => void;
  handleKeyDown: (event: EscapeKeyEventLike) => boolean;
  getTopId: () => string | null;
  hasHigherPriority: (priority: number) => boolean;
  subscribe: (listener: () => void) => () => void;
}

export const createEscapeLayerRegistry = (
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null,
): EscapeLayerRegistry => {
  const entries: EscapeLayerEntry[] = [];
  const listeners = new Set<() => void>();
  let nextOrder = 1;
  let lastTopId: string | null = null;
  let listening = false;

  const getTopEntry = (): EscapeLayerEntry | null => {
    let top: EscapeLayerEntry | null = null;
    for (const entry of entries) {
      if (
        top == null ||
        entry.priority > top.priority ||
        (entry.priority === top.priority && entry.order > top.order)
      ) {
        top = entry;
      }
    }
    return top;
  };

  const notifyIfTopChanged = () => {
    const currentTopId = getTopEntry()?.id ?? null;
    if (currentTopId === lastTopId) return;
    lastTopId = currentTopId;
    for (const listener of listeners) {
      listener();
    }
  };

  const handleKeyDown = (event: EscapeKeyEventLike): boolean => {
    if (event.defaultPrevented || event.key !== 'Escape') return false;
    // Ignore Escape while an IME composition session is active (e.g. CJK pinyin).
    if (event.isComposing || event.keyCode === 229) return false;
    const top = getTopEntry();
    if (!top) return false;
    event.preventDefault();
    top.onEscape();
    return true;
  };

  const onWindowKeyDown = (event: KeyboardEvent) => {
    handleKeyDown(event);
  };

  const syncWindowListener = () => {
    if (!target) return;
    if (entries.length > 0 && !listening) {
      listening = true;
      target.addEventListener('keydown', onWindowKeyDown);
    } else if (entries.length === 0 && listening) {
      listening = false;
      target.removeEventListener('keydown', onWindowKeyDown);
    }
  };

  const register = (id: string, priority: number, onEscape: () => void) => {
    entries.push({ id, order: nextOrder++, priority, onEscape });
    syncWindowListener();
    notifyIfTopChanged();

    return () => {
      const idx = entries.findIndex((item) => item.id === id);
      if (idx === -1) return;
      entries.splice(idx, 1);
      syncWindowListener();
      notifyIfTopChanged();
    };
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return {
    register,
    handleKeyDown,
    getTopId: () => getTopEntry()?.id ?? null,
    hasHigherPriority: (priority: number) => {
      const top = getTopEntry();
      return top != null && top.priority > priority;
    },
    subscribe,
  };
};

const defaultRegistry = createEscapeLayerRegistry(typeof window !== 'undefined' ? window : null);

export const useEscapeLayer = (priority: number, onEscape: () => void, enabled = true): void => {
  const id = useId();
  const handleEscape = useEffectEvent(onEscape);

  useEffect(() => {
    if (!enabled) return undefined;
    return defaultRegistry.register(id, priority, () => handleEscape());
  }, [enabled, id, priority]);
};

export const useHasHigherEscapeLayer = (priority: number, enabled = true): boolean =>
  useSyncExternalStore(
    defaultRegistry.subscribe,
    () => enabled && defaultRegistry.hasHigherPriority(priority),
    () => false,
  );
