import React, {
  createContext,
  useId,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { Platform, StyleSheet, View, type Animated } from "react-native";
import Svg, {
  Defs,
  Ellipse,
  FeGaussianBlur,
  Filter,
  G,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";
import { useTheme } from "./theme";
import {
  CALM_BLUR,
  GLOW_BOX,
  RIBBON_BOX,
  ribbonStrokes,
  type Box,
  type RibbonVariant,
} from "./ribbons";

// What painted glass pieces need to know about the page background: which
// ribbons the focused screen shows (the tab bar is shared by all tabs), where
// the background is in the window, and when to measure themselves again.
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
 * Asks painted glass pieces to measure their position again. Called when
 * something has moved them without a new layout: the end of a scroll or of a
 * screen's entrance.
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
 * Given by a screen to the glass inside it: the screen's own ribbons, and the
 * entrance animation's downward offset (SCREEN_RISE falling to 0), which a
 * painted copy moves against so that it stays still on the screen.
 */
export const SceneContext = createContext<{
  variant: RibbonVariant;
  rise: Animated.AnimatedInterpolation<number> | null;
} | null>(null);

/**
 * Page background: the canvas colour, two or three very soft green glows and
 * the ribbons on top. "home" draws the striped ribbons with hairlines; "calm"
 * (every other screen) draws fewer, paler bands, slightly blurred.
 *
 * The glow SVG uses a 100 x 100 box stretched to the screen, so glow positions
 * and sizes are percentages of the screen, as in the design. The ribbon SVG
 * uses the 390 x 844 design frame, scaled to cover the screen.
 */
export function Backdrop({ variant = "calm" }: { variant?: RibbonVariant }) {
  const { colors: c } = useTheme();
  const strokes = useMemo(
    () => ribbonStrokes(variant, c.ribbons),
    [variant, c.ribbons],
  );
  // Not on Android: there the blur is counted in raw pixels (under 1 dp, hardly
  // visible), and a whole-screen filter is drawn again every time a screen
  // comes back, which made each tab switch stall for about a quarter second.
  const blurred = variant === "calm" && Platform.OS !== "android";
  // Ids are document-wide on web, and every screen has a backdrop.
  const id = `bd${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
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
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${GLOW_BOX} ${GLOW_BOX}`}
        preserveAspectRatio="none"
        accessible={false}
      >
        <Defs>
          {c.glows.map((glow, i) => (
            <RadialGradient
              key={i}
              id={`${id}glow${i}`}
              cx="0.5"
              cy="0.5"
              r="0.5"
            >
              <Stop
                offset="0"
                stopColor={glow.color}
                stopOpacity={glow.alpha}
              />
              <Stop offset="0.72" stopColor={glow.color} stopOpacity={0} />
              <Stop offset="1" stopColor={glow.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {c.glows.map((glow, i) => (
          <Ellipse
            key={i}
            cx={glow.cx}
            cy={glow.cy}
            rx={glow.rx}
            ry={glow.ry}
            fill={`url(#${id}glow${i})`}
          />
        ))}
      </Svg>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox={`0 0 ${RIBBON_BOX.width} ${RIBBON_BOX.height}`}
        preserveAspectRatio="xMidYMid slice"
        accessible={false}
      >
        {blurred && (
          <Defs>
            {/* The region is the whole drawing plus a margin, so the blur is
                not cut off at the screen edges. */}
            <Filter
              id={`${id}blur`}
              filterUnits="userSpaceOnUse"
              x="-10%"
              y="-10%"
              width="120%"
              height="120%"
            >
              <FeGaussianBlur stdDeviation={CALM_BLUR} />
            </Filter>
          </Defs>
        )}
        <G filter={blurred ? `url(#${id}blur)` : undefined}>
          {strokes.map((stroke, i) => (
            <Path
              key={i}
              d={stroke.d}
              fill="none"
              stroke={stroke.color}
              strokeWidth={stroke.width}
              strokeLinecap="round"
              opacity={stroke.opacity}
              transform={stroke.dy ? `translate(0 ${stroke.dy})` : undefined}
            />
          ))}
        </G>
      </Svg>
    </View>
  );
}
