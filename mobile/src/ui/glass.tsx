import React, {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import {
  radii,
  shadowStyle,
  type Palette,
  useReducedMotion,
  useTheme,
} from "./theme";
import { rgba, uprightGradient } from "./glassFill";
import { Icon, type IconName } from "./icons";
import {
  SCREEN_RISE,
  SceneContext,
  useBackdropFrame,
  useGlassSettled,
  useShownBackdrop,
} from "./backdrop";
import {
  GLASS_BLUR,
  frostedStrokes,
  paintedPlacement,
  ribbonStrokes,
  strokesNear,
  type Box,
  type PaintedPlacement,
  type RibbonStroke,
} from "./ribbons";

// White specks on a clear ground, 128 x 128, drawn repeated over the glass.
const grain = require("../../assets/grain.png");

export type GlassTone = "primary" | "secondary" | "danger";
/** Panels can also be milky glass, the fill of content cards. */
export type GlassPanelTone = GlassTone | "milky";

/**
 * For a painted piece that an animation slides sideways inside a painted
 * panel (the tab bar's lens). A moving piece cannot measure itself, so it
 * says where it sits in the panel and paints the whole track it moves over.
 */
export type GlassSlide = {
  /** The animated sideways offset that moves the piece. */
  offset: Animated.Value;
  /** Width of the track the piece moves over. */
  span: number;
  /** Where the piece sits inside the panel while the offset is 0. */
  x: number;
  y: number;
};

/** Width of the rim, and of the band just inside it. */
const RIM = 1.5;
const EDGE = 4.5;
/** Rim strength along 135 degrees, as [offset, opacity]. */
const RIM_STOPS = [
  [0, 1],
  [0.22, 0.55],
  [0.48, 0.12],
  [0.7, 0.2],
  [1, 0.9],
] as const;
/**
 * The layout keeps a clear 1 px border on every glass piece (the old rim), so
 * content sits where it did; fill layers reach over it to the outer edge.
 */
const BORDER = 1;

/** A safe id for SVG gradient references, unique per mounted surface. */
function useSvgId(prefix: string) {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
}

/** Three decimals are plenty for a transform. */
function short(value: number) {
  return Math.round(value * 1000) / 1000;
}

/** The window rectangle of the painted panel around a sliding piece. */
const PaintedPanelContext = createContext<Box | null>(null);

/** One drawing of the page background, placed to line up with the real one. */
const BackdropCopy = memo(function BackdropCopy({
  width,
  height,
  place,
  strokes,
}: {
  width: number;
  height: number;
  place: PaintedPlacement;
  strokes: RibbonStroke[];
}) {
  const { colors: c } = useTheme();
  const id = useSvgId("copy");
  return (
    <Svg width={width} height={height} accessible={false}>
      <Defs>
        {c.glows.map((glow, i) => (
          <RadialGradient key={i} id={`${id}g${i}`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={glow.color} stopOpacity={glow.alpha} />
            <Stop offset="0.72" stopColor={glow.color} stopOpacity={0} />
            <Stop offset="1" stopColor={glow.color} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      <Rect x="0" y="0" width={width} height={height} fill={c.canvas} />
      <G
        transform={`translate(${short(place.glowX)} ${short(place.glowY)}) scale(${short(place.glowScaleX)} ${short(place.glowScaleY)})`}
      >
        {c.glows.map((glow, i) => (
          <Ellipse
            key={i}
            cx={glow.cx}
            cy={glow.cy}
            rx={glow.rx}
            ry={glow.ry}
            fill={`url(#${id}g${i})`}
          />
        ))}
      </G>
      <G
        transform={`translate(${short(place.x)} ${short(place.y)}) scale(${short(place.scale)})`}
      >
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
  );
});

function sameBox(a: Box, b: Box) {
  return (
    Math.abs(a.x - b.x) < 0.25 &&
    Math.abs(a.y - b.y) < 0.25 &&
    Math.abs(a.width - b.width) < 0.25 &&
    Math.abs(a.height - b.height) < 0.25
  );
}

/**
 * The painted copy of the page background behind a glass piece: a sharp view
 * in the band along the edge and a blurred view inside it. It is drawn once
 * the piece knows where it is in the window, and again only when that
 * changes; it never follows an animation frame by frame.
 */
function PaintedCopy({
  radius,
  height,
  slide,
  onRect,
}: {
  radius: number;
  height: number;
  slide?: GlassSlide;
  onRect?: (rect: Box) => void;
}) {
  const { colors: c } = useTheme();
  const scene = useContext(SceneContext);
  const shown = useShownBackdrop();
  const variant = scene?.variant ?? shown;
  const panel = useContext(PaintedPanelContext);
  const screen = useWindowDimensions();
  const measured = useBackdropFrame();
  // Until a backdrop has been laid out, take it to fill the window.
  const frameX = measured?.x ?? 0;
  const frameY = measured?.y ?? 0;
  const frameWidth = measured?.width ?? screen.width;
  const frameHeight = measured?.height ?? screen.height;
  // Subscribed so that the end of a scroll or entrance renders this piece,
  // which measures it again (see below).
  useGlassSettled();

  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const alive = useRef(true);
  const [own, setOwn] = useState<Box | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const measure = useCallback(() => {
    anchor.current?.measureInWindow((x, y, width, h) => {
      if (!alive.current || !(width > 0) || !(h > 0)) return;
      const next = { x, y, width, height: h };
      setOwn((old) => (old && sameBox(old, next) ? old : next));
    });
  }, []);
  // Measured on layout and after every render of the piece: a new window
  // size, a change on the screen around it, or a scroll or entrance ending
  // all render it again. Nothing here runs per animation frame.
  const sliding = !!slide;
  useEffect(() => {
    if (!sliding) measure();
  });
  useEffect(() => {
    if (own) onRect?.(own);
  }, [own, onRect]);

  // A sliding piece takes its place from the panel around it instead.
  const slideX = slide?.x ?? 0;
  const slideY = slide?.y ?? 0;
  const span = slide?.span ?? 0;
  const rect = useMemo<Box | null>(
    () =>
      sliding
        ? panel && span > 0 && height > 0
          ? {
              x: panel.x + slideX,
              y: panel.y + slideY,
              width: span,
              height,
            }
          : null
        : own,
    [sliding, panel, slideX, slideY, span, height, own],
  );
  // The copy must stay still on the screen: it moves against the slide of a
  // sliding piece and against the screen's entrance rise. While the screen
  // rises the piece hangs a little below its copy, so the copy is drawn that
  // much taller.
  const offset = slide?.offset;
  const rise = scene?.rise;
  const room = rise ? SCREEN_RISE : 0;
  const drawing = useMemo(() => {
    if (!rect) return null;
    const width = rect.width;
    const height = rect.height + room;
    const place = paintedPlacement(
      { x: frameX, y: frameY, width: frameWidth, height: frameHeight },
      { x: rect.x, y: rect.y, width, height },
    );
    const strokes = ribbonStrokes(variant, c.ribbons);
    return {
      width,
      height,
      place,
      sharp: strokesNear(strokes, place.area),
      soft: frostedStrokes(strokes, place.area, GLASS_BLUR / place.scale),
    };
  }, [rect, room, frameX, frameY, frameWidth, frameHeight, variant, c.ribbons]);
  const still = useMemo(() => {
    const transform: Animated.WithAnimatedValue<
      { translateX: number } | { translateY: number }
    >[] = [];
    if (offset) transform.push({ translateX: Animated.multiply(offset, -1) });
    if (rise) transform.push({ translateY: Animated.multiply(rise, -1) });
    return transform.length > 0 ? { transform } : undefined;
  }, [offset, rise]);

  const inset = RIM + EDGE;
  return (
    <>
      <Animated.View
        style={[
          styles.copy,
          { width: sliding ? span : "100%", bottom: -room },
          still,
        ]}
      >
        <View
          ref={anchor}
          collapsable={false}
          onLayout={sliding ? undefined : measure}
          style={[styles.anchor, { bottom: room }]}
        />
        {drawing && (
          <BackdropCopy
            width={drawing.width}
            height={drawing.height}
            place={drawing.place}
            strokes={drawing.sharp}
          />
        )}
      </Animated.View>
      <View
        style={{
          position: "absolute",
          left: inset,
          top: inset,
          right: inset,
          bottom: inset,
          borderRadius: Math.max(0, radius - inset),
          overflow: "hidden",
        }}
      >
        {drawing && (
          <Animated.View
            style={[
              styles.copy,
              {
                left: -inset,
                top: -inset,
                width: drawing.width,
                height: drawing.height,
              },
              still,
            ]}
          >
            <BackdropCopy
              width={drawing.width}
              height={drawing.height}
              place={drawing.place}
              strokes={drawing.soft}
            />
          </Animated.View>
        )}
      </View>
    </>
  );
}

function GlassFill({
  tone,
  palette,
  highlight,
  radius,
  solid = false,
  painted = false,
  slide,
  onRect,
}: {
  tone: GlassPanelTone;
  palette: Palette;
  highlight: boolean;
  radius: number;
  solid?: boolean;
  /**
   * Painted: the piece draws a blurred copy of the page background behind
   * its fill, which only lines up while the piece does not scroll. Plain
   * (the default): the see-through fill, edge, rim and grain only.
   */
  painted?: boolean;
  slide?: GlassSlide;
  onRect?: (rect: Box) => void;
}) {
  const { dark } = useTheme();
  const id = useSvgId("glassfill");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const g = palette.glass;
  // Clear and mint glass get the full set of layers; milky cards and the red
  // danger button are simpler.
  const frosted = tone === "primary" || tone === "secondary";
  const base = painted
    ? palette.canvas
    : solid
      ? dark
        ? "#141B17"
        : "#F3F8F1"
      : undefined;
  return (
    <View
      style={[
        styles.fill,
        { borderRadius: radius, backgroundColor: base, overflow: "hidden" },
      ]}
      pointerEvents="none"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize((prev) =>
          prev && prev.w === width && prev.h === height
            ? prev
            : { w: width, h: height },
        );
      }}
    >
      {painted && (
        <PaintedCopy
          radius={radius}
          height={size?.h ?? 0}
          slide={slide}
          onRect={onRect}
        />
      )}
      {size && size.w > 0 && size.h > 0 && (
        // In its own positioned layer: in a browser a bare SVG would be
        // drawn under the painted copy, whatever the order here.
        <View style={styles.layers}>
          <FillLayers
            id={id}
            tone={tone}
            glass={g}
            w={size.w}
            h={size.h}
            radius={radius}
            highlight={highlight}
          />
        </View>
      )}
      {frosted && (
        <Image
          source={grain}
          resizeMode="repeat"
          fadeDuration={0}
          // The size is spelled out: an image otherwise takes the size of
          // its file and would cover one corner only.
          style={[styles.grain, { opacity: g.grain }]}
        />
      )}
    </View>
  );
}

/** Fill gradient, edge band, highlights and rim, drawn in one SVG. */
function FillLayers({
  id,
  tone,
  glass: g,
  w,
  h,
  radius,
  highlight,
}: {
  id: string;
  tone: GlassPanelTone;
  glass: Palette["glass"];
  w: number;
  h: number;
  radius: number;
  highlight: boolean;
}) {
  const frosted = tone === "primary" || tone === "secondary";
  // A line at 135 degrees through the middle, as long as a CSS gradient's.
  const reach = (w + h) / 4;
  const diagonal = {
    gradientUnits: "userSpaceOnUse" as const,
    x1: w / 2 - reach,
    y1: h / 2 - reach,
    x2: w / 2 + reach,
    y2: h / 2 + reach,
  };
  const upright =
    tone === "primary"
      ? g.mint
      : tone === "danger"
        ? g.danger
        : tone === "milky"
          ? g.milky
          : null;
  /** A rounded outline drawn `inset` inside the edge of the piece. */
  const ring = (inset: number) => ({
    x: inset,
    y: inset,
    width: Math.max(0, w - 2 * inset),
    height: Math.max(0, h - 2 * inset),
    rx: Math.max(0, radius - inset),
    ry: Math.max(0, radius - inset),
    fill: "none" as const,
  });
  const lineInset = RIM + 0.75;
  const topFade = Math.min(h / 2, Math.max(radius, 14));
  const glowHeight = Math.min(h * 0.4, 22);
  // The red danger button keeps its old gloss over the top half.
  const gloss = tone === "danger" && highlight;
  const glossHeight = h * 0.48;
  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} accessible={false}>
      <Defs>
        {upright ? (
          <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset="0"
              stopColor={upright.top.color}
              stopOpacity={upright.top.opacity}
            />
            <Stop
              offset="1"
              stopColor={upright.bottom.color}
              stopOpacity={upright.bottom.opacity}
            />
          </LinearGradient>
        ) : (
          <LinearGradient id={`${id}f`} {...diagonal}>
            <Stop
              offset="0"
              stopColor={g.clear.start.color}
              stopOpacity={g.clear.start.opacity}
            />
            <Stop
              offset="0.55"
              stopColor={g.clear.middle.color}
              stopOpacity={g.clear.middle.opacity}
            />
            <Stop
              offset="1"
              stopColor={g.clear.end.color}
              stopOpacity={g.clear.end.opacity}
            />
          </LinearGradient>
        )}
        {frosted && (
          <LinearGradient id={`${id}r`} {...diagonal}>
            {RIM_STOPS.map(([offset, strength]) => (
              <Stop
                key={offset}
                offset={offset}
                stopColor={g.rim.color}
                stopOpacity={strength * g.rim.opacity}
              />
            ))}
          </LinearGradient>
        )}
        {frosted && highlight && (
          <>
            <LinearGradient
              id={`${id}t`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="0"
              x2="0"
              y2={topFade}
            >
              <Stop
                offset="0"
                stopColor={g.highlight.color}
                stopOpacity={g.highlight.opacity}
              />
              <Stop offset="1" stopColor={g.highlight.color} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient
              id={`${id}b`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1={h - glowHeight}
              x2="0"
              y2={h}
            >
              <Stop offset="0" stopColor={g.glow.color} stopOpacity={0} />
              <Stop
                offset="1"
                stopColor={g.glow.color}
                stopOpacity={g.glow.opacity}
              />
            </LinearGradient>
            <LinearGradient id={`${id}s`} {...diagonal}>
              <Stop offset="0" stopColor={g.shade.color} stopOpacity={0} />
              <Stop offset="0.7" stopColor={g.shade.color} stopOpacity={0} />
              <Stop
                offset="1"
                stopColor={g.shade.color}
                stopOpacity={g.shade.opacity}
              />
            </LinearGradient>
          </>
        )}
        {gloss && (
          <LinearGradient
            id={`${id}h`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2="0"
            y2={glossHeight}
          >
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.26} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
        )}
      </Defs>
      <Rect
        x="0"
        y="0"
        width={w}
        height={h}
        rx={radius}
        ry={radius}
        fill={`url(#${id}f)`}
      />
      {frosted && (
        <Rect
          {...ring(RIM + EDGE / 2)}
          stroke={g.edge.color}
          strokeOpacity={g.edge.opacity}
          strokeWidth={EDGE}
        />
      )}
      {frosted && highlight && (
        <>
          <Rect
            x="0"
            y={h - glowHeight}
            width={w}
            height={glowHeight}
            fill={`url(#${id}b)`}
          />
          <Rect {...ring(lineInset)} stroke={`url(#${id}s)`} strokeWidth={1} />
          <Rect
            {...ring(lineInset)}
            stroke={`url(#${id}t)`}
            strokeWidth={1.5}
          />
        </>
      )}
      {frosted ? (
        <Rect {...ring(RIM / 2)} stroke={`url(#${id}r)`} strokeWidth={RIM} />
      ) : (
        <>
          {gloss && (
            <Rect
              x="0"
              y="0"
              width={w}
              height={glossHeight}
              fill={`url(#${id}h)`}
            />
          )}
          <Rect
            {...ring(0.5)}
            stroke={
              tone === "danger" ? g.dangerRim.color : g.milky.border.color
            }
            strokeOpacity={
              tone === "danger" ? g.dangerRim.opacity : g.milky.border.opacity
            }
            strokeWidth={1}
          />
        </>
      )}
    </Svg>
  );
}

/** Static glass panel (no press). Used for the tab bar capsule and its lens. */
export function GlassPanel({
  tone = "secondary",
  radius,
  highlight = true,
  solid = false,
  painted = false,
  slide,
  shadow,
  style,
  children,
  ...rest
}: ViewProps & {
  tone?: GlassPanelTone;
  radius: number;
  highlight?: boolean;
  /** Near-opaque fill so nothing behind it reads through (tab bar). */
  solid?: boolean;
  /**
   * Paints a blurred copy of the page background behind the fill. Only for
   * panels that do not scroll; a painted panel is opaque.
   */
  painted?: boolean;
  /** For a painted panel that slides inside another painted panel. */
  slide?: GlassSlide;
  /** Which shadow to cast; small glass by default. */
  shadow?: keyof Palette["shadows"];
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { colors: c } = useTheme();
  const [rect, setRect] = useState<Box | null>(null);
  const cast = c.shadows[shadow ?? (tone === "milky" ? "milky" : "glass")];
  const hosts = painted && !slide;
  return (
    <View
      {...rest}
      style={[
        shadowStyle(cast, painted || solid || tone === "danger"),
        { borderRadius: radius },
        style,
      ]}
    >
      <View style={[styles.frame, { flex: 1, borderRadius: radius }]}>
        <GlassFill
          tone={tone}
          palette={c}
          highlight={highlight}
          radius={radius}
          solid={solid}
          painted={painted}
          slide={slide}
          onRect={hosts ? setRect : undefined}
        />
        {hosts ? (
          <PaintedPanelContext.Provider value={rect}>
            {children}
          </PaintedPanelContext.Provider>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

export type GlassCardTone = "milky" | "green";

/**
 * The card every content card is built on: milky glass, or the green-tinted
 * glass of the Result card and the soft notices.
 *
 * Cards scroll and long lists hold many of them, so a card is one view: the
 * fill is a gradient background on that view. It draws no SVG, measures
 * nothing and keeps no state. It is never painted glass.
 */
export function GlassCard({
  tone = "milky",
  radius = radii.card,
  fill,
  onPress,
  style,
  children,
  ...rest
}: Omit<ViewProps, "style" | "children"> & {
  tone?: GlassCardTone;
  radius?: number;
  /** A flat colour in place of the glass fill (the error panel). */
  fill?: string;
  /** Makes the card a button; it darkens a little while pressed. */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { colors: c } = useTheme();
  const surface = useMemo<ViewStyle>(() => {
    const coat = tone === "green" ? c.glass.green : c.glass.milky;
    return {
      // See-through, so no Android elevation (see shadowStyle).
      ...shadowStyle(c.shadows.milky),
      borderRadius: radius,
      borderWidth: BORDER,
      borderColor: rgba(c.glass.milky.border),
      ...(fill
        ? { backgroundColor: fill }
        : { backgroundImage: uprightGradient(coat.top, coat.bottom) }),
    };
  }, [c, tone, radius, fill]);
  if (!onPress)
    return (
      <View {...rest} style={[surface, style]}>
        {children}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      onPress={onPress}
      style={[surface, style]}
    >
      {({ pressed }) => (
        <>
          {pressed && (
            <View
              pointerEvents="none"
              style={[
                styles.pressed,
                {
                  backgroundColor: c.press,
                  borderRadius: Math.max(0, radius - BORDER),
                },
              ]}
            />
          )}
          {children}
        </>
      )}
    </Pressable>
  );
}

const SLOP = 12;
const SHIFT_X = 8;
const SHIFT_Y = 5;
const PATCH = 140;
const PRESS_SCALE = 0.965;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Press behaviour shared by all glass controls: shrink and darken on press,
 * follow the finger a little, cancel when the finger leaves the control, and
 * spring back. Positions use window coordinates measured on the control, so
 * they do not depend on which child was touched.
 */
function usePressGlass({
  disabled,
  onPress,
  reduced,
}: {
  disabled: boolean;
  onPress: () => void;
  reduced: boolean;
}) {
  const viewRef = useRef<React.ComponentRef<typeof View>>(null);
  const scale = useRef(new Animated.Value(1)).current;
  const darken = useRef(new Animated.Value(0)).current;
  const shiftX = useRef(new Animated.Value(0)).current;
  const shiftY = useRef(new Animated.Value(0)).current;
  const patchX = useRef(new Animated.Value(0)).current;
  const patchY = useRef(new Animated.Value(0)).current;
  const patchOpacity = useRef(new Animated.Value(0)).current;
  const rect = useRef<Box | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const armed = useRef(false);
  const live = useRef({ disabled, onPress, reduced });
  live.current = { disabled, onPress, reduced };

  const setPressed = (on: boolean) => {
    const current = live.current;
    armed.current = on;
    const animations: Animated.CompositeAnimation[] = [
      Animated.timing(darken, {
        toValue: on ? 1 : 0,
        duration: 120,
        useNativeDriver: true,
      }),
    ];
    if (!current.reduced) {
      animations.push(
        Animated.spring(scale, {
          toValue: on ? PRESS_SCALE : 1,
          useNativeDriver: true,
          speed: on ? 40 : 18,
          bounciness: on ? 0 : 10,
        }),
        Animated.timing(patchOpacity, {
          toValue: on ? 1 : 0,
          duration: on ? 140 : 260,
          useNativeDriver: true,
        }),
        Animated.spring(shiftX, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 10,
        }),
        Animated.spring(shiftY, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 10,
        }),
      );
    }
    Animated.parallel(animations).start();
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !live.current.disabled,
      onPanResponderTerminationRequest: () => true,
      onPanResponderGrant: (event: GestureResponderEvent) => {
        const { pageX, pageY } = event.nativeEvent;
        origin.current = { x: pageX, y: pageY };
        // Place the finger patch once the control's window position is known.
        viewRef.current?.measureInWindow((x, y, width, height) => {
          rect.current = { x, y, width, height };
          patchX.setValue(pageX - x - PATCH / 2);
          patchY.setValue(pageY - y - PATCH / 2);
        });
        setPressed(true);
      },
      onPanResponderMove: (
        event: GestureResponderEvent,
        g: PanResponderGestureState,
      ) => {
        const box = rect.current;
        const { pageX, pageY } = event.nativeEvent;
        const inside = box
          ? pageX >= box.x - SLOP &&
            pageX <= box.x + box.width + SLOP &&
            pageY >= box.y - SLOP &&
            pageY <= box.y + box.height + SLOP
          : true;
        if (inside !== armed.current) setPressed(inside);
        if (inside && !live.current.reduced && box) {
          shiftX.setValue(clamp(g.dx, -SHIFT_X, SHIFT_X));
          shiftY.setValue(clamp(g.dy, -SHIFT_Y, SHIFT_Y));
          patchX.setValue(pageX - box.x - PATCH / 2);
          patchY.setValue(pageY - box.y - PATCH / 2);
        }
      },
      onPanResponderRelease: () => {
        const fire = armed.current && !live.current.disabled;
        setPressed(false);
        if (fire) live.current.onPress();
      },
      onPanResponderTerminate: () => setPressed(false),
    }),
  ).current;

  return {
    viewRef,
    panHandlers: responder.panHandlers,
    scale,
    darken,
    shiftX,
    shiftY,
    patchX,
    patchY,
    patchOpacity,
  };
}

export function GlassSurface({
  tone,
  onPress,
  disabled = false,
  busy = false,
  label,
  hint,
  minHeight,
  radius,
  painted = false,
  style,
  contentStyle,
  children,
}: {
  tone: GlassTone | "clear";
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  label: string;
  hint?: string;
  minHeight: number;
  radius: number;
  /**
   * Paints a blurred copy of the page background behind the fill. Only for
   * controls that do not scroll with the content.
   */
  painted?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { colors: c } = useTheme();
  const reduced = useReducedMotion();
  const inert = disabled || busy;
  const press = usePressGlass({ disabled: inert, onPress, reduced });
  const glassTone: GlassTone = tone === "clear" ? "secondary" : tone;
  const patchId = useSvgId("patch");
  const darkenTint = c.glass.darken;
  return (
    <Animated.View
      style={[
        // Mint and clear glass are see-through unless they are painted.
        shadowStyle(c.shadows.glass, painted || tone === "danger"),
        {
          borderRadius: radius,
          transform: [
            { scale: press.scale },
            { translateX: press.shiftX },
            { translateY: press.shiftY },
          ],
        },
        disabled && { opacity: 0.5 },
        style,
      ]}
    >
      <View
        ref={press.viewRef}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityState={{ disabled, busy }}
        accessibilityActions={[{ name: "activate" }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "activate" && !inert) onPress();
        }}
        {...press.panHandlers}
        style={[styles.frame, { minHeight, borderRadius: radius }]}
      >
        <GlassFill
          tone={glassTone}
          palette={c}
          highlight
          radius={radius}
          painted={painted}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.fill,
            {
              borderRadius: radius,
              backgroundColor: darkenTint.color,
              opacity: Animated.multiply(press.darken, darkenTint.opacity),
            },
          ]}
        />
        <View
          pointerEvents="none"
          style={[styles.fill, { borderRadius: radius, overflow: "hidden" }]}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.patch,
              {
                opacity: press.patchOpacity,
                transform: [
                  { translateX: press.patchX },
                  { translateY: press.patchY },
                ],
              },
            ]}
          >
            <Svg width={PATCH} height={PATCH} viewBox="0 0 100 100">
              <Defs>
                <RadialGradient
                  id={patchId}
                  cx="50"
                  cy="50"
                  r="50"
                  gradientUnits="userSpaceOnUse"
                >
                  <Stop
                    offset="0"
                    stopColor={c.glass.patch.color}
                    stopOpacity={c.glass.patch.opacity}
                  />
                  <Stop
                    offset="1"
                    stopColor={c.glass.patch.color}
                    stopOpacity={0}
                  />
                </RadialGradient>
              </Defs>
              <Circle cx="50" cy="50" r="50" fill={`url(#${patchId})`} />
            </Svg>
          </Animated.View>
        </View>
        <View style={[styles.content, contentStyle]}>{children}</View>
      </View>
    </Animated.View>
  );
}

export function GlassButton({
  children,
  onPress,
  variant = "primary",
  icon,
  disabled = false,
  busy = false,
  accessibilityLabel,
  style,
  height = 56,
  iconSize,
  painted = false,
}: {
  children: string;
  onPress: () => void;
  variant?: GlassTone;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  /** Button height; 56 by default, 48 for compact placements. */
  height?: number;
  iconSize?: number;
  /** See GlassSurface: only for buttons that do not scroll. */
  painted?: boolean;
}) {
  const { colors: c, styles: s } = useTheme();
  const onTint =
    variant === "primary"
      ? c.glass.onPrimary
      : variant === "secondary"
        ? c.ink
        : c.onprimary;
  return (
    <GlassSurface
      tone={variant}
      onPress={onPress}
      disabled={disabled}
      busy={busy}
      label={accessibilityLabel ?? children}
      minHeight={height}
      radius={height / 2}
      painted={painted}
      style={[{ alignSelf: "stretch" }, style]}
      contentStyle={styles.row}
    >
      {busy && <ActivityIndicator color={onTint} />}
      {icon && <Icon name={icon} color={onTint} size={iconSize} />}
      <Text
        style={[
          s.button,
          { color: onTint, textAlign: "center", flexShrink: 1 },
        ]}
      >
        {children}
      </Text>
    </GlassSurface>
  );
}

export function GlassIconButton({
  icon,
  label,
  onPress,
  disabled = false,
  size = 48,
  iconSize = 22,
  painted = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  size?: number;
  iconSize?: number;
  /** See GlassSurface: only for buttons that do not scroll. */
  painted?: boolean;
}) {
  const { colors: c } = useTheme();
  return (
    <GlassSurface
      tone="clear"
      onPress={onPress}
      disabled={disabled}
      label={label}
      minHeight={size}
      radius={size / 2}
      painted={painted}
      style={{ width: size }}
    >
      <Icon name={icon} color={c.ink} size={iconSize} />
    </GlassSurface>
  );
}

export function GlassChip({
  children,
  onPress,
  icon,
  disabled = false,
  painted = false,
}: {
  children: string;
  onPress: () => void;
  icon?: IconName;
  disabled?: boolean;
  /** See GlassSurface: only for chips that do not scroll. */
  painted?: boolean;
}) {
  const { colors: c, styles: s } = useTheme();
  return (
    <GlassSurface
      tone="clear"
      onPress={onPress}
      disabled={disabled}
      label={children}
      minHeight={44}
      radius={22}
      painted={painted}
      style={{ alignSelf: "flex-start" }}
      contentStyle={[styles.row, { paddingHorizontal: 14, paddingVertical: 8 }]}
    >
      {icon && <Icon name={icon} color={c.ink} size={18} />}
      <Text style={[s.caption, { color: c.ink }]}>{children}</Text>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: BORDER, borderColor: "transparent" },
  fill: {
    position: "absolute",
    left: -BORDER,
    top: -BORDER,
    right: -BORDER,
    bottom: -BORDER,
  },
  copy: { position: "absolute", left: 0, top: 0 },
  layers: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  // Inside the card's border, over its fill and under its content.
  pressed: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  grain: {
    position: "absolute",
    left: 0,
    top: 0,
    width: "100%",
    height: "100%",
  },
  // Kept as tall as the piece itself, not as the taller copy drawn in it.
  anchor: { position: "absolute", left: 0, top: 0, right: 0 },
  content: { flex: 1, alignItems: "center", justifyContent: "center" },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  patch: { position: "absolute", left: 0, top: 0, width: PATCH, height: PATCH },
});
