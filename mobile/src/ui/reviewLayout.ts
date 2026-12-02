/** Extra height of the roomy steps card over the compact one. */
export const STEPS_EXTRA = 40;
/** The empty band between the panel and the Cancel footer that can be used. */
export const BOTTOM_FREE = 40;
/** Smallest photo side. */
const MIN_PHOTO = 180;

type ReviewSpace = {
  width: number;
  height: number;
  topInset: number;
  bottomSpace: number;
  panelHeight: number;
};

/** Space for the photo before the 180 floor and the width caps. */
function rawPhotoSpace({
  height,
  topInset,
  bottomSpace,
  panelHeight,
}: ReviewSpace): number {
  // header 64, steps 48 + 40 (gaps), the status panel, the Cancel footer
  // 72, the tab bar space and 12 spare.
  return (
    height - topInset - 64 - 48 - 40 - 20 - panelHeight - 72 - bottomSpace - 12
  );
}

/**
 * Whether the steps card can be the roomy size. The extra comes from the empty
 * band above Cancel, never from the photo; if the photo is already held at its
 * smallest size there is not enough room and the card stays compact.
 */
export function stepsRoomy(space: ReviewSpace): boolean {
  const shortfall = Math.max(0, MIN_PHOTO - rawPhotoSpace(space));
  return BOTTOM_FREE - shortfall >= STEPS_EXTRA;
}

/** Photo side on the Review screen, sized for the busy (tallest) layout. */
export function reviewPhotoSize({
  width,
  height,
  topInset,
  bottomSpace,
  panelHeight,
}: {
  width: number;
  height: number;
  topInset: number;
  bottomSpace: number;
  panelHeight: number;
}): number {
  return Math.max(
    MIN_PHOTO,
    Math.min(
      width - 48,
      342,
      rawPhotoSpace({ width, height, topInset, bottomSpace, panelHeight }),
    ),
  );
}
