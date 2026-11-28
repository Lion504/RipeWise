import React, { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Pattern,
  Rect,
  Stop,
} from "react-native-svg";
import type { Produce, Ripeness } from "../types";
import { GlassButton, GlassPanel } from "./glass";
import { Icon } from "./icons";
import { StageScale } from "./stageScale";
import { MAX_LINE_CHARS, typingPlan, visibleLines } from "./typing";
import { useReducedMotion, useTheme } from "./theme";

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const PHOTO_RADIUS = 36;

/** A value that loops 0 → 1 forever. Off when `enabled` is false. */
export function useLoop(duration: number, enabled: boolean, native = true) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!enabled) {
      value.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: native,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [duration, enabled, native, value]);
  return value;
}

/** Fades and rises a block in; blocks arrive one after another by `index`. */
export function Arrive({
  index = 0,
  style,
  children,
}: {
  index?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 340,
      delay: index * 90,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [index, progress, reduced]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [14, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Scales a word in once, with a small overshoot. */
export function PopIn({
  delay = 0,
  style,
  children,
}: {
  delay?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.spring(progress, {
      toValue: 1,
      delay,
      useNativeDriver: true,
      bounciness: 10,
      speed: 14,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, progress, reduced]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.8, 1],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Covers the photo while the request runs: a light travelling round the edge,
 * a dot grid visible only inside a moving band, a frame that closes in on the
 * item (everything outside it is dimmed), and three sample points. Static frame
 * when reduced motion is on.
 */
export function AnalysingOverlay() {
  const { colors: c, dark, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const closing = useLoop(2600, !reduced, false);
  const edge = useLoop(2800, !reduced, false);
  const sweep = useLoop(1700, !reduced);
  const points = useLoop(3600, !reduced);
  const ripple = useLoop(1400, !reduced);
  const id = useRef(`grid${Math.random().toString(36).slice(2, 8)}`).current;
  const { w, h } = box;
  const r = PHOTO_RADIUS;
  const perimeter = 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r;
  const dash = perimeter * 0.3;
  const dashOffset = edge.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -perimeter],
  });
  // Frame: inset 6% (wide) closing to a tall box on the item.
  const frameLeft = closing.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [w * 0.06, w * 0.27, w * 0.27],
  });
  const frameRight = closing.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [w * 0.94, w * 0.72, w * 0.72],
  });
  const frameTop = closing.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [h * 0.06, h * 0.02, h * 0.02],
  });
  const frameBottom = closing.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [h * 0.94, h * 0.98, h * 0.98],
  });
  const frameWidth = Animated.subtract(frameRight, frameLeft);
  const frameHeight = Animated.subtract(frameBottom, frameTop);
  const dim = dark ? "rgba(0,0,0,0.42)" : "rgba(8,20,12,0.32)";
  const bandHeight = h * 0.55;
  const bandY = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [-bandHeight, h],
  });
  const bandCounter = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [bandHeight, -h],
  });
  const pointA = points.interpolate({
    inputRange: [0, 0.12, 0.7, 0.9, 1],
    outputRange: [0, 1, 1, 0, 0],
  });
  const pointB = points.interpolate({
    inputRange: [0, 0.25, 0.8, 1],
    outputRange: [0, 1, 1, 0],
  });
  const pointC = points.interpolate({
    inputRange: [0, 0.38, 0.85, 1],
    outputRange: [0, 1, 1, 0],
  });
  const rippleScale = ripple.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.2],
  });
  const rippleOpacity = ripple.interpolate({
    inputRange: [0, 1],
    outputRange: [0.6, 0],
  });
  const marks: {
    left: number;
    top: number;
    label: string;
    opacity: Animated.AnimatedInterpolation<number>;
    flip?: boolean;
  }[] = [
    { left: 0.4, top: 0.36, label: "Colour", opacity: pointA },
    { left: 0.58, top: 0.62, label: "Surface", opacity: pointB },
    { left: 0.46, top: 0.2, label: "Shape", opacity: pointC },
  ];
  const staticFrame = reduced;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(event) =>
        setBox({
          w: event.nativeEvent.layout.width,
          h: event.nativeEvent.layout.height,
        })
      }
    >
      {w > 0 && h > 0 && (
        <>
          {staticFrame ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: dim }]} />
          ) : (
            <>
              <Animated.View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  height: frameTop,
                  backgroundColor: dim,
                }}
              />
              <Animated.View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: frameBottom,
                  bottom: 0,
                  backgroundColor: dim,
                }}
              />
              <Animated.View
                style={{
                  position: "absolute",
                  left: 0,
                  width: frameLeft,
                  top: frameTop,
                  height: frameHeight,
                  backgroundColor: dim,
                }}
              />
              <Animated.View
                style={{
                  position: "absolute",
                  left: frameRight,
                  right: 0,
                  top: frameTop,
                  height: frameHeight,
                  backgroundColor: dim,
                }}
              />
              <Animated.View
                style={{
                  position: "absolute",
                  left: frameLeft,
                  top: frameTop,
                  width: frameWidth,
                  height: frameHeight,
                  borderRadius: 18,
                  borderWidth: 2,
                  borderColor: "#FFFFFF",
                }}
              />
            </>
          )}
          {!reduced && (
            <View
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                bottom: 0,
                overflow: "hidden",
              }}
            >
              <Animated.View
                style={{
                  position: "absolute",
                  left: 0,
                  width: w,
                  height: bandHeight,
                  overflow: "hidden",
                  transform: [{ translateY: bandY }],
                }}
              >
                <Animated.View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: w,
                    height: h,
                    transform: [{ translateY: bandCounter }],
                  }}
                >
                  <Svg width={w} height={h}>
                    <Defs>
                      <Pattern
                        id={id}
                        x="0"
                        y="0"
                        width="19"
                        height="19"
                        patternUnits="userSpaceOnUse"
                      >
                        <Circle
                          cx="9.5"
                          cy="9.5"
                          r="0.85"
                          fill="#FFFFFF"
                          opacity={0.85}
                        />
                      </Pattern>
                    </Defs>
                    <Rect
                      x="0"
                      y="0"
                      width={w}
                      height={h}
                      fill={`url(#${id})`}
                    />
                  </Svg>
                </Animated.View>
              </Animated.View>
            </View>
          )}
          <Svg
            width={w}
            height={h}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Defs>
              <LinearGradient
                id={`${id}e`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1="0"
                x2={w}
                y2={h}
              >
                <Stop offset="0" stopColor="#3FAE70" />
                <Stop offset="0.5" stopColor="#F2E34B" />
                <Stop offset="1" stopColor="#3FAE70" />
              </LinearGradient>
            </Defs>
            <AnimatedRect
              x={2}
              y={2}
              width={w - 4}
              height={h - 4}
              rx={r - 2}
              ry={r - 2}
              fill="none"
              stroke={`url(#${id}e)`}
              strokeOpacity={0.35}
              strokeWidth={8}
              strokeLinecap="round"
              strokeDasharray={[dash, perimeter]}
              strokeDashoffset={reduced ? 0 : dashOffset}
              opacity={reduced ? 0 : 1}
            />
            <AnimatedRect
              x={2}
              y={2}
              width={w - 4}
              height={h - 4}
              rx={r - 2}
              ry={r - 2}
              fill="none"
              stroke={`url(#${id}e)`}
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray={[dash, perimeter]}
              strokeDashoffset={reduced ? 0 : dashOffset}
              opacity={reduced ? 0 : 1}
            />
          </Svg>
          {!reduced &&
            marks.map((mark) => (
              <Animated.View
                key={mark.label}
                style={{
                  position: "absolute",
                  left: w * mark.left,
                  top: h * mark.top,
                  opacity: mark.opacity,
                }}
              >
                <Animated.View
                  style={[
                    styles.point,
                    {
                      opacity: rippleOpacity,
                      transform: [{ scale: rippleScale }],
                    },
                  ]}
                />
                <View style={[styles.point, styles.pointCore]}>
                  <View style={styles.dot} />
                </View>
                <View style={styles.leader} />
                <View style={styles.label}>
                  <GlassPanel
                    tone="secondary"
                    radius={14}
                    style={styles.labelBody}
                  >
                    <View style={styles.labelText}>
                      <Text style={[s.chip, { color: c.ink }]}>
                        {mark.label}
                      </Text>
                    </View>
                  </GlassPanel>
                </View>
              </Animated.View>
            ))}
        </>
      )}
    </View>
  );
}

