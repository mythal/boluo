import { clamp } from '@boluo/utils/number';
import { type Point } from '../model';
import { type Pixel, type Size } from './layout';

const MOUSE_GAP_PX = { x: 14, y: 18 };
const HAND_GAP_Y_PX = 36;

export const pointerBadgePosition = (
  pointer: Point,
  badge: Size,
  viewport: Size,
  handCoversBelow: boolean,
): Pixel => {
  if (handCoversBelow) {
    const above = pointer.y - HAND_GAP_Y_PX - badge.height;
    return {
      x: clamp(pointer.x - badge.width / 2, 0, viewport.width - badge.width),
      y: above >= 0 ? above : pointer.y + HAND_GAP_Y_PX,
    };
  }
  const right = pointer.x + MOUSE_GAP_PX.x;
  const below = pointer.y + MOUSE_GAP_PX.y;
  return {
    x: right + badge.width <= viewport.width ? right : pointer.x - MOUSE_GAP_PX.x - badge.width,
    y: below + badge.height <= viewport.height ? below : pointer.y - MOUSE_GAP_PX.y - badge.height,
  };
};
