/** Maths for cropping a captured photo to the square the preview shows. */
export type SquareCrop = {
  originX: number;
  originY: number;
  /** Side of the square cut from the photo, in photo pixels. */
  side: number;
  /** Side of the saved image (never larger than `maxSide`). */
  outputSide: number;
};

/** EXIF orientations 5 to 8 turn the stored pixels by a quarter turn. */
function swapsAxes(orientation?: number) {
  return orientation !== undefined && orientation >= 5 && orientation <= 8;
}

/**
 * A square preview that fills its box with the camera image (cover) shows the
 * centred square whose side is the shorter edge of the photo. `width`/`height`
 * are the photo's stored pixel size; pass `orientation` when they have not yet
 * had the EXIF rotation applied.
 */
export function squareCropRect(
  width: number,
  height: number,
  maxSide = 1024,
  orientation?: number,
): SquareCrop | null {
  if (!(width > 0) || !(height > 0)) return null;
  const w = Math.floor(swapsAxes(orientation) ? height : width);
  const h = Math.floor(swapsAxes(orientation) ? width : height);
  const side = Math.min(w, h);
  if (side <= 0) return null;
  const cutX = Math.floor((w - side) / 2);
  const cutY = Math.floor((h - side) / 2);
  const swapped = swapsAxes(orientation);
  return {
    originX: swapped ? cutY : cutX,
    originY: swapped ? cutX : cutY,
    side,
    outputSide: Math.max(1, Math.min(side, Math.floor(maxSide))),
  };
}
