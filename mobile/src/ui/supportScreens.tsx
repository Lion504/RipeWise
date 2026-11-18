import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppController } from "../controller";
import { createApiService, normalizeBackendUrl } from "../services";
import type { AppMode, Health } from "../types";
import {
  Badge,
  Button,
  Card,
  ErrorPanel,
  Header,
  Loading,
  RowAction,
  Screen,
  SourceLink,
  displayError,
  useResource,
  useReducedMotion,
  type DisplayError,
} from "./components";
import { Icon, Sprig } from "./icons";
import { ModeNotice } from "./mode";
import {
  navigationRef,
  showHelp,
  showSettings,
  type RootRoutes,
} from "./routes";
import { colors, styles } from "./theme";

export function SettingsScreen({
  navigation,
}: NativeStackScreenProps<RootRoutes, "Settings">) {
  const app = useAppController();
  const reduced = useReducedMotion();
  const [address, setAddress] = useState(app.backendUrl);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [health, setHealth] = useState<Health>();
  const [error, setError] = useState<DisplayError>();
  const [notice, setNotice] = useState<string>();
  const [reset, setReset] = useState(false);
  const request = useRef<AbortController | null>(null);
  const insets = useSafeAreaInsets();
  const focused = useRef(false);
  useEffect(() => {
    setAddress(app.backendUrl);
  }, [app.backendUrl]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      setPending(false);
      setChecking(false);
      return () => {
        focused.current = false;
        request.current?.abort();
      };
    }, []),
  );
  const changeMode = async (mode: AppMode) => {
    if (pending || checking) return;
    setPending(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await app.setMode(mode);
      if (focused.current)
        setNotice(
          mode === "preview"
            ? "Preview mode selected. Sample data stays separate from API history."
            : "API mode selected. Assessments use your configured backend.",
        );
    } catch (reason) {
      if (focused.current) setError(displayError(reason));
    } finally {
      if (focused.current) setPending(false);
    }
  };
  const saveAddress = async () => {
    if (pending || checking) return;
    setPending(true);
    setError(undefined);
    setNotice(undefined);
    setHealth(undefined);
    try {
      await app.setBackendUrl(address);
      if (focused.current) setNotice("Backend address saved on this device.");
    } catch (reason) {
      if (focused.current) setError(displayError(reason));
    } finally {
      if (focused.current) setPending(false);
    }
  };
  const check = async () => {
    if (pending || checking) return;
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setHealth(undefined);
    setError(undefined);
    setNotice(undefined);
    try {
      const normalized = normalizeBackendUrl(address);
      await app.setBackendUrl(normalized);
      if (controller.signal.aborted) return;
      const result = await createApiService(normalized, {
        platform: Platform.OS === "web" ? "web" : "native",
      }).health(controller.signal);
      if (!controller.signal.aborted) setHealth(result);
    } catch (reason) {
      if (!controller.signal.aborted) setError(displayError(reason));
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  };
  const restore = async () => {
    setPending(true);
    setError(undefined);
    try {
      await app.resetPreview();
      if (focused.current) {
        setReset(false);
        setNotice("Starting sample history restored.");
      }
    } catch (reason) {
      if (focused.current) {
        setReset(false);
        setError(displayError(reason));
      }
    } finally {
      if (focused.current) setPending(false);
    }
  };
  const cameraSettings = () => {
    if (Platform.OS === "web") showHelp();
    else void Linking.openSettings();
  };
  return (
    <>
      <Screen
        avoidKeyboard
        header={<Header title="RipeWise" back={() => navigation.goBack()} />}
      >
        <View style={local.titleRow}>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={styles.title}>Settings</Text>
            <Text style={[styles.body, { color: colors.muted }]}>
              Use the same Wi-Fi as your laptop.
            </Text>
          </View>
          <Sprig />
        </View>
        <Text style={styles.heading}>Assessment mode</Text>
        <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
          {(
            [
              [
                "preview",
                "Preview mode",
                "Explore clearly labelled sample assessments. No model analysis.",
              ],
              [
                "api",
                "API mode",
                "Send camera photos to your configured laptop backend.",
              ],
            ] as const
          ).map(([mode, title, copy]) => (
            <Pressable
              key={mode}
              accessibilityRole="radio"
              accessibilityState={{
                checked: app.mode === mode,
                disabled: pending || checking,
              }}
              disabled={pending || checking}
              onPress={() => void changeMode(mode)}
              style={({ pressed }) => [
                local.modeOption,
                app.mode === mode && {
                  borderColor: colors.accent,
                  backgroundColor: colors.soft,
                },
                pressed && { opacity: 0.65 },
              ]}
            >
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.body, { fontWeight: "700" }]}>
                  {title}
                </Text>
                <Text style={styles.secondary}>{copy}</Text>
              </View>
              <View
                style={[
                  local.radio,
                  app.mode === mode && { backgroundColor: colors.accent },
                ]}
              >
                {app.mode === mode && (
                  <Icon name="check" size={16} color="white" />
                )}
              </View>
            </Pressable>
          ))}
        </View>
        <Card>
          <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
            <View style={local.iconBadge}>
              <Icon name="laptop" />
            </View>
            <Text style={[styles.heading, { flex: 1 }]}>Laptop connection</Text>
          </View>
          <Text style={styles.label}>BACKEND ADDRESS</Text>
          <TextInput
            accessibilityLabel="Backend address"
            value={address}
            onChangeText={(value) => {
              setAddress(value);
              setError(undefined);
              setHealth(undefined);
              setNotice(undefined);
            }}
            placeholder="http://<laptop-address>:8000"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            editable={!pending && !checking}
            onSubmitEditing={() => void saveAddress()}
            style={local.input}
          />
          <Text style={styles.secondary}>
            Use the laptop’s API address. It is saved only in this app’s device
            settings.
          </Text>
          <Button
            secondary
            disabled={checking}
            busy={pending}
            onPress={() => void saveAddress()}
          >
            Save address
          </Button>
          <Button
            disabled={pending}
            busy={checking}
            onPress={() => void check()}
          >
            Check connection
          </Button>
        </Card>
        <Text style={styles.secondary}>
          A connection check contacts the configured backend, including in
          Preview mode. It does not run a photo assessment.
        </Text>
        {checking && <Loading label="Checking the backend…" />}
        {health && (
          <Card soft>
            <Text style={styles.heading}>Backend reachable</Text>
            <Text style={styles.body}>
              Model readiness has not been checked.
            </Text>
            <Text style={styles.secondary}>
              Configured backend mode:{" "}
              {health.model_mode === "mock"
                ? "Mock — sample assessments"
                : "Model — readiness not tested"}
              .
            </Text>
          </Card>
        )}
        {error && <ErrorPanel error={error} retry={() => void check()} />}
        {notice && (
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {notice}
          </Text>
        )}
        <RowAction
          title="Camera permissions"
          subtitle={
            Platform.OS === "web"
              ? "Browser camera access help"
              : "Open Android / phone settings"
          }
          icon="camera"
          onPress={cameraSettings}
        />
        <RowAction
          title="Help & FAQ"
          subtitle="Photo tips and connection help"
          icon="help"
          onPress={showHelp}
        />
        <RowAction
          title="About RipeWise"
          subtitle="Visible ripeness and condition"
          icon="leaf"
          onPress={() => navigation.navigate("About")}
        />
        {app.mode === "preview" && (
          <Button
            secondary
            disabled={pending || checking}
            onPress={() => setReset(true)}
          >
            Reset sample history
          </Button>
        )}
        <View style={local.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heading}>Banana, apple and tomato.</Text>
            <Text style={styles.secondary}>
              Your observations, your choice.
            </Text>
          </View>
          <Sprig />
        </View>
      </Screen>
      {reset && (
        <Modal
          transparent
          visible
          animationType={reduced ? "none" : "fade"}
          onRequestClose={() => {
            setReset(false);
          }}
        >
          <View style={local.scrim}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={{ width: "100%" }}
              contentContainerStyle={{
                flexGrow: 1,
                alignItems: "center",
                justifyContent: "center",
                paddingVertical: insets.top + 16,
              }}
            >
              <View
                accessibilityViewIsModal
                style={[
                  local.dialog,
                  { paddingBottom: Math.max(24, insets.bottom + 16) },
                ]}
              >
                <Text style={styles.heading}>Reset sample history?</Text>
                <Text style={styles.body}>
                  Restore the three starting sample records on this device. This
                  does not change API history.
                </Text>
                <Button busy={pending} onPress={() => void restore()}>
                  Reset samples
                </Button>
                <Button
                  secondary
                  disabled={pending}
                  onPress={() => setReset(false)}
                >
                  Cancel
                </Button>
              </View>
            </ScrollView>
          </View>
        </Modal>
      )}
    </>
  );
}

