/**
 * Sizes for the glass card that Home and Camera share, and for what sits
 * inside it. All values are dp; the design frame is 390 x 844. No React Native
 * imports, so the maths can be tested on its own.
 */

/** The card is never wider or taller than this. */
export const FRAME_MAX_WIDTH = 342;
export const FRAME_MAX_HEIGHT = 438;
/** The live view, the photo and Home's inner line sit this far inside the card. */
export const FRAME_INSET = 12;
/** Corner radius of whatever sits FRAME_INSET inside the card. */
export const WINDOW_RADIUS = 25;
/**
 * Least height of the title block above the card, the same on Home and Camera.
 * Large system fonts make the block taller; the layout then takes its measured
 * height.
 */
export const TITLE_HEIGHT = 102;
/** Space between the card and the flash and shutter row. */
export const CAMERA_GAP = 14;

/** Side margin of the page. */
const PAGE_MARGIN = 24;
/** The screen header. */
const HEADER = 64;
/** Clear space kept between the page and the tab bar. */
const CLEARANCE = 24;
/** The shutter button, the tallest thing in the camera row. */
const CAMERA_ROW = 88;
/** The gaps above and below the card shrink to this before the card does. */
const GAP_MIN = 16;
const GAP_MAX = 30;
/** Below this the card stops shrinking and the page scrolls instead. */
const CARD_MIN_HEIGHT = 140;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export type ScanCardLayout = {
  width: number;
  height: number;
  /** Space between the title block and the card. */
  gap: number;
  /** Space between the card and Home's buttons. */
  lowerGap: number;
};

/**
 * The size and place of the card that Home and Camera share. On Home the card
 * takes the height that is left once the header, the title block, the tab bar
 * and the taller of the two blocks under the card are placed: Home's buttons
 * (`lower`, as measured) or the camera row. So Home's buttons, the shutter and
 * the tab bar always fit. Spare height goes to the card first, then to the
 * gaps.
 *
 * Opening the camera never moves the card and never makes it smaller. In the
 * usual case, one button under the card, it keeps its size exactly. Where
 * Home's block is taller than the camera row (two buttons and a notice, or the
 * model card), the camera card grows downward into the room that block took,
 * so the live view does not stay small for the sake of buttons that are not
 * on screen.
 */
export function scanCardLayout(args: {
  /** The window. */
  width: number;
  height: number;
  /** Top safe-area inset. */
  top: number;
  /** Height the tab bar takes at the bottom, with the bottom inset. */
  bar: number;
  /** Height of Home's block under the card: buttons, notices, messages. */
  lower: number;
  /** Measured height of the title block; TITLE_HEIGHT when left out. */
  title?: number;
  /** Whether the camera is open. */
  live?: boolean;
}): ScanCardLayout {
  const lower = Math.max(0, args.lower);
  const title = Math.max(TITLE_HEIGHT, args.title ?? TITLE_HEIGHT);
  const room = Math.floor(
    args.height - args.top - HEADER - title - args.bar - CLEARANCE,
  );
  const cameraUnder = CAMERA_GAP + CAMERA_ROW;
  // What must fit under Home's card at the smallest gap.
  const under = Math.max(GAP_MIN + lower, cameraUnder);
  const homeHeight = clamp(
    Math.floor(room - GAP_MIN - under),
    CARD_MIN_HEIGHT,
    FRAME_MAX_HEIGHT,
  );
  const gap = clamp(Math.floor(room - homeHeight - under), GAP_MIN, GAP_MAX);
  const height = args.live
    ? clamp(Math.floor(room - gap - cameraUnder), homeHeight, FRAME_MAX_HEIGHT)
    : homeHeight;
  return {
    width: clamp(args.width - 2 * PAGE_MARGIN, 0, FRAME_MAX_WIDTH),
    height,
    gap,
    lowerGap: clamp(
      Math.floor(room - gap - homeHeight - lower),
      GAP_MIN,
      GAP_MAX,
    ),
  };
}

/** The two tip chips are 36 high, with 12 above and below them. */
const TIP_STRIP = 60;
/** The tips are left out when they would make the live view smaller than this. */
const TIPS_MIN_SIDE = 200;

export type LiveWindow = {
  /** Side of the square live view. */
  side: number;
  /** Where it sits in the card. */
  left: number;
  top: number;
  /** Whether the tip chips fit under it. */
  tips: boolean;
};

/**
 * The square live view inside the card. On the full card it is FRAME_INSET
 * from the top and the sides, with the tips in the strip under it. A shorter
 * card gives it a smaller, centred square, and a very short one drops the tips
 * so that the square keeps a usable size.
 */
export function liveWindow(cardWidth: number, cardHeight: number): LiveWindow {
  const full = cardWidth - 2 * FRAME_INSET;
  const withTips = Math.min(full, cardHeight - FRAME_INSET - TIP_STRIP);
  const tips = withTips >= Math.min(full, TIPS_MIN_SIDE);
  const side = Math.max(
    0,
    Math.floor(tips ? withTips : Math.min(full, cardHeight - 2 * FRAME_INSET)),
  );
  return {
    side,
    left: (cardWidth - side) / 2,
    top: tips ? FRAME_INSET : (cardHeight - side) / 2,
    tips,
  };
}

/** The mode chip (34 high) and the 22 under it, at the bottom of the card. */
const CHIP_ZONE = 56;

/**
 * The square box of Home's banana: 74% of the card's width, a little above the
 * middle. On a short card it shrinks and stays clear of the mode chip.
 */
export function bananaBox(
  cardWidth: number,
  cardHeight: number,
): { size: number; left: number; top: number } {
  const size = Math.max(
    0,
    Math.round(Math.min(cardWidth * 0.74, cardHeight - 100)),
  );
  const top = Math.round(
    Math.min((cardHeight - size) / 2 - 6, cardHeight - CHIP_ZONE - 12 - size),
  );
  return { size, left: (cardWidth - size) / 2, top };
}
