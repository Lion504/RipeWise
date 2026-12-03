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
import type { AppMode, Produce, Ripeness } from "../types";
import type { StepsSize } from "./reviewLayout";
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
import { GlassButton, GlassCard } from "./glass";
import { Icon } from "./icons";
import { modeIcon } from "./modeIcon";
import { ShineLabel } from "./shineLabel";
import { stepStates, type StepState } from "./stepStates";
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

/** The step names in the live list, one per phase. */
const STEP_LABELS = [
  "Looking at your photo",
  "Reading colour and spots",
  "Matching the stage",
];

/** One-line process note under the title while the request runs. */
const PHASE_NOTES = [
  "Reading colour and surface",
  "Checking shape and spots",
  "Comparing with the ripeness stages",
];

/** Height reserved for the typed result lines. */
// Three single lines of the 20 px secondary text style, no gaps.
const LINES_HEIGHT = 60;

/** The one-line process note shown before the result arrives. */
const NOTE_HEIGHT = 20;

/** Fixed row height, so the card (and Cancel below it) never moves. */
const STEP_ROW = 26;
const STEP_PAD = 8;
// Three rows, the padding above and below, and the card's 1 dp borders.
const STEPS_HEIGHT = STEP_ROW * 3 + STEP_PAD * 2 + 2;
/** The middle card: 20 dp taller (row 30, padding 12, 116 dp in all). */
const MIDDLE_ROW = 30;
const MIDDLE_PAD = 12;
const MIDDLE_STEPS_HEIGHT = MIDDLE_ROW * 3 + MIDDLE_PAD * 2 + 2;
/** The roomy card: 40 dp taller (row 36, padding 13, 136 dp in all). */
const ROOMY_ROW = 36;
const ROOMY_PAD = 13;
const ROOMY_STEPS_HEIGHT = ROOMY_ROW * 3 + ROOMY_PAD * 2 + 2;

/**
 * Height of the status panel while the note is shown (without the footer
 * Cancel). The typed result lines are taller; they take the room only once
 * the result is in.
 */
export const ANALYSING_PANEL_HEIGHT =
  18 + 12 + 28 + 12 + NOTE_HEIGHT + 12 + STEPS_HEIGHT;

/** Three dots that light up in turn; still (all shown) with reduced motion. */
function StepDots({ reduced, color }: { reduced: boolean; color: string }) {
  const loop = useLoop(1200, !reduced);
  return (
    <View style={{ flexDirection: "row", gap: 2, marginLeft: 3 }}>
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={{
            width: 4,
            height: 4,
            borderRadius: 2,
            backgroundColor: color,
            opacity: reduced
              ? 1
              : loop.interpolate({
                  inputRange: [0, i / 3, i / 3 + 0.17, (i + 1) / 3, 1],
                  outputRange: [0.25, 0.25, 1, 0.25, 0.25],
                  extrapolate: "clamp",
                }),
          }}
        />
      ))}
    </View>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const TICK = "M5 12.5l4.5 4.5L19 7.5";
/** The tick is about 19.8 long; the gap is long enough to hide it all. */
const TICK_DASH = "20 30";

/**
 * A finished step: a filled green circle with a tick. When it appears as a
 * step completes, the circle pops in and the tick draws itself; otherwise it is
 * simply there. The circle is the theme's green; the tick is white on the light
 * theme and the dark canvas on the dark one (white on that green is only 2.8:1,
 * the canvas colour is well above 3:1).
 */
