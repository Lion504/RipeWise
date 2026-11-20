import React, { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { type WeekSummary } from "../historyDays";
import { GlassChip } from "./glass";
import { useType } from "./lists";
import { shadowStyle, useReducedMotion, useTheme } from "./theme";

const BAR_AREA = 92;
const BAR_MAX = 64;

function Bar({
  height,
  colour,
  index,
  dimmed,
}: {
  height: number;
  colour: string;
  index: number;
  dimmed: boolean;
}) {
  const reduced = useReducedMotion();
  const rise = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      rise.setValue(1);
      return;
    }
    rise.setValue(0);
    const animation = Animated.timing(rise, {
      toValue: 1,
      duration: 500,
      delay: index * 40,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, rise, index]);
  return (
    <Animated.View
      style={{
        height: rise.interpolate({
          inputRange: [0, 1],
          outputRange: [4, height],
        }),
        width: "100%",
        borderRadius: 8,
        backgroundColor: colour,
        opacity: dimmed ? 0.35 : 1,
      }}
    />
  );
}

/**
 * Seven bars, one per local day, last one is today (from the same `week` that
 * was computed from `now`). Each day is a button: tapping selects that day and
 * the list filters to it; tapping again clears. A chosen day replaces the
 * "x of y ripe" pill with a "Show all" button.
 */
export function HistoryChart({
  week,
  selectedKey,
  onSelect,
  onShowAll,
}: {
  week: WeekSummary;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onShowAll: () => void;
}) {
  const { colors: c, dark } = useTheme();
  const type = useType();
  const max = Math.max(1, ...week.days.map((day) => day.total));
  const unit = Math.min(16, BAR_MAX / max);
  // Bars must read at 3:1 against the card in both themes.
  const barColour = dark ? "#3FAE70" : "#5E9E72";
  const strongColour = c.glass.primary.top.color;
  const lastIndex = week.days.length - 1;
  const chosen = week.days.find((day) => day.key === selectedKey);
  return (
    <View
      style={[
        {
          backgroundColor: dark ? c.card : "#FFFFFF",
          borderWidth: 1,
          borderColor: dark ? "rgba(255,255,255,0.1)" : c.line,
          borderRadius: 24,
          padding: 20,
          gap: 14,
        },
        shadowStyle(c.shadows.card, true),
      ]}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type(400, 12, 16, c.muted)}>
            {chosen
              ? chosen.date.toLocaleDateString(undefined, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })
              : "Last 7 days · tap a day"}
          </Text>
          <Text style={[type(700, 26, 32), { letterSpacing: -0.4 }]}>
            {chosen ? chosen.total : week.total}
            <Text style={type(400, 14, 20, c.muted)}>
              {chosen
                ? ` ${chosen.total === 1 ? "scan" : "scans"}`
                : ` ${week.total === 1 ? "scan" : "scans"} in 7 days`}
            </Text>
          </Text>
        </View>
        {chosen ? (
          <GlassChip onPress={onShowAll}>Show all</GlassChip>
        ) : (
          <View
            style={{
              backgroundColor: c.soft,
              borderRadius: 12,
              paddingHorizontal: 10,
              paddingVertical: 6,
            }}
          >
            <Text style={type(700, 12, 16)}>
              {week.ripe} of {week.assessed} ripe
            </Text>
          </View>
        )}
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {week.days.map((day, i) => {
          const selected = selectedKey === day.key;
          const dimmed = selectedKey !== null && !selected;
          const isToday = i === lastIndex;
          const long = day.date.toLocaleDateString(undefined, {
            weekday: "long",
            day: "numeric",
            month: "long",
          });
          const barHeight = day.total === 0 ? 4 : Math.max(4, day.total * unit);
          const strong = selected || (isToday && selectedKey === null);
          return (
            <Pressable
              key={day.key}
              accessibilityRole="button"
              accessibilityLabel={`${long}${isToday ? ", today" : ""}, ${day.total} ${day.total === 1 ? "scan" : "scans"}`}
              accessibilityState={{ selected }}
              hitSlop={6}
              onPress={() => onSelect(day.key)}
              style={({ pressed }) => [
                { flex: 1, minHeight: 44, alignItems: "center", gap: 4 },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text
                style={[
                  type(700, 12, 16),
                  { opacity: dimmed ? 0.4 : 1, minHeight: 16 },
                ]}
              >
                {day.total > 0 ? day.total : " "}
              </Text>
              <View
                style={{
                  height: BAR_AREA - 20,
                  width: "100%",
                  justifyContent: "flex-end",
                }}
              >
                <Bar
                  height={barHeight}
                  index={i}
                  dimmed={dimmed}
                  colour={
                    day.total === 0
                      ? c.border
                      : strong
                        ? strongColour
                        : barColour
                  }
                />
              </View>
              <Text
                numberOfLines={1}
                style={[
                  type(
                    isToday || selected ? 700 : 400,
                    12,
                    16,
                    isToday || selected ? c.accent : c.muted,
                  ),
                  { opacity: dimmed ? 0.4 : 1 },
                ]}
              >
                {day.date.toLocaleDateString(undefined, { weekday: "short" })}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
