import { flip, offset, shift } from '@floating-ui/react';

export const FLOATING_GAP = 6;
export const ARROW_FLOATING_GAP = 8;
export const WINDOW_EDGE_PADDING = 8;

export const floatingMiddleware = (gap = FLOATING_GAP) => [
  offset(gap),
  flip({ padding: WINDOW_EDGE_PADDING }),
  shift({ padding: WINDOW_EDGE_PADDING }),
];