const PHASES = [
  "Looking at your photo…",
  "Reading colour and spots…",
  "Matching the stage…",
];

/** One-line process note under the title while the request runs. */
const PHASE_NOTES = [
  "Reading colour and surface",
  "Checking shape and spots",
  "Comparing with the ripeness stages",
];

/** Height reserved for the process note or the typed result lines. */
// Three single lines of the 20 px secondary text style, no gaps.
const LINES_HEIGHT = 60;

/** Height of the whole status panel (without the footer Cancel). */
// The compact stage scale row is 16 high (its label's line height).
export const ANALYSING_PANEL_HEIGHT =
  18 + 12 + 28 + 12 + LINES_HEIGHT + 12 + 16;

/** What the assessment found, typed out once the real result is in. */
export type AnalysingResult = {
  /** Three short lines taken from the real result. */
  lines: string[];
};

/**
 * Types the lines one after another. The visible text is computed from the time
 * elapsed since the lines appeared, so typing finishes on schedule however
 * slowly timers fire. All at once when reduced motion is on.
 */
function TypedLines({
  lines,
  onDone,
}: {
  lines: string[];
  onDone?: () => void;
}) {
  const { colors: c, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const plan = typingPlan(lines);
  const [elapsed, setElapsed] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (reduced) {
      done.current?.();
      return;
    }
    const started = Date.now();
    let finished = false;
    const tick = () => {
      const now = Date.now() - started;
      setElapsed(now);
      if (now >= plan.total && !finished) {
        finished = true;
        clearInterval(timer);
        done.current?.();
      }
    };
    const timer = setInterval(tick, 30);
    return () => clearInterval(timer);
  }, [reduced, plan.total]);
  const shown = reduced
    ? lines.map((text) => text.slice(0, MAX_LINE_CHARS))
    : visibleLines(lines, elapsed);
  return (
    <View
      style={{ minHeight: LINES_HEIGHT }}
      accessible
      accessibilityLabel={lines.join(" ")}
    >
      {shown.map((text, i) => (
        <Text
          key={i}
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            s.secondary,
            { color: i === lines.length - 1 ? c.ink : c.muted },
          ]}
        >
          {text || " "}
        </Text>
      ))}
    </View>
  );
}

