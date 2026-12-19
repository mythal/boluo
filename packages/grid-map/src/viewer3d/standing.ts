import { MathUtils } from 'three';

export type FocusMode = 'all' | 'focused' | 'dimmed';

export interface FrameView {
  readonly dt: number;
  readonly azimuth: number;
  readonly facing: number;
  readonly polar: number;
  readonly zoom: number;
  readonly instant: boolean;
}

// Orthographic zoom is the width of one grid unit in CSS pixels.
export const DETAIL_ZOOM = 12;

const FLATTENED_HEIGHT = 0.12;

export const standingHeight = (upright: number): number =>
  MathUtils.lerp(FLATTENED_HEIGHT, 1, upright);

export function approach(
  current: number,
  target: number,
  { dt, instant }: Pick<FrameView, 'dt' | 'instant'>,
): number {
  if (instant || Math.abs(current - target) <= 0.004) return target;
  return current + (target - current) * Math.min(1, dt * 13);
}
