import React, { useEffect, useRef, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  findNodeHandle,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radii, shadowStyle, useReducedMotion, useTheme } from "./theme";
import { rgba } from "./glassFill";
import { useType } from "./lists";

/**
 * Nearly solid bottom sheet over a dimmed backdrop. Slides up from the bottom
 * unless reduced motion is on. Closes on backdrop tap and on Android back.
 * Accessibility focus moves to the title when it opens. Content scrolls if it
 * is taller than the space left under the status bar.
 */
export function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { colors: c, dark } = useTheme();
  const type = useType();
  const reduced = useReducedMotion();
  const rise = useRef(new Animated.Value(0)).current;
  const titleRef = useRef<React.ComponentRef<typeof Text>>(null);
  useEffect(() => {
    if (reduced) {
      rise.setValue(1);
      return;
    }
    rise.setValue(0);
    const animation = Animated.timing(rise, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, rise]);
  useEffect(() => {
    const handle = titleRef.current ? findNodeHandle(titleRef.current) : null;
    if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
  }, []);
  return (
    <Modal transparent animationType="none" onRequestClose={onClose} visible>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: dark ? "rgba(0,0,0,0.6)" : "rgba(15,22,18,0.45)",
              opacity: rise,
            },
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.bottom} pointerEvents="box-none">
          <Animated.View
            accessibilityViewIsModal
            style={[
              {
                // Nearly solid, with a light line along the top edge.
                backgroundColor: rgba(c.glass.sheet.fill),
                borderTopWidth: 1,
                borderColor: rgba(c.glass.sheet.border),
                borderTopLeftRadius: radii.panel,
                borderTopRightRadius: radii.panel,
                paddingHorizontal: 20,
                paddingTop: 12,
                paddingBottom: Math.max(24, insets.bottom + 16),
                width: "100%",
                maxWidth: 640,
                alignSelf: "center",
                maxHeight: "86%",
              },
              // Not fully solid, so no Android elevation (see shadowStyle).
              shadowStyle(c.shadows.card),
              {
                transform: [
                  {
                    translateY: rise.interpolate({
                      inputRange: [0, 1],
                      outputRange: [480, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 14 }}
            >
              <View
                accessible={false}
                style={{
                  alignSelf: "center",
                  width: 40,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: c.off,
                  marginBottom: 4,
                }}
              />
              <Text
                ref={titleRef}
                accessibilityRole="header"
                style={[type(700, 18, 24), { letterSpacing: -0.2 }]}
              >
                {title}
              </Text>
              {children}
            </ScrollView>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bottom: { flex: 1, justifyContent: "flex-end" },
});