export function HelpScreen({
  navigation,
}: NativeStackScreenProps<RootRoutes, "Help">) {
  const { mode } = useAppController();
  return (
    <Screen
      header={<Header title="RipeWise" back={() => navigation.goBack()} />}
    >
      <Text style={[styles.title, { fontSize: 30, lineHeight: 38 }]}>
        A little guidance.
      </Text>
      <Text style={styles.body}>Make each photo useful.</Text>
      <Card soft>
        <View style={local.titleRow}>
          <Icon name="camera" />
          <Text style={[styles.heading, { flex: 1 }]}>
            A clearer photo helps
          </Text>
        </View>
        <Text style={styles.body}>One item. Good, even light.</Text>
        <Text style={styles.body}>
          Keep the surface visible. If the result is unclear, follow its
          explanation and retake the photo.
        </Text>
      </Card>
      <Card>
        <Text style={styles.heading}>Understanding your result</Text>
        <Text style={styles.body}>
          Ripeness describes visible colour and spotting. Visible condition
          describes visible damage.
        </Text>
        <Text style={styles.body}>
          “Could not assess” means the photo did not provide enough evidence for
          that dimension. Read the returned limitation.
        </Text>
        <Text style={styles.secondary}>
          A Demo result is sample content. No model analysis was performed. Demo
          results stay marked in history.
        </Text>
      </Card>
      <Card soft>
        <Text style={styles.heading}>Where your photo goes</Text>
        <Text style={styles.body}>
          In API mode, the phone sends the photo to your laptop. The laptop
          keeps the assessment without retaining the uploaded photo. The phone
          keeps its own copy for your history until you delete the scan.
        </Text>
        <Text style={styles.body}>
          Preview mode produces sample assessments without analysing the photo.
        </Text>
      </Card>
      <Card>
        <Text style={styles.heading}>What a photo can’t tell</Text>
        <Text style={styles.body}>
          A photo cannot establish firmness, smell, internal quality,
          contamination, food safety or a precise remaining shelf life.
        </Text>
      </Card>
      <Card>
        <Text style={styles.heading}>Nutrition is a reference</Text>
        <Text style={styles.body}>
          Item nutrition is separate information per 100 g from Fruityvice. It
          does not describe your photographed item or indicate freshness.
        </Text>
      </Card>
      <RowAction
        title="Connection help"
        subtitle="Check Wi-Fi and the laptop backend address in Settings."
        icon="laptop"
        onPress={showSettings}
      />
      {Platform.OS === "web" && (
        <Card>
          <Text style={styles.heading}>Browser camera access</Text>
          <Text style={styles.body}>
            Allow camera access in your browser’s site permissions, then return
            to Scan and open the camera. Camera access may require a secure
            browser context.
          </Text>
        </Card>
      )}
      <RowAction
        title="Item appearance guide"
        subtitle={
          mode === "preview"
            ? "Current draft · review pending"
            : "Current guide from your backend"
        }
        icon="leaf"
        onPress={() => navigation.navigate("Guide")}
      />
    </Screen>
  );
}

