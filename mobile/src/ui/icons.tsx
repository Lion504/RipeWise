import React from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useTheme } from "./theme";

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
  | "info"
  | "flash"
  | "down"
  | "download"
  | "sparkle"
  | "ai";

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
  settings:
    "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
  laptop: "M2 20h20M8 16v4M16 16v4",
  close: "M6 6l12 12M6 18L18 6",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7",
  info: "M12 11v6M12 7h.01",
  flash: "M13 2L4 14h7l-1 8 9-12h-7z",
  down: "M5 9l7 7 7-7",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  sparkle:
    "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z",
  // One large and one small four-point spark, filled (the on-device AI mark).
  ai: "M9.5 6.5Q10.86 13.14 17.5 14.5Q10.86 15.86 9.5 22.5Q8.14 15.86 1.5 14.5Q8.14 13.14 9.5 6.5ZM19 1.9Q19.612 4.888 22.6 5.5Q19.612 6.112 19 9.1Q18.388 6.112 15.4 5.5Q18.388 4.888 19 1.9Z",
};

export function Icon({
  name,
  size = 24,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const theme = useTheme();
  const stroke = color ?? theme.colors.accent;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
    >
      <Path
        d={paths[name]}
        fill={name === "ai" ? stroke : "none"}
        strokeWidth={name === "ai" ? 1 : 1.7}
      />
      {name === "camera" && <Circle cx={12} cy={13} r={4} />}
      {["help", "info"].includes(name) && <Circle cx={12} cy={12} r={9} />}
      {["eye", "settings"].includes(name) && <Circle cx={12} cy={12} r={3} />}
      {name === "sun" && <Circle cx={12} cy={12} r={4} />}
      {name === "laptop" && <Rect x={4} y={4} width={16} height={12} rx={2} />}
      {name === "more" &&
        [5, 12, 19].map((cx) => (
          <Circle key={cx} cx={cx} cy={12} r={1} fill={stroke} />
        ))}
    </Svg>
  );
}
