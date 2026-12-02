import React, {
  createContext,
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
  type ImageSourcePropType,
  type PanResponderGestureState,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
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
  SceneContext,
  ScrollContext,
  useBackdropFrame,
  useGlassSettled,
  useShownBackdrop,
} from "./backdrop";
import { BACKDROP_IMAGES } from "./backdropImages";
import { type Box } from "./ribbons";

// White specks on a clear ground, 128 x 128, drawn repeated over the glass.
const grain = require("../../assets/grain.png");

export type GlassTone = "primary" | "secondary" | "danger";
/**
 * Panels can also be milky glass, the fill of content cards, or the green
 * glass of the RipeWise logo.
 */
export type GlassPanelTone = GlassTone | "milky" | "brand";

/**
 * For a painted piece that an animation moves inside a painted panel (the tab
 * bar's lens). It says where it sits in the panel while it has not moved, and
 * how to undo the animation that moves it.
 */
export type GlassSlide = {
  /** Where the piece sits inside the panel at rest. */
  x: number;
  y: number;
  /** Undoes the animation that moves the piece. */
  counter: GlassCounter;
};

/** Width of the rim, and of the band just inside it. */
const RIM = 1.5;
const EDGE = 2.4;
/**
 * On a small piece the band is narrower, or the piece reads as a box inside
 * a box: at most this share of the piece's shorter side.
 */
const EDGE_SHARE = 0.04;
/**
 * The inner highlight and shade lines sit just inside the rim, so they read as
 * a second outline on any piece; none draws them. The band along the edge is
 * kept this thin for the same reason: wider, a large frame reads as one frame
 * inside another.
 */
const LINES_MIN = Infinity;
function edgeFor(w: number, h: number) {
  return Math.min(EDGE, Math.min(w, h) * EDGE_SHARE);
}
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

/**
 * A transform that undoes the piece's own movement (its press scale and
 * finger shift, or its slide), written by whoever moves the piece. The
 * background seen through the glass wears it, so it stays still on the screen.
 */
export type GlassCounter = Animated.WithAnimatedValue<
  { translateX: number } | { translateY: number } | { scale: number }
>[];

/**
 * Where the painted panel around a sliding piece lies on the page background
 * (its top-left corner), or null until that is known.
 */
const PaintedPanelContext = createContext<Box | null>(null);

function sameBox(a: Box, b: Box) {
  return (
    Math.abs(a.x - b.x) < 0.25 &&
    Math.abs(a.y - b.y) < 0.25 &&
    Math.abs(a.width - b.width) < 0.25 &&
    Math.abs(a.height - b.height) < 0.25
  );
}

/**
 * The page background behind a glass piece: the sharp picture in the band
 * along the edge and the blurred picture inside it. Both are the same images
 * every screen shows, placed so that they line up with the real background,
 * and held still on the screen while the piece itself moves:
 * - the piece's own press or slide, undone by `counter`;
 * - the screen's entrance rise;
 * - scrolling, when the piece is inside a scrolling area.
 *
 * The piece's place is its resting place in the layout, which none of these
 * movements change, so it is measured only when the layout may have changed.
 */
