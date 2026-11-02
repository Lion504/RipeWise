import React from "react";
import {
  ActivityIndicator,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider, useAppController } from "./src/controller";
import { AppNavigator } from "./src/ui/navigation";
import { navigationRef } from "./src/ui/routes";
import { colors, styles } from "./src/ui/theme";

function ReadyApp() {
  const { ready, storageError } = useAppController();
  if (!ready)
    return (
      <View style={local.loading}>
        <ActivityIndicator color={colors.accent} />
        <Text style={styles.body}>Opening RipeWise…</Text>
      </View>
    );
  return (
    <View style={local.app}>
      {storageError && (
        <View accessibilityRole="alert" style={local.storageError}>
          <Text style={[styles.secondary, { color: colors.error }]}>
            {storageError}
          </Text>
        </View>
      )}
      <NavigationContainer
        ref={navigationRef}
        theme={{
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            primary: colors.accent,
            background: colors.canvas,
            card: colors.white,
            text: colors.ink,
            border: colors.border,
          },
        }}
      >
        <AppNavigator />
      </NavigationContainer>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar barStyle="dark-content" />
        <ReadyApp />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const local = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.canvas },
  loading: {
    flex: 1,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 24,
  },
  storageError: { backgroundColor: colors.errorSurface, padding: 16 },
});
