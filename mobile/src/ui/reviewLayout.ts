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
    180,
    Math.min(
      width - 48,
      342,
      // header 64, steps 48 + 40 (gaps), the status panel, the Cancel footer
      // 72, the tab bar space and 12 spare.
      height -
        topInset -
        64 -
        48 -
        40 -
        20 -
        panelHeight -
        72 -
        bottomSpace -
        12,
    ),
  );
}
