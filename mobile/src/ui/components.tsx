import React, { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  AccessibilityInfo,
  Alert,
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
import { colors, styles } from "./theme";
import { Icon, type IconName } from "./icons";

export type DisplayError = {
  code: string;
  message: string;
  retryable: boolean;
};

export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduced;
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
}: {
  children: ReactNode;
  header: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  avoidKeyboard?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const content = (
    <SafeAreaView edges={["top", "left", "right"]} style={local.safe}>
      <View style={local.headerWidth}>{header}</View>
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            local.scroll,
            { paddingBottom: Math.max(24, insets.bottom + 16) },
          ]}
        >
          <View style={[local.content, contentStyle]}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[local.content, { flex: 1 }, contentStyle]}>
          {children}
        </View>
      )}
    </SafeAreaView>
  );
  return avoidKeyboard && Platform.OS === "android" ? (
    <KeyboardAvoidingView behavior="height" style={local.safe}>
      {content}
    </KeyboardAvoidingView>
  ) : (
    content
  );
}

export function Header({
  title,
  back,
  help,
  settings,
  more,
}: {
  title: string;
  back?: () => void;
  help?: () => void;
  settings?: () => void;
  more?: () => void;
}) {
  return (
    <View style={local.header}>
      {back ? (
        <IconButton icon="back" label="Go back" onPress={back} filled />
      ) : (
        <View style={local.brand}>
          <Icon name="leaf" color={colors.ink} size={22} />
        </View>
      )}
      <Text style={[styles.heading, { flex: 1, fontSize: 20 }]}>{title}</Text>
      {settings && (
        <IconButton icon="settings" label="Settings" onPress={settings} />
      )}
      {more && (
        <IconButton icon="more" label="Assessment actions" onPress={more} />
      )}
      {help && (
        <IconButton
          icon="help"
          label="Help and frequently asked questions"
          onPress={help}
        />
      )}
    </View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  filled = false,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  filled?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        local.iconButton,
        filled && { backgroundColor: colors.soft },
        pressed && local.pressed,
        disabled && local.disabled,
      ]}
    >
      <Icon name={icon} />
    </Pressable>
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
}: {
  children: string;
  onPress: () => void;
  secondary?: boolean;
  busy?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  icon?: IconName;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        local.button,
        secondary && local.secondaryButton,
        destructive && {
          backgroundColor: colors.errorSurface,
          borderColor: colors.error,
        },
        pressed && local.pressed,
        (disabled || busy) && local.disabled,
      ]}
    >
      {busy && <ActivityIndicator color={colors.ink} />}
      {icon && <Icon name={icon} />}
      <Text
        style={[
          styles.body,
          { fontWeight: "700", textAlign: "center", flexShrink: 1 },
          destructive && { color: colors.error },
        ]}
      >
        {children}
      </Text>
    </Pressable>
  );
}

export function Badge({
  children,
  warning = false,
}: {
  children: string;
  warning?: boolean;
}) {
  return (
    <View style={[local.badge, warning && { backgroundColor: colors.warning }]}>
      <Text style={[styles.label, { letterSpacing: 0, color: colors.ink }]}>
        {children}
      </Text>
    </View>
  );
}

export function Card({
  children,
  soft = false,
  style,
}: {
  children: ReactNode;
  soft?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[local.card, soft && { backgroundColor: colors.soft }, style]}>
      {children}
    </View>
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
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [local.row, pressed && local.pressed]}
    >
      <View style={local.iconBadge}>
        <Icon name={icon} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.body, { fontWeight: "700" }]}>{title}</Text>
        {subtitle && <Text style={styles.secondary}>{subtitle}</Text>}
      </View>
      <Icon name="chevron" size={20} />
    </Pressable>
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
  return (
    <Card style={{ backgroundColor: colors.errorSurface, gap: 12 }}>
      <Text
        accessibilityRole="alert"
        style={[styles.body, { color: colors.error }]}
      >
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
  return (
    <View style={local.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.body}>{label}</Text>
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
  return (
    <Card soft style={{ padding: 24, gap: 16 }}>
      <Icon name={icon} size={36} />
      <Text style={styles.heading}>{title}</Text>
      <Text style={styles.body}>{children}</Text>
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
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void openSource(url)}
      style={({ pressed }) => [local.source, pressed && local.pressed]}
    >
      <Text style={[styles.secondary, { color: colors.accent, flex: 1 }]}>
        {title}
      </Text>
      <Icon name="link" size={20} />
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
  safe: { flex: 1, backgroundColor: colors.canvas },
  headerWidth: { width: "100%", maxWidth: 720, alignSelf: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    minHeight: 64,
  },
  brand: {
    backgroundColor: colors.leaf,
    borderRadius: 12,
    marginHorizontal: 8,
    width: 34,
    height: 34,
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
  iconButton: {
    width: 48,
    minHeight: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  button: {
    minHeight: 52,
    backgroundColor: colors.leaf,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 20,
    justifyContent: "center",
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    borderWidth: 1,
    borderColor: colors.leaf,
  },
  secondaryButton: {
    backgroundColor: colors.white,
    borderColor: colors.border,
  },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: colors.soft,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  card: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    padding: 20,
    gap: 12,
  },
  row: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.65 },
  disabled: { opacity: 0.5 },
  loading: { paddingVertical: 32, gap: 12, alignItems: "center" },
  source: {
    minHeight: 52,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
});
