import React from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";

/** RipeWise mark: green tile, pale ring, white partial ring and a leaf. */
export function RipeWiseLogo({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessible={false}>
      <Rect width={48} height={48} rx={13} fill="#267447" />
      <Circle
        cx={24}
        cy={27}
        r={11}
        stroke="#88E0A2"
        strokeWidth={4.5}
        fill="none"
        opacity={0.45}
      />
      <Circle
        cx={24}
        cy={27}
        r={11}
        stroke="#FFFFFF"
        strokeWidth={4.5}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={[48, 100]}
        transform="rotate(-90 24 27)"
      />
      <Path d="M24 14c0-5 3-8 8-8 0 5-3 8-8 8z" fill="#FFFFFF" />
    </Svg>
  );
}
