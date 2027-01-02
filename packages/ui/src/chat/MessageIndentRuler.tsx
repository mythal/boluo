import clsx from 'clsx';
import ChevronLeft from '@boluo/icons/ChevronLeft';
import ChevronRight from '@boluo/icons/ChevronRight';
import X from '@boluo/icons/X';
import {
  type CSSProperties,
  type FC,
  memo,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useRef,
} from 'react';
import { useIntl } from 'react-intl';
import Icon from '../Icon';
import { Kbd } from '../Kbd';
import { Tooltip } from '../Tooltip';
import { clampMessageIndent, MAX_MESSAGE_INDENT } from './indentGuides';

const INDENT_LEVELS = Array.from({ length: MAX_MESSAGE_INDENT + 1 }, (_, level) => level);

const RULER_BORDER_PX = 1;
const RULER_PADDING_PX = 2;
const GUIDE_LINE_WIDTH_PX = 1;
const FIRST_STOP_ON_GUIDE_STYLE: CSSProperties = {
  marginLeft: `calc(-0.5 * var(--message-indent-step) - ${RULER_BORDER_PX + RULER_PADDING_PX - GUIDE_LINE_WIDTH_PX / 2}px)`,
};

const TRACK_LINE_STYLE: CSSProperties = {
  left: 'calc(0.5 * var(--message-indent-step))',
  right: 'calc(0.5 * var(--message-indent-step))',
};

const makeFillStyle = (clampedIndent: number): CSSProperties => ({
  left: 'calc(0.5 * var(--message-indent-step))',
  width: `calc(${clampedIndent} * var(--message-indent-step))`,
});

const levelFromClientX = (track: HTMLElement, clientX: number): number => {
  const rect = track.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  const step = rect.width / INDENT_LEVELS.length;
  return clampMessageIndent(Math.floor((clientX - rect.left) / step));
};

export interface MessageIndentDragRulerProps {
  indent: number;
  baseIndent: number;
  pointerDotRef: RefObject<HTMLDivElement | null>;
  className?: string;
}

export const MessageIndentDragRuler: FC<MessageIndentDragRulerProps> = ({
  indent,
  baseIndent,
  pointerDotRef,
  className,
}) => {
  const clampedIndent = clampMessageIndent(indent);
  const clampedBaseIndent = clampMessageIndent(baseIndent);

  return (
    <div
      aria-hidden="true"
      style={FIRST_STOP_ON_GUIDE_STYLE}
      className={clsx(
        'bg-surface-raised/95 border-border-strong/80 pointer-events-none inline-flex h-5 items-center rounded-full border px-0.5 shadow-sm select-none',
        className,
      )}
    >
      <div className="relative flex h-full items-center">
        <div
          style={TRACK_LINE_STYLE}
          className="bg-border-strong/40 pointer-events-none absolute top-1/2 h-[1.5px] -translate-y-1/2 rounded-full"
        />
        <div
          style={makeFillStyle(clampedIndent)}
          className="bg-brand-strong/80 pointer-events-none absolute top-1/2 h-[2px] -translate-y-1/2 rounded-full transition-[width] duration-100"
        />
        {INDENT_LEVELS.map((level) => {
          const isCurrent = level === clampedIndent;
          const isPassed = level < clampedIndent;
          return (
            <div
              key={level}
              className="relative flex h-full w-[var(--message-indent-step)] items-center justify-center"
            >
              <span
                className={clsx(
                  'rounded-full transition-all duration-100',
                  isCurrent
                    ? 'bg-brand-strong h-2 w-2'
                    : isPassed
                      ? 'bg-brand-strong/65 h-2 w-[1.5px]'
                      : 'bg-border-strong/80 h-2 w-[1.5px]',
                )}
              />
            </div>
          );
        })}
        <div
          ref={pointerDotRef}
          style={{
            left: 'calc(0.5 * var(--message-indent-step))',
            transform: `translateX(calc(${clampedBaseIndent} * var(--message-indent-step)))`,
          }}
          className="border-brand-strong/80 bg-brand-strong/10 pointer-events-none absolute top-1/2 -ml-[7px] h-3.5 w-3.5 -translate-y-1/2 rounded-full border-[1.5px]"
        />
      </div>
    </div>
  );
};

interface RulerStepButtonProps {
  direction: 'decrease' | 'increase';
  label: string;
  disabled: boolean;
  onStep: () => void;
  onPreventFocusLoss?: (event: MouseEvent) => void;
}

