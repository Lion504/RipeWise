import React, { useId, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import Svg, {
  Circle,
  ClipPath,
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import {
  shadowStyle,
  type Palette,
  type Shadow,
  type Tint,
  useReducedMotion,
  useTheme,
} from "./theme";
import { Icon, type IconName } from "./icons";

export type GlassTone = "primary" | "secondary" | "danger";

/** A safe id for SVG gradient references, unique per mounted surface. */
function useSvgId(prefix: string) {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
}

function rgba(tint: Tint) {
  const hex = tint.color.replace("#", "");
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : hex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${tint.opacity})`;
}

function GlassFill({
  tone,
  palette,
  highlight,
  radius,
  solid = false,
}: {
  tone: GlassTone;
  palette: Palette;
  highlight: boolean;
  radius: number;
  solid?: boolean;
}) {
  const { dark } = useTheme();
  const id = useSvgId("glassfill");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const tints =
    solid && tone === "secondary"
      ? dark
        ? {
            top: { color: "#1C2520", opacity: 1 },
            bottom: { color: "#141B17", opacity: 1 },
          }
        : {
            top: { color: "#FFFFFF", opacity: 1 },
            bottom: { color: "#F3F8F1", opacity: 1 },
          }
      : palette.glass[tone];
  const gloss = tone === "primary";
  return (
    <View
      style={StyleSheet.absoluteFill}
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
      {size && size.w > 0 && size.h > 0 && (
        <Svg
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          accessible={false}
        >
          <Defs>
            <ClipPath id={`${id}c`}>
              <Rect
                x="0"
                y="0"
                width={size.w}
                height={size.h}
                rx={radius}
                ry={radius}
              />
            </ClipPath>
            <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
              <Stop
                offset="0"
                stopColor={tints.top.color}
                stopOpacity={tints.top.opacity}
              />
              <Stop
                offset="1"
                stopColor={tints.bottom.color}
                stopOpacity={tints.bottom.opacity}
              />
            </LinearGradient>
            <LinearGradient id={`${id}h`} x1="0" y1="0" x2="0" y2="1">
              <Stop
                offset="0"
                stopColor="#FFFFFF"
                stopOpacity={gloss ? 0.26 : 0.14}
              />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect
            x="0"
            y="0"
            width={size.w}
            height={size.h}
            rx={radius}
            ry={radius}
            fill={`url(#${id}f)`}
          />
          {highlight && (
            <Rect
              x="0"
              y="0"
              width={size.w}
              height={size.h * (gloss ? 0.48 : 0.25)}
              clipPath={`url(#${id}c)`}
              fill={`url(#${id}h)`}
            />
          )}
        </Svg>
      )}
    </View>
  );
}

/** Static glass panel (no press). Used for the tab bar capsule and its lens. */
export function GlassPanel({
  tone = "secondary",
  radius,
  highlight = true,
  solid = false,
  style,
  children,
  ...rest
}: ViewProps & {
  tone?: GlassTone;
  radius: number;
  highlight?: boolean;
  /** Near-opaque fill so nothing behind it reads through (tab bar). */
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { colors: c, dark } = useTheme();
  const solidBase = dark ? "#141B17" : "#F3F8F1";
  const shadow: Shadow =
    tone === "secondary" ? c.shadows.glass : c.shadows.primary;
  const rim = tone === "danger" ? c.glass.dangerRim : c.glass.rim;
  return (
    <View
      {...rest}
      style={[
        shadowStyle(shadow, solid || tone !== "secondary"),
        { borderRadius: radius },
        style,
      ]}
    >
      <View
        style={{
          flex: 1,
          borderRadius: radius,
          borderWidth: 1,
          borderColor: rgba(rim),
          // Under the rim too, so nothing shows through a solid panel.
          backgroundColor:
            solid && tone === "secondary" ? solidBase : undefined,
        }}
      >
        <GlassFill
          tone={tone}
          palette={c}
          highlight={highlight}
          radius={radius}
          solid={solid}
        />
        {children}
      </View>
    </View>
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

type Box = { x: number; y: number; width: number; height: number };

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
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { colors: c } = useTheme();
  const reduced = useReducedMotion();
  const inert = disabled || busy;
  const press = usePressGlass({ disabled: inert, onPress, reduced });
  const glassTone: GlassTone = tone === "clear" ? "secondary" : tone;
  const shadow =
    tone === "primary" || tone === "danger"
      ? c.shadows.primary
      : c.shadows.glass;
  const rim = tone === "danger" ? c.glass.dangerRim : c.glass.rim;
  const patchId = useSvgId("patch");
  const darkenTint = c.glass.darken;
  return (
    <Animated.View
      style={[
        shadowStyle(shadow, tone === "primary" || tone === "danger"),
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
        style={{
          minHeight,
          borderRadius: radius,
          borderWidth: 1,
          borderColor: rgba(rim),
        }}
      >
        <GlassFill tone={glassTone} palette={c} highlight radius={radius} />
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: radius,
              backgroundColor: darkenTint.color,
              opacity: Animated.multiply(press.darken, darkenTint.opacity),
            },
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: radius, overflow: "hidden" },
          ]}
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
}) {
  const { colors: c, styles: s } = useTheme();
  const onTint = variant === "secondary" ? c.ink : c.onprimary;
  return (
    <GlassSurface
      tone={variant}
      onPress={onPress}
      disabled={disabled}
      busy={busy}
      label={accessibilityLabel ?? children}
      minHeight={height}
      radius={height / 2}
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
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  size?: number;
  iconSize?: number;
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
}: {
  children: string;
  onPress: () => void;
  icon?: IconName;
  disabled?: boolean;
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
      style={{ alignSelf: "flex-start" }}
      contentStyle={[styles.row, { paddingHorizontal: 14, paddingVertical: 8 }]}
    >
      {icon && <Icon name={icon} color={c.ink} size={18} />}
      <Text style={[s.caption, { color: c.ink }]}>{children}</Text>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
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
