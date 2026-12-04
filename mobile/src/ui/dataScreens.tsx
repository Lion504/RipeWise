import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  type LayoutChangeEvent,
  Pressable,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAppController } from "../controller";
import { deleteTempPhoto } from "../tempPhoto";
import { produceName } from "../compare";
import { deletePhoto, photoUri } from "../photoStore";
import type { Condition, Photo, Produce, Ripeness, Scan } from "../types";
import {
  Button,
  Card,
  ErrorPanel,
  Header,
  Loading,
  Screen,
  displayError,
  useResource,
  useReducedMotion,
  type DisplayError,
} from "./components";
import { Icon } from "./icons";
import { ShineLabel } from "./shineLabel";
import {
  EmptyCard,
  GroupedCard,
  InfoLine,
  ListRow,
  ModePill,
  useType,
} from "./lists";
import {
  navigationRef,
  showScan,
  showSettings,
  type HistoryRoutes,
  type ScanRoutes,
} from "./routes";
import { useTheme } from "./theme";
import { useAutoDismiss } from "./autoDismiss";
import { Arrive, PopIn, useLoop } from "./analysing";
import type { Suggestion } from "../ideas/deviceSuggestion";
import type { IdeaOrigin, IdeaResult } from "../ideas/ragIdeas";
import { StageScale, stageColour } from "./stageScale";
import { BottomSheet } from "./sheet";
import { HistoryChart } from "./historyChart";
import { scansOnDay, weekSummary } from "../historyDays";
import { GlassCard, GlassChip, GlassSurface } from "./glass";
import { rgba } from "./glassFill";
import {
  createIdeaSource,
  localIdeas,
  ideaMeta,
  ideasTitle,
  firstSentence,
  capitalFirst,
} from "../ideas/ideaSource";
import type { Idea } from "../ideas/types";
import { FOOD_NOTE, SamplePill } from "./recipeScreen";
import { recipePhoto } from "../ideas/recipePhotos";
import { NutritionContent, ProduceChips } from "./nutrition";

export const ripenessLabels: Record<Ripeness, string> = {
  unripe: "Unripe",
  turning: "Turning ripe",
  ripe: "Ripe",
  overripe: "Overripe",
};
export const conditionLabels: Record<Condition, string> = {
  no_obvious_defects: "No obvious visible defects",
  minor_defects: "Minor visible defects",
  major_defects: "Major visible defects",
  possible_decay: "Possible decay",
};

/** "19 Nov, 21:12" */
const shortDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
};

/** Date and time on the Result screen, e.g. "19 Nov 2026, 21:12". */
const longDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
};

const WARNING =
  "Ripeness only. Bruises, firmness, taste and food safety are not checked.";

// Shows the stored photo for a scan, or the fallback when there is none or the
// image cannot be loaded.
function ScanThumb({
  uri,
  fallback,
  size,
  radius,
}: {
  uri: string | null;
  fallback: React.ReactNode;
  size: number;
  radius: number;
}) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return <>{fallback}</>;
  return (
    <Image
      accessibilityLabel="Scan photo"
      onError={() => setFailed(true)}
      resizeMode="cover"
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: radius }}
    />
  );
}

function ModeChip({ sample }: { sample: boolean }) {
  const { colors: c, dark } = useTheme();
  const type = useType();
  const { mode } = useAppController();
  const onPhone = !sample && mode === "phone";
  return (
    <View
      style={{
        height: 32,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: dark ? "rgba(255,255,255,0.18)" : "#FFFFFF",
        backgroundColor: dark
          ? "rgba(255,255,255,0.1)"
          : "rgba(255,255,255,0.7)",
      }}
    >
      {onPhone ? (
        <ShineLabel
          text="On-device AI"
          textStyle={type(600, 12, 16)}
          iconColor={c.accent}
        />
      ) : (
        <>
          <Icon name={sample ? "leaf" : "laptop"} size={16} color={c.accent} />
          <Text style={type(600, 12, 16)}>
            {sample ? "Sample mode" : "Laptop server"}
          </Text>
        </>
      )}
    </View>
  );
}

