import React from "react";
import { Image, View } from "react-native";
import { useTheme } from "./theme";

/**
 * RipeWise logo: the ripeness ring with its leaf (the app icon's mark) on a
 * flat rounded tile. In the light theme the tile is white with a hairline
 * border; in the dark one it is the raised dark surface with a light hairline
 * and the mark with the lighter leaf.
 */
export function RipeWiseLogo({ size = 34 }: { size?: number }) {
  const { dark, colors } = useTheme();
  const mark = Math.round(size * 0.84);
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        backgroundColor: dark ? colors.hero : "#FFFFFF",
        borderWidth: 1,
        borderColor: dark ? "rgba(255,255,255,0.12)" : "rgba(31,58,43,0.10)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Image
        source={
          dark
            ? require("../../assets/logo-mark-dark.png")
            : require("../../assets/logo-mark.png")
        }
        style={{ width: mark, height: mark }}
        accessible={false}
      />
    </View>
  );
}
