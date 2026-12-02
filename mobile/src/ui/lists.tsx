import React, { useEffect, useRef, type ReactNode } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useAppController } from "../controller";
import { Icon, type IconName } from "./icons";
import { GlassButton, GlassCard, pillSurface } from "./glass";
import { ShineLabel } from "./shineLabel";
import { rgba, uprightGradient } from "./glassFill";
import { faceNames, shadowStyle, useReducedMotion, useTheme } from "./theme";

// Shared building blocks for the data and support screens: grouped list cards,
// list rows, a glass segmented control, a switch, info lines, empty states.

/** Text style with an exact weight, using the loaded font face when there is one. */
export function useType() {
  const { fontsLoaded, colors: c } = useTheme();
  return (
    weight: 400 | 500 | 600 | 700,
    size: number,
    lineHeight: number,
    color: string = c.ink,
  ): TextStyle => ({
    ...(fontsLoaded
      ? { fontFamily: faceNames[weight] }
      : { fontWeight: String(weight) as TextStyle["fontWeight"] }),
    fontSize: size,
    lineHeight,
    color,
  });
}

/** Small label above a group: sentence case, muted. */
export function SectionLabel({ children }: { children: string }) {
  const { colors: c } = useTheme();
  const type = useType();
  return (
    <Text
      accessibilityRole="header"
      style={[type(700, 13, 18, c.muted), { paddingLeft: 4 }]}
    >
      {children}
    </Text>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { colors: c } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: c.border,
        marginLeft: inset,
      }}
    />
  );
}

/** Children with fragments expanded, so every real row gets its own divider. */
function flattenRows(children: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  React.Children.toArray(children).forEach((child) => {
    if (
      React.isValidElement<{ children?: ReactNode }>(child) &&
      child.type === React.Fragment
    )
      out.push(...flattenRows(child.props.children));
    else if (child) out.push(child);
  });
  return out;
}

/** Glass list card; children are separated by hairlines. */
export function GroupedCard({
  children,
  style,
  inset = 16,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  inset?: number;
}) {
  const rows = flattenRows(children);
  return (
    <GlassCard style={[{ overflow: "hidden" }, style]}>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 && <Divider inset={inset} />}
          {row}
        </View>
      ))}
    </GlassCard>
  );
}

/** 40 px rounded tile holding an icon (radius 12). */
export function IconTile({
  icon,
  size = 40,
  radius = 12,
  danger = false,
}: {
  icon: IconName;
  size?: number;
  radius?: number;
  danger?: boolean;
}) {
  const { colors: c } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: rgba(c.glass.tile),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon
        name={icon}
        size={size >= 52 ? 26 : 22}
        color={danger ? c.danger : c.accent}
      />
    </View>
  );
}

/** One row of a grouped card: tile icon, title, sub-line, optional end element. */
export function ListRow({
  icon,
  title,
  sub,
  onPress,
  trailing,
  chevron,
  danger = false,
  disabled = false,
  external = false,
  expanded,
}: {
  icon?: IconName;
  title: string;
  sub?: string;
  onPress?: () => void;
  trailing?: ReactNode;
  chevron?: boolean;
  danger?: boolean;
  disabled?: boolean;
  external?: boolean;
  expanded?: boolean;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  const showChevron = chevron ?? (!!onPress && !trailing);
  const body = (
    <>
      {icon && <IconTile icon={icon} danger={danger} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type(600, 16, 22, danger ? c.danger : c.ink)}>
          {title}
        </Text>
        {sub ? <Text style={type(400, 14, 20, c.muted)}>{sub}</Text> : null}
      </View>
      {trailing}
      {external ? (
        <Icon name="link" size={18} color={c.accent} />
      ) : showChevron ? (
        <Icon name="chevron" size={20} color={c.muted} />
      ) : null}
    </>
  );
  const frame: ViewStyle = {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    opacity: disabled ? 0.55 : 1,
  };
  if (!onPress) return <View style={frame}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sub ? `${title}. ${sub}` : title}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [frame, pressed && { backgroundColor: c.press }]}
    >
      {body}
    </Pressable>
  );
}

