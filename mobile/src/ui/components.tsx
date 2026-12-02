import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { AppError } from "../services";
import { useReducedMotion, useTheme } from "./theme";
import { Icon, type IconName } from "./icons";
import { GlassButton, GlassCard, GlassIconButton } from "./glass";
import { RipeWiseLogo } from "./logo";
import {
  Backdrop,
  SCREEN_RISE,
  SceneContext,
  ScrollContext,
  settleGlass,
  showBackdrop,
} from "./backdrop";
import type { RibbonVariant } from "./ribbons";

export { useReducedMotion } from "./theme";

export type DisplayError = {
  code: string;
  message: string;
  retryable: boolean;
};

/** Bottom space the floating tab bar takes up; provided by the tab navigator. */
export const TabSpaceContext = createContext(0);
export function useTabBarSpace() {
  return useContext(TabSpaceContext);
}

export function displayError(error: unknown): DisplayError {
  return error instanceof AppError
    ? { code: error.code, message: error.message, retryable: error.retryable }
    : {
        code: "UNKNOWN",
        message: "Something went wrong. Please try again later.",
        retryable: false,
      };
}

export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{
    data?: T;
    loading: boolean;
    error?: DisplayError;
  }>({ loading: true });
  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      setState({ loading: true });
      load(controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setState({ data, loading: false });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            setState({ error: displayError(error), loading: false });
        });
      return () => controller.abort();
    }, [load, revision]),
  );
  return { ...state, refresh: () => setRevision((value) => value + 1) };
}

export function Screen({
  children,
  header,
  scroll = true,
  contentStyle,
  avoidKeyboard = false,
  fill = false,
  footer,
  backdrop = "calm",
}: {
  children: ReactNode;
  header: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Background ribbons: "home" is the striped version, used by Home only. */
  backdrop?: RibbonVariant;
  /** Children fill the area between header and tab bar (scrolls if too tall). */
  fill?: boolean;
  /** Pinned above the tab bar (or the bottom edge), e.g. a selection bar. */
  footer?: ReactNode;
  avoidKeyboard?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const { colors: c } = useTheme();
  const reduced = useReducedMotion();
  const enter = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const rise = useMemo(
    () =>
      enter.interpolate({
        inputRange: [0, 1],
        outputRange: [SCREEN_RISE, 0],
      }),
    [enter],
  );
  // The screen fades in and rises 12 px once; the navigator itself does not
  // animate, so two screens are never drawn on top of each other.
  useEffect(() => {
    if (reduced) {
      enter.setValue(1);
      settleGlass();
      return;
    }
    const animation = Animated.timing(enter, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    });
    // Painted glass measures its place again once the screen has come to rest.
    animation.start(({ finished }) => {
      if (finished) settleGlass();
    });
    return () => animation.stop();
  }, [enter, reduced]);
  // The tab bar is shared by all tabs: tell it which ribbons are behind it.
  useFocusEffect(
    useCallback(() => {
      showBackdrop(backdrop);
    }, [backdrop]),
  );
  // Glass inside the screen finds its place on the background from the view
  // that holds it, and holds the background still against the entrance rise
  // and against scrolling.
  const root = useRef<React.ComponentRef<typeof View>>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const scrollY = useRef(new Animated.Value(0)).current;
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
      }),
    [scrollY],
  );
  const scene = useMemo(
    () => ({ variant: backdrop, root, size, rise }),
    [backdrop, size, rise],
  );
  // Inside the tabs, tabSpace already includes the bottom inset.
  // With a footer, the scroll area ends where the footer begins (a normal
  // column layout, no measuring), and the footer sits 12 px above the tab bar.
  // The footer is see-through over the page background, so nothing is drawn
  // over the seam: content is cut off 12 px above the footer's button.
  const footerBottom = (tabSpace > 0 ? tabSpace : insets.bottom) + 12;
  const bottomSpace = footer
    ? 12
    : tabSpace > 0
      ? tabSpace + 20
      : Math.max(24, insets.bottom + 16);
  const content = (
    <Animated.View
      style={[
        local.safe,
        {
          opacity: enter,
          transform: [{ translateY: rise }],
        },
      ]}
    >
      <SafeAreaView edges={["top", "left", "right"]} style={local.safe}>
        <View style={local.headerWidth}>{header}</View>
        {scroll ? (
          <Animated.ScrollView
            keyboardShouldPersistTaps="handled"
            // Painted glass inside the scroll area follows the scroll.
            onScroll={onScroll}
            scrollEventThrottle={1}
            contentContainerStyle={[
              local.scroll,
              {
                paddingBottom: bottomSpace,
              },
            ]}
          >
            <ScrollContext.Provider value={scrollY}>
              <View
                style={[local.content, fill && { flexGrow: 1 }, contentStyle]}
              >
                {children}
              </View>
            </ScrollContext.Provider>
          </Animated.ScrollView>
        ) : (
          <View
            style={[
              local.content,
              { flex: 1, paddingBottom: bottomSpace },
              contentStyle,
            ]}
          >
            {children}
          </View>
        )}
        {footer && (
          <View
            style={{
              width: "100%",
              maxWidth: 640,
              alignSelf: "center",
              paddingHorizontal: 24,
              paddingTop: 12,
              paddingBottom: footerBottom,
            }}
          >
            {footer}
          </View>
        )}
      </SafeAreaView>
    </Animated.View>
  );
  // Each screen carries its own opaque backdrop, so the previous screen and the
  // tab bar never show through during a push, pop or tab change.
  return (
    <View
      ref={root}
      collapsable={false}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize((old) =>
          old && old.width === width && old.height === height
            ? old
            : { width, height },
        );
      }}
      style={[local.safe, { backgroundColor: c.canvas }]}
    >
      <Backdrop variant={backdrop} />
      <SceneContext.Provider value={scene}>
        {avoidKeyboard && Platform.OS === "android" ? (
          <KeyboardAvoidingView behavior="height" style={local.safe}>
            {content}
          </KeyboardAvoidingView>
        ) : (
          content
        )}
      </SceneContext.Provider>
    </View>
  );
}

