import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CaptureScreen, ReviewScreen } from "./capture";
import {
  FactsScreen,
  HistoryScreen,
  ResultScreen,
  SavedResultScreen,
} from "./dataScreens";
import { CompareScreen } from "./compareScreen";
import {
  AboutScreen,
  GuideScreen,
  HelpScreen,
  SettingsScreen,
} from "./supportScreens";
import { Icon, type IconName } from "./icons";
import {
  type HistoryRoutes,
  type RootRoutes,
  type ScanRoutes,
  type TabRoutes,
} from "./routes";
import { colors, styles } from "./theme";
import { useReducedMotion } from "./components";

const Root = createNativeStackNavigator<RootRoutes>();
const Scan = createNativeStackNavigator<ScanRoutes>();
const History = createNativeStackNavigator<HistoryRoutes>();
const Tabs = createBottomTabNavigator<TabRoutes>();
const options = {
  headerShown: false,
  contentStyle: { backgroundColor: colors.canvas },
};

function ScanStack() {
  const reduced = useReducedMotion();
  return (
    <Scan.Navigator
      screenOptions={{ ...options, animation: reduced ? "none" : "default" }}
    >
      <Scan.Screen name="Capture" component={CaptureScreen} />
      <Scan.Screen name="Review" component={ReviewScreen} />
      <Scan.Screen name="Result" component={ResultScreen} />
    </Scan.Navigator>
  );
}

function HistoryStack() {
  const reduced = useReducedMotion();
  return (
    <History.Navigator
      screenOptions={{ ...options, animation: reduced ? "none" : "default" }}
    >
      <History.Screen name="HistoryHome" component={HistoryScreen} />
      <History.Screen name="SavedResult" component={SavedResultScreen} />
      <History.Screen name="Compare" component={CompareScreen} />
    </History.Navigator>
  );
}

function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const icons: Record<string, IconName> = {
    Scan: "camera",
    History: "history",
    Facts: "facts",
  };
  return (
    <View
      style={[local.tabSurface, { paddingBottom: Math.max(12, insets.bottom) }]}
    >
      <View style={local.tabs}>
        {state.routes.map((route, i) => {
          const selected = state.index === i;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={
                route.name === "Facts" ? "Nutrition facts" : route.name
              }
              accessibilityState={{ selected }}
              onPress={() => {
                const event = navigation.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!selected && !event.defaultPrevented)
                  navigation.navigate(route.name);
              }}
              onLongPress={() =>
                navigation.emit({ type: "tabLongPress", target: route.key })
              }
              style={({ pressed }) => [local.tab, pressed && { opacity: 0.65 }]}
            >
              <View
                // Remount when selection changes: on Android, a background
                // added to an existing view is drawn without rounded corners.
                key={selected ? "selected" : "idle"}
                style={[
                  local.tabIcon,
                  selected && { backgroundColor: colors.leaf },
                ]}
              >
                <Icon
                  name={icons[route.name] ?? "leaf"}
                  color={selected ? colors.ink : colors.muted}
                />
              </View>
              <Text
                style={[
                  styles.secondary,
                  {
                    fontSize: 12,
                    lineHeight: 18,
                    color: selected ? colors.ink : colors.muted,
                    fontWeight: selected ? "700" : "400",
                    textAlign: "center",
                  },
                ]}
              >
                {route.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function MainTabs() {
  return (
    <Tabs.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Tabs.Screen name="Scan" component={ScanStack} />
      <Tabs.Screen name="History" component={HistoryStack} />
      <Tabs.Screen name="Facts" component={FactsScreen} />
    </Tabs.Navigator>
  );
}

export function AppNavigator() {
  const reduced = useReducedMotion();
  return (
    <Root.Navigator
      screenOptions={{ ...options, animation: reduced ? "none" : "default" }}
    >
      <Root.Screen name="Main" component={MainTabs} />
      <Root.Screen name="Settings" component={SettingsScreen} />
      <Root.Screen name="Help" component={HelpScreen} />
      <Root.Screen name="Guide" component={GuideScreen} />
      <Root.Screen name="About" component={AboutScreen} />
    </Root.Navigator>
  );
}

const local = StyleSheet.create({
  tabSurface: {
    backgroundColor: colors.white,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  tabs: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "stretch",
  },
  tab: {
    flex: 1,
    minHeight: 56,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 8,
    gap: 6,
  },
  tabIcon: {
    minWidth: 56,
    minHeight: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
});