function StepCheck({ animate }: { animate: boolean }) {
  const { colors: c, dark } = useTheme();
  const pop = useRef(new Animated.Value(animate ? 0 : 1)).current;
  const draw = useRef(new Animated.Value(animate ? 22 : 0)).current;
  useEffect(() => {
    if (!animate) return;
    const animation = Animated.parallel([
      Animated.timing(pop, {
        toValue: 1,
        duration: 300,
        easing: Easing.out(Easing.back(2)),
        useNativeDriver: true,
      }),
      Animated.timing(draw, {
        toValue: 0,
        duration: 250,
        delay: 80,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [animate, pop, draw]);
  return (
    <Animated.View
      style={{
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.primary,
        opacity: pop.interpolate({
          inputRange: [0, 0.4],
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
      }}
    >
      <Svg width={20} height={20} viewBox="-3 -3 30 30">
        <AnimatedPath
          d={TICK}
          fill="none"
          stroke={dark ? c.canvas : "#FFFFFF"}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={TICK_DASH}
          strokeDashoffset={draw}
        />
      </Svg>
    </Animated.View>
  );
}

/** The live list of steps: done, the current one, then the later ones. */
function LiveSteps({
  states,
  reduced,
  accessibilityLabel,
  size,
}: {
  states: StepState[];
  reduced: boolean;
  accessibilityLabel: string;
  size: StepsSize;
}) {
  const roomy = size === "roomy";
  const rowHeight =
    size === "roomy" ? ROOMY_ROW : size === "middle" ? MIDDLE_ROW : STEP_ROW;
  const { colors: c, styles: s } = useTheme();
  const pulse = useLoop(1400, !reduced);
  // Steps already done when the card appears show their mark without the pop.
  const first = useRef(states).current;
  const beat = {
    opacity: reduced
      ? 1
      : pulse.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [0.55, 1, 0.55],
        }),
    transform: [
      {
        scale: reduced
          ? 1
          : pulse.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [0.92, 1.06, 0.92],
            }),
      },
    ],
  };
  return (
    <GlassCard
      accessible
      accessibilityLabel={accessibilityLabel}
      style={{
        height:
          size === "roomy"
            ? ROOMY_STEPS_HEIGHT
            : size === "middle"
              ? MIDDLE_STEPS_HEIGHT
              : STEPS_HEIGHT,
        paddingVertical:
          size === "roomy"
            ? ROOMY_PAD
            : size === "middle"
              ? MIDDLE_PAD
              : STEP_PAD,
        paddingHorizontal: 14,
      }}
    >
      {states.map((state, i) => (
        <View
          key={STEP_LABELS[i]}
          style={{
            height: rowHeight,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
          }}
        >
          <View
            style={{
              width: 22,
              height: 22,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {state === "done" ? (
              <StepCheck animate={!reduced && first[i] !== "done"} />
            ) : state === "current" ? (
              <Animated.View style={beat}>
                <Icon name="ai" size={18} color={c.accent} />
              </Animated.View>
            ) : (
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: c.muted,
                  opacity: 0.5,
                }}
              />
            )}
          </View>
          <Text
            numberOfLines={1}
            style={[
              state === "current"
                ? { ...s.button, fontSize: 14, lineHeight: 20 }
                : s.secondary,
              roomy && { fontSize: 15, lineHeight: 22 },
              { color: state === "later" ? c.muted : c.ink },
            ]}
          >
            {STEP_LABELS[i]}
          </Text>
          {state === "current" && <StepDots reduced={reduced} color={c.ink} />}
        </View>
      ))}
    </GlassCard>
  );
}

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
  mode,
  progress,
  loadingModel = false,
  locked,
  result,
  onCancel,
  hideCancel = false,
  size = "compact",
  onTyped,
}: {
  modeLabel: string;
  /** Picks the icon in front of the label; the generic spark when left out. */
  mode?: AppMode;
  progress: string;
  /** The model is starting: say so instead of the usual stage titles. */
  loadingModel?: boolean;
  /** Not read here any more; the caller still passes it. */
  produce?: Produce | null;
  /** The real stage, once the result is in; the scale locks on it. */
  locked: { ripeness: Ripeness | null } | null;
  /** Lines typed once the result is in. */
  result?: AnalysingResult | null;
  /** Called once the result lines have finished typing. */
  onTyped?: () => void;
  onCancel: () => void;
  /** The caller shows Cancel itself (in a pinned footer). */
  hideCancel?: boolean;
  /** Step card size; the caller has checked that the room is there. */
  size?: StepsSize;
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
  const states = stepStates(
    phase,
    STEP_LABELS.length,
    locked ? "finished" : loadingModel ? "loading" : "running",
  );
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
        {mode === "phone" ? (
          <ShineLabel
            text={modeLabel}
            textStyle={[s.label, { fontSize: 13, color: c.accent }]}
            iconColor={c.accent}
            onAccent
          />
        ) : (
          <>
            <Animated.View style={{ opacity: reduced ? 1 : sparkle }}>
              <Icon
                name={mode ? modeIcon(mode, "sparkle") : "sparkle"}
                size={16}
                color={c.accent}
              />
            </Animated.View>
            <Text style={[s.label, { fontSize: 13, color: c.accent }]}>
              {modeLabel}
            </Text>
          </>
        )}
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
        <View style={{ minHeight: NOTE_HEIGHT }}>
          <Text numberOfLines={1} style={[s.secondary, { color: c.muted }]}>
            {loadingModel
              ? "Starting the model on this phone. This takes a few seconds."
              : modeLabel === "Sample mode"
                ? "Preparing a sample result"
                : PHASE_NOTES[locked ? PHASES.length - 1 : phase]}
          </Text>
        </View>
      )}
      <LiveSteps
        size={size}
        states={states}
        reduced={reduced}
        accessibilityLabel={
          locked
            ? `All ${STEP_LABELS.length} steps done`
            : loadingModel
              ? "Loading the model"
              : `Step ${phase + 1} of ${STEP_LABELS.length}: ${STEP_LABELS[phase]}`
        }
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