/**
 * Screen header. The top-level header shows the RipeWise logo; screens with a
 * back action show the arrow. There is no help button in headers. The header
 * does not scroll, so its buttons are painted glass.
 */
export function Header({
  title,
  back,
  settings,
  more,
}: {
  title: string;
  back?: () => void;
  settings?: () => void;
  more?: () => void;
}) {
  const { styles: s } = useTheme();
  return (
    <View style={local.header}>
      {back ? (
        <IconButton
          icon="back"
          label="Go back"
          onPress={back}
          size={40}
          iconSize={21}
          painted
        />
      ) : (
        <View style={local.brand}>
          <RipeWiseLogo size={32} />
        </View>
      )}
      <Text
        accessibilityRole="header"
        style={[s.heading, { flex: 1, fontSize: 20 }]}
      >
        {title}
      </Text>
      {settings && (
        <IconButton
          icon="settings"
          label="Settings"
          onPress={settings}
          size={40}
          iconSize={20}
          painted
        />
      )}
      {more && (
        <IconButton
          icon="more"
          label="Assessment actions"
          onPress={more}
          size={40}
          iconSize={22}
          painted
        />
      )}
    </View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  size,
  iconSize,
  painted = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Kept for existing callers; the glass style replaces the filled look. */
  filled?: boolean;
  disabled?: boolean;
  size?: number;
  iconSize?: number;
  /** Painted glass; only for buttons that do not scroll with the content. */
  painted?: boolean;
}) {
  return (
    <GlassIconButton
      icon={icon}
      label={label}
      onPress={onPress}
      disabled={disabled}
      size={size}
      iconSize={iconSize}
      painted={painted}
    />
  );
}

export function Button({
  children,
  onPress,
  secondary = false,
  busy = false,
  disabled = false,
  destructive = false,
  icon,
  painted = false,
}: {
  children: string;
  onPress: () => void;
  secondary?: boolean;
  busy?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  icon?: IconName;
  /**
   * Painted glass: draws a blurred copy of the page background behind the
   * button. Only for buttons that sit still over the background.
   */
  painted?: boolean;
}) {
  // The primary button is mint glass; GlassButton picks the dark green text
  // and icon colour that goes with it (white stays on the red danger button).
  return (
    <GlassButton
      variant={destructive ? "danger" : secondary ? "secondary" : "primary"}
      onPress={onPress}
      busy={busy}
      disabled={disabled}
      icon={icon}
      painted={painted}
    >
      {children}
    </GlassButton>
  );
}

