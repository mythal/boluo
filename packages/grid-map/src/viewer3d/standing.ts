import { MathUtils } from 'three';
import type { cameraMotionClock } from './cameraMotion';
import type { TurnPose } from './hopTurn';

export type FocusMode = 'all' | 'focused' | 'dimmed';

export interface FrameView {
  readonly dt: number;
  readonly motion: Omit<ReturnType<typeof cameraMotionClock>, 'update'>;
  readonly azimuth: number;
  readonly facing: TurnPose;
  readonly side: TurnPose;
  readonly polar: number;
  readonly zoom: number;
  readonly instant: boolean;
}

// Orthographic zoom is the width of one grid unit in CSS pixels.
export const DETAIL_ZOOM = 12;

export const MIN_POLAR = 0.12;
// Grounded pieces stand upright from here down to the horizon, still showing half their height.
export const UPRIGHT_POLAR = 0.52;

/** 0 while pieces stand upright, 1 when seen from straight above. */
export const overheadness = (polar: number): number =>
  1 - MathUtils.smoothstep(polar, MIN_POLAR, UPRIGHT_POLAR);

const FLATTENED_HEIGHT = 0.12;
export const UPRIGHT_HEIGHT = 1;

export const standingHeight = (upright: number): number =>
  MathUtils.lerp(FLATTENED_HEIGHT, UPRIGHT_HEIGHT, upright);

export function approach(
  current: number,
  target: number,
  { dt, instant }: Pick<FrameView, 'dt' | 'instant'>,
): number {
  if (instant || Math.abs(current - target) <= 0.004) return target;
  return current + (target - current) * Math.min(1, dt * 13);
}
