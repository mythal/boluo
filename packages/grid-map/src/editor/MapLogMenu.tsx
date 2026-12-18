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
import Bell from '@boluo/icons/Bell';
import BellOff from '@boluo/icons/BellOff';
import History from '@boluo/icons/History';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import clsx from 'clsx';
import { memo, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import { formatCoordinate } from '../coordinates';
import { type GridKind } from '../geometry';
import { type MapLogEntry } from '../log';
import { logMessages } from './messages';
import { Tooltip } from './Tooltip';

const MUTED_STORAGE_KEY = 'boluo:grid-map-muted-log-actors';

const readMutedActors = (): readonly string[] => {
  try {
    const raw = window.localStorage.getItem(MUTED_STORAGE_KEY);
    if (raw == null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
};

const writeMutedActors = (ids: readonly string[]) => {
  try {
    window.localStorage.setItem(MUTED_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
};

const logSignature = (entry: MapLogEntry): string =>
  entry.action.kind === 'gm-mode'
    ? `${entry.id}:${entry.at}`
    : `${entry.id}:${entry.at}:${entry.action.count}`;

const formatRange = (
  grid: GridKind,
  bounds: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number },
): string => {
  const start = formatCoordinate(grid, { x: bounds.x0, y: bounds.y0 });
  const end = formatCoordinate(grid, { x: bounds.x1, y: bounds.y1 });
  return start === end ? start : `${start}–${end}`;
};

interface MapLogMenuProps {
  readonly grid: GridKind;
  readonly log: readonly MapLogEntry[];
  readonly currentActorId?: string;
  readonly onClose: () => void;
}

export const MapLogMenu = memo<MapLogMenuProps>(({ grid, log, currentActorId, onClose }) => {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [showOwn, setShowOwn] = useState(false);
  const [todayKey, setTodayKey] = useState(() => new Date().toDateString());
  const [mutedIds, setMutedIds] = useState<readonly string[]>(() => readMutedActors());
  const [seenSignatures, setSeenSignatures] = useState<ReadonlySet<string>>(
    () => new Set(log.map(logSignature)),
  );

  const mutedSet = useMemo(() => new Set(mutedIds), [mutedIds]);

  const hasUnread = useMemo(
    () =>
      !open &&
      log.some(
        (entry) =>
          entry.actorId !== currentActorId &&
          !mutedSet.has(entry.actorId) &&
          !seenSignatures.has(logSignature(entry)),
      ),
    [open, log, currentActorId, mutedSet, seenSignatures],
  );

  const actors = useMemo(() => {
    const byId = new Map<string, string>();
    for (const entry of log) {
      if (entry.actorId === currentActorId) continue;
      byId.set(entry.actorId, entry.actorName);
    }
    return [...byId.entries()].map(([id, name]) => ({ id, name }));
  }, [log, currentActorId]);

  const toggleMuted = (actorId: string) => {
    setMutedIds((current) => {
      const next = current.includes(actorId)
        ? current.filter((id) => id !== actorId)
        : [...current, actorId];
      writeMutedActors(next);
      return next;
    });
  };

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) setTodayKey(new Date().toDateString());
    setSeenSignatures(new Set(log.map(logSignature)));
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
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);

  const title = intl.formatMessage(logMessages.title);
  const hasOwnEntries = useMemo(
    () => currentActorId != null && log.some((entry) => entry.actorId === currentActorId),
    [log, currentActorId],
  );
  const visibleLog = useMemo(
    () =>
      showOwn || currentActorId == null
        ? log
        : log.filter((entry) => entry.actorId !== currentActorId),
    [log, showOwn, currentActorId],
  );
  const reversed = useMemo(() => [...visibleLog].reverse(), [visibleLog]);

  return (
    <>
      <Tooltip label={title} placement="top-end" disabled={open}>
        <PaneHeaderButton
          ref={setReference}
          active={open}
          aria-label={title}
          className="relative"
          {...getReferenceProps()}
        >
          <Icon icon={History} />
          {hasUnread && (
            <span
              aria-hidden
              className="bg-action-primary-bg absolute top-1 right-1 h-2 w-2 rounded-full"
            />
          )}
        </PaneHeaderButton>
      </Tooltip>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} returnFocus={false}>
            <FloatingBox
              ref={setFloating}
              style={floatingStyles}
              aria-label={title}
              className="flex max-h-[60vh] w-72 max-w-[calc(100vw-16px)] flex-col gap-1.5 p-2.5 text-xs"
              {...getFloatingProps()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-text-secondary font-semibold">{title}</h3>
                  {visibleLog.length > 0 && (
                    <span className="text-text-muted tabular-nums">{visibleLog.length}</span>
                  )}
                </div>
                {hasOwnEntries && (
                  <button
                    type="button"
                    aria-pressed={showOwn}
                    onClick={() => setShowOwn((current) => !current)}
                    className={clsx(
                      'cursor-pointer rounded-sm border px-1.5 py-0 text-[11px] leading-5 transition-colors',
                      showOwn
                        ? 'border-border-strong bg-surface-selectable-selected text-text-primary'
                        : 'border-border-default text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
                    )}
                  >
                    {intl.formatMessage(logMessages.showOwn)}
                  </button>
                )}
              </div>

              {actors.length > 0 && (
                <div className="border-border-default/70 flex flex-wrap items-center gap-1 border-b pb-1.5">
                  <span className="text-text-muted text-[11px]">
                    {intl.formatMessage(logMessages.muteSection)}
                  </span>
                  {actors.map(({ id, name }) => {
                    const muted = mutedSet.has(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={muted}
                        onClick={() => toggleMuted(id)}
                        className={clsx(
                          'inline-flex max-w-full cursor-pointer items-center gap-1 rounded-sm border px-1.5 py-0 text-[11px] leading-5 transition-colors',
                          muted
                            ? 'border-border-strong bg-surface-selectable-selected text-text-primary'
                            : 'border-border-default text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary',
                        )}
                      >
                        <Icon icon={muted ? BellOff : Bell} className="h-3 w-3 shrink-0" />
                        <span className="truncate">{name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {reversed.length === 0 ? (
                <p className="text-text-muted py-2 text-center">
                  {intl.formatMessage(logMessages.empty)}
                </p>
              ) : (
                <ul className="divide-border-default/40 flex min-h-0 flex-1 flex-col divide-y overflow-y-auto">
                  {reversed.map((entry) => {
                    const muted = mutedSet.has(entry.actorId);
                    const isToday = new Date(entry.at).toDateString() === todayKey;
                    const time = intl.formatTime(entry.at, {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    const date = intl.formatDate(entry.at, {
                      month: 'numeric',
                      day: 'numeric',
                    });
                    const fullTime = `${date} ${time}`;
                    const actionText =
                      entry.action.kind === 'gm-mode'
                        ? intl.formatMessage(logMessages.enabledGmMode)
                        : entry.action.count === 1
                          ? intl.formatMessage(
                              { defaultMessage: 'unmasked {range}' },
                              { range: formatRange(grid, entry.action.bounds) },
                            )
                          : intl.formatMessage(
                              { defaultMessage: 'unmasked {range} ({count})' },
                              {
                                range: formatRange(grid, entry.action.bounds),
                                count: entry.action.count,
                              },
                            );
                    return (
                      <li
                        key={entry.id}
                        className={clsx(
                          'flex items-baseline justify-between gap-2 py-1 leading-snug',
                          muted && 'opacity-50',
                        )}
                      >
                        <span className="min-w-0 break-words">
                          <span className="text-text-primary font-medium">{entry.actorName}</span>{' '}
                          <span className="text-text-secondary">{actionText}</span>
                        </span>
                        <span
                          title={fullTime}
                          className="text-text-muted shrink-0 text-[11px] tabular-nums"
                        >
                          {isToday ? time : fullTime}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </FloatingBox>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
});
MapLogMenu.displayName = 'MapLogMenu';
