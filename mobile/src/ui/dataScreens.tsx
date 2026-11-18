import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppController } from "../controller";
import { produceName } from "../compare";
import { deletePhoto, photoUri } from "../photoStore";
import type {
  Condition,
  Facts,
  Photo,
  Produce,
  Ripeness,
  Scan,
} from "../types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorPanel,
  Header,
  Loading,
  RowAction,
  Screen,
  SourceLink,
  displayError,
  readableDate,
  useResource,
  useReducedMotion,
  type DisplayError,
} from "./components";
import { Icon } from "./icons";
import { ModeNotice } from "./mode";
import {
  navigationRef,
  showHelp,
  showScan,
  showSettings,
  type HistoryRoutes,
  type ScanRoutes,
} from "./routes";
import { stagesFor } from "../stages";
import { colors, styles } from "./theme";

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

function ResultContent({
  scan,
  photo,
  sample,
}: {
  scan: Scan;
  photo?: Photo;
  sample?: boolean;
}) {
  const [details, setDetails] = useState(false);
  return (
    <>
      {scan.inference.mode === "mock" && (
        <View style={{ gap: 8 }}>
          <Badge>Demo result</Badge>
          <Text style={styles.secondary}>
            Sample assessment. No model analysis was performed.
          </Text>
        </View>
      )}
      <Text style={styles.secondary}>{readableDate(scan.created_at)}</Text>
      {scan.status === "unsupported" ? (
        <Card soft>
          <Icon name="info" size={32} />
          <Text style={styles.heading}>This fruit isn’t supported yet</Text>
          <Text style={styles.body}>
            RipeWise currently supports: banana, apple and tomato. Try a photo
            with one supported fruit clearly in view.
          </Text>
        </Card>
      ) : (
        <>
          {scan.status === "unclear" && (
            <Text style={styles.heading}>We need a clearer photo</Text>
          )}
          <Card soft style={{ padding: 24 }}>
            <Text style={styles.label}>
              {scan.produce ? `${scan.produce.toUpperCase()} · ` : ""}VISIBLE
              RIPENESS
            </Text>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 16 }}
            >
              <Text
                style={[
                  styles.title,
                  { fontSize: 40, lineHeight: 48, flex: 1 },
                ]}
              >
                {scan.ripeness
                  ? ripenessLabels[scan.ripeness]
                  : "Could not assess"}
              </Text>
              {photo ? (
                <View style={{ width: 104, gap: 4 }}>
                  <Image
                    source={
                      sample
                        ? require("../../assets/banana-editorial.png")
                        : { uri: photo.uri }
                    }
                    resizeMode="contain"
                    style={{ width: 104, height: 104, borderRadius: 16 }}
                    accessibilityLabel={
                      sample
                        ? "Generic item illustration"
                        : "Photo taken for this assessment"
                    }
                  />
                  <Text
                    style={[
                      styles.secondary,
                      { fontSize: 12, textAlign: "center" },
                    ]}
                  >
                    {sample ? "Illustration" : "Current photo"}
                  </Text>
                </View>
              ) : (
                <Icon name="leaf" size={40} />
              )}
            </View>
            {scan.ripeness && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {stagesFor(scan.produce).map((label) => (
                  <View
                    key={label}
                    style={{
                      flexGrow: 1,
                      flexBasis: 52,
                      borderTopWidth: label === scan.ripeness ? 5 : 3,
                      borderColor:
                        label === scan.ripeness ? colors.accent : colors.border,
                      paddingTop: 6,
                    }}
                  >
                    <Text
                      style={[
                        styles.secondary,
                        {
                          fontSize: 12,
                          fontWeight: label === scan.ripeness ? "700" : "400",
                          color: colors.ink,
                        },
                      ]}
                    >
                      {ripenessLabels[label]}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </Card>
          <Card>
            <View
              style={{ flexDirection: "row", gap: 16, alignItems: "center" }}
            >
              <View style={local.conditionIcon}>
                <Icon name="eye" color={colors.ink} />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.label}>VISIBLE CONDITION</Text>
                <Text style={[styles.body, { fontWeight: "700" }]}>
                  {scan.visible_condition
                    ? conditionLabels[scan.visible_condition]
                    : "Not checked"}
                </Text>
              </View>
            </View>
          </Card>
        </>
      )}
      <View style={{ gap: 10 }}>
        <Text style={styles.heading}>What’s visible</Text>
        {scan.observations.length ? (
          scan.observations.map((value, i) => (
            <Text key={i} style={styles.body}>
              • {value}
            </Text>
          ))
        ) : (
          <Text style={styles.body}>
            No visible observations were returned.
          </Text>
        )}
      </View>
      <View style={{ gap: 8 }}>
        <Text style={styles.heading}>What this suggests</Text>
        <Text style={styles.body}>{scan.selection_note}</Text>
      </View>
      <Card soft>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <Icon name="eye" size={20} />
          <Text style={[styles.body, { flex: 1, fontWeight: "700" }]}>
            What the photo can’t show
          </Text>
        </View>
        {scan.limitations.length ? (
          scan.limitations.map((value, i) => (
            <Text key={i} style={styles.body}>
              {value}
            </Text>
          ))
        ) : (
          <Text style={styles.body}>
            A photo cannot establish firmness, internal condition or food
            safety.
          </Text>
        )}
      </Card>
      {scan.guide && (
        <RowAction
          title={
            scan.produce
              ? `Current ${scan.produce.charAt(0).toUpperCase() + scan.produce.slice(1)} guide`
              : "Current item guide"
          }
          subtitle={`This scan references guide ${scan.guide.id} · v${scan.guide.version}`}
          icon="leaf"
          onPress={() =>
            navigationRef.navigate("Guide", { reference: scan.guide! })
          }
        />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: details }}
        onPress={() => setDetails(!details)}
        style={local.detailsButton}
      >
        <Text style={[styles.secondary, { color: colors.accent }]}>
          Assessment details
        </Text>
        <Icon name="chevron" size={18} />
      </Pressable>
      {details && (
        <Card>
          <Text style={styles.secondary}>
            {scan.inference.mode === "mock"
              ? "Demo result — no served model."
              : `Served model: ${scan.inference.model ?? "Not provided"}`}
          </Text>
          <Text style={styles.secondary}>
            Assessment processing: {scan.inference.duration_ms} ms. This is not
            total phone-to-result time.
          </Text>
        </Card>
      )}
    </>
  );
}

export function ResultScreen({
  navigation,
  route,
}: NativeStackScreenProps<ScanRoutes, "Result">) {
  return (
    <Screen
      header={
        <Header
          title="Your assessment"
          back={() => navigation.goBack()}
          help={showHelp}
        />
      }
    >
      <ResultContent
        scan={route.params.scan}
        photo={route.params.photo}
        sample={route.params.sample}
      />
      <Button onPress={() => navigation.popToTop()}>Take another photo</Button>
    </Screen>
  );
}

function Sheet({
  children,
  close,
}: {
  children: React.ReactNode;
  close: () => void;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  return (
    <Modal
      transparent
      animationType={reduced ? "none" : "fade"}
      onRequestClose={close}
      visible
    >
      <View style={local.scrim}>
        <ScrollView
          style={{ width: "100%" }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            alignItems: "center",
            paddingVertical: insets.top + 16,
          }}
        >
          <View
            accessibilityViewIsModal
            style={[
              local.sheet,
              { paddingBottom: Math.max(24, insets.bottom + 16) },
            ]}
          >
            {children}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

export function SavedResultScreen({
  navigation,
  route,
}: NativeStackScreenProps<HistoryRoutes, "SavedResult">) {
  const { service } = useAppController();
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
        header={
          <Header
            title="Saved assessment"
            back={() => navigation.goBack()}
            more={resource.data ? () => setMenu(true) : undefined}
            help={resource.data ? undefined : showHelp}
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
          <>
            <ResultContent scan={resource.data} />
            <RowAction
              icon="history"
              title="Compare scans ›"
              subtitle="Pick this and another saved scan to see what changed."
              onPress={() =>
                navigation.popTo("HistoryHome", {
                  compareWith: resource.data!.id,
                })
              }
            />
            <Button onPress={showScan}>Take another photo</Button>
          </>
        )}
      </Screen>
      {menu && (
        <Sheet close={() => setMenu(false)}>
          <Text style={styles.heading}>Assessment actions</Text>
          <RowAction
            icon="trash"
            title="Delete this scan"
            onPress={() => {
              setMenu(false);
              setConfirm(true);
            }}
          />
          <RowAction
            icon="help"
            title="Help & FAQ"
            onPress={() => {
              setMenu(false);
              showHelp();
            }}
          />
          <Button secondary onPress={() => setMenu(false)}>
            Cancel
          </Button>
        </Sheet>
      )}
      {confirm && (
        <Sheet close={closeDelete}>
          <Text style={styles.heading}>Delete this scan?</Text>
          <Text style={styles.body}>
            This removes the saved assessment from history. It cannot be
            restored here.
          </Text>
          {deleteError && (
            <Text
              accessibilityRole="alert"
              style={[styles.body, { color: colors.error }]}
            >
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
        </Sheet>
      )}
    </>
  );
}

// Shows the stored photo for a scan, or the status icon when there is none
// or the image cannot be loaded.
function HistoryThumb({
  uri,
  fallback,
}: {
  uri: string | null;
  fallback: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return <>{fallback}</>;
  return (
    <Image
      accessibilityLabel="Scan photo"
      onError={() => setFailed(true)}
      resizeMode="cover"
      source={{ uri }}
      style={local.historyPhoto}
    />
  );
}

export function HistoryScreen({
  navigation,
  route,
}: NativeStackScreenProps<HistoryRoutes, "HistoryHome">) {
  const { service, mode } = useAppController();
  const load = useCallback(
    (signal: AbortSignal) => service.getHistory(100, 0, signal),
    [service],
  );
  const resource = useResource(load);
  const [items, setItems] = useState<Scan[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<DisplayError>();
  // Compare mode: the user picks two saved scans to compare.
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const next = resource.data?.items ?? [];
    setItems(next);
    setMoreError(undefined);
    // History reloads on focus; keep picks (e.g. a pre-picked scan) that
    // still exist once the reload has finished.
    if (resource.data)
      setPicked((previous) =>
        previous.filter((id) => next.some((item) => item.id === id)),
      );
  }, [resource.data]);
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
  const more = async () => {
    if (loadingMore || moreError?.retryable === false) return;
    const controller = new AbortController();
    request.current = controller;
    setLoadingMore(true);
    setMoreError(undefined);
    try {
      const page = await service.getHistory(
        100,
        items.length,
        controller.signal,
      );
      if (!controller.signal.aborted)
        setItems((previous) => [
          ...previous,
          ...page.items.filter(
            (next) => !previous.some((item) => item.id === next.id),
          ),
        ]);
    } catch (reason) {
      if (!controller.signal.aborted) setMoreError(displayError(reason));
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  };
  return (
    <Screen
      header={
        <Header title="History" settings={showSettings} help={showHelp} />
      }
    >
      <ModeNotice />
      {route.params?.deleted && (
        <Card soft>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Icon name="check" />
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.body, { flex: 1, fontWeight: "700" }]}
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
              <Icon name="close" />
            </Pressable>
          </View>
        </Card>
      )}
      <View style={{ gap: 8 }}>
        <Text style={[styles.title, { fontSize: 28, lineHeight: 36 }]}>
          Your observations.
        </Text>
        <Text style={[styles.body, { color: colors.muted }]}>
          A little context, kept for later.
        </Text>
      </View>
      {resource.loading && <Loading label="Loading your history…" />}
      {resource.error && (
        <ErrorPanel
          error={resource.error}
          retry={resource.refresh}
          connection={showSettings}
        />
      )}
      {resource.data && (
        <>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <Text style={styles.label}>
              {mode === "preview" ? "SAMPLE HISTORY" : "SAVED HISTORY"}
            </Text>
            <Text style={styles.secondary}>{resource.data.total} records</Text>
          </View>
          {items.length >= 2 &&
            (picking ? (
              <Card soft>
                <Text style={[styles.body, { fontWeight: "700" }]}>
                  Pick 2 scans to compare
                </Text>
                <Text accessibilityLiveRegion="polite" style={styles.secondary}>
                  {picked.length} of 2 selected
                </Text>
                <Button
                  disabled={picked.length < 2}
                  onPress={() => {
                    const [first, second] = picked;
                    if (!first || !second) return;
                    stopPicking();
                    navigation.navigate("Compare", { first, second });
                  }}
                >
                  Compare
                </Button>
                <Button secondary onPress={stopPicking}>
                  Cancel
                </Button>
              </Card>
            ) : (
              <Button secondary icon="history" onPress={() => setPicking(true)}>
                Compare scans
              </Button>
            ))}
          {!items.length && (
            <EmptyState
              title="No scans yet"
              label="Take a photo"
              action={showScan}
            >
              Take a photo to start your history.
            </EmptyState>
          )}
          {items.map((scan) => {
            const selected = picked.includes(scan.id);
            return (
              <Pressable
                accessibilityRole={picking ? "checkbox" : "button"}
                accessibilityState={picking ? { checked: selected } : undefined}
                accessibilityLabel={`${scan.produce ? `${produceName(scan.produce)}, ` : ""}${scan.status === "unsupported" ? "No supported item" : scan.ripeness ? ripenessLabels[scan.ripeness] : "Could not assess"}, ${readableDate(scan.created_at)}${scan.inference.mode === "mock" ? ", Demo result" : ""}`}
                key={scan.id}
                onPress={() =>
                  picking
                    ? togglePick(scan.id)
                    : navigation.navigate("SavedResult", { id: scan.id })
                }
                style={({ pressed }) => [
                  local.historyCard,
                  selected && local.historyCardPicked,
                  pressed && { opacity: 0.65 },
                ]}
              >
                <View
                  style={{
                    flexDirection: "row",
                    gap: 14,
                    alignItems: "center",
                  }}
                >
                  <HistoryThumb
                    uri={photoUri(scan.id)}
                    fallback={
                      <View style={local.historyIcon}>
                        <Icon
                          name={
                            scan.status === "unclear"
                              ? "help"
                              : scan.status === "unsupported"
                                ? "info"
                                : "check"
                          }
                        />
                      </View>
                    }
                  />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={[styles.body, { fontWeight: "700" }]}>
                      {scan.produce && scan.status !== "unsupported"
                        ? `${produceName(scan.produce)} · `
                        : ""}
                      {scan.status === "unsupported"
                        ? "No supported item"
                        : scan.ripeness
                          ? ripenessLabels[scan.ripeness]
                          : "Could not assess"}
                    </Text>
                    <Text style={styles.secondary}>
                      {scan.status === "unclear"
                        ? "Clearer photo needed"
                        : scan.status === "unsupported"
                          ? "Try a photo of a supported item"
                          : scan.visible_condition
                            ? conditionLabels[scan.visible_condition]
                            : "Condition not checked"}
                    </Text>
                  </View>
                  {picking ? (
                    <View
                      style={[local.pickBox, selected && local.pickBoxSelected]}
                    >
                      {selected && (
                        <Icon name="check" size={18} color={colors.white} />
                      )}
                    </View>
                  ) : (
                    <Icon name="chevron" size={20} />
                  )}
                </View>
                <View style={local.recordMeta}>
                  <Text style={[styles.secondary, { flexShrink: 1 }]}>
                    {readableDate(scan.created_at)}
                  </Text>
                  {scan.inference.mode === "mock" && <Badge>Demo result</Badge>}
                </View>
              </Pressable>
            );
          })}
          {items.length < resource.data.total && !moreError && (
            <Button secondary busy={loadingMore} onPress={() => void more()}>
              Load more
            </Button>
          )}
          {moreError && (
            <ErrorPanel error={moreError} retry={() => void more()} />
          )}
        </>
      )}
      <Card soft>
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <Icon name="history" />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.body, { fontWeight: "700" }]}>
              Keep the observations.
            </Text>
            <Text style={styles.secondary}>
              Photos stay on this phone, never on the laptop.
            </Text>
          </View>
        </View>
      </Card>
    </Screen>
  );
}

