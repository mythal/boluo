'use client';
import clsx from 'clsx';
import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
} from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export type TabsVariant = 'underline' | 'segmented';
export type TabsActivationMode = 'automatic' | 'manual';
export type TabsChangeSource = 'user' | 'beforematch';

interface TabsContextValue {
  baseId: string;
  value: string;
  onChange: (value: string, source: TabsChangeSource) => void;
  activationMode: TabsActivationMode;
}

const TabsContext = createContext<TabsContextValue | null>(null);

const makeTabId = (baseId: string, id: string) => `${baseId}-tab-${id}`;

export interface TabsProps<T extends string = string> {
  value: T;
  onChange: (value: T, source?: TabsChangeSource) => void;
  activationMode?: TabsActivationMode;
  children: ReactNode;
}

export const Tabs = <T extends string = string>({
  value,
  onChange,
  activationMode = 'automatic',
  children,
}: TabsProps<T>) => {
  const baseId = useId();
  const handleChange = useCallback(
    (next: string, source: TabsChangeSource) => onChange(next as T, source),
    [onChange],
  );
  const contextValue = useMemo<TabsContextValue>(
    () => ({
      baseId,
      value,
      onChange: handleChange,
      activationMode,
    }),
    [activationMode, baseId, handleChange, value],
  );
  return <TabsContext value={contextValue}>{children}</TabsContext>;
};

interface TabListBaseProps<T extends string = string> {
  items: readonly TabItem<T>[];
  value?: T;
  onChange?: (value: T) => void;
  activationMode?: TabsActivationMode;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  className?: string;
}

export type TabListProps<T extends string = string> = TabListBaseProps<T> &
  ({ variant?: 'underline'; inset?: 'none' | 'pane' } | { variant: 'segmented'; inset?: never });

const SCROLL_PADDING_PX = 24;

const scrollTabIntoContainer = (list: HTMLDivElement, tab: HTMLButtonElement) => {
  if (list.scrollWidth <= list.clientWidth) return;
  const listRect = list.getBoundingClientRect();
  const tabRect = tab.getBoundingClientRect();

  let delta = 0;
  if (tabRect.left - SCROLL_PADDING_PX < listRect.left) {
    delta = tabRect.left - SCROLL_PADDING_PX - listRect.left;
  } else if (tabRect.right + SCROLL_PADDING_PX > listRect.right) {
    delta = tabRect.right + SCROLL_PADDING_PX - listRect.right;
  }
  if (delta === 0) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  list.scrollBy({
    left: delta,
    behavior: reduceMotion ? 'instant' : 'smooth',
  });
};

