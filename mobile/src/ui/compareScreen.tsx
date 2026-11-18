import React, { useCallback, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAppController } from "../controller";
import { compareScans, produceName } from "../compare";
import { photoUri } from "../photoStore";
import type { Scan } from "../types";
import {
  Badge,
  Button,
  Card,
  ErrorPanel,
  Header,
  Loading,
  Screen,
  readableDate,
  useResource,
} from "./components";
import { conditionLabels, ripenessLabels } from "./dataScreens";
import { Icon } from "./icons";
import { showHelp, type HistoryRoutes } from "./routes";
import { colors, styles } from "./theme";

const shortDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

function ripenessText(scan: Scan) {
  if (scan.status === "unsupported") return "No supported item";
  return scan.ripeness ? ripenessLabels[scan.ripeness] : "Could not assess";
}

function conditionText(scan: Scan) {
  if (scan.status !== "assessed") return "Not assessed";
  return scan.visible_condition
    ? conditionLabels[scan.visible_condition]
    : "Could not assess";
}

function ScanColumn({ scan, label }: { scan: Scan; label: string }) {
  const [failed, setFailed] = useState(false);
  const uri = photoUri(scan.id);
  return (
    <View style={local.column}>
      <Text style={styles.label}>{label}</Text>
      {uri && !failed ? (
        <Image
          accessibilityLabel={`Photo of the ${label.toLowerCase()} scan`}
          onError={() => setFailed(true)}
          resizeMode="cover"
          source={{ uri }}
          style={local.photo}
        />
      ) : (
        <View style={[local.photo, local.photoFallback]}>
          <Icon name="leaf" size={32} />
        </View>
      )}
      <Text style={styles.secondary}>{readableDate(scan.created_at)}</Text>
      <Text style={[styles.body, { fontWeight: "700" }]}>
        {ripenessText(scan)}
      </Text>
      <Text style={styles.secondary}>{conditionText(scan)}</Text>
      {scan.inference.mode === "mock" && <Badge>Demo result</Badge>}
    </View>
  );
}

export function CompareScreen({
  navigation,
  route,
}: NativeStackScreenProps<HistoryRoutes, "Compare">) {
  const { service } = useAppController();
  const { first, second } = route.params;
  const load = useCallback(
    async (signal: AbortSignal) =>
      compareScans(
        await service.getScan(first, signal),
        await service.getScan(second, signal),
      ),
    [service, first, second],
  );
  const resource = useResource(load);
  const result = resource.data;
  return (
    <Screen
      header={
        <Header
          title="Compare scans"
          back={() => navigation.goBack()}
          help={showHelp}
        />
      }
    >
      {resource.loading && <Loading label="Loading both scans…" />}
      {resource.error && (
        <>
          <ErrorPanel error={resource.error} retry={resource.refresh} />
          <Button secondary onPress={() => navigation.goBack()}>
            Back to history
          </Button>
        </>
      )}
      {result && (
        <>
          <Text style={styles.secondary}>2 saved scans</Text>
          <Card soft style={{ padding: 24 }}>
            <Text style={styles.label}>
              {result.sameProduce
                ? `${produceName(result.produce).toUpperCase()} · `
                : ""}
              {shortDate(result.older.created_at).toUpperCase()} →{" "}
              {shortDate(result.newer.created_at).toUpperCase()}
            </Text>
            <Text style={[styles.title, { fontSize: 36, lineHeight: 44 }]}>
              {ripenessText(result.newer)}
              {result.newer.ripeness ? " now" : ""}
            </Text>
            <Text style={styles.body}>
              Was {ripenessText(result.older).toLowerCase()} on{" "}
              {shortDate(result.older.created_at)}
            </Text>
          </Card>
          <Card>
            <View
              style={{ flexDirection: "row", gap: 16, alignItems: "center" }}
            >
              <View style={local.changeIcon}>
                <Icon name="eye" color={colors.ink} />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.label}>WHAT CHANGED</Text>
                <Text style={styles.body}>{result.ripeness}</Text>
                <Text style={styles.body}>{result.condition}</Text>
              </View>
            </View>
          </Card>
          {!result.sameProduce && (
            <Card soft>
              <Text style={[styles.body, { fontWeight: "700" }]}>
                These scans are not of the same fruit.
              </Text>
              <Text style={styles.body}>
                {produceName(result.older.produce)} and{" "}
                {produceName(result.newer.produce)} labels are compared as
                saved, but the change is not one item ripening.
              </Text>
            </Card>
          )}
          <View style={{ gap: 10 }}>
            <Text style={styles.heading}>Scan by scan</Text>
            <View style={local.columns}>
              <ScanColumn scan={result.older} label="Older" />
              <ScanColumn scan={result.newer} label="Newer" />
            </View>
          </View>
          <Card soft>
            <View
              style={{ flexDirection: "row", gap: 10, alignItems: "center" }}
            >
              <Icon name="eye" size={20} />
              <Text style={[styles.body, { flex: 1, fontWeight: "700" }]}>
                What the photos can’t show
              </Text>
            </View>
            <Text style={styles.body}>
              This compares the saved labels only. Photos cannot show firmness,
              taste, internal condition or food safety.
            </Text>
          </Card>
          <Button onPress={() => navigation.goBack()}>Pick other scans</Button>
        </>
      )}
    </Screen>
  );
}

const local = StyleSheet.create({
  changeIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.warning,
    justifyContent: "center",
    alignItems: "center",
  },
  columns: { flexDirection: "row", gap: 12 },
  column: {
    flex: 1,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    padding: 16,
    gap: 8,
  },
  photo: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: colors.soft,
  },
  photoFallback: { justifyContent: "center", alignItems: "center" },
});
