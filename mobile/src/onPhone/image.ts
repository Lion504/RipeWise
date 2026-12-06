// Prepares a photo for the model: the centred square the preview shows, shrunk
// to at most 256 px and saved as JPEG quality 95. The published release's own
// preparation keeps the aspect ratio and enlarges small photos to a shorter side
// of 256 px; on the three test photos (172 to 224 px) enlarging gave the same
// answers and was slower, and camera photos are far larger than 256 px, so the
// square crop is kept and small photos are not enlarged.
import { squareCropRect } from "../ui/squareCrop";
import type { Photo } from "../types";

export const MODEL_IMAGE_SIDE = 256;

export async function prepareForModel(photo: Photo): Promise<string> {
  const crop = squareCropRect(photo.width, photo.height, MODEL_IMAGE_SIDE);
  if (!crop) throw new Error("The photo has no usable size.");
  const { ImageManipulator, SaveFormat } =
    require("expo-image-manipulator") as typeof import("expo-image-manipulator");
  const context = ImageManipulator.manipulate(photo.uri)
    .crop({
      originX: crop.originX,
      originY: crop.originY,
      width: crop.side,
      height: crop.side,
    })
    .resize({ width: crop.outputSide, height: crop.outputSide });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.95,
  });
  return saved.uri;
}

/** Removes a temporary image made by `prepareForModel`; never throws. */
export function deleteTemp(uri: string): void {
  try {
    const fs = require("expo-file-system") as typeof import("expo-file-system");
    new fs.File(uri).delete();
  } catch {
    // The cache folder is cleaned by the system anyway.
  }
}
