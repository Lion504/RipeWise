import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { stagesFor } from "../stages";
import type { Produce, Ripeness } from "../types";
import { rgba } from "./glassFill";
import { stageColors, useReducedMotion, useTheme } from "./theme";

const STAGE_NAMES: Record<Ripeness, string> = {
  unripe: "Unripe",
  turning: "Turning ripe",
  ripe: "Ripe",
  overripe: "Overripe",
};

/** Segment colour for a stage of one fruit (matches the design's stage colours). */
export function stageColour(produce: Produce | null, stage: Ripeness): string {
  if (stage === "unripe") return stageColors.unripe;
  if (stage === "turning") return stageColors.turning;
  if (stage === "overripe") return stageColors.overripe;
  return produce === "banana" ? stageColors.ripeBanana : stageColors.ripeApple;
}

export const stageName = (stage: Ripeness) => STAGE_NAMES[stage];

/**
 * Segmented stage bar for the fruit's own stages.
 * - `active` set: the real stage. Its segment grows from the left.
 * - `cycling`: no stage is implied. A neutral shimmer runs across the whole bar
 *   while the request is running.
 */
export function StageScale({
  produce,
  active,
  cycling = false,
  compact = false,
}: {
  produce: Produce | null;
  active: Ripeness | null;
  cycling?: boolean;
  /** Analysing variant: 8 px bars that blink in turn, stage name on the right. */
  compact?: boolean;
}) {
  const { colors: c, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const stages = stagesFor(produce);
  const activeIndex = !cycling && active ? stages.indexOf(active) : -1;
  const grow = useRef(new Animated.Value(0)).current;
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    grow.setValue(0);
    if (activeIndex < 0) return;
    if (reduced) {
      grow.setValue(1);
      return;
    }
    const animation = Animated.timing(grow, {
      toValue: 1,
      duration: 700,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [activeIndex, reduced, grow]);

  useEffect(() => {
    if (!cycling || reduced) {
      shimmer.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 1400,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [cycling, reduced, shimmer]);

  const [blink, setBlink] = useState(0);
  useEffect(() => {
    if (!compact || !cycling || reduced) return;
    const timer = setInterval(
      () => setBlink((value) => (value + 1) % Math.max(1, stages.length)),
      320,
    );
    return () => clearInterval(timer);
  }, [compact, cycling, reduced, stages.length]);

  if (compact) {
    const stage = activeIndex >= 0 ? stages[activeIndex] : undefined;
    return (
      <View
        accessibilityLabel="Ripeness stages"
        style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
      >
        <View style={{ flex: 1, flexDirection: "row", gap: 4 }}>
          {stages.map((name, i) => (
            <View
              key={name}
              style={{
                flex: 1,
                height: 8,
                borderRadius: 4,
                overflow: "hidden",
                backgroundColor:
                  cycling && !reduced && i === blink
                    ? c.accent
                    : i === activeIndex
                      ? stageColour(produce, name)
                      : rgba(c.glass.track),
                opacity: cycling && !reduced && i === blink ? 0.7 : 1,
              }}
            />
          ))}
        </View>
        <View style={{ width: 84, alignItems: "flex-end" }}>
          <Text numberOfLines={1} style={[s.label, { color: c.ink }]}>
            {stage ? stageName(stage) : " "}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }} accessibilityLabel="Ripeness stages">
      <View style={{ position: "relative" }}>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {stages.map((stage, i) => (
            <View
              key={stage}
              style={{
                flex: 1,
                height: 10,
                borderRadius: 5,
                backgroundColor: rgba(c.glass.track),
                overflow: "hidden",
              }}
            >
              {i === activeIndex && (
                <Animated.View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    backgroundColor: stageColour(produce, stage),
                    width: grow.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["0%", "100%"],
                    }),
                  }}
                />
              )}
            </View>
          ))}
        </View>
        {cycling && !reduced && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: 10,
              borderRadius: 5,
              backgroundColor: c.onprimary,
              opacity: shimmer.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0.05, 0.28, 0.05],
              }),
            }}
          />
        )}
      </View>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {stages.map((stage, i) => (
          <Text
            key={stage}
            numberOfLines={2}
            style={[
              i === activeIndex ? s.label : s.caption,
              {
                flex: 1,
                textAlign: "center",
                color: i === activeIndex ? c.ink : c.muted,
              },
            ]}
          >
            {stageName(stage)}
          </Text>
        ))}
      </View>
    </View>
  );
}
