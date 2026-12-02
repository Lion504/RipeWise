// The page background, rendered ahead of time by scripts/render-backdrops.js
// from the drawing in ribbons.ts. "sharp" is what every screen shows; "soft"
// is the same picture blurred, which glass shows behind its fill.
import type { ImageSourcePropType } from "react-native";
import type { BackdropKind, RibbonScheme, RibbonVariant } from "./ribbons";

export const BACKDROP_IMAGES: Record<
  RibbonScheme,
  Record<RibbonVariant, Record<BackdropKind, ImageSourcePropType>>
> = {
  light: {
    home: {
      sharp: require("../../assets/backdrop/light-home-sharp.png"),
      soft: require("../../assets/backdrop/light-home-soft.png"),
    },
    calm: {
      sharp: require("../../assets/backdrop/light-calm-sharp.png"),
      soft: require("../../assets/backdrop/light-calm-soft.png"),
    },
  },
  dark: {
    home: {
      sharp: require("../../assets/backdrop/dark-home-sharp.png"),
      soft: require("../../assets/backdrop/dark-home-soft.png"),
    },
    calm: {
      sharp: require("../../assets/backdrop/dark-calm-sharp.png"),
      soft: require("../../assets/backdrop/dark-calm-soft.png"),
    },
  },
};
