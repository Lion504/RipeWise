import React from "react";
import { Image, View } from "react-native";
import { useTheme } from "./theme";

/**
 * RipeWise logo: the ripeness ring with its leaf (the app icon's mark) on a
 * flat white rounded tile. The tile stays white in the dark theme, and in the
 * light one a hairline border keeps it visible on the pale page.
 */
export function RipeWiseLogo({ size = 34 }: { size?: number }) {
  const { dark } = useTheme();
  const mark = Math.round(size * 0.72);
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        backgroundColor: "#FFFFFF",
        borderWidth: dark ? 0 : 1,
        borderColor: "rgba(31,58,43,0.10)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Image
        source={require("../../assets/logo-mark.png")}
        style={{ width: mark, height: mark }}
        accessible={false}
      />
    </View>
  );
}
