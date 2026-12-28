import type { Side } from '@floating-ui/react';
import type { FC, Ref } from 'react';

export const POPOVER_ARROW_WIDTH = 10;
const WIDTH = POPOVER_ARROW_WIDTH;
const HEIGHT = 5;
const BORDER = 1;
const DEPTH = HEIGHT + BORDER;
/** The end of the fill is blurred when it falls between two device pixels, as at a scale of 150%. */
const FILL_OVERLAP = 1;
const FILL_END = DEPTH + FILL_OVERLAP;

const TURNED_TOWARDS_TRIGGER: Record<Side, string> = {
  bottom: 'matrix(1 0 0 1 0 0)',
  top: `matrix(1 0 0 -1 0 ${DEPTH})`,
  right: 'matrix(0 1 1 0 0 0)',
  left: `matrix(0 1 -1 0 ${DEPTH} 0)`,
};

interface Props {
  ref: Ref<SVGSVGElement>;
  /** The side of the trigger that the box is on. */
  boxSide: Side;
  x: number | undefined;
  y: number | undefined;
}

export const PopoverArrow: FC<Props> = ({ ref, boxSide, x, y }) => {
  const isVertical = boxSide === 'top' || boxSide === 'bottom';
  const footY = HEIGHT + BORDER / 2;
  // At 45° through the centers of the pixels, or the line is pale on a screen without scaling.
  const leftX = BORDER / 2;
  const rightX = WIDTH - leftX;
  const tipY = footY - (WIDTH / 2 - leftX);
  return (
    <svg
      ref={ref}
      aria-hidden
      className="PopoverArrow pointer-events-none absolute overflow-visible"
      width={isVertical ? WIDTH : DEPTH}
      height={isVertical ? DEPTH : WIDTH}
      style={{ left: x, top: y, [boxSide]: '100%' }}
    >
      <g transform={TURNED_TOWARDS_TRIGGER[boxSide]}>
        <path
          className="fill-surface-unit"
          d={`M${leftX} ${FILL_END} V${footY} L${WIDTH / 2} ${tipY} L${rightX} ${footY} V${FILL_END} Z`}
        />
        <path
          className="stroke-border-strong fill-none"
          strokeWidth={BORDER}
          strokeLinejoin="round"
          // Starts and ends on the straight border, for a proper corner between the two.
          d={`M${-BORDER} ${footY} H${leftX} L${WIDTH / 2} ${tipY} L${rightX} ${footY} H${WIDTH + BORDER}`}
        />
      </g>
    </svg>
  );
};
