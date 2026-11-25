import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { useTheme } from "./theme";

/**
 * Page background: the canvas colour with two or three very soft green glows.
 * The SVG uses a 100 x 100 box stretched to the screen, so glow positions and
 * sizes are percentages of the screen, as in the design.
 */
export function Backdrop() {
  const { colors: c } = useTheme();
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
    </View>
  );
}
