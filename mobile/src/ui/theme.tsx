import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  AccessibilityInfo,
  StyleSheet,
  useColorScheme,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import type { Appearance } from "../types";
import { PAGE, RIBBON_COLOURS, type RibbonColours } from "./ribbons";

export type Tint = { color: string; opacity: number };
export type Shadow = {
  color: string;
  opacity: number;
  radius: number;
  y: number;
  elevation: number;
};
export type GlassTints = {
  /** Clear glass fill along 135 degrees: at the start, at 55% and at the end. */
  clear: { start: Tint; middle: Tint; end: Tint };
  /** Milky glass of content cards: top to bottom, and its 1 dp border. */
  milky: { top: Tint; bottom: Tint; border: Tint };
  /** Green-tinted glass: the Result main card and the soft notice cards. */
  green: { top: Tint; bottom: Tint };
  /** Mint glass: the primary button and the selected tab. */
  mint: { top: Tint; bottom: Tint };
  /** Text and icons on mint glass. */
  onPrimary: string;
  /** Green glass of the RipeWise logo, and the mark drawn on it. */
  brand: { top: Tint; bottom: Tint };
  onBrand: { main: string; pale: Tint };
  danger: { top: Tint; bottom: Tint };
  /**
   * The solid green of the old primary button. Glass no longer uses it; the
   * History pick box (white tick on it) and the chart still read it.
   */
  primary: { top: Tint; bottom: Tint };
  /** Selected fruit chip: top to bottom, and its 1 dp border. */
  chipOn: { top: Tint; bottom: Tint; border: Tint };
  /** Switch track while on, top to bottom. */
  switchOn: { top: Tint; bottom: Tint };
  /** Switch knob, top to bottom. */
  knob: { top: Tint; bottom: Tint };
  /** Selected segment of the segmented control. */
  thumb: Tint;
  /**
   * Bottom sheet surface, and the 1 dp line along its top edge. Nearly solid:
   * the design has 0.80 and 0.76 over a blur, and with no blur behind it the
   * screen underneath showed through the sheet's text on the phone.
   */
  sheet: { fill: Tint; border: Tint };
  /** Rim colour; the opacity is the strength of the whole rim gradient. */
  rim: Tint;
  dangerRim: Tint;
  /** Band just inside the rim. */
  edge: Tint;
  /** Bright line along the top inside edge. */
  highlight: Tint;
  /** Soft glow along the bottom inside edge. */
  glow: Tint;
  /** Faint dark line at the bottom right. */
  shade: Tint;
  /** Opacity of the grain image. */
  grain: number;
  darken: Tint;
  patch: Tint;
  /** Small pills, chips and boxes: translucent fill and its 1 dp border. */
  pill: { fill: Tint; border: Tint };
  /** Icon tiles in list rows. */
  tile: Tint;
  /** Unfilled part of bars and scales. */
  track: Tint;
};

export type Palette = {
  canvas: string;
  ink: string;
  muted: string;
  accent: string;
  primary: string;
  onprimary: string;
  soft: string;
  hero: string;
  /** Opaque surface colour, read by the navigation theme. */
  card: string;
  line: string;
  border: string;
  track: string;
  off: string;
  danger: string;
  dangerbg: string;
  shine: string;
  /** The band of light that sweeps across the on-device AI label. */
  aiShine: string;
  /** Shine band for the label when its letters are the accent colour. */
  aiShineOnAccent: string;
  press: string;
  /** Label and icon of a tab that is not selected. */
  tabMuted: string;
  /** Ring of a radio that is not selected. */
  radioRing: string;
  // Older names still read by screens that have not been restyled yet.
  leaf: string;
  white: string;
  warning: string;
  error: string;
  errorSurface: string;
  /** Background ribbon colours; the values live in ribbons.ts. */
  ribbons: RibbonColours;
  glass: GlassTints;
  shadows: {
    /** Glass buttons, chips and small panels. */
    glass: Shadow;
    /** The tab bar. */
    bar: Shadow;
    /** Big clear-glass cards. */
    hero: Shadow;
    /** Content cards. */
    milky: Shadow;
    /** The bottom sheet. */
    card: Shadow;
  };
};

export const stageColors = {
  unripe: "#3E9B4F",
  turning: "#B7C736",
  ripeBanana: "#F2C230",
  ripeApple: "#D8452F",
  overripe: "#8A5A2B",
} as const;

