import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from "@react-navigation/bottom-tabs";
import { StackActions } from "@react-navigation/native";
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
import { useReducedMotion, useTheme } from "./theme";
import { GlassPanel, type GlassCounter } from "./glass";
import { RecipeScreen } from "./recipeScreen";
import { TabSpaceContext } from "./components";

const Root = createNativeStackNavigator<RootRoutes>();
const Scan = createNativeStackNavigator<ScanRoutes>();
const History = createNativeStackNavigator<HistoryRoutes>();
const Tabs = createBottomTabNavigator<TabRoutes>();
// Screens are transparent so the shared backdrop shows behind them.
const options = {
  headerShown: false,
};

function ScanStack() {
  const { colors: c } = useTheme();
  return (
    <Scan.Navigator
      screenOptions={{
        ...options,
        contentStyle: { backgroundColor: c.canvas },
        animation: "none",
      }}
    >
      <Scan.Screen name="Capture" component={CaptureScreen} />
      <Scan.Screen name="Review" component={ReviewScreen} />
      <Scan.Screen name="Result" component={ResultScreen} />
      <Scan.Screen name="Recipe" component={RecipeScreen} />
    </Scan.Navigator>
  );
}

function HistoryStack() {
  const { colors: c } = useTheme();
  return (
    <History.Navigator
      screenOptions={{
        ...options,
        contentStyle: { backgroundColor: c.canvas },
        animation: "none",
      }}
    >
      <History.Screen name="HistoryHome" component={HistoryScreen} />
      <History.Screen name="SavedResult" component={SavedResultScreen} />
      <History.Screen name="Compare" component={CompareScreen} />
      <History.Screen name="Recipe" component={RecipeScreen} />
    </History.Navigator>
  );
}