/** Three quiet rows while ideas load, about as tall as the real list. */
function IdeasSkeleton() {
  const { colors: c } = useTheme();
  const reduced = useReducedMotion();
  const loop = useLoop(1400, !reduced);
  const opacity = loop.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.55, 1, 0.55],
  });
  const bar = (width: `${number}%`, height: number) => (
    <View
      style={{
        width,
        height,
        borderRadius: height / 2,
        backgroundColor: c.press,
      }}
    />
  );
  return (
    <Animated.View
      accessible
      accessibilityLabel="Loading ideas"
      style={{ opacity: reduced ? 1 : opacity }}
    >
      <GroupedCard>
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={{
              minHeight: 108,
              justifyContent: "center",
              gap: 8,
              paddingHorizontal: 16,
              paddingVertical: 12,
            }}
          >
            {bar("55%", 14)}
            {bar("35%", 10)}
            {bar("90%", 10)}
          </View>
        ))}
      </GroupedCard>
    </Animated.View>
  );
}

const SLIDE_MS = 220;
const FADE_MS = 180;

/**
 * Holds the "writing" line or the sentence. It is as high as what it holds:
 * when that changes, the height eases to the new value, so the cards below
 * slide instead of jumping (at once with reduced motion). The content is
 * measured in an absolutely placed view, so it is never squeezed.
 */