export const radii = {
  hero: 36,
  panel: 28,
  card: 24,
  tile: 16,
  badge: 12,
  button: 28,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const palettes: { light: Palette; dark: Palette } = {
  light: {
    // The same colour the page background image is drawn on.
    canvas: PAGE.light.canvas,
    ink: "#1F3A2B",
    muted: "#58685D",
    accent: "#267447",
    primary: "#267447",
    onprimary: "#FFFFFF",
    soft: "#E4F3DE",
    hero: "#D2EBC8",
    card: "#FFFFFF",
    line: "#E8EFE5",
    border: "#D3E0D0",
    track: "#CBE0C5",
    off: "#AEBBB1",
    danger: "#9A322C",
    dangerbg: "#B3382F",
    shine: "#3FBF7F",
    // A lighter green than the label; mid rather than pale so it stays
    // readable on the white chips for the moment it passes.
    aiShine: "#55BF84",
    aiShineOnAccent: "#55BF84",
    press: "rgba(31, 58, 43, 0.07)",
    tabMuted: "#58685D",
    radioRing: "#A9BDAE",
    leaf: "#88E0A2",
    white: "#FFFFFF",
    warning: "#F4EEDB",
    error: "#9A322C",
    errorSurface: "#FFF1EB",
    ribbons: RIBBON_COLOURS.light,
    glass: {
      clear: {
        start: { color: "#FFFFFF", opacity: 0.42 },
        middle: { color: "#FFFFFF", opacity: 0.18 },
        end: { color: "#FFFFFF", opacity: 0.28 },
      },
      milky: {
        top: { color: "#FFFFFF", opacity: 0.74 },
        bottom: { color: "#FFFFFF", opacity: 0.58 },
        border: { color: "#FFFFFF", opacity: 0.8 },
      },
      green: {
        top: { color: "#E2F4DA", opacity: 0.8 },
        bottom: { color: "#CEECC4", opacity: 0.62 },
      },
      mint: {
        top: { color: "#DEF6D4", opacity: 0.56 },
        bottom: { color: "#C0EAB6", opacity: 0.36 },
      },
      onPrimary: "#14472B",
      brand: {
        top: { color: "#2C8652", opacity: 0.9 },
        bottom: { color: "#166038", opacity: 0.86 },
      },
      onBrand: { main: "#FFFFFF", pale: { color: "#88E0A2", opacity: 0.55 } },
      danger: {
        top: { color: "#B3382F", opacity: 0.94 },
        bottom: { color: "#9A322C", opacity: 0.96 },
      },
      primary: {
        top: { color: "#267447", opacity: 0.94 },
        bottom: { color: "#145A34", opacity: 0.96 },
      },
      chipOn: {
        top: { color: "#7EDAA4", opacity: 0.82 },
        bottom: { color: "#58C68C", opacity: 0.68 },
        border: { color: "#FFFFFF", opacity: 0.9 },
      },
      switchOn: {
        top: { color: "#45C489", opacity: 1 },
        bottom: { color: "#2FA56C", opacity: 1 },
      },
      knob: {
        top: { color: "#FFFFFF", opacity: 1 },
        bottom: { color: "#EEF2EE", opacity: 1 },
      },
      thumb: { color: "#FFFFFF", opacity: 1 },
      sheet: {
        fill: { color: "#FAFDF9", opacity: 0.97 },
        border: { color: "#FFFFFF", opacity: 0.9 },
      },
      rim: { color: "#FFFFFF", opacity: 1 },
      dangerRim: { color: "#FFFFFF", opacity: 0.45 },
      edge: { color: "#FFFFFF", opacity: 0.18 },
      highlight: { color: "#FFFFFF", opacity: 0.75 },
      glow: { color: "#FFFFFF", opacity: 0.22 },
      shade: { color: "#1F3A2B", opacity: 0.1 },
      grain: 0.5,
      darken: { color: "#1F3A2B", opacity: 0.1 },
      patch: { color: "#FFFFFF", opacity: 0.45 },
      pill: {
        fill: { color: "#FFFFFF", opacity: 0.7 },
        border: { color: "#FFFFFF", opacity: 1 },
      },
      tile: { color: "#E4F3DE", opacity: 1 },
      track: { color: "#1F3A2B", opacity: 0.1 },
    },
    // One shadow per surface: the design's second, tight shadow (0 2 4) is
    // left out. Radius is half the design's blur.
    shadows: {
      glass: {
        color: "#1F3A2B",
        opacity: 0.14,
        radius: 12,
        y: 10,
        elevation: 4,
      },
      bar: {
        color: "#1F3A2B",
        opacity: 0.24,
        radius: 18,
        y: 18,
        elevation: 8,
      },
      hero: {
        color: "#1F3A2B",
        opacity: 0.26,
        radius: 28,
        y: 28,
        elevation: 10,
      },
      milky: {
        color: "#1F3A2B",
        opacity: 0.14,
        radius: 16,
        y: 14,
        elevation: 3,
      },
      card: {
        color: "#1F3A2B",
        opacity: 0.07,
        radius: 16,
        y: 10,
        elevation: 2,
      },
    },
  },
  dark: {
    canvas: PAGE.dark.canvas,
    ink: "#F2F5F3",
    muted: "#9AA39D",
    accent: "#7BD79A",
    primary: "#3FAE70",
    onprimary: "#FFFFFF",
    soft: "#1A1F1C",
    hero: "#232A25",
    card: "#151817",
    line: "#222725",
    border: "#2F3632",
    track: "#2B322E",
    off: "#3C4440",
    danger: "#F0857C",
    dangerbg: "#C8463C",
    shine: "#9CF0BC",
    aiShine: "#6FE3A6",
    aiShineOnAccent: "#FFFFFF",
    press: "rgba(255, 255, 255, 0.07)",
    tabMuted: "#D9E2DC",
    radioRing: "#9AA39D",
    leaf: "#2A5A3F",
    white: "#151817",
    warning: "#2A2618",
    error: "#F0857C",
    errorSurface: "#2A1A17",
    ribbons: RIBBON_COLOURS.dark,
    glass: {
      clear: {
        start: { color: "#FFFFFF", opacity: 0.16 },
        middle: { color: "#FFFFFF", opacity: 0.06 },
        end: { color: "#FFFFFF", opacity: 0.1 },
      },
      milky: {
        top: { color: "#FFFFFF", opacity: 0.11 },
        bottom: { color: "#FFFFFF", opacity: 0.05 },
        border: { color: "#FFFFFF", opacity: 0.1 },
      },
      green: {
        top: { color: "#469668", opacity: 0.34 },
        bottom: { color: "#2C6848", opacity: 0.24 },
      },
      mint: {
        top: { color: "#60CE94", opacity: 0.44 },
        bottom: { color: "#2E9660", opacity: 0.3 },
      },
      onPrimary: "#EAFBF0",
      brand: {
        top: { color: "#60CE94", opacity: 0.42 },
        bottom: { color: "#2E9660", opacity: 0.28 },
      },
      onBrand: { main: "#FFFFFF", pale: { color: "#9CF0BC", opacity: 0.5 } },
      danger: {
        top: { color: "#C8463C", opacity: 0.94 },
        bottom: { color: "#A93A32", opacity: 0.96 },
      },
      primary: {
        top: { color: "#1F6B40", opacity: 0.94 },
        bottom: { color: "#125230", opacity: 0.96 },
      },
      chipOn: {
        top: { color: "#56C48A", opacity: 0.72 },
        bottom: { color: "#2E9660", opacity: 0.6 },
        border: { color: "#FFFFFF", opacity: 0.28 },
      },
      switchOn: {
        top: { color: "#3FAE70", opacity: 1 },
        bottom: { color: "#2B8A55", opacity: 1 },
      },
      knob: {
        top: { color: "#FFFFFF", opacity: 1 },
        bottom: { color: "#EEF2EE", opacity: 1 },
      },
      thumb: { color: "#FFFFFF", opacity: 0.18 },
      sheet: {
        fill: { color: "#121614", opacity: 0.99 },
        border: { color: "#FFFFFF", opacity: 0.22 },
      },
      rim: { color: "#FFFFFF", opacity: 0.28 },
      dangerRim: { color: "#FFFFFF", opacity: 0.3 },
      edge: { color: "#FFFFFF", opacity: 0.07 },
      highlight: { color: "#FFFFFF", opacity: 0.22 },
      glow: { color: "#FFFFFF", opacity: 0.07 },
      shade: { color: "#000000", opacity: 0.25 },
      grain: 0.2,
      darken: { color: "#000000", opacity: 0.28 },
      patch: { color: "#FFFFFF", opacity: 0.22 },
      pill: {
        fill: { color: "#FFFFFF", opacity: 0.11 },
        border: { color: "#FFFFFF", opacity: 0.14 },
      },
      tile: { color: "#FFFFFF", opacity: 0.09 },
      track: { color: "#FFFFFF", opacity: 0.12 },
    },
    shadows: {
      glass: {
        color: "#000000",
        opacity: 0.5,
        radius: 12,
        y: 10,
        elevation: 4,
      },
      bar: {
        color: "#000000",
        opacity: 0.55,
        radius: 18,
        y: 18,
        elevation: 8,
      },
      hero: {
        color: "#000000",
        opacity: 0.55,
        radius: 28,
        y: 28,
        elevation: 10,
      },
      milky: {
        color: "#000000",
        opacity: 0.4,
        radius: 16,
        y: 14,
        elevation: 3,
      },
      card: { color: "#000000", opacity: 0, radius: 0, y: 0, elevation: 0 },
    },
  },
};

// Plus Jakarta Sans faces, loaded in App.tsx. Until they load the system font is used.
export const faceNames = {
  400: "PlusJakartaSans_400Regular",
  500: "PlusJakartaSans_500Medium",
  600: "PlusJakartaSans_600SemiBold",
  700: "PlusJakartaSans_700Bold",
} as const;
type Weight = keyof typeof faceNames;

function face(weight: Weight, loaded: boolean): TextStyle {
  return loaded
    ? { fontFamily: faceNames[weight] }
    : { fontWeight: String(weight) as TextStyle["fontWeight"] };
}

export function makeStyles(palette: Palette, loaded: boolean) {
  return StyleSheet.create({
    title: {
      ...face(700, loaded),
      fontSize: 32,
      lineHeight: 40,
      letterSpacing: -0.64,
      color: palette.ink,
    },
    heading: {
      ...face(700, loaded),
      fontSize: 20,
      lineHeight: 28,
      letterSpacing: -0.4,
      color: palette.ink,
    },
    body: {
      ...face(400, loaded),
      fontSize: 16,
      lineHeight: 24,
      color: palette.ink,
    },
    button: {
      ...face(700, loaded),
      fontSize: 16,
      lineHeight: 24,
      color: palette.ink,
    },
    secondary: {
      ...face(400, loaded),
      fontSize: 14,
      lineHeight: 20,
      color: palette.muted,
    },
    caption: {
      ...face(500, loaded),
      fontSize: 12,
      lineHeight: 16,
      color: palette.muted,
    },
    label: {
      ...face(700, loaded),
      fontSize: 12,
      lineHeight: 16,
      color: palette.accent,
    },
    /** 13/600 chip text. */
    chip: {
      ...face(600, loaded),
      fontSize: 13,
      lineHeight: 18,
      color: palette.ink,
    },
    /** 11 px tab-bar label; weight is set by the caller (700 or 600). */
    tabLabel: {
      ...face(600, loaded),
      fontSize: 11,
      lineHeight: 14,
      color: palette.muted,
    },
    /** 22/700 block title. */
    titleSm: {
      ...face(700, loaded),
      fontSize: 22,
      lineHeight: 28,
      letterSpacing: -0.44,
      color: palette.ink,
    },
    /** 26/700 block title. */
    titleMd: {
      ...face(700, loaded),
      fontSize: 26,
      lineHeight: 32,
      letterSpacing: -0.52,
      color: palette.ink,
    },
  });
}
export type ThemeStyles = ReturnType<typeof makeStyles>;

/**
 * Shadow props for iOS. Android elevation is only added for opaque surfaces:
 * under a translucent view it draws an inset, sharp-cornered patch.
 */
export function shadowStyle(shadow: Shadow, opaque = false): ViewStyle {
  return {
    shadowColor: shadow.color,
    shadowOpacity: shadow.opacity,
    shadowRadius: shadow.radius,
    shadowOffset: { width: 0, height: shadow.y },
    elevation: opaque ? shadow.elevation : 0,
  };
}

export type Theme = {
  colors: Palette;
  styles: ThemeStyles;
  dark: boolean;
  fontsLoaded: boolean;
};

function buildTheme(dark: boolean, fontsLoaded: boolean): Theme {
  const colorsForTheme = dark ? palettes.dark : palettes.light;
  return {
    colors: colorsForTheme,
    styles: makeStyles(colorsForTheme, fontsLoaded),
    dark,
    fontsLoaded,
  };
}

const ThemeContext = createContext<Theme>(buildTheme(false, false));

export function ThemeProvider({
  appearance,
  fontsLoaded,
  children,
}: {
  appearance: Appearance;
  fontsLoaded: boolean;
  children: React.ReactNode;
}) {
  const scheme = useColorScheme();
  const dark =
    appearance === "dark" || (appearance === "system" && scheme === "dark");
  const value = useMemo(
    () => buildTheme(dark, fontsLoaded),
    [dark, fontsLoaded],
  );
  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

export function useReducedMotion() {
  // Starts as "motion allowed" and is corrected once the system setting is read.
  // Starting as reduced would make entrance animations start hidden and then flip.
  const [reduced, setReduced] = useState(false);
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
