// The page background, rendered ahead of time by scripts/render-backdrops.js
// from the drawing in ribbons.ts. "sharp" is what every screen shows; "soft"
// is the same picture blurred, which glass shows behind its fill.
import type { ImageSourcePropType } from "react-native";
import type { BackdropKind, RibbonScheme } from "./ribbons";

export const BACKDROP_IMAGES: Record<
  RibbonScheme,
  Record<BackdropKind, ImageSourcePropType>
> = {
  light: {
    sharp: require("../../assets/backdrop/light-calm-sharp.png"),
    soft: require("../../assets/backdrop/light-calm-soft.png"),
  },
  dark: {
    sharp: require("../../assets/backdrop/dark-calm-sharp.png"),
    soft: require("../../assets/backdrop/dark-calm-soft.png"),
  },
};