export function GuideScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootRoutes, "Guide">) {
  const { service, mode } = useAppController();
  const reference = route.params?.reference;
  const produce =
    route.params?.produce ||
    (reference?.id?.startsWith("tomato")
      ? "tomato"
      : reference?.id?.startsWith("apple")
        ? "apple"
        : "banana");
  const load = useCallback(
    (signal: AbortSignal) => service.getGuide(produce, signal),
    [service, produce],
  );
  const resource = useResource(load);
  const pName = resource.data?.produce || produce;
  const produceTitle = `${pName.charAt(0).toUpperCase() + pName.slice(1)} guide`;
  return (
    <Screen
      header={<Header title="RipeWise" back={() => navigation.goBack()} />}
    >
      <View style={local.titleRow}>
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={styles.title}>{produceTitle}</Text>
          <Text style={styles.body}>Visible ripeness, with limits.</Text>
        </View>
        <Sprig />
      </View>
      <ModeNotice />
      {resource.loading && <Loading label="Loading the current guide…" />}
      {resource.error && (
        <ErrorPanel error={resource.error} retry={resource.refresh} />
      )}
      {resource.data && (
        <>
          <Badge>{`Current guide · v${resource.data.version}`}</Badge>
          {mode === "preview" && (
            <Text style={styles.secondary}>
              Draft · teammate review pending.
            </Text>
          )}
          {reference && (
            <Card soft>
              <Text style={styles.body}>
                {reference.id === resource.data.id &&
                reference.version === resource.data.version
                  ? `This scan references the current guide, v${resource.data.version}.`
                  : `This scan references ${reference.id}, v${reference.version}. You are viewing the current guide, ${resource.data.id}, v${resource.data.version}.`}
              </Text>
            </Card>
          )}
          <Card>
            <Text style={styles.heading}>{resource.data.title}</Text>
            {resource.data.points.map((point, i) => (
              <View key={i} style={local.guidePoint}>
                <View style={local.number}>
                  <Text style={[styles.label, { color: colors.ink }]}>
                    {i + 1}
                  </Text>
                </View>
                <Text style={[styles.body, { flex: 1 }]}>{point}</Text>
              </View>
            ))}
          </Card>
          <Card soft>
            <Text style={[styles.body, { fontWeight: "700" }]}>
              Ripeness and condition are different.
            </Text>
            <Text style={styles.body}>
              Spotting alone does not establish decay. Internal quality and food
              safety cannot be assessed from a photo.
            </Text>
          </Card>
          <Text style={styles.heading}>Sources</Text>
          {resource.data.sources.map((source, i) => (
            <View key={`${source.url}-${i}`} style={{ gap: 2 }}>
              <SourceLink title={source.title} url={source.url} />
              <Text style={styles.secondary}>
                Source access recorded {source.accessed_at}
              </Text>
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}

export function AboutScreen({
  navigation,
}: NativeStackScreenProps<RootRoutes, "About">) {
  return (
    <Screen
      header={<Header title="RipeWise" back={() => navigation.goBack()} />}
    >
      <View style={local.titleRow}>
        <Text style={styles.title}>Banana, apple and tomato.</Text>
        <Sprig />
      </View>
      <Text style={styles.body}>
        RipeWise helps you understand visible ripeness and condition so you can
        make your own item-selection decisions.
      </Text>
      <Card soft>
        <Icon name="leaf" size={36} />
        <Text style={styles.heading}>Your observations, your choice.</Text>
        <Text style={styles.body}>
          Ripeness, visible damage and food safety are different questions. A
          photo does not establish internal quality or a precise remaining shelf
          life.
        </Text>
      </Card>
      <RowAction
        title="Help & FAQ"
        subtitle="How capture, history and nutrition work"
        icon="help"
        onPress={showHelp}
      />
      <RowAction
        title="Item appearance guide"
        subtitle="Read the guide and source references"
        icon="leaf"
        onPress={() => navigation.navigate("Guide")}
      />
      <RowAction
        title="Connection settings"
        subtitle="Preview or laptop API mode"
        icon="laptop"
        onPress={showSettings}
      />
    </Screen>
  );
}

const local = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  modeOption: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    padding: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 64,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    minHeight: 52,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 16,
  },
  iconBadge: {
    width: 44,
    height: 44,
    backgroundColor: colors.soft,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  scrim: {
    flex: 1,
    backgroundColor: "rgba(20,40,26,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  dialog: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: colors.canvas,
    borderRadius: 28,
    padding: 24,
    gap: 20,
  },
  guidePoint: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 16,
  },
  number: {
    minWidth: 26,
    minHeight: 26,
    borderRadius: 13,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
    padding: 4,
  },
});
