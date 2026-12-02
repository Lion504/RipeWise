import React from "react";
import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { GlassPanel } from "./glass";
import { LOGO_MARK } from "./logoMark";
import { useTheme } from "./theme";

/**
 * RipeWise logo: the mark (pale ring, white partial ring and a leaf) on a
 * green glass tile. The tile is painted glass like the buttons, so the page
 * background shows through it, blurred; the app icon is the same tile on the
 * dark ribbons (scripts/render-icons.js).
 */
export function RipeWiseLogo({ size = 34 }: { size?: number }) {
  const { colors: c } = useTheme();
  const { ring, arc, leaf, bounds } = LOGO_MARK;
  const mark = Math.round(size * 0.65);
  const on = c.glass.onBrand;
  return (
    <GlassPanel
      tone="brand"
      painted
      // No top highlight or bottom-right shade line: on this small dark tile
      // they sit a little inside the edge and leave the weaker rim outside
      // them looking like a second outline along the top and right.
      highlight={false}
      radius={Math.round(size * 0.28)}
      style={{ width: size, height: size }}
      accessible={false}
    >
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Svg
          width={mark}
          height={mark}
          viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`}
          accessible={false}
        >
          <Circle
            cx={ring.cx}
            cy={ring.cy}
            r={ring.r}
            stroke={on.pale.color}
            strokeWidth={ring.width}
            fill="none"
            opacity={on.pale.opacity}
          />
          <Circle
            cx={ring.cx}
            cy={ring.cy}
            r={ring.r}
            stroke={on.main}
            strokeWidth={ring.width}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={[...arc.dash]}
            transform={`rotate(${arc.rotate} ${ring.cx} ${ring.cy})`}
          />
          <Path d={leaf} fill={on.main} />
        </Svg>
      </View>
    </GlassPanel>
  );
}
