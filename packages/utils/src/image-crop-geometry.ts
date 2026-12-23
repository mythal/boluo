export type ClockwiseQuarterTurns = 0 | 1 | 2 | 3;

/** In pixels of the image after rotation. */
export interface ImageCropArea {
  x: number;
  y: number;
  width: number;
  height: number;
  quarterTurns: ClockwiseQuarterTurns;
}

export const getRotatedDimensions = (
  width: number,
  height: number,
  quarterTurns: ClockwiseQuarterTurns,
): { width: number; height: number } =>
  quarterTurns % 2 === 0 ? { width, height } : { width: height, height: width };