const RulerStepButton: FC<RulerStepButtonProps> = ({
  direction,
  label,
  disabled,
  onStep,
  onPreventFocusLoss,
}) => {
  const isDecrease = direction === 'decrease';
  return (
    <Tooltip
      content={
        <span>
          {label} <Kbd variant="small">Ctrl</Kbd> +{' '}
          <Kbd variant="small">{isDecrease ? '[' : ']'}</Kbd>
        </span>
      }
      placement="top"
    >
      <button
        type="button"
        disabled={disabled}
        aria-label={label}
        data-ruler-step={direction}
        onMouseDown={onPreventFocusLoss}
        // A disabled button gets no `mousedown`, so a tap would take focus from the text box.
        onTouchEnd={disabled ? (event) => event.preventDefault() : undefined}
        onClick={onStep}
        className={clsx(
          'focus-visible:ring-ring relative flex h-full w-10 touch-manipulation items-center justify-center transition-colors focus-visible:ring-2 focus-visible:outline-none',
          isDecrease ? 'rounded-l-full' : 'rounded-r-full',
          disabled
            ? 'text-text-muted/30 cursor-default'
            : 'text-text-secondary hover:bg-surface-interactive-hover hover:text-text-primary active:bg-surface-interactive-active cursor-pointer',
          "after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] pointer-coarse:after:-inset-y-3",
        )}
      >
        <Icon icon={isDecrease ? ChevronLeft : ChevronRight} className="h-3 w-3" />
      </button>
    </Tooltip>
  );
};

export interface MessageIndentRulerProps {
  indent: number;
  locked: boolean;
  onSelect: (level: number) => void;
  onUnlock: () => void;
  onPreventFocusLoss?: (event: MouseEvent) => void;
  className?: string;
}

