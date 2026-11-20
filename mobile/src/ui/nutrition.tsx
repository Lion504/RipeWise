import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { useAppController } from "../controller";
import type { Facts, Produce } from "../types";
import { Card, openSource, readableDate } from "./components";
import { Icon } from "./icons";
import { InfoLine, useType } from "./lists";
import { MACRO_COLOURS, PANEL_STOPS, type MacroKey } from "./nutritionColours";
import { shadowStyle, useReducedMotion, useTheme } from "./theme";

type Key = "carbs" | "sugars" | "protein" | "fat";

const RING = 188;
const RADIUS = 78;
const CIRC = 2 * Math.PI * RADIUS;
// Space left between ring segments, in ring units.
const GAP = 5;
const TOTAL_S = 1.5;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Seconds since the fruit appeared (0 → 1.5); instant when motion is reduced. */
function useIntro(key: string, reduced: boolean) {
  const value = useRef(new Animated.Value(reduced ? TOTAL_S : 0)).current;
  const [seconds, setSeconds] = useState(reduced ? TOTAL_S : 0);
  useEffect(() => {
    const id = value.addListener(({ value: next }) => setSeconds(next));
    return () => value.removeListener(id);
  }, [value]);
  useEffect(() => {
    if (reduced) {
      value.setValue(TOTAL_S);
      return;
    }
    value.setValue(0);
    const animation = Animated.timing(value, {
      toValue: TOTAL_S,
      duration: TOTAL_S * 1000,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [key, reduced, value]);
  return seconds;
}

/** A soft round glow that drifts slowly. */
function Blob({
  colour,
  size,
  left,
  top,
  period,
  reverse,
}: {
  colour: string;
  size: number;
  left: number | string;
  top: number | string;
  period: number;
  reverse?: boolean;
}) {
  const reduced = useReducedMotion();
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) {
      drift.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: period,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: period,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [period, reduced, drift]);
  const sign = reverse ? -1 : 1;
  const gid = `glow${colour.replace("#", "")}`;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: left as number,
        top: top as number,
        width: size,
        height: size,
        transform: [
          {
            translateX: drift.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 16 * sign],
            }),
          },
          {
            translateY: drift.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 10 * sign],
            }),
          },
        ],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={gid} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={colour} stopOpacity={1} />
            <Stop offset="1" stopColor={colour} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gid})`} />
      </Svg>
    </Animated.View>
  );
}

function ProducePanel({ facts, active }: { facts: Facts; active: Key | null }) {
  const { colors: c, dark } = useTheme();
  const type = useType();
  const reduced = useReducedMotion();
  const n = facts.nutrients!;
  const seconds = useIntro(
    `${facts.produce}-${facts.fetched_at ?? ""}`,
    reduced,
  );
  const stops = PANEL_STOPS[dark ? "dark" : "light"];
  const colours = MACRO_COLOURS[dark ? "dark" : "light"];
  const macros = n.carbohydrates_g + n.protein_g + n.fat_g;
  const share = (grams: number) => (macros > 0 ? grams / macros : 0);
  const order: { key: MacroKey; grams: number; delay: number }[] = [
    { key: "carbs", grams: n.carbohydrates_g, delay: 0.1 },
    { key: "protein", grams: n.protein_g, delay: 0.55 },
    { key: "fat", grams: n.fat_g, delay: 0.7 },
  ];
  let start = 0;
  const segments = order.map((item) => {
    const length = share(item.grams);
    const segment = { ...item, start, length };
    start += length;
    return segment;
  });
  const focus: MacroKey | null =
    active === null ? null : active === "sugars" ? "carbs" : active;
  const focusText =
    active === null
      ? null
      : {
          carbs: { value: `${n.carbohydrates_g} g`, label: "Carbohydrates" },
          sugars: { value: `${n.sugars_g} g`, label: "of which sugars" },
          protein: { value: `${n.protein_g} g`, label: "Protein" },
          fat: { value: `${n.fat_g} g`, label: "Fat" },
        }[active];
  const name = facts.produce.charAt(0).toUpperCase() + facts.produce.slice(1);
  return (
    <View style={{ height: 264, overflow: "hidden" }}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
      >
        <Defs>
          <LinearGradient id="panel" x1="0.1" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor={stops[0]} />
            <Stop offset="0.55" stopColor={stops[1]} />
            <Stop offset="1" stopColor={stops[2]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#panel)" />
      </Svg>
      <Blob
        colour={dark ? "#3FAE70" : "#78D696"}
        size={200}
        left={-70}
        top={-80}
        period={9000}
      />
      <Blob
        colour={dark ? "#8CBE5A" : "#F4DE6E"}
        size={200}
        left="62%"
        top={170}
        period={11000}
        reverse
      />
      <View style={{ position: "absolute", left: 20, top: 18, gap: 2 }}>
        <Text
          accessibilityRole="header"
          style={[type(700, 22, 28), { letterSpacing: -0.2 }]}
        >
          {name}
        </Text>
        <Text style={type(400, 14, 20, c.muted)}>Per 100 g</Text>
      </View>
      <View
        style={{
          position: "absolute",
          right: 16,
          top: 18,
          height: 30,
          paddingHorizontal: 12,
          borderRadius: 15,
          justifyContent: "center",
          backgroundColor: dark
            ? "rgba(255,255,255,0.12)"
            : "rgba(255,255,255,0.7)",
          borderWidth: 1,
          borderColor: dark ? "rgba(255,255,255,0.2)" : "#FFFFFF",
        }}
      >
        <Text style={type(600, 12, 16)}>Reference</Text>
      </View>
      <View
        style={{
          position: "absolute",
          left: "50%",
          top: 62,
          width: RING,
          height: RING,
          marginLeft: -RING / 2,
        }}
      >
        <Svg
          width={RING}
          height={RING}
          viewBox="0 0 200 200"
          accessibilityLabel="Share of carbohydrates, protein and fat"
        >
          <Circle
            cx="100"
            cy="100"
            r={RADIUS}
            fill="none"
            stroke={dark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.55)"}
            strokeWidth={20}
          />
          {segments.map((segment) => {
            const grow = clamp((seconds - segment.delay) / 0.8);
            const on = focus === null || focus === segment.key;
            // A macro that is present always shows at least a 3 degree arc.
            const length =
              segment.length > 0
                ? Math.max((CIRC * 3) / 360, segment.length * CIRC - GAP)
                : 0;
            return (
              <Circle
                key={segment.key}
                cx="100"
                cy="100"
                r={RADIUS}
                fill="none"
                stroke={colours[segment.key]}
                strokeWidth={focus === segment.key ? 26 : 20}
                strokeOpacity={on ? 1 : 0.4}
                strokeDasharray={[Math.max(0, length * grow), CIRC]}
                strokeDashoffset={-(segment.start * CIRC + GAP / 2)}
                transform="rotate(-90 100 100)"
              />
            );
          })}
        </Svg>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 34,
          }}
        >
          {focusText ? (
            <>
              <Text
                accessibilityLiveRegion="polite"
                style={[type(700, 34, 40), { letterSpacing: -0.6 }]}
              >
                {focusText.value}
              </Text>
              <Text
                style={[type(400, 14, 20), { textAlign: "center" }]}
                numberOfLines={2}
              >
                {focusText.label}
              </Text>
            </>
          ) : (
            <>
              <Text style={[type(700, 46, 48), { letterSpacing: -0.9 }]}>
                {Math.round(n.energy_kcal * clamp(seconds / 0.9))}
              </Text>
              <Text style={type(400, 14, 20)}>kcal</Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

function NutrientRows({
  facts,
  active,
  onSelect,
}: {
  facts: Facts;
  active: Key | null;
  onSelect: (key: Key) => void;
}) {
  const { colors: c, dark } = useTheme();
  const type = useType();
  const reduced = useReducedMotion();
  const n = facts.nutrients!;
  const seconds = useIntro(
    `${facts.produce}-${facts.fetched_at ?? ""}`,
    reduced,
  );
  const colours = MACRO_COLOURS[dark ? "dark" : "light"];
  const macros = n.carbohydrates_g + n.protein_g + n.fat_g;
  const rows: {
    key: Key;
    label: string;
    grams: number;
    colour: string;
    hollow: boolean;
  }[] = [
    {
      key: "carbs",
      label: "Carbohydrates",
      grams: n.carbohydrates_g,
      colour: colours.carbs,
      hollow: false,
    },
    {
      key: "sugars",
      label: "Of which sugars",
      grams: n.sugars_g,
      colour: colours.carbs,
      hollow: true,
    },
    {
      key: "protein",
      label: "Protein",
      grams: n.protein_g,
      colour: colours.protein,
      hollow: false,
    },
    {
      key: "fat",
      label: "Fat",
      grams: n.fat_g,
      colour: colours.fat,
      hollow: false,
    },
  ];
  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 10, gap: 2 }}>
      {rows.map((row, i) => {
        const selected = active === row.key;
        const pct = macros > 0 ? Math.min(1, row.grams / macros) : 0;
        const grow = clamp((seconds - 0.2 - i * 0.1) / 0.7);
        return (
          <Pressable
            key={row.key}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${row.label}, ${row.grams} grams`}
            onPress={() => onSelect(row.key)}
            style={({ pressed }) => [
              {
                borderRadius: 16,
                paddingTop: 10,
                paddingBottom: 12,
                paddingHorizontal: 12,
                gap: 8,
                backgroundColor: selected || pressed ? c.soft : "transparent",
              },
            ]}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  flexShrink: 1,
                }}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    borderWidth: 2,
                    borderColor: row.colour,
                    backgroundColor: row.hollow ? "transparent" : row.colour,
                  }}
                />
                <Text style={type(selected ? 700 : 500, 15, 20)}>
                  {row.label}
                </Text>
              </View>
              <Text style={[type(700, 17, 22), { letterSpacing: -0.2 }]}>
                {row.grams} g
              </Text>
            </View>
            <View
              style={{
                height: 6,
                borderRadius: 3,
                backgroundColor: c.line,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${Math.max(2, pct * 100) * grow}%`,
                  minWidth: grow > 0 ? 6 : 0,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: row.colour,
                  opacity: row.hollow ? 0.75 : 1,
                }}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const PRODUCE: Produce[] = ["banana", "apple", "tomato"];

/** Three glass chips. The selected one is the darker green glass with white text. */
export function ProduceChips({
  value,
  onChange,
}: {
  value: Produce;
  onChange: (value: Produce) => void;
}) {
  const { colors: c, dark } = useTheme();
  const type = useType();
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}
    >
      {PRODUCE.map((p) => {
        const selected = value === p;
        return (
          <Pressable
            key={p}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(p)}
            style={({ pressed }) => [
              {
                minHeight: 44,
                paddingHorizontal: 18,
                borderRadius: 22,
                borderWidth: 1,
                alignItems: "center",
                justifyContent: "center",
                borderColor: selected
                  ? "rgba(255,255,255,0.35)"
                  : dark
                    ? "rgba(255,255,255,0.18)"
                    : c.glass.rim.color,
                backgroundColor: selected
                  ? c.glass.primary.top.color
                  : dark
                    ? "rgba(255,255,255,0.08)"
                    : "rgba(255,255,255,0.6)",
                opacity: pressed ? 0.8 : 1,
              },
              !selected && shadowStyle(c.shadows.card),
            ]}
          >
            <Text style={type(700, 15, 20, selected ? c.onprimary : c.ink)}>
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Nutrition card for one fruit: panel with ring, rows, source line. */
export function NutritionContent({ facts }: { facts: Facts }) {
  const { mode } = useAppController();
  const { colors: c, dark } = useTheme();
  const type = useType();
  const [active, setActive] = useState<Key | null>(null);
  useEffect(() => setActive(null), [facts.produce]);
  const select = (key: Key) =>
    setActive((current) => (current === key ? null : key));
  const hasValues = !!facts.nutrients && facts.status !== "unavailable";
  const provider =
    facts.source.provider.charAt(0).toUpperCase() +
    facts.source.provider.slice(1);
  const saved = facts.fetched_at
    ? ` · ${facts.status === "live" ? "fetched" : "saved"} ${new Date(
        facts.fetched_at,
      ).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })}`
    : "";
  return (
    <View style={{ gap: 16 }}>
      {facts.status === "stale" && (
        <Card soft>
          <Text style={type(700, 16, 24)}>
            Saved values may be out of date.
          </Text>
          <Text style={type(400, 16, 24)}>
            We couldn’t refresh nutrition. Last updated{" "}
            {readableDate(facts.fetched_at)}.
          </Text>
        </Card>
      )}
      {hasValues && facts.nutrients ? (
        <View
          style={[
            {
              backgroundColor: dark ? c.card : "#FFFFFF",
              borderWidth: 1,
              borderColor: dark ? "rgba(255,255,255,0.1)" : c.line,
              borderRadius: 24,
              overflow: "hidden",
            },
            shadowStyle(c.shadows.card, true),
          ]}
        >
          <ProducePanel facts={facts} active={active} />
          <NutrientRows facts={facts} active={active} onSelect={select} />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              paddingLeft: 20,
              paddingRight: 12,
              paddingBottom: 8,
              paddingTop: 4,
            }}
          >
            <Text style={[type(400, 12, 16, c.muted), { flex: 1 }]}>
              Source: {provider}
              {saved}
            </Text>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`Open source: ${provider}`}
              onPress={() => void openSource(facts.source.url)}
              style={{
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="link" size={18} color={c.accent} />
            </Pressable>
          </View>
        </View>
      ) : (
        <Card soft>
          <Text style={type(400, 16, 24)}>
            Nutrition is unavailable right now. You can still return to
            scanning.
          </Text>
        </Card>
      )}
      <InfoLine>
        {mode === "preview"
          ? "Sample values, not a live lookup. Not measured from your photo."
          : "Reference values, not measured from your photo."}
      </InfoLine>
    </View>
  );
}