export const TabList = <T extends string = string>({
  items,
  value: propValue,
  onChange: propOnChange,
  activationMode: propActivationMode,
  variant = 'underline',
  inset = 'none',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  className,
}: TabListProps<T>) => {
  const ctx = use(TabsContext);
  const fallbackBaseId = useId();
  const baseId = ctx?.baseId ?? fallbackBaseId;
  const activeValue = propValue ?? ctx?.value ?? '';
  const activationMode = propActivationMode ?? ctx?.activationMode ?? 'automatic';

  const selectTab = useCallback(
    (id: T) => {
      if (propOnChange) {
        propOnChange(id);
      } else {
        ctx?.onChange(id, 'user');
      }
    },
    [ctx, propOnChange],
  );

  const listRef = useRef<HTMLDivElement | null>(null);
  const tabNodesRef = useRef(new Map<string, HTMLButtonElement>());

  const registerTabNode = useCallback((id: string, node: HTMLButtonElement | null) => {
    if (node) {
      tabNodesRef.current.set(id, node);
    } else {
      tabNodesRef.current.delete(id);
    }
  }, []);

  useEffect(() => {
    const list = listRef.current;
    const activeNode = tabNodesRef.current.get(activeValue);
    if (list && activeNode) {
      scrollTabIntoContainer(list, activeNode);
    }
  }, [activeValue]);

  const enabledItems = useMemo(() => items.filter((item) => !item.disabled), [items]);
  const hasEnabledActive = enabledItems.some((item) => item.id === activeValue);
  const focusableFallbackId = enabledItems[0]?.id;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (enabledItems.length === 0) return;

    const currentElement = document.activeElement;
    const currentIndex = enabledItems.findIndex(
      (item) => tabNodesRef.current.get(item.id) === currentElement,
    );
    const activeIndex = enabledItems.findIndex((item) => item.id === activeValue);
    const startIndex = currentIndex >= 0 ? currentIndex : Math.max(activeIndex, 0);

    const isRtl = getComputedStyle(event.currentTarget).direction === 'rtl';

    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = isRtl
        ? (startIndex - 1 + enabledItems.length) % enabledItems.length
        : (startIndex + 1) % enabledItems.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = isRtl
        ? (startIndex + 1) % enabledItems.length
        : (startIndex - 1 + enabledItems.length) % enabledItems.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = enabledItems.length - 1;
    }

    if (nextIndex === null) return;
    const targetItem = enabledItems[nextIndex];
    if (!targetItem) return;

    event.preventDefault();
    const targetNode = tabNodesRef.current.get(targetItem.id);
    if (targetNode) {
      targetNode.focus();
      if (listRef.current) {
        scrollTabIntoContainer(listRef.current, targetNode);
      }
    }
    if (activationMode === 'automatic') {
      selectTab(targetItem.id);
    }
  };

  const isUnderline = variant === 'underline';

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-variant={variant}
      onKeyDown={handleKeyDown}
      className={clsx(
        'TabList scrollbar-hidden relative snap-x snap-proximity flex-nowrap items-center overflow-x-auto [--tab-px:0.625rem]',
        isUnderline
          ? clsx(
              'border-border-subtle flex gap-1 border-b',
              inset === 'pane' && 'bg-pane-bg px-[calc(var(--spacing-pane)-var(--tab-px))]',
            )
          : 'bg-surface-muted border-border-default inline-flex max-w-full gap-0.5 rounded-md border p-0.5',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.id === activeValue;
        const tabIndex = item.disabled
          ? -1
          : active || (!hasEnabledActive && item.id === focusableFallbackId)
            ? 0
            : -1;
        return (
          <button
            key={item.id}
            ref={(node) => registerTabNode(item.id, node)}
            id={makeTabId(baseId, item.id)}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={tabIndex}
            disabled={item.disabled}
            onClick={() => selectTab(item.id)}
            className={clsx(
              'focus-visible:outline-border-focus inline-flex shrink-0 cursor-pointer snap-start items-center gap-1.5 px-(--tab-px) font-medium whitespace-nowrap transition-colors select-none focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45',
              isUnderline
                ? clsx(
                    'relative rounded-t-sm py-2 text-sm',
                    active
                      ? 'text-text-primary after:border-brand-strong after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 forced-colors:after:border-[CanvasText]'
                      : 'text-text-muted hover:text-text-primary hover:bg-surface-interactive-hover',
                  )
                : clsx(
                    'rounded-[5px] border py-1 text-xs',
                    active
                      ? 'bg-pane-bg border-border-default text-text-primary shadow-2xs'
                      : 'text-text-muted hover:text-text-primary border-transparent',
                  ),
            )}
          >
            {item.icon != null && (
              <span
                className={clsx(
                  'inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center [&>svg]:h-3.5 [&>svg]:w-3.5',
                  active
                    ? isUnderline
                      ? 'text-brand-strong'
                      : 'text-text-primary'
                    : 'text-text-muted',
                )}
              >
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};

export interface TabPanelProps<T extends string = string> {
  value: T;
  unmountWhenInactive?: boolean;
  children: ReactNode;
}

export const TabPanel = <T extends string = string>({
  value,
  unmountWhenInactive = false,
  children,
}: TabPanelProps<T>) => {
  const ctx = use(TabsContext);
  if (!ctx) {
    throw new Error('TabPanel must be used within a <Tabs> component.');
  }
  const { baseId, value: activeValue, onChange } = ctx;
  const active = activeValue === value;
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = panelRef.current;
    if (!el || unmountWhenInactive) return;
    if (active) {
      el.removeAttribute('hidden');
    } else {
      el.setAttribute('hidden', 'until-found');
    }
  }, [active, unmountWhenInactive]);

  useEffect(() => {
    const el = panelRef.current;
    if (!el || active || unmountWhenInactive) return;
    const handleBeforeMatch = () => {
      onChange(value, 'beforematch');
    };
    el.addEventListener('beforematch', handleBeforeMatch);
    return () => el.removeEventListener('beforematch', handleBeforeMatch);
  }, [active, onChange, unmountWhenInactive, value]);

  if (unmountWhenInactive && !active) {
    return null;
  }

  return (
    <div ref={panelRef} role="tabpanel" aria-labelledby={makeTabId(baseId, value)} hidden={!active}>
      {children}
    </div>
  );
};
