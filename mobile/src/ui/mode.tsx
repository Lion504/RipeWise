import React from "react";
import { Text, View } from "react-native";
import { useAppController } from "../controller";
import { Badge } from "./components";
import { styles } from "./theme";

export function ModeNotice() {
  const { mode } = useAppController();
  return (
    <View style={{ gap: 6 }}>
      <Badge>{mode === "preview" ? "Preview mode" : "API mode"}</Badge>
      {mode === "preview" && (
        <Text style={styles.secondary}>
          Sample assessments. No model analysis.
        </Text>
      )}
    </View>
  );
}
