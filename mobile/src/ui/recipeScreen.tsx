import React, { useState } from "react";
import { Image, Text, View } from "react-native";
import {
  capitalFirst,
  foodSafetyNote,
  fruitAtStage,
  servesText,
} from "../ideas/ideaSource";
import type { IdeaOrigin } from "../ideas/ragIdeas";
import type { Idea } from "../ideas/types";
import { photoCreditLine } from "../ideas/recipePhotoCredits";
import { recipePhoto } from "../ideas/recipePhotos";
import { Header, Screen } from "./components";
import { GlassCard, pillSurface } from "./glass";
import { useType } from "./lists";
import { useTheme } from "./theme";

export const FOOD_NOTE = "Ideas are about taste and texture, not food safety.";

/** Small pill that says the suggestions are sample data. */
export function SamplePill() {
  const { colors: c } = useTheme();
  const type = useType();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        ...pillSurface(c),
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 4,
      }}
    >
      <Text style={type(600, 13, 18, c.accent)}>Sample suggestions</Text>
    </View>
  );
}

function Chip({ children }: { children: string }) {
  const { colors: c } = useTheme();
  const type = useType();
  return (
    <View
      style={{
        ...pillSurface(c),
        borderRadius: 16,
        paddingHorizontal: 12,
        paddingVertical: 6,
      }}
    >
      <Text style={type(600, 13, 18)}>{children}</Text>
    </View>
  );
}

/** A full recipe for one idea. Opens from a fresh result and a saved one. */
export function RecipeScreen({
  navigation,
  route,
}: {
  navigation: { goBack: () => void };
  route: { params: { idea: Idea; origin?: IdeaOrigin; note?: string } };
}) {
  const { idea, origin, note } = route.params;
  const { colors: c } = useTheme();
  const type = useType();
  const stageChip = fruitAtStage(idea.produce, idea.stage);
  const photo = recipePhoto(idea.id);
  const [photoWidth, setPhotoWidth] = useState(0);
  return (
    <Screen header={<Header title="Recipe" back={() => navigation.goBack()} />}>
      {origin === "server" || origin === "device" ? null : <SamplePill />}
      <Text
        accessibilityRole="header"
        style={[type(700, 28, 34), { letterSpacing: -0.4 }]}
      >
        {idea.name}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Chip>{stageChip.charAt(0).toUpperCase() + stageChip.slice(1)}</Chip>
        <Chip>{idea.time}</Chip>
        <Chip>{servesText(idea.serves)}</Chip>
      </View>
      {photo ? (
        <View style={{ gap: 8, alignSelf: "stretch" }}>
          <View
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w !== photoWidth) setPhotoWidth(w);
            }}
            style={{
              width: "100%",
              aspectRatio: 3 / 2,
              borderRadius: 28,
              overflow: "hidden",
            }}
          >
            {photoWidth > 0 ? (
              <Image
                source={photo.image}
                accessible={false}
                importantForAccessibility="no"
                resizeMode="cover"
                style={{
                  width: photoWidth,
                  height: Math.round(photoWidth / 1.5),
                }}
              />
            ) : null}
          </View>
          <Text style={[type(400, 13, 18, c.muted), { paddingHorizontal: 4 }]}>
            {photoCreditLine(photo.credit)}
          </Text>
        </View>
      ) : null}
      <GlassCard tone="green" radius={28} style={{ padding: 20, gap: 8 }}>
        <Text style={type(700, 13, 18, c.accent)}>Why this stage</Text>
        <Text style={type(400, 16, 24)}>{capitalFirst(idea.why)}</Text>
      </GlassCard>
      <GlassCard radius={28} style={{ padding: 20, gap: 12 }}>
        <Text accessibilityRole="header" style={type(700, 18, 24)}>
          Ingredients
        </Text>
        {idea.ingredients.map((line, i) => (
          <View
            key={i}
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                marginTop: 9,
                backgroundColor: c.accent,
              }}
            />
            <Text style={[type(400, 16, 24), { flex: 1 }]}>{line}</Text>
          </View>
        ))}
      </GlassCard>
      <GlassCard radius={28} style={{ padding: 20, gap: 14 }}>
        <Text accessibilityRole="header" style={type(700, 18, 24)}>
          Steps
        </Text>
        {idea.steps.map((line, i) => (
          <View
            key={i}
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                backgroundColor: c.soft,
                alignItems: "center",
                justifyContent: "center",
                marginTop: 0,
              }}
            >
              <Text style={type(700, 12, 16, c.accent)}>{i + 1}</Text>
            </View>
            <Text style={[type(400, 16, 24), { flex: 1 }]}>{line}</Text>
          </View>
        ))}
      </GlassCard>
      <Text style={[type(400, 13, 18, c.muted), { paddingHorizontal: 4 }]}>
        {foodSafetyNote(origin, note, FOOD_NOTE)}
      </Text>
    </Screen>
  );
}
