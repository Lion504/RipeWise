import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import type { Produce, Ripeness } from "../types";
import {
  CHIPS,
  CHIP_POP_CURVE,
  CHIP_POP_MS,
  DIM_COLOUR,
  LIT_RADIUS,
  POINT_OPACITY,
  POINT_RADIUS,
  WASH_RGB,
  WAVE_PERIOD_MS,
  WAVE_TILT_DEG,
  gridPath,
  washLayers,
  waveGeometry,
} from "./analysingWave";
import { GlassButton } from "./glass";
import { Icon } from "./icons";
import { StageScale } from "./stageScale";
import { MAX_LINE_CHARS, typingPlan, visibleLines } from "./typing";
import { useReducedMotion, useTheme } from "./theme";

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
 * The grid of points as one static SVG path. It is drawn once; nothing in it
 * is animated.
 */
function PointGrid({
  width,
  height,
  radius,
  opacity,
}: {
  width: number;
  height: number;
  radius: number;
  opacity: number;
}) {
  const d = useMemo(
    () => gridPath(width, height, radius),
    [width, height, radius],
  );
  return (
    <Svg width={width} height={height}>
      <Path d={d} fill="#FFFFFF" fillOpacity={opacity} />
    </Svg>
  );
}

/**
 * The band of light. Only two views move, both by translateX on the native
 * driver: the band slides along a tilted square, and the lit grid inside it
 * slides back by the same amount, so the points stay where they are and the
 * band's clip is what travels. The square is tilted and the grid is tilted
 * back, which makes the band diagonal while the grid stays upright.
 */
function WaveSweep({ width, height }: { width: number; height: number }) {
  const sweep = useLoop(WAVE_PERIOD_MS, true);
  const wave = useMemo(() => waveGeometry(width, height), [width, height]);
  const layers = useMemo(() => washLayers(wave.band), [wave.band]);
  const bandX = useMemo(
    () =>
      sweep.interpolate({
        inputRange: [0, 1],
        outputRange: [wave.from, wave.to],
      }),
    [sweep, wave.from, wave.to],
  );
  const gridX = useMemo(
    () =>
      sweep.interpolate({
        inputRange: [0, 1],
        outputRange: [-wave.from, -wave.to],
      }),
    [sweep, wave.from, wave.to],
  );
  const { side, band, wash } = wave;
  return (
    <View
      style={{
        position: "absolute",
        left: (width - side) / 2,
        top: (height - side) / 2,
        width: side,
        height: side,
        transform: [{ rotate: `${WAVE_TILT_DEG}deg` }],
      }}
    >
      <Animated.View
        style={{
          position: "absolute",
          left: (side - wash) / 2,
          top: 0,
          width: wash,
          height: side,
          transform: [{ translateX: bandX }],
        }}
      >
        {layers.map((layer) => (
          <View
            key={layer.width}
            style={{
              position: "absolute",
              left: (wash - layer.width) / 2,
              top: 0,
              width: layer.width,
              height: side,
              backgroundColor: `rgba(${WASH_RGB},${layer.alpha.toFixed(4)})`,
            }}
          />
        ))}
        <View
          style={{
            position: "absolute",
            left: (wash - band) / 2,
            top: 0,
            width: band,
            height: side,
            overflow: "hidden",
          }}
        >
          <Animated.View
            style={{
              position: "absolute",
              left: (band - side) / 2,
              top: 0,
              width: side,
              height: side,
              transform: [{ translateX: gridX }],
            }}
          >
            <View
              style={{
                width: side,
                height: side,
                transform: [{ rotate: `${-WAVE_TILT_DEG}deg` }],
              }}
            >
              <View
                style={{
                  position: "absolute",
                  left: (side - width) / 2,
                  top: (side - height) / 2,
                  width,
                  height,
                }}
              >
                <PointGrid
                  width={width}
                  height={height}
                  radius={LIT_RADIUS}
                  opacity={1}
                />
              </View>
            </View>
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}

/**
 * The three chips at the top of the photo. Each pops in at its own time and
 * stays; all three are there at once when reduced motion is on.
 */
function WaveChips({ reduced, top }: { reduced: boolean; top: number }) {
  const { styles: s } = useTheme();
  const pops = useRef(
    CHIPS.map(() => new Animated.Value(reduced ? 1 : 0)),
  ).current;
  useEffect(() => {
    if (reduced) {
      pops.forEach((pop) => pop.setValue(1));
      return;
    }
    pops.forEach((pop) => pop.setValue(0));
    const animation = Animated.parallel(
      pops.map((pop, i) =>
        Animated.timing(pop, {
          toValue: 1,
          duration: CHIP_POP_MS,
          delay: CHIPS[i]?.at ?? 0,
          easing: Easing.bezier(...CHIP_POP_CURVE),
          useNativeDriver: true,
        }),
      ),
    );
    animation.start();
    return () => animation.stop();
  }, [pops, reduced]);
  return (
    <View style={[styles.chips, { top }]}>
      {CHIPS.map((chip, i) => {
        const pop = pops[i];
        if (!pop) return null;
        return (
          <Animated.View
            key={chip.label}
            style={[
              styles.chip,
              {
                opacity: pop.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, 1],
                  extrapolate: "clamp",
                }),
                transform: [
                  {
                    scale: pop.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.6, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <View style={[styles.chipDot, { backgroundColor: chip.dot }]} />
            <Text style={[s.label, styles.chipText]}>{chip.label}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

/**
 * Covers the photo while the request runs: a light dim, a still grid of small
 * points, a diagonal band of light that sweeps across and lights the points it
 * passes, and three chips that pop in at the top. With reduced motion there is
 * no sweep: the dim, the grid and the chips are simply there.
 */
export function AnalysingOverlay({
  radius,
  chipTop = 14,
}: {
  /** Corner radius of the photo window the overlay covers. */
  radius: number;
  /** Where the chips start; lower when a badge sits in the top-left corner. */
  chipTop?: number;
}) {
  const reduced = useReducedMotion();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const { w, h } = box;
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        { borderRadius: radius },
      ]}
      onLayout={(event) =>
        setBox({
          w: event.nativeEvent.layout.width,
          h: event.nativeEvent.layout.height,
        })
      }
    >
      {w > 0 && h > 0 && (
        <>
          <View style={StyleSheet.absoluteFill}>
            <PointGrid
              width={w}
              height={h}
              radius={POINT_RADIUS}
              opacity={POINT_OPACITY}
            />
          </View>
          {!reduced && <WaveSweep width={w} height={h} />}
          <WaveChips reduced={reduced} top={chipTop} />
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
  overlay: { overflow: "hidden", backgroundColor: DIM_COLOUR },
  chips: {
    position: "absolute",
    left: 14,
    right: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 8,
    paddingRight: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    backgroundColor: "rgba(15,22,18,0.55)",
  },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { color: "#FFFFFF" },
});
