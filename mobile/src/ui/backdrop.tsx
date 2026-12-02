import React, { createContext, useRef, useSyncExternalStore } from "react";
import { Image, StyleSheet, View, type Animated } from "react-native";
import { useTheme } from "./theme";
import { BACKDROP_IMAGES } from "./backdropImages";
import { type Box, type RibbonVariant } from "./ribbons";

// What glass outside any screen (the tab bar) needs to know about the page
// background: which ribbons the focused screen shows, where the background is
// in the window, and when to measure itself again.
type BackdropState = {
  variant: RibbonVariant;
  frame: Box | null;
  settled: number;
};
let state: BackdropState = { variant: "calm", frame: null, settled: 0 };
const listeners = new Set<() => void>();

function change(next: Partial<BackdropState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Called by the focused screen: the ribbons that are on show now. */
export function showBackdrop(variant: RibbonVariant) {
  if (state.variant !== variant) change({ variant });
}

/**
 * Asks painted glass pieces to measure their place again. Called when a
 * screen has come to rest after its entrance.
 */
export function settleGlass() {
  change({ settled: state.settled + 1 });
}

/** The ribbons of the focused screen; read by glass outside any screen. */
export function useShownBackdrop(): RibbonVariant {
  const read = () => state.variant;
  return useSyncExternalStore(subscribe, read, read);
}

/** The page background's rectangle in the window, once it has been laid out. */
export function useBackdropFrame(): Box | null {
  const read = () => state.frame;
  return useSyncExternalStore(subscribe, read, read);
}

/** Changes whenever painted glass should measure itself again. */
export function useGlassSettled(): number {
  const read = () => state.settled;
  return useSyncExternalStore(subscribe, read, read);
}

/** How far below its place a screen starts its entrance, in px. */
export const SCREEN_RISE = 12;

/**
 * Given by a screen to the glass inside it:
 * - the screen's own ribbons;
 * - the view that holds the screen's background, and its size, so that a glass
 *   piece can find where it lies on that background;
 * - the entrance animation's downward offset (SCREEN_RISE falling to 0), which
 *   the background seen through glass moves against, so that it stays still
 *   on the screen.
 */
export const SceneContext = createContext<{
  variant: RibbonVariant;
  root: React.RefObject<React.ComponentRef<typeof View> | null>;
  size: { width: number; height: number } | null;
  rise: Animated.AnimatedInterpolation<number> | null;
} | null>(null);

/**
 * Given by a screen to the glass inside its scrolling area: how far the area
 * has been scrolled. The background seen through glass moves down by as much
 * as the glass has moved up.
 */
export const ScrollContext = createContext<Animated.Value | null>(null);

/**
 * Page background: one picture of the canvas colour, the soft green glows and
 * the ribbons on top. "home" is the striped version with hairlines; "calm"
 * (every other screen) has fewer, paler bands. The picture covers the screen
 * the way the design frame does: scaled to fill, centred, cropped.
 *
 * It is an image, rendered ahead of time, and every screen and every glass
 * piece shows the same one, so nothing is drawn again when a screen comes back.
 */
export function Backdrop({ variant = "calm" }: { variant?: RibbonVariant }) {
  const { colors: c, dark } = useTheme();
  const root = useRef<React.ComponentRef<typeof View>>(null);
  // Every backdrop fills the same area, so one shared rectangle is enough.
  const report = () =>
    root.current?.measureInWindow((x, y, width, height) => {
      if (!(width > 0) || !(height > 0)) return;
      const old = state.frame;
      if (
        !old ||
        old.x !== x ||
        old.y !== y ||
        old.width !== width ||
        old.height !== height
      )
        change({ frame: { x, y, width, height } });
    });
  return (
    <View
      ref={root}
      collapsable={false}
      onLayout={report}
      pointerEvents="none"
      accessible={false}
      style={[StyleSheet.absoluteFill, { backgroundColor: c.canvas }]}
    >
      <Image
        source={BACKDROP_IMAGES[dark ? "dark" : "light"][variant].sharp}
        resizeMode="cover"
        fadeDuration={0}
        accessible={false}
        style={styles.picture}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // The size is spelled out: an image otherwise takes the size of its file.
  picture: {
    position: "absolute",
    left: 0,
    top: 0,
    width: "100%",
    height: "100%",
  },
});