function SentenceSlot({
  reduced,
  children,
}: {
  reduced: boolean;
  children: React.ReactNode;
}) {
  const height = useRef(new Animated.Value(22)).current;
  const measured = useRef(false);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const next = event.nativeEvent.layout.height;
      if (!(next > 0)) return;
      height.stopAnimation();
      if (!measured.current || reduced) {
        measured.current = true;
        height.setValue(next);
        return;
      }
      Animated.timing(height, {
        toValue: next,
        duration: SLIDE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    },
    [height, reduced],
  );
  return (
    <Animated.View style={{ height, overflow: "hidden" }}>
      <View
        onLayout={onLayout}
        style={{ position: "absolute", left: 0, right: 0, top: 0 }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

/** The written sentence; fades in when it has just arrived. */
function SuggestionText({
  sentence,
  fade,
}: {
  sentence: Suggestion;
  fade: boolean;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  const opacity = useRef(new Animated.Value(fade ? 0 : 1)).current;
  useEffect(() => {
    if (!fade) return;
    Animated.timing(opacity, {
      toValue: 1,
      duration: FADE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [fade, opacity]);
  return (
    <Animated.View
      style={{
        opacity,
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 8,
      }}
    >
      {sentence.source === "model" ? (
        <View style={{ height: 22, justifyContent: "center" }}>
          <Icon name="ai" size={16} color={c.accent} />
        </View>
      ) : null}
      <Text style={[type(400, 15, 22), { flex: 1 }]}>{sentence.text}</Text>
    </Animated.View>
  );
}

/** What to make with the scanned fruit at its stage; nothing if there are no ideas. */
function IdeasSection({
  scan,
  onOpen,
}: {
  scan: Scan;
  onOpen: (idea: Idea, origin: IdeaOrigin, note?: string) => void;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  const reduced = useReducedMotion();
  const { mode, backendUrl, suggestions } = useAppController();
  const backend = useRef({ mode, url: backendUrl });
  backend.current = { mode, url: backendUrl };
  const source = useMemo(() => createIdeaSource(() => backend.current), []);
  const { produce, ripeness } = scan;
  // What a loaded result or sentence belongs to; a different key shows nothing.
  const key = `${mode}|${backendUrl}|${produce}|${ripeness}`;
  const local = useMemo(
    () => (produce && ripeness ? localIdeas(mode, produce, ripeness) : null),
    [mode, produce, ripeness],
  );
  const [loaded, setLoaded] = useState<{
    key: string;
    result: IdeaResult;
  } | null>(null);
  const result = local ?? (loaded?.key === key ? loaded.result : null);
  useEffect(() => {
    if (local || !produce || !ripeness) return;
    const controller = new AbortController();
    void source
      .ideasFor(produce, ripeness, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setLoaded({ key, result: found });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [key, local, produce, ripeness, source]);
  // On the phone the cards show at once; the sentence is written afterwards.
  const forDevice = result?.origin === "device";
  const remembered =
    forDevice && produce && ripeness
      ? suggestions.cached(produce, ripeness, result.ideas)
      : undefined;
  const sentenceKey = result
    ? `${key}|${result.ideas.map((i) => i.id).join(",")}`
    : "";
  const [writtenFor, setWrittenFor] = useState<{
    key: string;
    suggestion: Suggestion;
  } | null>(null);
  const written =
    writtenFor?.key === sentenceKey ? writtenFor.suggestion : null;
  useEffect(() => {
    if (!result || result.origin !== "device" || !produce || !ripeness) return;
    if (suggestions.cached(produce, ripeness, result.ideas)) return;
    const controller = new AbortController();
    void suggestions
      .suggest(produce, ripeness, result.ideas, controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        setWrittenFor({ key: sentenceKey, suggestion: found });
        // Said once, when it arrives; the "writing" line is not read again.
        AccessibilityInfo.announceForAccessibility(found.text);
      });
    return () => controller.abort();
  }, [result, sentenceKey, produce, ripeness, suggestions]);
  const sentence = remembered ?? written;
  // Only a sentence that arrives while the "writing" line is shown fades in
  // (once it is written it also counts as remembered, so that is not a test).
  // Every hook runs before the early returns below, so the number of hooks
  // never changes between renders.
  const sawWriting = useRef("");
  if (forDevice && !sentence) sawWriting.current = sentenceKey;
  if (!produce || !ripeness) return null;
  if (result && result.ideas.length === 0) return null;
  const ideas = result?.ideas ?? [];
  const origin = result?.origin;
  return (
    <Arrive index={3} style={{ gap: 10 }}>
      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={type(700, 18, 24)}>
          {ideasTitle(produce, ripeness)}
        </Text>
        {origin === "sample" ? <SamplePill /> : null}
        {origin === "server" && result?.suggestion ? (
          <Text style={type(400, 15, 22)}>{result.suggestion}</Text>
        ) : null}
        {forDevice ? (
          <SentenceSlot reduced={reduced}>
            {sentence ? (
              <SuggestionText
                sentence={sentence}
                fade={!reduced && sawWriting.current === sentenceKey}
              />
            ) : (
              <View style={{ height: 22, justifyContent: "center" }}>
                <ShineLabel
                  text="On-device AI is writing a suggestion…"
                  textStyle={type(600, 14, 20, c.muted)}
                  iconColor={c.accent}
                />
              </View>
            )}
          </SentenceSlot>
        ) : null}
      </View>
      {!result ? (
        <IdeasSkeleton />
      ) : (
        <GroupedCard>
          {ideas.map((idea) => {
            const meta = ideaMeta(idea);
            const photo = recipePhoto(idea.id);
            return (
              <Pressable
                key={idea.id}
                accessibilityRole="button"
                accessibilityLabel={`${idea.name}. ${meta}`}
                onPress={() => onOpen(idea, origin ?? "sample", result?.note)}
                style={({ pressed }) => [
                  {
                    minHeight: 56,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                  },
                  pressed && { backgroundColor: c.press },
                ]}
              >
                {photo ? (
                  <Image
                    source={photo.image}
                    accessible={false}
                    importantForAccessibility="no"
                    resizeMode="cover"
                    style={{ width: 56, height: 56, borderRadius: 12 }}
                  />
                ) : null}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type(700, 16, 22)}>{idea.name}</Text>
                  <Text style={type(600, 13, 18, c.accent)}>{meta}</Text>
                  <Text numberOfLines={2} style={type(400, 14, 20, c.muted)}>
                    {capitalFirst(firstSentence(idea.why))}
                  </Text>
                </View>
                <Icon name="chevron" size={20} color={c.muted} />
              </Pressable>
            );
          })}
        </GroupedCard>
      )}
      <Text style={[type(400, 13, 18, c.muted), { paddingHorizontal: 4 }]}>
        {FOOD_NOTE}
      </Text>
    </Arrive>
  );
}

function ResultContent({
  scan,
  photo,
  sample,
  topRight,
  onOpenIdea,
}: {
  scan: Scan;
  photo?: Photo;
  sample?: boolean;
  topRight: React.ReactNode;
  onOpenIdea: (idea: Idea, origin: IdeaOrigin, note?: string) => void;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  const reduced = useReducedMotion();
  const [details, setDetails] = useState(false);
  const turn = useRef(new Animated.Value(0)).current;
  const toggleDetails = () => {
    const next = !details;
    setDetails(next);
    Animated.timing(turn, {
      toValue: next ? 1 : 0,
      duration: reduced ? 0 : 220,
      useNativeDriver: true,
    }).start();
  };
  const chevronTurn = turn.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "90deg"],
  });
  const supported = scan.status !== "unsupported";
  const name = scan.produce ? produceName(scan.produce) : "Item";
  const savedUri = photo ? null : photoUri(scan.id);
  const warning =
    scan.status === "assessed" ? WARNING : (scan.limitations[0] ?? WARNING);
  // Small pieces inside the green card: flat milky white, no card of their own.
  const milky = rgba(c.glass.milky.top);
  const tile = (
    <View
      style={{
        width: 108,
        height: 108,
        borderRadius: 24,
        backgroundColor: milky,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name="leaf" size={36} color={c.accent} />
    </View>
  );
  return (
    <>
      <Arrive index={0}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            minHeight: 44,
          }}
        >
          <Text style={[type(400, 14, 20, c.muted), { flexShrink: 1 }]}>
            {longDateTime(scan.created_at)}
          </Text>
          {topRight}
        </View>
      </Arrive>
      {!supported ? (
        <Arrive index={1}>
          <GlassCard tone="green" radius={28} style={{ padding: 24, gap: 12 }}>
            <Icon name="info" size={32} color={c.ink} />
            <Text style={type(700, 20, 28)}>No supported fruit found</Text>
            <Text style={type(400, 16, 24)}>
              RipeWise can assess bananas, apples and tomatoes. Try a photo with
              one of them clearly in view.
            </Text>
          </GlassCard>
        </Arrive>
      ) : (
        <Arrive index={1}>
          <GlassCard tone="green" radius={28} style={{ padding: 24, gap: 20 }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 16 }}
            >
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={type(700, 13, 18, c.accent)}>
                  {name} · ripeness
                </Text>
                {scan.ripeness ? (
                  <PopIn delay={120}>
                    <Text style={[type(700, 40, 48), { letterSpacing: -0.8 }]}>
                      {ripenessLabels[scan.ripeness]}
                    </Text>
                  </PopIn>
                ) : (
                  <Text style={type(700, 24, 32)}>
                    {scan.status === "unclear"
                      ? "We need a clearer photo"
                      : "Could not assess"}
                  </Text>
                )}
              </View>
              {photo ? (
                <Image
                  source={
                    sample
                      ? require("../../assets/banana-editorial.png")
                      : { uri: photo.uri }
                  }
                  resizeMode="cover"
                  style={{
                    width: 108,
                    height: 108,
                    borderRadius: 24,
                    backgroundColor: milky,
                  }}
                  accessibilityLabel={
                    sample
                      ? "Generic item illustration"
                      : "Photo taken for this assessment"
                  }
                />
              ) : (
                <ScanThumb
                  uri={savedUri}
                  size={108}
                  radius={24}
                  fallback={tile}
                />
              )}
            </View>
            {scan.ripeness && (
              <StageScale produce={scan.produce} active={scan.ripeness} />
            )}
            {scan.observations.length > 0 && (
              <View style={{ gap: 10 }}>
                <Text style={type(700, 13, 18, c.accent)}>Why this stage</Text>
                {scan.observations.map((value, i) => (
                  <Arrive
                    key={i}
                    index={2 + i}
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 12,
                        backgroundColor: milky,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="check" size={14} color={c.accent} />
                    </View>
                    <Text style={[type(400, 16, 24), { flex: 1 }]}>
                      {value}
                    </Text>
                  </Arrive>
                ))}
              </View>
            )}
          </GlassCard>
        </Arrive>
      )}
      <IdeasSection scan={scan} onOpen={onOpenIdea} />
      <Arrive index={4}>
        <GroupedCard>
          {scan.guide && scan.produce ? (
            <ListRow
              icon="leaf"
              title={`${name} guide`}
              sub="How each stage looks, with sources"
              onPress={() =>
                navigationRef.navigate("Guide", { reference: scan.guide! })
              }
            />
          ) : null}
          <ListRow
            icon="info"
            title="Assessment details"
            expanded={details}
            onPress={toggleDetails}
            trailing={
              <Animated.View style={{ transform: [{ rotate: chevronTurn }] }}>
                <Icon name="chevron" size={20} color={c.muted} />
              </Animated.View>
            }
          />
          {details ? (
            <View
              style={{
                paddingLeft: 70,
                paddingRight: 16,
                paddingBottom: 16,
                gap: 6,
              }}
            >
              <Text style={type(400, 14, 20, c.muted)}>
                Model:{" "}
                {scan.inference.mode === "mock"
                  ? "none. This is a sample result."
                  : (scan.inference.model ?? "not provided")}
              </Text>
              <Text style={type(400, 14, 20, c.muted)}>
                Processing time:{" "}
                {(scan.inference.duration_ms / 1000).toFixed(1)} s. This is not
                a measure of accuracy.
              </Text>
              {supported && (
                <Text style={type(400, 14, 20, c.muted)}>
                  Visible condition:{" "}
                  {scan.visible_condition
                    ? conditionLabels[scan.visible_condition].toLowerCase()
                    : "not checked"}
                  .
                </Text>
              )}
            </View>
          ) : null}
        </GroupedCard>
      </Arrive>
      <Arrive index={5}>
        <InfoLine>{warning}</InfoLine>
      </Arrive>
    </>
  );
}

export function ResultScreen({
  navigation,
  route,
}: NativeStackScreenProps<ScanRoutes, "Result">) {
  const { scan } = route.params;
  // The photo came from the camera as a temporary file: remove it when the
  // result is closed (history keeps its own copy).
  const tempUri = useRef(route.params.photo?.uri);
  useEffect(() => () => deleteTempPhoto(tempUri.current), []);
  return (
    <Screen
      header={
        <Header title="Your assessment" back={() => navigation.goBack()} />
      }
      footer={
        <Button icon="camera" onPress={() => navigation.popToTop()}>
          Take another photo
        </Button>
      }
    >
      <ResultContent
        scan={scan}
        photo={route.params.photo}
        sample={route.params.sample}
        topRight={<ModeChip sample={scan.inference.mode === "mock"} />}
        onOpenIdea={(idea, origin, note) =>
          navigation.navigate("Recipe", { idea, origin, note })
        }
      />
    </Screen>
  );
}

export function SavedResultScreen({
  navigation,
  route,
}: NativeStackScreenProps<HistoryRoutes, "SavedResult">) {
  const { service } = useAppController();
  const { colors: c } = useTheme();
  const type = useType();
  const load = useCallback(
    (signal: AbortSignal) => service.getScan(route.params.id, signal),
    [service, route.params.id],
  );
  const resource = useResource(load);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const request = useRef<AbortController | null>(null);
  useFocusEffect(
    useCallback(() => {
      setDeleting(false);
      return () => {
        request.current?.abort();
      };
    }, []),
  );
  useEffect(() => {
    request.current?.abort();
    setConfirm(false);
    setMenu(false);
    setDeleting(false);
    setDeleteError(undefined);
  }, [service]);
  const compare = () =>
    navigation.popTo("HistoryHome", { compareWith: route.params.id });
  const remove = async () => {
    if (deleting) return;
    const controller = new AbortController();
    request.current = controller;
    setDeleting(true);
    setDeleteError(undefined);
    try {
      await service.deleteScan(route.params.id, controller.signal);
      void deletePhoto(route.params.id).catch(() => undefined);
      if (!controller.signal.aborted) {
        setConfirm(false);
        navigation.popTo("HistoryHome", { deleted: true });
      }
    } catch {
      if (!controller.signal.aborted)
        setDeleteError(
          "Couldn’t confirm deletion. Return to history to check the current records.",
        );
    } finally {
      if (!controller.signal.aborted) setDeleting(false);
    }
  };
  const closeDelete = () => {
    request.current?.abort();
    setConfirm(false);
    if (deleting) navigation.goBack();
  };
  return (
    <>
      <Screen
        footer={
          resource.data ? (
            <Button icon="camera" onPress={showScan}>
              Take another photo
            </Button>
          ) : undefined
        }
        header={
          <Header
            title="Saved assessment"
            back={() => navigation.goBack()}
            more={resource.data ? () => setMenu(true) : undefined}
          />
        }
      >
        {resource.loading && <Loading label="Loading assessment…" />}
        {resource.error && (
          <>
            <ErrorPanel error={resource.error} retry={resource.refresh} />
            <Button secondary onPress={() => navigation.goBack()}>
              Back to history
            </Button>
          </>
        )}
        {resource.data && (
          <ResultContent
            scan={resource.data}
            onOpenIdea={(idea, origin, note) =>
              navigation.navigate("Recipe", { idea, origin, note })
            }
            topRight={
              <GlassChip icon="history" onPress={compare}>
                Compare
              </GlassChip>
            }
          />
        )}
      </Screen>
      {menu && (
        <BottomSheet title="Assessment actions" onClose={() => setMenu(false)}>
          <GroupedCard>
            <ListRow
              icon="history"
              title="Compare with another scan"
              onPress={() => {
                setMenu(false);
                compare();
              }}
            />
            <ListRow
              icon="trash"
              title="Delete this scan"
              danger
              chevron={false}
              onPress={() => {
                setMenu(false);
                setConfirm(true);
              }}
            />
          </GroupedCard>
          <Button secondary onPress={() => setMenu(false)}>
            Cancel
          </Button>
        </BottomSheet>
      )}
      {confirm && (
        <BottomSheet title="Delete this scan?" onClose={closeDelete}>
          <Text style={type(400, 16, 24)}>
            This removes the saved assessment and its photo from history. It
            cannot be undone.
          </Text>
          {deleteError && (
            <Text accessibilityRole="alert" style={type(400, 16, 24, c.error)}>
              {deleteError}
            </Text>
          )}
          {deleteError ? (
            <Button
              onPress={() => {
                setConfirm(false);
                navigation.goBack();
              }}
            >
              Return to history
            </Button>
          ) : (
            <Button destructive busy={deleting} onPress={() => void remove()}>
              Delete scan
            </Button>
          )}
          <Button secondary onPress={closeDelete}>
            {deleting ? "Return to history" : "Cancel"}
          </Button>
        </BottomSheet>
      )}
    </>
  );
}

const HISTORY_PAGE = 5;

/** One saved scan in the history list: thumbnail, fruit, stage dot with date. */
function HistoryRow({
  scan,
  picking,
  selected,
  showSample,
  onPress,
}: {
  scan: Scan;
  picking: boolean;
  selected: boolean;
  showSample: boolean;
  onPress: () => void;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  const stage =
    scan.status === "unsupported"
      ? "No supported item"
      : scan.ripeness
        ? ripenessLabels[scan.ripeness]
        : "Could not assess";
  const dot =
    scan.produce && scan.ripeness
      ? stageColour(scan.produce, scan.ripeness)
      : c.off;
  const fruit =
    scan.produce && scan.status !== "unsupported"
      ? produceName(scan.produce)
      : stage;
  const line2 = `${scan.produce && scan.status !== "unsupported" ? `${stage} · ` : ""}${shortDateTime(scan.created_at)}${showSample && scan.inference.mode === "mock" ? " · Sample" : ""}`;
  return (
    <Pressable
      accessibilityRole={picking ? "checkbox" : "button"}
      accessibilityState={picking ? { checked: selected } : undefined}
      accessibilityLabel={`${fruit}, ${line2}`}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          paddingHorizontal: 16,
          paddingVertical: 6,
          minHeight: 76,
          backgroundColor: selected ? c.soft : "transparent",
        },
        pressed && { backgroundColor: c.press },
      ]}
    >
      <ScanThumb
        uri={photoUri(scan.id)}
        size={64}
        radius={16}
        fallback={
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              backgroundColor: rgba(c.glass.tile),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name={
                scan.status === "unclear"
                  ? "help"
                  : scan.status === "unsupported"
                    ? "info"
                    : "check"
              }
              color={c.ink}
            />
          </View>
        }
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type(600, 16, 22)} numberOfLines={1}>
          {fruit}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: dot,
            }}
          />
          <Text
            style={[type(400, 14, 20, c.muted), { flexShrink: 1 }]}
            numberOfLines={1}
          >
            {line2}
          </Text>
        </View>
      </View>
      {picking ? (
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 9,
            borderWidth: 2,
            borderColor: selected ? c.glass.primary.top.color : c.muted,
            backgroundColor: selected
              ? c.glass.primary.top.color
              : "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {selected && <Icon name="check" size={16} color={c.onprimary} />}
        </View>
      ) : (
        <Icon name="chevron" size={20} color={c.muted} />
      )}
    </Pressable>
  );
}