function NutritionContent({ facts }: { facts: Facts }) {
  const { mode } = useAppController();
  const rows = facts.nutrients
    ? [
        ["Carbohydrates", `${facts.nutrients.carbohydrates_g} g`],
        ["Sugars", `${facts.nutrients.sugars_g} g`],
        ["Fat", `${facts.nutrients.fat_g} g`],
        ["Protein", `${facts.nutrients.protein_g} g`],
      ]
    : [];
  return (
    <Card style={{ padding: 24 }}>
      <Text style={styles.label}>
        {(facts.produce ?? "item").toUpperCase()} NUTRITION / PER 100 G
      </Text>
      {mode === "preview" && <Badge>Sample values</Badge>}
      {facts.status === "stale" && (
        <Card soft>
          <Text style={[styles.body, { fontWeight: "700" }]}>
            Saved values may be out of date.
          </Text>
          <Text style={styles.body}>
            We couldn’t refresh nutrition. Last updated{" "}
            {readableDate(facts.fetched_at)}.
          </Text>
        </Card>
      )}
      {facts.nutrients && facts.status !== "unavailable" ? (
        <>
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <Text style={[styles.title, { fontSize: 40, lineHeight: 48 }]}>
              {facts.nutrients.energy_kcal}
            </Text>
            <Text style={styles.body}>kcal</Text>
          </View>
          {rows.map(([label, value]) => (
            <View key={label} style={local.nutrientRow}>
              <Text style={[styles.body, { color: colors.muted, flex: 1 }]}>
                {label}
              </Text>
              <Text style={[styles.body, { fontWeight: "700" }]}>{value}</Text>
            </View>
          ))}
        </>
      ) : (
        <Text style={styles.body}>
          Nutrition is unavailable right now. You can still return to scanning.
        </Text>
      )}
      {facts.status !== "unavailable" && (
        <Text style={styles.secondary}>
          {facts.status === "live"
            ? "Fetched from Fruityvice"
            : facts.status === "cached"
              ? "Saved reference"
              : "Saved reference · stale"}
          {facts.fetched_at ? ` · ${readableDate(facts.fetched_at)}` : ""}
        </Text>
      )}
      <SourceLink
        title={`Source: ${facts.source.provider}`}
        url={facts.source.url}
      />
      {mode === "preview" && (
        <Text style={styles.secondary}>
          Illustrative values. This is not a live nutrition lookup.
        </Text>
      )}
    </Card>
  );
}

