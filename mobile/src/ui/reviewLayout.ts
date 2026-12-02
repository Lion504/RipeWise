/** Card heights: compact 96, middle 116 (rows 30), roomy 136 (rows 36). */
export type StepsSize = "compact" | "middle" | "roomy";
const STEPS_EXTRA: Record<StepsSize, number> = {
  compact: 0,
  middle: 20,
  roomy: 40,
};
/** The card must end at least this far above the Cancel button. */
export const MIN_CARD_GAP = 16;
/** Content padding (12) plus the footer's top padding (12) above Cancel. */
const FIXED_BAND = 24;
/** The spare 12 left under the photo by the sizing sum. */
const SPARE = 12;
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
 * The steps card size and the room left above the Cancel button. The room is
 * the fixed band plus whatever the photo leaves free (the photo is held between
 * 180 and 342, so a tall screen has more, a short one less). A bigger card
 * takes its extra from that room and must still leave MIN_CARD_GAP; never from
 * the photo and never by overlapping the footer. When even the compact card
 * does not fit, the screen scrolls and ends with the fixed band.
 */
export function stepsLayout(space: ReviewSpace): {
  size: StepsSize;
  cardHeight: number;
  gapToFooter: number;
} {
  const free =
    FIXED_BAND + SPARE + rawPhotoSpace(space) - reviewPhotoSize(space);
  const size: StepsSize =
    free - STEPS_EXTRA.roomy >= MIN_CARD_GAP
      ? "roomy"
      : free - STEPS_EXTRA.middle >= MIN_CARD_GAP
        ? "middle"
        : "compact";
  return {
    size,
    cardHeight: 96 + STEPS_EXTRA[size],
    gapToFooter: Math.max(FIXED_BAND, free - STEPS_EXTRA[size]),
  };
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