export function HistoryScreen({
  navigation,
  route,
}: NativeStackScreenProps<HistoryRoutes, "HistoryHome">) {
  const { service, mode } = useAppController();
  const { colors: c } = useTheme();
  const type = useType();
  const load = useCallback(
    (signal: AbortSignal) => service.getHistory(100, 0, signal),
    [service],
  );
  const resource = useResource(load);
  // Extra pages fetched with "Load more", tied to the page they were fetched after.
  const [more, setMore] = useState<{ base: unknown; items: Scan[] }>({
    base: null,
    items: [],
  });
  const [visible, setVisible] = useState(HISTORY_PAGE);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<DisplayError>();
  // Compare mode: the user picks two saved scans to compare.
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const request = useRef<AbortController | null>(null);
  const data = resource.data;
  // Items come straight from the loaded page, so the list, the empty state and
  // the counts always describe the same data.
  const items = useMemo(() => {
    const first = data?.items ?? [];
    if (!data || more.base !== data) return first;
    return [
      ...first,
      ...more.items.filter(
        (next) => !first.some((item) => item.id === next.id),
      ),
    ];
  }, [data, more]);
  // One `now` for the whole screen: the chart's days and today's highlight agree.
  const now = useMemo(() => new Date(), [data]);
  const week = useMemo(() => weekSummary(items, now), [items, now]);
  useEffect(() => {
    setMoreError(undefined);
  }, [data]);
  useEffect(() => {
    const id = route.params?.compareWith;
    if (!id) return;
    setPicking(true);
    setPicked([id]);
    navigation.setParams({ compareWith: undefined });
  }, [route.params?.compareWith, navigation]);
  const stopPicking = () => {
    setPicking(false);
    setPicked([]);
  };
  const noticeOpacity = useAutoDismiss(
    Boolean(route.params?.deleted),
    route.params?.deleted,
    () => navigation.setParams({ deleted: false }),
  );
  const togglePick = (id: string) =>
    setPicked((previous) =>
      previous.includes(id)
        ? previous.filter((value) => value !== id)
        : previous.length < 2
          ? [...previous, id]
          : previous,
    );
  useEffect(() => {
    navigation.setParams({ deleted: false });
  }, [service, navigation]);
  useFocusEffect(
    useCallback(() => {
      setLoadingMore(false);
      return () => {
        request.current?.abort();
      };
    }, []),
  );
  // Fetches the next page from the service. Returns true when it added rows.
  const fetchMore = async (): Promise<boolean> => {
    if (!data || loadingMore || moreError?.retryable === false) return false;
    const controller = new AbortController();
    request.current = controller;
    setLoadingMore(true);
    setMoreError(undefined);
    let added = false;
    try {
      const page = await service.getHistory(
        100,
        items.length,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        const fresh = page.items.filter(
          (next) => !items.some((item) => item.id === next.id),
        );
        added = fresh.length > 0;
        setMore((previous) => ({
          base: data,
          items: [...(previous.base === data ? previous.items : []), ...fresh],
        }));
      }
    } catch (reason) {
      if (!controller.signal.aborted) setMoreError(displayError(reason));
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
    return added;
  };
  const dayScans = dayKey ? scansOnDay(items, dayKey) : null;
  const pool = dayScans ?? items;
  const shown = pool.slice(0, visible);
  const total = data?.total ?? 0;
  const hasMoreLocal = pool.length > visible;
  const hasMoreRemote = !dayScans && items.length < total;
  const loadMore = async () => {
    if (hasMoreLocal) {
      setVisible((value) => value + HISTORY_PAGE);
      return;
    }
    if (!hasMoreRemote) return;
    if (await fetchMore()) setVisible((value) => value + HISTORY_PAGE);
  };
  const selectDay = (key: string) => {
    setVisible(HISTORY_PAGE);
    setDayKey((current) => (current === key ? null : key));
  };
  const showAll = () => {
    setVisible(HISTORY_PAGE);
    setDayKey(null);
  };
  const empty = !!data && items.length === 0 && total === 0;
  const chosenDay = dayKey
    ? week.days.find((day) => day.key === dayKey)
    : undefined;
  const canLoadMore = hasMoreLocal || (hasMoreRemote && !moreError);
  const pickBar = (
    <GlassCard
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 10,
        paddingLeft: 20,
        paddingRight: 12,
        minHeight: 64,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={type(600, 16, 22)}>Pick 2 scans</Text>
        <Text
          accessibilityLiveRegion="polite"
          style={type(400, 14, 20, c.muted)}
        >
          {picked.length} of 2 selected
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={stopPicking}
        style={{
          minHeight: 44,
          paddingHorizontal: 8,
          justifyContent: "center",
        }}
      >
        <Text style={type(700, 15, 20, c.accent)}>Cancel</Text>
      </Pressable>
      <GlassSurface
        tone="primary"
        label="Compare"
        minHeight={44}
        radius={22}
        disabled={picked.length < 2}
        style={{ opacity: picked.length < 2 ? 0.4 : 1 }}
        contentStyle={{
          flex: 1,
          paddingHorizontal: 18,
          alignItems: "center",
          justifyContent: "center",
        }}
        onPress={() => {
          const [first, second] = picked;
          if (!first || !second) return;
          stopPicking();
          navigation.navigate("Compare", { first, second });
        }}
      >
        <Text style={type(700, 15, 20, c.glass.onPrimary)}>Compare</Text>
      </GlassSurface>
    </GlassCard>
  );
  return (
    <Screen
      fill
      footer={picking ? pickBar : undefined}
      header={<Header title="History" settings={showSettings} />}
    >
      {route.params?.deleted && (
        <Animated.View style={{ opacity: noticeOpacity }}>
          <Card soft style={{ padding: 12, paddingLeft: 16 }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
            >
              <Icon name="check" color={c.ink} />
              <Text
                accessibilityLiveRegion="polite"
                style={[type(700, 16, 24), { flex: 1 }]}
              >
                Scan deleted
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dismiss deletion message"
                onPress={() => navigation.setParams({ deleted: false })}
                style={{
                  minWidth: 48,
                  minHeight: 48,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="close" color={c.ink} />
              </Pressable>
            </View>
          </Card>
        </Animated.View>
      )}
      <ModePill />
      {picking && (
        <Text
          accessibilityLiveRegion="polite"
          style={type(400, 14, 20, c.muted)}
        >
          Tap two scans to compare them.
        </Text>
      )}
      {resource.loading && <Loading label="Loading your history…" />}
      {resource.error && (
        <ErrorPanel
          error={resource.error}
          retry={resource.refresh}
          connection={showSettings}
        />
      )}
      {empty && (
        <EmptyCard
          icon="history"
          title="No scans yet"
          label="Open camera"
          action={showScan}
        >
          Take a photo to start your history.
        </EmptyCard>
      )}
      {data && !empty && (
        <>
          <HistoryChart
            week={week}
            selectedKey={dayKey}
            onSelect={selectDay}
            onShowAll={showAll}
          />
          {dayScans && dayScans.length === 0 && (
            <EmptyCard
              compact
              icon="history"
              title={`No scans on ${chosenDay ? chosenDay.date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "this day"}`}
            >
              Pick another day, or show all scans.
            </EmptyCard>
          )}
          {shown.length > 0 && (
            <GroupedCard inset={94}>
              {shown.map((scan, i) => (
                <Arrive key={scan.id} index={Math.min(i, 8)}>
                  <HistoryRow
                    scan={scan}
                    picking={picking}
                    selected={picked.includes(scan.id)}
                    showSample={mode !== "preview"}
                    onPress={() =>
                      picking
                        ? togglePick(scan.id)
                        : navigation.navigate("SavedResult", { id: scan.id })
                    }
                  />
                </Arrive>
              ))}
            </GroupedCard>
          )}
          {picking
            ? null
            : canLoadMore && (
                <GlassSurface
                  tone="secondary"
                  label={`Load more. Showing ${shown.length} of ${dayScans ? dayScans.length : total}`}
                  minHeight={56}
                  radius={28}
                  busy={loadingMore}
                  style={{ marginTop: "auto" }}
                  onPress={() => void loadMore()}
                  contentStyle={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 20,
                    alignSelf: "stretch",
                  }}
                >
                  <Text style={type(700, 16, 24)}>Load more</Text>
                  <Text style={type(400, 14, 20, c.muted)}>
                    Showing {shown.length} of{" "}
                    {dayScans ? dayScans.length : total}
                  </Text>
                </GlassSurface>
              )}
          {moreError && (
            <ErrorPanel error={moreError} retry={() => void loadMore()} />
          )}
        </>
      )}
    </Screen>
  );
}

export function FactsScreen() {
  const { service } = useAppController();
  const [produce, setProduce] = useState<Produce>("banana");
  const load = useCallback(
    (signal: AbortSignal) => service.getFacts(produce, signal),
    [service, produce],
  );
  const resource = useResource(load);
  return (
    <Screen header={<Header title="Nutrition" settings={showSettings} />}>
      <ModePill />
      <ProduceChips value={produce} onChange={setProduce} />
      {resource.loading && <Loading label={`Loading ${produce} nutrition…`} />}
      {resource.error && (
        <ErrorPanel error={resource.error} retry={resource.refresh} />
      )}
      {resource.data && (
        <>
          <NutritionContent facts={resource.data} />
          {["stale", "unavailable"].includes(resource.data.status) && (
            <Button secondary onPress={resource.refresh}>
              Refresh nutrition
            </Button>
          )}
        </>
      )}
    </Screen>
  );
}
