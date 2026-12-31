import clsx from 'clsx';
import { type ComponentPropsWithoutRef, type FC, type Ref, useRef } from 'react';

const DRAG_DISTANCE = 4;

interface Props extends Omit<ComponentPropsWithoutRef<'span'>, 'onClick' | 'role' | 'tabIndex'> {
  onActivate: () => void;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * Marks some words in a text as something to open. It is not a `<button>`, because the text in
 * one neither wraps with the lines around it nor can be selected and copied in every browser.
 */
export const TextMarker: FC<Props> = ({ onActivate, className, children, ref, ...props }) => {
  const pressedAt = useRef({ x: 0, y: 0 });
  return (
    <span
      {...props}
      ref={ref}
      role="button"
      tabIndex={0}
      onPointerDown={(event) => {
        props.onPointerDown?.(event);
        pressedAt.current = { x: event.clientX, y: event.clientY };
      }}
      onClick={(event) => {
        const { x, y } = pressedAt.current;
        const isSelectingText =
          event.detail > 0 && Math.hypot(event.clientX - x, event.clientY - y) > DRAG_DISTANCE;
        if (!isSelectingText) onActivate();
      }}
      onKeyDown={(event) => {
        props.onKeyDown?.(event);
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onActivate();
        }
      }}
      className={clsx(
        'TextMarker cursor-pointer rounded-xs box-decoration-clone',
        'decoration-text-secondary underline decoration-dotted decoration-[1.5px] underline-offset-4',
        'hover:bg-surface-interactive-hover aria-expanded:bg-surface-interactive-hover hover:decoration-text-primary',
        'focus-visible:outline-border-focus focus-visible:outline-2',
        className,
      )}
    >
      {children}
    </span>
  );
};
