import { nearestSide, type Board } from './projection';
import { MIN_POLAR } from './standing';

export interface ViewAngles {
  readonly azimuth: number;
  readonly polar: number;
}

const SNAP_RANGE = (8 * Math.PI) / 180;

/** Squares up a view that was left slightly off a grid side or slightly short of the top. */
export function snapView(grid: Board['grid'], { azimuth, polar }: ViewAngles): ViewAngles {
  const side = nearestSide(grid, azimuth);
  return {
    azimuth: Math.abs(azimuth - side) <= SNAP_RANGE ? side : azimuth,
    polar: polar - MIN_POLAR <= SNAP_RANGE ? MIN_POLAR : polar,
  };
}