function PaintedCopy({
  radius,
  edge,
  slide,
  counter,
  onRect,
}: {
  radius: number;
  /** Width of the band along the edge that shows the sharp picture. */
  edge: number;
  slide?: GlassSlide;
  counter?: GlassCounter;
  onRect?: (rect: Box) => void;
}) {
  const { dark } = useTheme();
  const scene = useContext(SceneContext);
  const scrollY = useContext(ScrollContext);
  const shown = useShownBackdrop();
  const variant = scene?.variant ?? shown;
  const panel = useContext(PaintedPanelContext);
  const screen = useWindowDimensions();
  const windowFrame = useBackdropFrame();
  // Subscribed so that the end of a screen's entrance renders this piece,
  // which measures it again (see below).
  useGlassSettled();

  // The background the piece lies on: inside a screen, that screen's own;
  // outside (the tab bar), the one all screens share, which until it has been
  // laid out is taken to fill the window.
  const root = scene?.root;
  const frameX = root ? 0 : (windowFrame?.x ?? 0);
  const frameY = root ? 0 : (windowFrame?.y ?? 0);
  const frameWidth = root
    ? (scene?.size?.width ?? screen.width)
    : (windowFrame?.width ?? screen.width);
  const frameHeight = root
    ? (scene?.size?.height ?? screen.height)
    : (windowFrame?.height ?? screen.height);

  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const alive = useRef(true);
  // The piece's rectangle: on its screen's background, or in the window.
  const [own, setOwn] = useState<Box | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const measure = useCallback(() => {
    const keep = (x: number, y: number, width: number, height: number) => {
      if (!alive.current || !(width > 0) || !(height > 0)) return;
      const next = { x, y, width, height };
      setOwn((old) => (old && sameBox(old, next) ? old : next));
    };
    const host = root?.current;
    // measureLayout gives the place in the layout: it leaves out transforms
    // and scrolling, which is exactly what is wanted here.
    if (host) anchor.current?.measureLayout(host, keep, () => {});
    else anchor.current?.measureInWindow(keep);
  }, [root]);
  // Measured on layout and after every render of the piece: a new window
  // size, a change on the screen around it or a screen coming to rest all
  // render it again. Nothing here runs per animation frame.
  const sliding = !!slide;
  useEffect(() => {
    if (!sliding) measure();
  });

  // A sliding piece takes its place from the panel around it instead.
  const slideX = slide?.x ?? 0;
  const slideY = slide?.y ?? 0;
  const place = useMemo(
    () =>
      sliding
        ? panel
          ? { x: panel.x + slideX, y: panel.y + slideY }
          : null
        : own
          ? { x: own.x - frameX, y: own.y - frameY }
          : null,
    [sliding, panel, slideX, slideY, own, frameX, frameY],
  );
  const placeX = place?.x;
  const placeY = place?.y;
  useEffect(() => {
    if (onRect && placeX !== undefined && placeY !== undefined)
      onRect({ x: placeX, y: placeY, width: 0, height: 0 });
  }, [onRect, placeX, placeY]);

  const rise = scene?.rise;
  const hold = useMemo(() => {
    const transform: Animated.WithAnimatedValue<
      { translateX: number } | { translateY: number } | { scale: number }
    >[] = slide ? [...slide.counter] : counter ? [...counter] : [];
    if (rise) transform.push({ translateY: Animated.multiply(rise, -1) });
    if (scrollY) transform.push({ translateY: scrollY });
    return transform.length > 0 ? { transform } : undefined;
  }, [slide, counter, rise, scrollY]);

  const images = BACKDROP_IMAGES[dark ? "dark" : "light"][variant];
  const inset = RIM + edge;
  const picture = (source: ImageSourcePropType, by: number) =>
    place && (
      <Animated.View style={[StyleSheet.absoluteFill, hold]}>
        <Image
          source={source}
          resizeMode="cover"
          fadeDuration={0}
          accessible={false}
          style={{
            position: "absolute",
            left: -place.x - by,
            top: -place.y - by,
            width: frameWidth,
            height: frameHeight,
          }}
        />
      </Animated.View>
    );
  return (
    <>
      <View
        ref={anchor}
        collapsable={false}
        onLayout={sliding ? undefined : measure}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      {picture(images.sharp, 0)}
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
        {picture(images.soft, inset)}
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
  counter,
  onRect,
}: {
  tone: GlassPanelTone;
  palette: Palette;
  highlight: boolean;
  radius: number;
  solid?: boolean;
  /**
   * Painted: the piece shows the blurred page background behind its fill and
   * holds it still while the piece moves. Plain (the default): the
   * see-through fill, edge, rim and grain only.
   */
  painted?: boolean;
  slide?: GlassSlide;
  /** Undoes the piece's own press movement; see GlassCounter. */
  counter?: GlassCounter;
  onRect?: (rect: Box) => void;
}) {
  const { dark } = useTheme();
  const id = useSvgId("glassfill");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const g = palette.glass;
  // Clear, mint and brand glass get the full set of layers; milky cards and
  // the red danger button are simpler.
  const frosted =
    tone === "primary" || tone === "secondary" || tone === "brand";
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
      // A painted piece is several see-through layers that seldom change.
      // Kept as one texture, they are not drawn again for every frame of
      // something that moves on top of them (Home's floating banana).
      renderToHardwareTextureAndroid={painted}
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
          edge={size ? edgeFor(size.w, size.h) : EDGE}
          slide={slide}
          counter={counter}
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
  const frosted =
    tone === "primary" || tone === "secondary" || tone === "brand";
  const edge = edgeFor(w, h);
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
      : tone === "brand"
        ? g.brand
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
  const lines = highlight && Math.min(w, h) >= LINES_MIN;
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
          {...ring(RIM + edge / 2)}
          stroke={g.edge.color}
          // The white band is strong on the logo's dark green; half is enough.
          strokeOpacity={g.edge.opacity * (tone === "brand" ? 0.5 : 1)}
          strokeWidth={edge}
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
          {lines && (
            <>
              <Rect
                {...ring(lineInset)}
                stroke={`url(#${id}s)`}
                strokeWidth={1}
              />
              <Rect
                {...ring(lineInset)}
                stroke={`url(#${id}t)`}
                strokeWidth={1.5}
              />
            </>
          )}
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

/** Fill and 1 px border of the small translucent pills, chips and boxes. */
export function pillSurface(c: Pick<Palette, "glass">) {
  return {
    backgroundColor: rgba(c.glass.pill.fill),
    borderWidth: 1,
    borderColor: rgba(c.glass.pill.border),
  } as const;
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
   * Shows the blurred page background behind the fill; a painted panel is
   * opaque.
   */
  painted?: boolean;
  /** For a painted panel that moves inside another painted panel. */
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
  /** Shows the blurred page background behind the fill. */
  painted?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { colors: c } = useTheme();
  const reduced = useReducedMotion();
  const inert = disabled || busy;
  const press = usePressGlass({ disabled: inert, onPress, reduced });
  // The press transform below, undone in reverse order: what is seen through
  // the glass stays still while the glass shrinks and follows the finger.
  const counter = useMemo<GlassCounter>(
    () => [
      { translateY: Animated.multiply(press.shiftY, -1) },
      { translateX: Animated.multiply(press.shiftX, -1) },
      { scale: Animated.divide(1, press.scale) },
    ],
    [press.shiftX, press.shiftY, press.scale],
  );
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
          counter={painted ? counter : undefined}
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
