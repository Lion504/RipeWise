import React, { useCallback, useState } from "react";
import { Image, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAppController } from "../controller";
import { compareScans, produceName } from "../compare";
import { photoUri } from "../photoStore";
import type { Scan } from "../types";
import {
  Button,
  ErrorPanel,
  Header,
  Loading,
  Screen,
  useResource,
} from "./components";
import { ripenessLabels } from "./dataScreens";
import { Arrive } from "./analysing";
import { Icon } from "./icons";
import { IconTile, InfoLine, useType } from "./lists";
import { stageColour } from "./stageScale";
import { type HistoryRoutes } from "./routes";
import { shadowStyle, useTheme } from "./theme";

const shortDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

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

function ripenessText(scan: Scan) {
  if (scan.status === "unsupported") return "No supported item";
  return scan.ripeness ? ripenessLabels[scan.ripeness] : "Could not assess";
}

/** One picked scan: square photo, date, stage dot and stage. */
function ScanCard({
  scan,
  label,
  index,
}: {
  scan: Scan;
  label: string;
  index: number;
}) {
  const { colors: c, dark } = useTheme();
  const type = useType();
  const [failed, setFailed] = useState(false);
  const uri = photoUri(scan.id);
  const dot =
    scan.produce && scan.ripeness
      ? stageColour(scan.produce, scan.ripeness)
      : c.off;
  return (
    <Arrive index={index} style={{ flex: 1 }}>
      <View
        style={[
          {
            backgroundColor: dark ? c.card : "#FFFFFF",
            borderWidth: 1,
            borderColor: dark ? "rgba(255,255,255,0.1)" : c.line,
            borderRadius: 24,
            padding: 12,
            gap: 10,
          },
          shadowStyle(c.shadows.card, true),
        ]}
      >
        {uri && !failed ? (
          <Image
            accessibilityLabel={`Photo of the ${label.toLowerCase()} scan`}
            onError={() => setFailed(true)}
            resizeMode="cover"
            source={{ uri }}
            style={{
              width: "100%",
              aspectRatio: 1,
              borderRadius: 16,
              backgroundColor: c.soft,
            }}
          />
        ) : (
          <View
            style={{
              width: "100%",
              aspectRatio: 1,
              borderRadius: 16,
              backgroundColor: c.soft,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="leaf" size={32} color={c.accent} />
          </View>
        )}
        <View style={{ gap: 4 }}>
          <Text style={type(400, 12, 16, c.muted)}>
            {label} · {shortDateTime(scan.created_at)}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: dot,
              }}
            />
            <Text style={[type(600, 16, 22), { flexShrink: 1 }]}>
              {ripenessText(scan)}
            </Text>
          </View>
        </View>
      </View>
    </Arrive>
  );
}

export function CompareScreen({
  navigation,
  route,
}: NativeStackScreenProps<HistoryRoutes, "Compare">) {
  const { service } = useAppController();
  const { colors: c } = useTheme();
  const type = useType();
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
  // One sentence: the ripeness change, or the condition change when ripeness
  // did not change (or cannot be compared) and condition did.
  const conditionChanged =
    !!result &&
    result.older.visible_condition !== null &&
    result.newer.visible_condition !== null &&
    result.older.visible_condition !== result.newer.visible_condition;
  const ripenessSame = !!result && result.ripeness.startsWith("Both scans");
  const change = result
    ? conditionChanged && (ripenessSame || !result.sameProduce)
      ? result.condition
      : result.ripeness
    : "";
  return (
    <Screen
      header={<Header title="Compare scans" back={() => navigation.goBack()} />}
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
          <Arrive index={0}>
            <View
              style={{
                backgroundColor: c.soft,
                borderRadius: 28,
                padding: 24,
                gap: 8,
              }}
            >
              <Text style={type(700, 13, 18, c.accent)}>
                {result.sameProduce ? `${produceName(result.produce)} · ` : ""}
                {shortDate(result.older.created_at)} →{" "}
                {shortDate(result.newer.created_at)}
              </Text>
              <Text style={[type(700, 36, 44), { letterSpacing: -0.7 }]}>
                {ripenessText(result.newer)}
                {result.newer.ripeness ? " now" : ""}
              </Text>
              <Text style={type(400, 16, 24, c.muted)}>
                Was {ripenessText(result.older).toLowerCase()} on{" "}
                {shortDate(result.older.created_at)}.
              </Text>
            </View>
          </Arrive>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <ScanCard scan={result.older} label="Older" index={1} />
            <ScanCard scan={result.newer} label="Newer" index={2} />
          </View>
          <Arrive index={3}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 14,
                backgroundColor: c.soft,
                borderRadius: 24,
                padding: 16,
              }}
            >
              <IconTile icon="eye" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type(400, 12, 16, c.muted)}>What changed</Text>
                <Text style={type(400, 16, 24)}>{change}</Text>
              </View>
            </View>
          </Arrive>
          {!result.sameProduce && (
            <Arrive index={4}>
              <View
                style={{
                  backgroundColor: c.soft,
                  borderRadius: 24,
                  padding: 16,
                  gap: 4,
                }}
              >
                <Text style={type(600, 16, 22)}>
                  These scans are not of the same fruit.
                </Text>
                <Text style={type(400, 14, 20, c.muted)}>
                  The stages are compared as saved, but the change is not one
                  item ripening.
                </Text>
              </View>
            </Arrive>
          )}
          <Arrive index={5}>
            <InfoLine>
              Compares the saved stages only. Firmness, taste and food safety
              are not checked.
            </InfoLine>
          </Arrive>
          <Button secondary onPress={() => navigation.goBack()}>
            Pick other scans
          </Button>
        </>
      )}
    </Screen>
  );
}
