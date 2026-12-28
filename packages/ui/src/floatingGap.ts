import { flip, offset, shift } from '@floating-ui/react';

/** Between a button and the popover or tooltip that belongs to it. */
export const FLOATING_GAP = 6;
/** Between a popover or tooltip and the edge of the window. */
export const FLOATING_EDGE_PADDING = 8;

export const floatingMiddleware = (gap = FLOATING_GAP) => [
  offset(gap),
  flip({ padding: FLOATING_EDGE_PADDING }),
  shift({ padding: FLOATING_EDGE_PADDING }),
];