export function Badge({
  children,
  warning = false,
}: {
  children: string;
  warning?: boolean;
}) {
  const { colors: c, styles: s } = useTheme();
  return (
    <View
      style={[local.badge, { backgroundColor: warning ? c.warning : c.soft }]}
    >
      <Text style={[s.caption, { color: c.ink }]}>{children}</Text>
    </View>
  );
}

/**
 * A padded glass card. `soft` is the green-tinted glass, for notices; `fill`
 * replaces the glass with a flat colour.
 */
export function Card({
  children,
  soft = false,
  fill,
  style,
}: {
  children: ReactNode;
  soft?: boolean;
  fill?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <GlassCard
      tone={soft ? "green" : "milky"}
      fill={fill}
      style={[local.card, style]}
    >
      {children}
    </GlassCard>
  );
}

export function RowAction({
  title,
  subtitle,
  icon,
  onPress,
}: {
  title: string;
  subtitle?: string;
  icon: IconName;
  onPress: () => void;
}) {
  const { colors: c, styles: s } = useTheme();
  return (
    <GlassCard
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={onPress}
      style={local.row}
    >
      <View style={[local.iconBadge, { backgroundColor: c.soft }]}>
        <Icon name={icon} color={c.accent} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[s.button]}>{title}</Text>
        {subtitle && <Text style={s.secondary}>{subtitle}</Text>}
      </View>
      <Icon name="chevron" size={20} color={c.muted} />
    </GlassCard>
  );
}

export function ErrorPanel({
  error,
  retry,
  connection,
}: {
  error: DisplayError;
  retry?: () => void;
  connection?: () => void;
}) {
  const { colors: c, styles: s } = useTheme();
  return (
    <Card fill={c.errorSurface}>
      <Text accessibilityRole="alert" style={[s.body, { color: c.error }]}>
        {error.message}
      </Text>
      {error.retryable && retry && (
        <Button secondary onPress={retry}>
          Try again
        </Button>
      )}
      {connection && (
        <Button secondary onPress={connection}>
          Check connection
        </Button>
      )}
    </Card>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  const { colors: c, styles: s } = useTheme();
  return (
    <View style={local.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={c.accent} />
      <Text style={s.body}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  title,
  children,
  action,
  label,
  icon = "history",
}: {
  title: string;
  children: string;
  action: () => void;
  label: string;
  icon?: IconName;
}) {
  const { styles: s } = useTheme();
  return (
    <Card soft style={{ padding: 24, gap: 16 }}>
      <Icon name={icon} size={36} />
      <Text style={s.heading}>{title}</Text>
      <Text style={s.body}>{children}</Text>
      <Button onPress={action}>{label}</Button>
    </Card>
  );
}

export async function openSource(url: string) {
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol))
      throw new Error("Invalid source");
    await Linking.openURL(url);
  } catch {
    Alert.alert("Source unavailable", "This source link could not be opened.");
  }
}

export function SourceLink({ title, url }: { title: string; url: string }) {
  const { colors: c, styles: s } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void openSource(url)}
      style={({ pressed }) => [local.source, pressed && local.pressed]}
    >
      <Text style={[s.secondary, { color: c.accent, flex: 1 }]}>{title}</Text>
      <Icon name="link" size={20} color={c.accent} />
    </Pressable>
  );
}

export function readableDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

const local = StyleSheet.create({
  safe: { flex: 1 },
  headerWidth: { width: "100%", maxWidth: 720, alignSelf: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 12,
    minHeight: 64,
  },
  brand: {
    width: 32,
    height: 32,
    justifyContent: "center",
    alignItems: "center",
  },
  scroll: { flexGrow: 1, alignItems: "center", paddingBottom: 24 },
  content: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    padding: 24,
    gap: 20,
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  card: { padding: 20, gap: 12 },
  row: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 16,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.65 },
  loading: { paddingVertical: 32, gap: 12, alignItems: "center" },
  source: {
    minHeight: 52,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
});