const TAB_ICONS: Record<string, IconName> = {
  Scan: "camera",
  History: "history",
  Facts: "facts",
};
const TAB_LABELS: Record<string, string> = { Facts: "Nutrition" };
const LENS_PAD = 6;
const BAR_ROW = 56;
const LIFT = 1.12;
// The lens is inset by half the gap on each side so it is centred on its tab.
const lensAt = (index: number, width: number) => index * width + LENS_PAD / 2;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function TabBar({
  state,
  navigation,
  onHeight,
}: BottomTabBarProps & { onHeight: (height: number) => void }) {
  const insets = useSafeAreaInsets();
  const { colors: c, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const count = state.routes.length;
  const selected = state.index;
  const [rowWidth, setRowWidth] = useState(0);
  const tabWidth = rowWidth / count;
  const lens = useRef(new Animated.Value(0)).current;
  const scales = useRef(state.routes.map(() => new Animated.Value(1))).current;
  const lensScale = useRef(new Animated.Value(1)).current;
  // The lens's own transform (slide, then scale), undone in reverse order, so
  // that what is seen through the lens stays still while the lens moves.
  const lensCounter = useMemo<GlassCounter>(
    () => [
      { scale: Animated.divide(1, lensScale) },
      { translateX: Animated.multiply(lens, -1) },
    ],
    [lens, lensScale],
  );
  const live = useRef({ state, navigation, tabWidth, count, reduced });
  live.current = { state, navigation, tabWidth, count, reduced };
  const drag = useRef<{ start: number; hover: number } | null>(null);

  const glide = (toValue: number, instant: boolean) => {
    if (instant) {
      lens.setValue(toValue);
      return;
    }
    Animated.spring(lens, {
      toValue,
      useNativeDriver: true,
      bounciness: 6,
      speed: 16,
    }).start();
  };
  const setScale = (index: number, value: number) => {
    const target = scales[index];
    if (!target) return;
    Animated.spring(target, {
      toValue: value,
      useNativeDriver: true,
      bounciness: 6,
      speed: 20,
    }).start();
  };

  useEffect(() => {
    if (!tabWidth || drag.current) return;
    glide(lensAt(selected, tabWidth), reduced);
    // Only the selection and layout drive the lens; drags handle their own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, tabWidth, reduced]);

  const select = (index: number) => {
    const { state: current, navigation: nav } = live.current;
    const route = current.routes[index];
    if (!route) return;
    const event = nav.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (event.defaultPrevented) return;
    if (index !== current.index) nav.navigate(route.name);
    else if (route.state?.key && (route.state.index ?? 0) > 0)
      // The active tab was tapped again: back to the root of its stack.
      nav.dispatch({ ...StackActions.popToTop(), target: route.state.key });
  };

  // Holding the bar and sliding moves the lens; releasing selects the tab
  // under it. A plain tap is handled by each tab's Pressable.
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (
        _event: GestureResponderEvent,
        g: PanResponderGestureState,
      ) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (!live.current.reduced)
          Animated.spring(lensScale, {
            toValue: 1.07,
            useNativeDriver: true,
            bounciness: 6,
            speed: 20,
          }).start();
        drag.current = {
          start: live.current.state.index,
          hover: live.current.state.index,
        };
      },
      onPanResponderMove: (
        _event: GestureResponderEvent,
        g: PanResponderGestureState,
      ) => {
        const current = drag.current;
        const { tabWidth: width, count: n } = live.current;
        if (!current || !width) return;
        const centre = current.start * width + width / 2 + g.dx;
        const hover = clamp(Math.floor(centre / width), 0, n - 1);
        lens.setValue(
          clamp(
            lensAt(current.start, width) + g.dx,
            LENS_PAD / 2,
            lensAt(n - 1, width),
          ),
        );
        if (hover !== current.hover) {
          if (!live.current.reduced) {
            setScale(current.hover, 1);
            setScale(hover, LIFT);
          }
          current.hover = hover;
        }
      },
      onPanResponderRelease: () => {
        const current = drag.current;
        drag.current = null;
        Animated.spring(lensScale, {
          toValue: 1,
          useNativeDriver: true,
          bounciness: 6,
          speed: 20,
        }).start();
        if (!current) return;
        scales.forEach((_, i) => {
          if (!live.current.reduced) setScale(i, 1);
        });
        glide(
          lensAt(current.hover, live.current.tabWidth),
          live.current.reduced,
        );
        // Ending on the tab that is already selected is not a selection.
        if (current.hover !== current.start) select(current.hover);
      },
      onPanResponderTerminate: () => {
        drag.current = null;
        Animated.spring(lensScale, {
          toValue: 1,
          useNativeDriver: true,
          bounciness: 6,
          speed: 20,
        }).start();
        scales.forEach((_, i) => setScale(i, 1));
        glide(
          lensAt(live.current.state.index, live.current.tabWidth),
          live.current.reduced,
        );
      },
    }),
  ).current;

  return (
    <View
      pointerEvents="box-none"
      onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
      style={[local.wrap, { paddingBottom: 16 + insets.bottom }]}
    >
      {/* The bar and its lens do not scroll, so both paint a blurred copy of
          the page background; which ribbons that is comes from the focused
          screen. */}
      <GlassPanel
        tone="secondary"
        solid
        painted
        shadow="bar"
        radius={34}
        style={local.capsule}
        {...pan.panHandlers}
        accessibilityRole="tablist"
      >
        {rowWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              local.lens,
              {
                width: tabWidth - LENS_PAD,
                transform: [{ translateX: lens }, { scale: lensScale }],
              },
            ]}
          >
            <GlassPanel
              tone="primary"
              painted
              slide={{
                // The lens sits inside the capsule's 1 px edge.
                x: LENS_PAD + 1,
                y: LENS_PAD + 1,
                counter: lensCounter,
              }}
              radius={BAR_ROW / 2}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        )}
        <View
          style={local.row}
          onLayout={(event) =>
            setRowWidth(event.nativeEvent.layout.width - 2 * LENS_PAD)
          }
        >
          {state.routes.map((route, i) => {
            const isSelected = selected === i;
            const label = TAB_LABELS[route.name] ?? route.name;
            const tint = isSelected ? c.glass.onPrimary : c.tabMuted;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityLabel={
                  route.name === "Facts" ? "Nutrition facts" : route.name
                }
                accessibilityState={{ selected: isSelected }}
                onPress={() => select(i)}
                onLongPress={() =>
                  navigation.emit({ type: "tabLongPress", target: route.key })
                }
                style={({ pressed }) => [
                  local.tab,
                  pressed && !isSelected && { opacity: 0.7 },
                ]}
              >
                <Animated.View
                  style={[
                    local.tabInner,
                    { transform: [{ scale: scales[i] }] },
                  ]}
                >
                  <Icon
                    name={TAB_ICONS[route.name] ?? "leaf"}
                    color={tint}
                    size={22}
                  />
                  <Text
                    style={[
                      isSelected ? s.label : s.tabLabel,
                      {
                        color: tint,
                        fontSize: 11,
                        lineHeight: 14,
                        textAlign: "center",
                        letterSpacing: 0,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Animated.View>
              </Pressable>
            );
          })}
        </View>
      </GlassPanel>
    </View>
  );
}

function MainTabs() {
  const { colors: c } = useTheme();
  const [barHeight, setBarHeight] = useState(0);
  return (
    <TabSpaceContext.Provider value={barHeight}>
      <Tabs.Navigator
        tabBar={(props) => <TabBar {...props} onHeight={setBarHeight} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: c.canvas },
        }}
      >
        <Tabs.Screen name="Scan" component={ScanStack} />
        <Tabs.Screen name="History" component={HistoryStack} />
        <Tabs.Screen name="Facts" component={FactsScreen} />
      </Tabs.Navigator>
    </TabSpaceContext.Provider>
  );
}

export function AppNavigator() {
  const { colors: c } = useTheme();
  return (
    <Root.Navigator
      screenOptions={{
        ...options,
        contentStyle: { backgroundColor: c.canvas },
        animation: "none",
      }}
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
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    paddingHorizontal: 20,
  },
  capsule: {
    width: "100%",
    maxWidth: 560,
    height: BAR_ROW + 2 * LENS_PAD,
  },
  lens: {
    position: "absolute",
    top: LENS_PAD,
    left: LENS_PAD,
    height: BAR_ROW,
  },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: LENS_PAD,
  },
  tab: {
    flex: 1,
    height: BAR_ROW,
    justifyContent: "center",
    alignItems: "center",
  },
  tabInner: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    minWidth: 64,
  },
});