// Its parent re-renders on every keystroke in the composer.
export const MessageIndentRuler = memo<MessageIndentRulerProps>(
  ({ indent, locked, onSelect, onUnlock, onPreventFocusLoss, className }) => {
    const intl = useIntl();
    const clampedIndent = clampMessageIndent(indent);
    const scrubRef = useRef<{ pointerId: number; lastLevel: number } | null>(null);
    const stopRefs = useRef<Array<HTMLButtonElement | null>>([]);

    const groupLabel = intl.formatMessage({ defaultMessage: 'Indent' });
    const decreaseLabel = intl.formatMessage({ defaultMessage: 'Decrease indent' });
    const increaseLabel = intl.formatMessage({ defaultMessage: 'Increase indent' });
    const unlockLabel = intl.formatMessage(
      { defaultMessage: 'Indent locked at level {level}. Click to follow latest.' },
      { level: clampedIndent },
    );

    const handleTrackPointerDown = (event: PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.pointerType === 'mouse') {
        event.preventDefault();
      }
      const level = levelFromClientX(event.currentTarget, event.clientX);
      scrubRef.current = { pointerId: event.pointerId, lastLevel: level };
      event.currentTarget.setPointerCapture(event.pointerId);
      onSelect(level);
    };

    const handleTrackPointerMove = (event: PointerEvent<HTMLDivElement>) => {
      const scrub = scrubRef.current;
      if (scrub == null || scrub.pointerId !== event.pointerId) return;
      const level = levelFromClientX(event.currentTarget, event.clientX);
      if (level !== scrub.lastLevel) {
        scrub.lastLevel = level;
        onSelect(level);
      }
    };

    const finishScrub = (event: PointerEvent<HTMLDivElement>) => {
      const scrub = scrubRef.current;
      if (scrub == null || scrub.pointerId !== event.pointerId) return;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      scrubRef.current = null;
    };

    const handleStopKeyDown = (event: KeyboardEvent<HTMLButtonElement>, level: number) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const next = clampMessageIndent(level + (event.key === 'ArrowRight' ? 1 : -1));
        onSelect(next);
        stopRefs.current[next]?.focus();
      } else if (event.key === 'Escape' && locked) {
        event.preventDefault();
        onUnlock();
      }
    };

    return (
      <div
        role="group"
        aria-label={groupLabel}
        data-indent-ruler=""
        data-locked={locked || undefined}
        style={FIRST_STOP_ON_GUIDE_STYLE}
        className={clsx(
          'MessageIndentRuler font-ui inline-flex h-5 items-center rounded-full border px-0.5 shadow-sm transition-[opacity,border-color,background-color,box-shadow] duration-150 select-none',
          locked
            ? 'bg-surface-raised border-border-strong'
            : 'bg-surface-raised/92 border-border-default hover:border-border-strong',
          className,
        )}
      >
        <div
          className="relative flex h-full touch-none items-center"
          onMouseDown={onPreventFocusLoss}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={finishScrub}
          onPointerCancel={finishScrub}
          onTouchEnd={(event) => event.preventDefault()}
        >
          <div
            style={TRACK_LINE_STYLE}
            className="bg-border-strong/40 pointer-events-none absolute top-1/2 h-[1.5px] -translate-y-1/2 rounded-full"
          />
          <div
            style={makeFillStyle(clampedIndent)}
            className={clsx(
              'pointer-events-none absolute top-1/2 h-[2px] -translate-y-1/2 rounded-full transition-[width,background-color] duration-150',
              locked ? 'bg-brand-strong/80' : 'bg-text-muted/55',
            )}
          />
          {INDENT_LEVELS.map((level) => {
            const isCurrent = level === clampedIndent;
            const isPassed = level < clampedIndent;
            const stopLabel = intl.formatMessage(
              { defaultMessage: 'Indent level {level}' },
              { level },
            );
            return (
              <button
                key={level}
                ref={(node) => {
                  stopRefs.current[level] = node;
                }}
                type="button"
                aria-label={stopLabel}
                aria-pressed={isCurrent && locked}
                data-ruler-level={level}
                onClick={(event) => {
                  if (event.detail === 0) {
                    onSelect(level);
                  }
                }}
                onKeyDown={(event) => handleStopKeyDown(event, level)}
                className={clsx(
                  'group/stop focus-visible:ring-ring relative flex h-full w-[var(--message-indent-step)] cursor-pointer items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none',
                  "after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] pointer-coarse:after:-inset-y-3",
                )}
              >
                {isCurrent ? (
                  <span
                    className={clsx(
                      'h-2.5 w-2.5 rounded-full transition-all duration-150',
                      locked
                        ? 'bg-brand-strong ring-brand-strong/20 ring-2'
                        : 'border-brand-strong bg-surface-raised group-hover/stop:bg-brand-strong/20 border-2',
                    )}
                  />
                ) : (
                  <>
                    <span
                      className={clsx(
                        'h-2 w-[1.5px] rounded-full transition-all duration-100 group-hover/stop:opacity-0',
                        isPassed
                          ? locked
                            ? 'bg-brand-strong/65'
                            : 'bg-text-muted/65'
                          : 'bg-border-strong/80',
                      )}
                    />
                    <span className="bg-brand-strong/20 ring-brand-strong/70 pointer-events-none absolute h-2.5 w-2.5 scale-75 rounded-full opacity-0 ring-1 transition-all duration-100 group-hover/stop:scale-100 group-hover/stop:opacity-100" />
                  </>
                )}
              </button>
            );
          })}
        </div>
        <span aria-hidden="true" className="bg-border-default mx-1 h-3 w-px shrink-0" />
        <div className="bg-surface-muted/75 border-border-default/70 inline-flex h-4 shrink-0 items-center rounded-full border">
          <RulerStepButton
            direction="decrease"
            label={decreaseLabel}
            disabled={clampedIndent <= 0}
            onStep={() => onSelect(clampedIndent - 1)}
            onPreventFocusLoss={onPreventFocusLoss}
          />
          <span aria-hidden="true" className="bg-border-default/80 h-2.5 w-px shrink-0" />
          <RulerStepButton
            direction="increase"
            label={increaseLabel}
            disabled={clampedIndent >= MAX_MESSAGE_INDENT}
            onStep={() => onSelect(clampedIndent + 1)}
            onPreventFocusLoss={onPreventFocusLoss}
          />
        </div>
        {locked && (
          <>
            <span aria-hidden="true" className="bg-border-default mx-1 h-3 w-px shrink-0" />
            <Tooltip content={unlockLabel} placement="top">
              <button
                type="button"
                aria-label={unlockLabel}
                onMouseDown={onPreventFocusLoss}
                onClick={onUnlock}
                className={clsx(
                  'text-text-muted hover:text-text-primary hover:bg-surface-interactive-hover focus-visible:ring-ring relative flex h-4 w-7 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none',
                  "after:absolute after:-inset-y-1.5 after:-right-2 after:left-0 after:content-[''] pointer-coarse:after:-inset-y-3 pointer-coarse:after:-right-3",
                )}
              >
                <Icon icon={X} className="h-3 w-3" />
              </button>
            </Tooltip>
          </>
        )}
      </div>
    );
  },
);
MessageIndentRuler.displayName = 'MessageIndentRuler';