/**
 * Status block under the photo while the request runs. Cancel is available
 * until the result arrives; once it has, the panel types three lines from the
 * real result and locks the scale, and the result opens shortly after.
 */
export function AnalysingPanel({
  modeLabel,
  progress,
  loadingModel = false,
  produce,
  locked,
  result,
  onCancel,
  hideCancel = false,
  onTyped,
}: {
  modeLabel: string;
  progress: string;
  /** The model is starting: say so instead of the usual stage titles. */
  loadingModel?: boolean;
  produce: Produce | null;
  /** The real stage, once the result is in; the scale locks on it. */
  locked: { ripeness: Ripeness | null } | null;
  /** Lines typed once the result is in. */
  result?: AnalysingResult | null;
  /** Called once the result lines have finished typing. */
  onTyped?: () => void;
  onCancel: () => void;
  /** The caller shows Cancel itself (in a pinned footer). */
  hideCancel?: boolean;
}) {
  const { colors: c, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const shimmer = useLoop(1800, !reduced);
  const twinkle = useLoop(1600, !reduced);
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (reduced || locked || loadingModel) return;
    const timer = setTimeout(
      () => setPhase((value) => Math.min(value + 1, PHASES.length - 1)),
      1800,
    );
    return () => clearTimeout(timer);
  }, [phase, reduced, locked, loadingModel]);
  // A light sweep: the title stays readable (never below 80% opacity).
  const opacity = shimmer.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.82, 1, 0.82],
  });
  const sparkle = twinkle.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.5, 1, 0.5],
  });
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Animated.View style={{ opacity: reduced ? 1 : sparkle }}>
          <Icon name="sparkle" size={16} color={c.accent} />
        </Animated.View>
        <Text style={[s.label, { fontSize: 13, color: c.accent }]}>
          {modeLabel}
        </Text>
      </View>
      <Animated.Text
        accessibilityRole="header"
        style={[s.titleSm, { color: c.ink, opacity: reduced ? 1 : opacity }]}
      >
        {loadingModel
          ? "Loading the model…"
          : PHASES[locked ? PHASES.length - 1 : phase]}
      </Animated.Text>
      {result ? (
        <TypedLines lines={result.lines} onDone={onTyped} />
      ) : (
        <View style={{ minHeight: LINES_HEIGHT }}>
          <Text numberOfLines={1} style={[s.secondary, { color: c.muted }]}>
            {loadingModel
              ? "Starting the model on this phone. This takes a few seconds."
              : modeLabel === "Sample mode"
                ? "Preparing a sample result"
                : PHASE_NOTES[locked ? PHASES.length - 1 : phase]}
          </Text>
        </View>
      )}
      <StageScale
        compact
        produce={produce}
        active={locked ? locked.ripeness : null}
        cycling={!locked && !reduced}
      />
      <Text
        accessibilityLiveRegion="polite"
        style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      >
        {progress}
      </Text>
      {!locked && !hideCancel && (
        <GlassButton variant="secondary" height={48} onPress={onCancel}>
          Cancel
        </GlassButton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  point: {
    position: "absolute",
    width: 22,
    height: 22,
    marginLeft: -11,
    marginTop: -11,
    borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  pointCore: { backgroundColor: "rgba(255,255,255,0.35)" },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#FFFFFF",
  },
  leader: {
    position: "absolute",
    left: 11,
    top: -1,
    width: 18,
    height: 2,
    backgroundColor: "rgba(255,255,255,0.8)",
  },
  label: { position: "absolute", left: 29, top: -14 },
  labelBody: { height: 28, minWidth: 72 },
  labelText: { flex: 1, justifyContent: "center", paddingHorizontal: 12 },
});
