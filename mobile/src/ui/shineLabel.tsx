import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { Icon } from "./icons";
import {
  SHINE_PERIOD_MS,
  SHINE_SWEEP_END,
  counterRange,
  shineGeometry,
} from "./shineMath";
import { useReducedMotion, useTheme } from "./theme";

/**
 * The "On-device AI" label: the AI mark and the text, with a narrow band of
 * light that sweeps across the letters every few seconds while the mark
 * twinkles. The label is drawn normally; the same text, in the highlight
 * colour, is drawn again inside narrow clipping windows that slide across with
 * the lit text moved back by the same amount, so only the letters brighten.
 * Everything moves with translateX, scale and opacity on the native driver.
 * Still when reduced motion is on or `active` is false.
 */
export function ShineLabel({
  text,
  textStyle,
  iconColor,
  iconSize = 16,
  active = true,
  gap = 6,
  onAccent = false,
  showIcon = true,
}: {
  text: string;
  textStyle: StyleProp<TextStyle>;
  iconColor: string;
  iconSize?: number;
  /** Off while the screen is not in front. */
  active?: boolean;
  gap?: number;
  /** The letters are the accent colour: use the band colour made for that. */
  onAccent?: boolean;
  /** False where the row already shows the AI mark in a tile. */
  showIcon?: boolean;
}) {
  const { colors: c } = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const running = !reduced && active && width > 0;
  const loop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    loop.setValue(0);
    if (!running) return;
    const animation = Animated.loop(
      Animated.timing(loop, {
        toValue: 1,
        duration: SHINE_PERIOD_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => {
      animation.stop();
      loop.setValue(0);
    };
  }, [loop, running]);

  const geometry = useMemo(() => shineGeometry(width), [width]);
  const bandX = useMemo(
    () =>
      loop.interpolate({
        inputRange: [0, SHINE_SWEEP_END, 1],
        outputRange: [geometry.from, geometry.to, geometry.to],
      }),
    [loop, geometry.from, geometry.to],
  );
  const counters = useMemo(
    () =>
      geometry.layers.map((layer) => {
        const [a, b] = counterRange(geometry.from, geometry.to, layer.offset);
        return loop.interpolate({
          inputRange: [0, SHINE_SWEEP_END, 1],
          outputRange: [a, b, b],
        });
      }),
    [loop, geometry],
  );
  // One twinkle, as the band sets off from the mark.
  const twinkleOpacity = loop.interpolate({
    inputRange: [0, 0.03, 0.1, 0.2, 1],
    outputRange: [0.7, 0.7, 1, 0.7, 0.7],
  });
  const twinkleScale = loop.interpolate({
    inputRange: [0, 0.03, 0.1, 0.2, 1],
    outputRange: [1, 1, 1.2, 1, 1],
  });

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap }}>
      {showIcon && (
        <Animated.View
          style={
            running
              ? {
                  opacity: twinkleOpacity,
                  transform: [{ scale: twinkleScale }],
                }
              : undefined
          }
        >
          <Icon name="ai" size={iconSize} color={iconColor} />
        </Animated.View>
      )}
      <View onLayout={(e) => setWidth(Math.ceil(e.nativeEvent.layout.width))}>
        <Animated.Text style={textStyle}>{text}</Animated.Text>
        {running && (
          <Animated.View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: geometry.windowWidth,
              transform: [{ translateX: bandX }],
            }}
          >
            {geometry.layers.map((layer, i) => (
              <View
                key={i}
                style={{
                  position: "absolute",
                  left: layer.offset,
                  top: 0,
                  bottom: 0,
                  width: layer.width,
                  overflow: "hidden",
                  opacity: layer.alpha,
                }}
              >
                <Animated.View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: width + 2,
                    transform: [{ translateX: counters[i] ?? 0 }],
                  }}
                >
                  <Animated.Text
                    numberOfLines={1}
                    ellipsizeMode="clip"
                    style={[
                      textStyle,
                      { color: onAccent ? c.aiShineOnAccent : c.aiShine },
                    ]}
                  >
                    {text}
                  </Animated.Text>
                </Animated.View>
              </View>
            ))}
          </Animated.View>
        )}
      </View>
    </View>
  );
}
