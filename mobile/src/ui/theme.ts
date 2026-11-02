import { Platform, StyleSheet } from "react-native";

export const colors = {
  canvas: "#F7FAF5",
  ink: "#203A2C",
  leaf: "#88E0A2",
  accent: "#267447",
  muted: "#58685D",
  soft: "#E4F3DE",
  border: "#DAE6D8",
  white: "#FFFFFF",
  warning: "#F4EEDB",
  error: "#9A322C",
  errorSurface: "#FFF1EB",
};

export const font = Platform.OS === "android" ? "Roboto" : undefined;

export const styles = StyleSheet.create({
  title: {
    fontFamily: font,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: "700",
    color: colors.ink,
  },
  heading: {
    fontFamily: font,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "700",
    color: colors.ink,
  },
  body: { fontFamily: font, fontSize: 16, lineHeight: 24, color: colors.ink },
  secondary: {
    fontFamily: font,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  label: {
    fontFamily: font,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
    color: colors.accent,
    letterSpacing: 0.5,
  },
});