export function FactsScreen() {
  const { service, mode } = useAppController();
  const [produce, setProduce] = useState<Produce>("banana");
  const load = useCallback(
    (signal: AbortSignal) => service.getFacts(produce, signal),
    [service, produce],
  );
  const resource = useResource(load);
  const produceName = produce.charAt(0).toUpperCase() + produce.slice(1);
  return (
    <Screen
      header={
        <Header
          title={`${produceName} facts`}
          help={showHelp}
          settings={showSettings}
        />
      }
    >
      <ModeNotice />
      <View style={{ gap: 8 }}>
        <Text style={[styles.title, { fontSize: 28, lineHeight: 36 }]}>
          Know a little more.
        </Text>
        <Text style={styles.body}>
          Reference values, apart from your photo.
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginVertical: 4 }}>
        {(["banana", "apple", "tomato"] as const).map((p) => (
          <Pressable
            key={p}
            accessibilityRole="tab"
            accessibilityState={{ selected: produce === p }}
            onPress={() => setProduce(p)}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 16,
              borderRadius: 20,
              backgroundColor: produce === p ? colors.accent : colors.soft,
            }}
          >
            <Text
              style={{
                color: produce === p ? colors.white : colors.ink,
                fontWeight: produce === p ? "700" : "500",
                textTransform: "capitalize",
                fontSize: 14,
              }}
            >
              {p}
            </Text>
          </Pressable>
        ))}
      </View>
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
      <RowAction
        title={`${produceName} appearance guide`}
        subtitle={
          mode === "preview"
            ? "Ripeness and condition are different. View the current draft."
            : "Ripeness and condition are different. View the current guide."
        }
        icon="leaf"
        onPress={() => navigationRef.navigate("Guide", { produce })}
      />
      <Text style={styles.secondary}>
        Reference nutrition per 100 g does not describe your photographed{" "}
        {produce} or indicate freshness.
      </Text>
    </Screen>
  );
}

const local = StyleSheet.create({
  conditionIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.warning,
    justifyContent: "center",
    alignItems: "center",
  },
  detailsButton: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  historyCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    padding: 20,
    gap: 18,
  },
  historyCardPicked: {
    borderColor: colors.accent,
    borderWidth: 2,
  },
  pickBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  pickBoxSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  historyPhoto: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: colors.soft,
  },
  historyIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.soft,
    justifyContent: "center",
    alignItems: "center",
  },
  recordMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  nutrientRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 12,
  },
  scrim: {
    flex: 1,
    backgroundColor: "rgba(20,40,26,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  sheet: {
    backgroundColor: colors.canvas,
    borderRadius: 28,
    padding: 24,
    gap: 20,
    maxWidth: 480,
    width: "100%",
  },
});
