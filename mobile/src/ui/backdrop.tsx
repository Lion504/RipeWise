import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  Defs,
  Ellipse,
  FeGaussianBlur,
  Filter,
  G,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";
import { useTheme } from "./theme";
import {
  CALM_BLUR,
  RIBBON_BOX,
  ribbonStrokes,
  type RibbonVariant,
} from "./ribbons";

/**
 * Page background: the canvas colour, two or three very soft green glows and
 * the ribbons on top. "home" draws the striped ribbons with hairlines; "calm"
 * (every other screen) draws fewer, paler bands, slightly blurred.
 *
 * The glow SVG uses a 100 x 100 box stretched to the screen, so glow positions
 * and sizes are percentages of the screen, as in the design. The ribbon SVG
 * uses the 390 x 844 design frame, scaled to cover the screen.
 */
export function Backdrop({ variant = "calm" }: { variant?: RibbonVariant }) {
  const { colors: c } = useTheme();
  const strokes = useMemo(
    () => ribbonStrokes(variant, c.ribbons),
    [variant, c.ribbons],
  );
  const blurred = variant === "calm";
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[StyleSheet.absoluteFill, { backgroundColor: c.canvas }]}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        accessible={false}
      >
        <Defs>
          {c.glows.map((glow, i) => (
            <RadialGradient key={i} id={`glow${i}`} cx="0.5" cy="0.5" r="0.5">
              <Stop
                offset="0"
                stopColor={glow.color}
                stopOpacity={glow.alpha}
              />
              <Stop offset="0.72" stopColor={glow.color} stopOpacity={0} />
              <Stop offset="1" stopColor={glow.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {c.glows.map((glow, i) => (
          <Ellipse
            key={i}
            cx={glow.cx}
            cy={glow.cy}
            rx={glow.rx}
            ry={glow.ry}
            fill={`url(#glow${i})`}
          />
        ))}
      </Svg>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox={`0 0 ${RIBBON_BOX.width} ${RIBBON_BOX.height}`}
        preserveAspectRatio="xMidYMid slice"
        accessible={false}
      >
        {blurred && (
          <Defs>
            {/* The region is the whole drawing plus a margin, so the blur is
                not cut off at the screen edges. */}
            <Filter
              id="ribbonBlur"
              filterUnits="userSpaceOnUse"
              x="-10%"
              y="-10%"
              width="120%"
              height="120%"
            >
              <FeGaussianBlur stdDeviation={CALM_BLUR} />
            </Filter>
          </Defs>
        )}
        <G filter={blurred ? "url(#ribbonBlur)" : undefined}>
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
    </View>
  );
}
