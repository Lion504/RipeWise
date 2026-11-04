import React from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { colors } from "./theme";

export type IconName =
  | "camera"
  | "history"
  | "facts"
  | "back"
  | "chevron"
  | "help"
  | "eye"
  | "more"
  | "link"
  | "leaf"
  | "check"
  | "sun"
  | "settings"
  | "laptop"
  | "close"
  | "trash"
  | "info";

const paths: Record<IconName, string> = {
  camera: "M3 7h4l2-3h6l2 3h4v13H3z",
  history: "M4 8a9 9 0 1 1-1 7M4 3v5h5M12 7v6l4 2",
  facts: "M5 3h14v18H5zM9 8h6M9 12h6M9 16h4",
  back: "M14 5l-7 7 7 7M7 12h13",
  chevron: "M9 5l7 7-7 7",
  help: "M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17h.01",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z",
  more: "",
  link: "M14 4h6v6M20 4l-10 10M10 5H5v15h15v-5",
  leaf: "M4 19C2 8 7 3 21 3c0 13-5 18-15 15M4 21L16 9",
  check: "M5 12l4 4L20 5",
  sun: "M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  settings: "M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z",
  laptop: "M2 20h20M8 16v4M16 16v4",
  close: "M6 6l12 12M6 18L18 6",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7",
  info: "M12 11v6M12 7h.01",
};

export function Icon({
  name,
  size = 24,
  color = colors.accent,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
    >
      <Path d={paths[name]} />
      {name === "camera" && <Circle cx={12} cy={13} r={4} />}
      {["help", "info"].includes(name) && <Circle cx={12} cy={12} r={9} />}
      {["eye", "settings"].includes(name) && <Circle cx={12} cy={12} r={3} />}
      {name === "sun" && <Circle cx={12} cy={12} r={4} />}
      {name === "laptop" && <Rect x={4} y={4} width={16} height={12} rx={2} />}
      {name === "more" &&
        [5, 12, 19].map((cx) => (
          <Circle key={cx} cx={cx} cy={12} r={1} fill={color} />
        ))}
    </Svg>
  );
}

export function Sprig() {
  return (
    <Svg
      width={48}
      height={60}
      viewBox="0 0 52 64"
      fill="none"
      stroke={colors.accent}
      strokeWidth={1.3}
      opacity={0.6}
      accessible={false}
    >
      <Path d="M8 60C18 45 27 27 35 5M20 36C3 33 0 19 1 14c14 0 24 7 19 22zM28 20C27 7 39 0 49 2c-1 14-7 21-21 18zM13 50c13 0 24-8 28-18-17-2-27 5-28 18z" />
    </Svg>
  );
}
