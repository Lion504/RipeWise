import React from "react";
import { StatusBar, StyleSheet, Text, View } from "react-native";
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { AppProvider, useAppController } from "./src/controller";
import { AppNavigator } from "./src/ui/navigation";
import { navigationRef } from "./src/ui/routes";
import { ThemeProvider, useTheme } from "./src/ui/theme";
import { Backdrop } from "./src/ui/backdrop";
import { RipeWiseLogo } from "./src/ui/logo";
import { FirstLaunchScreen, useFirstLaunch } from "./src/ui/firstLaunch";
import "./src/onPhone/devScan";

function ReadyApp() {
  const { ready, storageError } = useAppController();
  const { colors: c, dark, styles: s } = useTheme();
  const { seen, accept } = useFirstLaunch();
  if (!ready || seen === null)
    return (
      <View style={[local.loading, { backgroundColor: c.canvas }]}>
        <Backdrop />
        <RipeWiseLogo size={72} />
        <Text style={s.secondary}>Opening RipeWise…</Text>
      </View>
    );
  if (!seen) return <FirstLaunchScreen onDone={accept} />;
  return (
    <View style={[local.app, { backgroundColor: c.canvas }]}>
      {storageError && (
        <View
          accessibilityRole="alert"
          style={[local.storageError, { backgroundColor: c.errorSurface }]}
        >
          <Text style={[s.secondary, { color: c.error }]}>{storageError}</Text>
        </View>
      )}
      <NavigationContainer
        ref={navigationRef}
        theme={{
          ...(dark ? DarkTheme : DefaultTheme),
          colors: {
            ...(dark ? DarkTheme : DefaultTheme).colors,
            primary: c.accent,
            background: "transparent",
            card: c.card,
            text: c.ink,
            border: c.border,
          },
        }}
      >
        <AppNavigator />
      </NavigationContainer>
    </View>
  );
}

/** Reads the phone-independent appearance setting and sets up the theme. */
function ThemedApp({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { appearance } = useAppController();
  return (
    <ThemeProvider appearance={appearance} fontsLoaded={fontsLoaded}>
      <ThemeStatusBar />
      <ReadyApp />
    </ThemeProvider>
  );
}

function ThemeStatusBar() {
  const { dark } = useTheme();
  return <StatusBar barStyle={dark ? "light-content" : "dark-content"} />;
}

export default function App() {
  // The app renders with the system font until these load, and if loading
  // fails it simply keeps the system font.
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  return (
    <SafeAreaProvider>
      <AppProvider>
        <ThemedApp fontsLoaded={fontsLoaded} />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const local = StyleSheet.create({
  app: { flex: 1 },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 24,
  },
  storageError: { padding: 16 },
});