/** Row with a radio mark on the right, used for single-choice lists. */
export function RadioRow({
  title,
  sub,
  icon,
  checked,
  disabled = false,
  onPress,
  titleNode,
}: {
  title: string;
  sub: string;
  icon: IconName;
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
  /** Replaces the visible title (the accessibility label still uses `title`). */
  titleNode?: ReactNode;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${title}. ${sub}`}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 72,
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          paddingHorizontal: 16,
          paddingVertical: 12,
          opacity: disabled ? 0.55 : 1,
        },
        pressed && { backgroundColor: c.press },
      ]}
    >
      <IconTile icon={icon} />
      <View style={{ flex: 1, gap: 2 }}>
        {titleNode ?? <Text style={type(600, 16, 22)}>{title}</Text>}
        <Text style={type(400, 14, 20, c.muted)}>{sub}</Text>
      </View>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: checked ? c.primary : c.radioRing,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {checked && (
          <View
            style={{
              width: 12,
              height: 12,
              borderRadius: 6,
              backgroundColor: c.primary,
            }}
          />
        )}
      </View>
    </Pressable>
  );
}

/**
 * Glass segmented control: a milky glass track like the cards, with the
 * selected segment as a raised white glass thumb.
 */
export function GlassSegmented<T extends string>({
  options,
  value,
  onChange,
  label,
  disabled = false,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <GlassCard
      radius={20}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        padding: 4,
        gap: 4,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {options.map((option) => (
        <SegmentItem
          key={option.value}
          label={option.label}
          selected={option.value === value}
          disabled={disabled}
          onPress={() => onChange(option.value)}
        />
      ))}
    </GlassCard>
  );
}

function SegmentItem({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  const reduced = useReducedMotion();
  const fade = useRef(new Animated.Value(selected ? 1 : 0)).current;
  useEffect(() => {
    const animation = Animated.timing(fade, {
      toValue: selected ? 1 : 0,
      duration: reduced ? 0 : 200,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [selected, reduced, fade]);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 44,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: fade,
            borderRadius: 16,
            backgroundColor: rgba(c.glass.thumb),
          },
          // Solid white in light, where it needs a shadow to stand out on the
          // milky track. The shadow is a box shadow, not an Android elevation:
          // an elevation lifts the thumb over its own label when the theme
          // changes while the screen is open. See-through in dark, where a
          // shadow would show through it (see shadowStyle).
          c.glass.thumb.opacity >= 1
            ? {
                boxShadow: [
                  {
                    offsetX: 0,
                    offsetY: 2,
                    blurRadius: 5,
                    color: "rgba(31, 58, 43, 0.16)",
                  },
                ],
              }
            : shadowStyle({
                color: c.ink,
                opacity: 0.3,
                radius: 5,
                y: 2,
                elevation: 0,
              }),
        ]}
      />
      <Text
        numberOfLines={1}
        style={[
          type(selected ? 700 : 600, 14, 20, selected ? c.ink : c.muted),
          { textAlign: "center", paddingHorizontal: 6 },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Switch: 52 x 44 hit area, 32 high track, white knob. The green of the "on"
 * track fades in over the grey one while the knob slides.
 */
export function GlassSwitch({
  value,
  onChange,
  label,
  disabled = false,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const { colors: c } = useTheme();
  const g = c.glass;
  const reduced = useReducedMotion();
  const move = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    const animation = Animated.timing(move, {
      toValue: value ? 1 : 0,
      duration: reduced ? 0 : 200,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [value, reduced, move]);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={{
        width: 52,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <View
        style={{
          width: 52,
          height: 32,
          borderRadius: 16,
          padding: 3,
          backgroundColor: c.off,
          justifyContent: "center",
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: 16,
              opacity: move,
              backgroundImage: uprightGradient(
                g.switchOn.top,
                g.switchOn.bottom,
              ),
            },
          ]}
        />
        <Animated.View
          style={[
            {
              width: 26,
              height: 26,
              borderRadius: 13,
              // The flat colour sits under the gradient, so the knob is opaque.
              backgroundColor: g.knob.top.color,
              backgroundImage: uprightGradient(g.knob.top, g.knob.bottom),
              transform: [
                {
                  translateX: move.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, 20],
                  }),
                },
              ],
            },
            shadowStyle(
              {
                color: "#000000",
                opacity: 0.25,
                radius: 3,
                y: 1,
                elevation: 2,
              },
              true,
            ),
          ]}
        />
      </View>
    </Pressable>
  );
}

/** The one small grey line of a screen: info icon plus text. */
export function InfoLine({ children }: { children: string }) {
  const { colors: c } = useTheme();
  const type = useType();
  return (
    <View
      style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}
      accessible
    >
      <View style={{ marginTop: 2 }}>
        <Icon name="info" size={16} color={c.muted} />
      </View>
      <Text style={[type(400, 13, 18, c.muted), { flex: 1 }]}>{children}</Text>
    </View>
  );
}

/** Small pill that says where results come from (shown for non-phone modes). */
export function ModePill() {
  const { mode } = useAppController();
  const { colors: c } = useTheme();
  const type = useType();
  const focused = useIsFocused();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        ...pillSurface(c),
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 6,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      }}
    >
      {mode === "phone" ? (
        <ShineLabel
          text="On-device AI"
          textStyle={type(600, 13, 18)}
          iconColor={c.accent}
          active={focused}
        />
      ) : (
        <Text style={type(600, 13, 18)}>
          {mode === "preview" ? "Preview mode" : "Laptop server"}
        </Text>
      )}
    </View>
  );
}

/** Empty state card: tile icon, title, line of text, optional primary button. */
export function EmptyCard({
  icon,
  title,
  children,
  action,
  label,
  compact = false,
}: {
  icon: IconName;
  title: string;
  children: string;
  action?: () => void;
  label?: string;
  compact?: boolean;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  return (
    <GlassCard
      style={{
        alignItems: "center",
        gap: compact ? 10 : 14,
        paddingVertical: compact ? 24 : 32,
        paddingHorizontal: 20,
      }}
    >
      <IconTile
        icon={icon}
        size={compact ? 52 : 56}
        radius={compact ? 16 : 18}
      />
      <Text
        accessibilityRole="header"
        style={[type(700, compact ? 16 : 18, 24), { textAlign: "center" }]}
      >
        {title}
      </Text>
      <Text style={[type(400, 14, 20, c.muted), { textAlign: "center" }]}>
        {children}
      </Text>
      {action && label && (
        <View style={{ alignSelf: "stretch", marginTop: 6 }}>
          <GlassButton icon="camera" onPress={action}>
            {label}
          </GlassButton>
        </View>
      )}
    </GlassCard>
  );
}
