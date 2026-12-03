import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Linking,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAutoDismiss } from "./autoDismiss";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAppController } from "../controller";
import { MODEL_TOTAL_MB } from "../onPhone/manifest";
import { phoneRowAction, phoneRowText } from "../onPhone/modelState";
import {
  checkForUpdate,
  updateRowText,
  type UpdateRowState,
} from "../appUpdate";
import { GlassButton, GlassCard, pillSurface } from "./glass";
import { ShineLabel } from "./shineLabel";
import { rgba } from "./glassFill";
import { DownloadProgress, downloadLine } from "./modelDownload";
import { createApiService, normalizeBackendUrl } from "../services";
import { stagesFor as stagesForProduce } from "../stages";
import type { AppMode, Appearance, Health, KeepHistory } from "../types";
import {
  Button,
  Card,
  ErrorPanel,
  Header,
  Loading,
  Screen,
  displayError,
  openSource,
  useResource,
  type DisplayError,
} from "./components";
import { Icon } from "./icons";
import {
  GlassSegmented,
  GlassSwitch,
  GroupedCard,
  InfoLine,
  ListRow,
  RadioRow,
  SectionLabel,
  useType,
} from "./lists";
import { RipeWiseLogo } from "./logo";
import { BottomSheet } from "./sheet";
import { stageColour, stageName } from "./stageScale";
import { showHelp, showSettings, type RootRoutes } from "./routes";
import { useReducedMotion, useTheme } from "./theme";
import { THIRD_PARTY_NOTICES } from "../thirdPartyNotices";

const appVersion: string = require("../../app.json").expo.version;

type LicenceCredit = {
  name: string;
  text: string;
  url?: string;
  linkLabel?: string;
};

// Keep in step with THIRD_PARTY_NOTICES.md at the repository root.
const LICENCE_CREDITS: LicenceCredit[] = [
  {
    name: "RipeWise ripeness add-ons",
    text: "Licence CC BY-NC 4.0. For non-commercial use only. Four LoRA add-ons by timo6677, trained for this project.",
    url: "https://huggingface.co/timo6677/qwen3.5-0.8b-fruit-ripeness-lora",
    linkLabel: "Model page on Hugging Face",
  },
  {
    name: "Qwen3.5-0.8B (base model)",
    text: "Copyright Qwen team, Alibaba Cloud. Licence Apache 2.0. The base model files are redistributed unchanged except for GGUF conversion and 4-bit quantisation. The model ships no NOTICE file.",
    url: "https://huggingface.co/Qwen/Qwen3.5-0.8B",
    linkLabel: "Qwen3.5-0.8B on Hugging Face",
  },
  {
    name: "llama.cpp and llama.rn",
    text: "MIT licence. Copyright The ggml authors (llama.cpp) and Jhen-Jie Hong (llama.rn). They run the model on this phone.",
  },
  {
    name: "BananaImageBD v2",
    text: "Ferdaus, Prito, Rasel, Ahmed, Saykot, Shanta, Akter, Das, Islam, Hasan and Ali (2024), Mendeley Data. CC BY 4.0. https://doi.org/10.17632/ptfscwtnyz.2",
    url: "https://doi.org/10.17632/ptfscwtnyz.2",
    linkLabel: "Dataset DOI",
  },
  {
    name: "BananaID v1",
    text: "Mutrofin, Fatichah, Yuniarti and Setiawan (2025), Mendeley Data. CC BY 4.0. https://doi.org/10.17632/h6n5srjjyw.1",
    url: "https://doi.org/10.17632/h6n5srjjyw.1",
    linkLabel: "Dataset DOI",
  },
  {
    name: "Banana Prata Catarina v1",
    text: "Martins Neto (2023), Mendeley Data. CC BY 4.0. https://doi.org/10.17632/7vb4djkbrc.1",
    url: "https://doi.org/10.17632/7vb4djkbrc.1",
    linkLabel: "Dataset DOI",
  },
  {
    name: "Multi-Stage Apple Dataset",
    text: "Wang and Wang (2026), Mendeley Data, version 4. The record says CC BY 4.0, the paper says CC BY-NC 4.0. RipeWise follows the stricter one, non-commercial. https://doi.org/10.17632/gfcmdbvw65.4",
    url: "https://doi.org/10.17632/gfcmdbvw65.4",
    linkLabel: "Dataset DOI",
  },
  {
    name: "OpenField-BD Tomato Maturity",
    text: "Rahim and Rahman (2026), Zenodo. CC BY 4.0. https://doi.org/10.5281/zenodo.20176021",
    url: "https://doi.org/10.5281/zenodo.20176021",
    linkLabel: "Dataset DOI",
  },
  {
    name: "Unified Tomato Detection and Ripeness",
    text: "Karkooti (2026), Hugging Face. CC BY 4.0. https://huggingface.co/datasets/ParsaVictor/tomato-ripeness-detection",
    url: "https://huggingface.co/datasets/ParsaVictor/tomato-ripeness-detection",
    linkLabel: "Dataset page",
  },
  {
    name: "Plus Jakarta Sans",
    text: "Copyright 2020 The Plus Jakarta Sans Project Authors. SIL Open Font License 1.1.",
  },
  {
    name: "USDA guide sources",
    text: "Ripeness guides cite United States Department of Agriculture publications. Nutrition values come from Fruityvice.",
  },
  {
    name: "Illustration",
    text: "The banana illustration was made for this project.",
  },
];

const APPEARANCE_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const satisfies readonly { value: Appearance; label: string }[];

const KEEP_OPTIONS = [
  { value: "50", label: "Last 50" },
  { value: "200", label: "Last 200" },
  { value: "all", label: "Everything" },
] as const satisfies readonly { value: KeepHistory; label: string }[];

export function SettingsScreen({
  navigation,
}: NativeStackScreenProps<RootRoutes, "Settings">) {
  const app = useAppController();
  const { colors: c } = useTheme();
  const type = useType();
  const isFocused = useIsFocused();
  const [address, setAddress] = useState(app.backendUrl);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [health, setHealth] = useState<Health>();
  const [error, setError] = useState<DisplayError>();
  const [notice, setNotice] = useState<string>();
  // A notice about one mode is hidden once another mode is active.
  const [noticeMode, setNoticeMode] = useState<AppMode | null>(null);
  const shownNotice = Boolean(
    notice && (noticeMode === null || noticeMode === app.mode),
  );
  const noticeOpacity = useAutoDismiss(shownNotice, notice, () =>
    setNotice(undefined),
  );
  const [reset, setReset] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [modelAsk, setModelAsk] = useState(false);
  // Saved scans in the active history: undefined while counting, null if unknown.
  const [count, setCount] = useState<number | null | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const [update, setUpdate] = useState<UpdateRowState>({ status: "idle" });
  const updateRequest = useRef<AbortController | null>(null);
  const focused = useRef(false);
  const { service } = app;
  useEffect(() => {
    setAddress(app.backendUrl);
  }, [app.backendUrl]);
  const refreshCount = useCallback(() => {
    const controller = new AbortController();
    setCount(undefined);
    service
      .getHistory(1, 0, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setCount(page.total);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCount(null);
      });
    return () => controller.abort();
  }, [service]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      setPending(false);
      setChecking(false);
      const stop = refreshCount();
      return () => {
        focused.current = false;
        request.current?.abort();
        updateRequest.current?.abort();
        updateRequest.current = null;
        setUpdate((now) =>
          now.status === "checking" ? { status: "idle" } : now,
        );
        stop();
      };
    }, [refreshCount]),
  );
  const changeMode = async (mode: AppMode) => {
    if (pending || checking || mode === app.mode) return;
    setPending(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await app.setMode(mode);
      if (focused.current) {
        setNoticeMode(mode);
        setNotice(
          mode === "preview"
            ? "Preview mode selected. Sample data stays separate from other history."
            : mode === "phone"
              ? "On-device AI selected. Photos are assessed on the phone, with no network."
              : "Laptop server selected. Assessments use your configured backend.",
        );
      }
    } catch (reason) {
      if (focused.current) setError(displayError(reason));
    } finally {
      if (focused.current) setPending(false);
    }
  };
  const changeAppearance = async (appearance: Appearance) => {
    setError(undefined);
    try {
      await app.setAppearance(appearance);
    } catch (reason) {
      if (focused.current) setError(displayError(reason));
    }
  };
  const changeSavePhotos = async (value: boolean) => {
    setError(undefined);
    try {
      await app.setSavePhotos(value);
    } catch (reason) {
      if (focused.current) setError(displayError(reason));
    }
  };
  const changeKeepHistory = async (value: KeepHistory) => {
    setError(undefined);
    try {
      await app.setKeepHistory(value);
      if (focused.current && value !== "all") {
        setNoticeMode(app.mode);
        setNotice(
          app.mode === "api"
            ? `After each new scan, older scans are deleted from your laptop history, keeping the newest ${value}.`
            : app.mode === "phone"
              ? `After each new scan, older scans are deleted from this phone, keeping the newest ${value}.`
              : `After each new scan, older sample scans are deleted, keeping the newest ${value}.`,
        );
      } else if (focused.current) setNotice(undefined);
    } catch (reason) {
      if (focused.current) setError(displayError(reason));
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
  const checkUpdate = async () => {
    // One check at a time, also for two taps before the screen has redrawn.
    if (updateRequest.current) return;
    const controller = new AbortController();
    updateRequest.current = controller;
    setUpdate({ status: "checking" });
    const result = await checkForUpdate({
      fetch: (url, init) => fetch(url, init),
      currentVersion: appVersion,
      signal: controller.signal,
    });
    if (updateRequest.current === controller) updateRequest.current = null;
    if (!controller.signal.aborted) setUpdate(result);
  };
  const openRelease = async (url: string) => {
    try {
      if (new URL(url).protocol !== "https:") throw new Error("Invalid link");
      await Linking.openURL(url);
    } catch {
      Alert.alert("Download page unavailable", "The page could not be opened.");
    }
  };
  const updateText = updateRowText(update, appVersion);
  const restore = async () => {
    setPending(true);
    setError(undefined);
    try {
      await app.resetPreview();
      if (focused.current) {
        setReset(false);
        setNotice("Starting sample history restored.");
        refreshCount();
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
  const deleteAll = async () => {
    setPending(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const removed = await app.deleteAllScans();
      if (focused.current) {
        setDeleteAsk(false);
        setNotice(
          removed === 0
            ? "There were no saved scans to delete."
            : `Deleted ${removed} ${removed === 1 ? "scan" : "scans"}. History is now empty.`,
        );
        refreshCount();
      }
    } catch (reason) {
      if (focused.current) {
        setDeleteAsk(false);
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
  const historyName =
    app.mode === "preview"
      ? "sample history"
      : app.mode === "phone"
        ? "history on this phone"
        : "laptop history";
  const countText =
    count === undefined
      ? "Counting…"
      : count === null
        ? "Not available"
        : `${count} ${count === 1 ? "scan" : "scans"}`;
  return (
    <>
      <Screen
        avoidKeyboard
        header={<Header title="Settings" back={() => navigation.goBack()} />}
      >
        <View style={{ gap: 10 }}>
          <SectionLabel>Appearance</SectionLabel>
          <GlassSegmented
            label="Appearance"
            options={APPEARANCE_OPTIONS}
            value={app.appearance}
            onChange={(value) => void changeAppearance(value)}
          />
        </View>
        <View style={{ gap: 10 }}>
          <SectionLabel>Where the model runs</SectionLabel>
          <GroupedCard inset={70}>
            <RadioRow
              icon="ai"
              title="On-device AI"
              titleNode={
                <ShineLabel
                  text="On-device AI"
                  textStyle={type(600, 16, 22)}
                  iconColor={c.accent}
                  showIcon={false}
                  active={isFocused}
                />
              }
              sub={
                !app.phone.support.supported
                  ? `Not supported. ${app.phone.support.reason}`
                  : (phoneRowText({
                      mode: app.mode,
                      model: app.phone.model,
                      totalMb: MODEL_TOTAL_MB,
                    }) ?? downloadLine(app.phone.model))
              }
              checked={app.mode === "phone"}
              disabled={
                pending ||
                checking ||
                !app.phone.support.supported ||
                app.phone.model.phase === "checking" ||
                app.phone.model.phase === "downloading"
              }
              onPress={() =>
                phoneRowAction({ mode: app.mode, model: app.phone.model }) ===
                "select"
                  ? void changeMode("phone")
                  : app.phone.startDownload(true)
              }
            />
            <RadioRow
              icon="laptop"
              title="Laptop server"
              sub="Sends photos to your own laptop."
              checked={app.mode === "api"}
              disabled={pending || checking}
              onPress={() => void changeMode("api")}
            />
            <RadioRow
              icon="eye"
              title="Preview mode"
              sub="Sample results. No model analysis."
              checked={app.mode === "preview"}
              disabled={pending || checking}
              onPress={() => void changeMode("preview")}
            />
          </GroupedCard>
        </View>
        {app.phone.support.supported &&
          (app.phone.model.phase === "downloading" ||
            app.phone.model.phase === "error" ||
            (app.phone.model.phase === "absent" &&
              app.phone.model.doneBytes > 0)) && (
            <GroupedCard>
              <View style={{ padding: 16, gap: 10 }}>
                <DownloadProgress phone={app.phone} />
                {app.phone.model.phase !== "downloading" && (
                  <GlassButton
                    height={48}
                    onPress={() => app.phone.startDownload(true)}
                  >
                    {app.phone.model.phase === "error"
                      ? "Try again"
                      : app.phone.model.update
                        ? "Download update"
                        : "Resume download"}
                  </GlassButton>
                )}
              </View>
            </GroupedCard>
          )}
        {app.phone.support.supported &&
          (app.phone.model.phase === "ready" ||
            app.phone.model.phase === "error") && (
            <GlassButton
              variant="secondary"
              height={48}
              onPress={() => setModelAsk(true)}
            >
              Delete and download the model again
            </GlassButton>
          )}
        {app.mode === "api" && (
          <GlassCard style={{ padding: 16, gap: 10 }}>
            <Text style={type(700, 12, 16, c.muted)}>Backend address</Text>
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
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              textContentType="URL"
              editable={!pending && !checking}
              onSubmitEditing={() => void saveAddress()}
              style={[
                type(400, 16, 22),
                {
                  minHeight: 52,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: c.border,
                  paddingHorizontal: 14,
                  backgroundColor: c.canvas,
                },
              ]}
            />
            <Text style={type(400, 13, 18, c.muted)}>
              Use the same Wi-Fi as your laptop. The address is saved only on
              this phone.
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button
                  secondary
                  disabled={checking}
                  busy={pending}
                  onPress={() => void saveAddress()}
                >
                  Save
                </Button>
              </View>
              <View style={{ flex: 2 }}>
                <Button
                  disabled={pending}
                  busy={checking}
                  onPress={() => void check()}
                >
                  Check connection
                </Button>
              </View>
            </View>
          </GlassCard>
        )}
        {checking && <Loading label="Checking the backend…" />}
        {health && (
          <Card soft>
            <Text style={type(700, 20, 28)}>Backend reachable</Text>
            <Text style={type(400, 16, 24)}>
              Model readiness has not been checked.
            </Text>
            <Text style={type(400, 14, 20, c.muted)}>
              Configured backend mode:{" "}
              {health.model_mode === "mock"
                ? "Mock — sample assessments"
                : "Model — readiness not tested"}
              .
            </Text>
          </Card>
        )}
        {error && <ErrorPanel error={error} retry={() => void check()} />}
        {notice && (noticeMode === null || noticeMode === app.mode) && (
          <Animated.Text
            accessibilityLiveRegion="polite"
            style={[type(400, 16, 24), { opacity: noticeOpacity }]}
          >
            {notice}
          </Animated.Text>
        )}
        <View style={{ gap: 10 }}>
          <SectionLabel>Photos and history</SectionLabel>
          <GroupedCard>
            <ListRow
              title="Save photos with scans"
              sub="Off keeps only the result."
              trailing={
                <GlassSwitch
                  label="Save photos with scans"
                  value={app.savePhotos}
                  onChange={(value) => void changeSavePhotos(value)}
                />
              }
            />
            <View style={{ padding: 16, gap: 10 }}>
              <Text style={type(600, 16, 22)}>Keep history</Text>
              <GlassSegmented
                label="Keep history"
                options={KEEP_OPTIONS}
                value={app.keepHistory}
                onChange={(value) => void changeKeepHistory(value)}
              />
            </View>
          </GroupedCard>
        </View>
        <View style={{ gap: 10 }}>
          <SectionLabel>Storage</SectionLabel>
          <GroupedCard>
            <ListRow icon="camera" title="Saved scans" sub={countText} />
            <View style={{ padding: 16, gap: 10 }}>
              <Button
                destructive
                disabled={pending || checking}
                onPress={() => setDeleteAsk(true)}
              >
                Delete all scans
              </Button>
              {app.mode === "preview" && (
                <Button
                  secondary
                  disabled={pending || checking}
                  onPress={() => setReset(true)}
                >
                  Reset sample history
                </Button>
              )}
            </View>
          </GroupedCard>
        </View>
        <View style={{ gap: 10 }}>
          <SectionLabel>Language</SectionLabel>
          <GroupedCard>
            <ListRow
              icon="help"
              title="Language"
              sub="More languages later"
              trailing={<Text style={type(600, 15, 20, c.muted)}>English</Text>}
            />
          </GroupedCard>
        </View>
        <View style={{ gap: 10 }}>
          <SectionLabel>Privacy</SectionLabel>
          <GroupedCard>
            <ListRow
              icon="info"
              title="Usage data"
              sub="RipeWise collects none. The model download comes from Hugging Face and Check for updates asks GitHub, each only when you start it."
            />
          </GroupedCard>
        </View>
        <View style={{ gap: 10 }}>
          <SectionLabel>More</SectionLabel>
          <GroupedCard inset={70}>
            <ListRow
              icon="camera"
              title="Camera permissions"
              sub={
                Platform.OS === "web"
                  ? "Browser camera access help"
                  : "Open phone settings"
              }
              onPress={cameraSettings}
            />
            <ListRow
              icon="help"
              title="Help & FAQ"
              sub="Photo tips and how results work"
              onPress={showHelp}
            />
            <View accessibilityLiveRegion="polite">
              <ListRow
                icon={update.status === "available" ? "download" : "check"}
                title={updateText.title}
                sub={updateText.sub}
                external={update.status === "available"}
                disabled={update.status === "checking"}
                onPress={
                  update.status === "available"
                    ? () => void openRelease(update.url)
                    : () => void checkUpdate()
                }
              />
            </View>
            <ListRow
              icon="leaf"
              title="About RipeWise"
              sub="What it does and credits"
              onPress={() => navigation.navigate("About")}
            />
          </GroupedCard>
        </View>
      </Screen>
      {reset && (
        <BottomSheet
          title="Reset sample history?"
          onClose={() => setReset(false)}
        >
          <Text style={type(400, 16, 24)}>
            Restore the three starting sample records on this device. This does
            not change laptop history.
          </Text>
          <Button busy={pending} onPress={() => void restore()}>
            Reset samples
          </Button>
          <Button secondary disabled={pending} onPress={() => setReset(false)}>
            Cancel
          </Button>
        </BottomSheet>
      )}
      {modelAsk && (
        <BottomSheet
          title="Delete the model and download it again?"
          onClose={() => setModelAsk(false)}
        >
          <Text style={type(400, 16, 24)}>
            The model on this phone is deleted first. Scans on this phone do not
            work until the {MODEL_TOTAL_MB} MB download has finished.
          </Text>
          <Button
            destructive
            onPress={() => {
              setModelAsk(false);
              void app.phone.redownload();
            }}
          >
            Delete and download
          </Button>
          <Button secondary onPress={() => setModelAsk(false)}>
            Cancel
          </Button>
        </BottomSheet>
      )}
      {deleteAsk && (
        <BottomSheet
          title="Delete all scans?"
          onClose={() => !pending && setDeleteAsk(false)}
        >
          <Text style={type(400, 16, 24)}>
            This removes every saved assessment from your {historyName}, and
            their photos from this phone. It cannot be undone.
          </Text>
          <Button destructive busy={pending} onPress={() => void deleteAll()}>
            Delete all
          </Button>
          <Button
            secondary
            disabled={pending}
            onPress={() => setDeleteAsk(false)}
          >
            Cancel
          </Button>
        </BottomSheet>
      )}
    </>
  );
}

/** One FAQ row: question with a rotating chevron, answer lines when open. */
function FaqRow({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const { colors: c } = useTheme();
  const type = useType();
  const reduced = useReducedMotion();
  const turn = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(turn, {
      toValue: open ? 1 : 0,
      duration: reduced ? 0 : 200,
      useNativeDriver: true,
    }).start();
  }, [open, reduced, turn]);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => [
          {
            minHeight: 60,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            gap: 12,
          },
          pressed && { backgroundColor: c.press },
        ]}
      >
        <Text style={[type(600, 16, 22), { flex: 1 }]}>{title}</Text>
        <Animated.View
          style={{
            transform: [
              {
                rotate: turn.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0deg", "180deg"],
                }),
              },
            ],
          }}
        >
          <Icon name="down" size={20} color={c.muted} />
        </Animated.View>
      </Pressable>
      {open && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
          {children}
        </View>
      )}
    </View>
  );
}

type Faq = { key: string; title: string; lines: string[] };
const FAQS: Faq[] = [
  {
    key: "clear",
    title: "A clearer photo helps",
    lines: [
      "One item. Good, even light.",
      "Keep the surface visible. If the result is unclear, follow its explanation and retake the photo.",
    ],
  },
  {
    key: "result",
    title: "Understanding your result",
    lines: [
      "Ripeness describes visible colour and spotting.",
      "“Could not assess” means the photo did not give enough evidence. Read the explanation and try again.",
    ],
  },
  {
    key: "where",
    title: "Where your photo goes",
    lines: [
      "On-device AI: the photo is assessed by the model on the phone and goes nowhere.",
      "Laptop server mode: the phone sends the photo to your laptop, which does not keep it.",
      "Preview mode: sample results, and the photo is not analysed.",
      "Your history keeps its own copy until you delete the scan.",
    ],
  },
  {
    key: "cant",
    title: "What a photo can’t tell",
    lines: [
      "A photo cannot establish firmness, smell, internal quality, contamination, food safety or a precise remaining shelf life.",
    ],
  },
  {
    key: "nutrition",
    title: "Nutrition is a reference",
    lines: [
      "Nutrition values are per 100 g from Fruityvice. They do not describe your photographed item or its freshness.",
    ],
  },
];

export function HelpScreen({
  navigation,
}: NativeStackScreenProps<RootRoutes, "Help">) {
  const { colors: c } = useTheme();
  const type = useType();
  const [open, setOpen] = useState<string | null>(FAQS[0]!.key);
  const toggle = (key: string) =>
    setOpen((current) => (current === key ? null : key));
  const faqs: Faq[] =
    Platform.OS === "web"
      ? [
          ...FAQS,
          {
            key: "browser",
            title: "Browser camera access",
            lines: [
              "Allow camera access in your browser’s site permissions, then return to Scan and open the camera. Camera access may require a secure browser context.",
            ],
          },
        ]
      : FAQS;
  return (
    <Screen
      header={<Header title="Help & FAQ" back={() => navigation.goBack()} />}
    >
      <View style={{ gap: 6 }}>
        <Text
          accessibilityRole="header"
          style={[type(700, 26, 32), { letterSpacing: -0.5 }]}
        >
          A little guidance.
        </Text>
        <Text style={type(400, 16, 24, c.muted)}>Make each photo useful.</Text>
      </View>
      <GroupedCard>
        {faqs.map((faq) => (
          <FaqRow
            key={faq.key}
            title={faq.title}
            open={open === faq.key}
            onToggle={() => toggle(faq.key)}
          >
            {faq.lines.map((line) => (
              <Text key={line} style={type(400, 16, 24)}>
                {line}
              </Text>
            ))}
          </FaqRow>
        ))}
      </GroupedCard>
      <GroupedCard inset={70}>
        <ListRow
          icon="laptop"
          title="Connection help"
          sub="Only for laptop server mode"
          onPress={showSettings}
        />
      </GroupedCard>
    </Screen>
  );
}

export function GuideScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootRoutes, "Guide">) {
  const { service } = useAppController();
  const { colors: c } = useTheme();
  const type = useType();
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
  const stages = stagesForProduce(pName as typeof produce);
  const guide = resource.data;
  // Stage labels only when each point matches one stage; otherwise the points
  // are plain numbered tips.
  const pairStages = guide ? guide.points.length === stages.length : false;
  const latestAccess = guide?.sources
    .map((source) => source.accessed_at)
    .sort()
    .pop();
  const differs =
    !!guide &&
    !!reference &&
    (reference.id !== guide.id || reference.version !== guide.version);
  return (
    <Screen
      header={<Header title={produceTitle} back={() => navigation.goBack()} />}
    >
      {resource.loading && <Loading label="Loading the current guide…" />}
      {resource.error && (
        <ErrorPanel error={resource.error} retry={resource.refresh} />
      )}
      {guide && (
        <>
          <View
            style={{
              alignSelf: "flex-start",
              ...pillSurface(c),
              borderRadius: 14,
              paddingHorizontal: 12,
              paddingVertical: 6,
            }}
          >
            <Text style={type(600, 13, 18)}>
              {`Current guide · v${guide.version}`}
            </Text>
          </View>
          <GlassCard style={{ padding: 20, gap: 14 }}>
            <Text style={[type(700, 18, 24), { letterSpacing: -0.2 }]}>
              {guide.title}
            </Text>
            {guide.points.map((point, i) => {
              const stage = pairStages ? stages[i] : undefined;
              return (
                <View
                  key={i}
                  style={{
                    flexDirection: "row",
                    gap: 12,
                    alignItems: "flex-start",
                  }}
                >
                  <View
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 13,
                      backgroundColor: rgba(c.glass.tile),
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={type(700, 12, 16)}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    {stage && (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <View
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 5,
                            backgroundColor: stageColour(
                              pName as typeof produce,
                              stage,
                            ),
                          }}
                        />
                        <Text style={type(700, 13, 18, c.accent)}>
                          {stageName(stage)}
                        </Text>
                      </View>
                    )}
                    <Text style={type(400, 16, 24)}>{point}</Text>
                  </View>
                </View>
              );
            })}
          </GlassCard>
          <View
            style={{
              backgroundColor: c.soft,
              borderRadius: 24,
              padding: 20,
              gap: 4,
            }}
          >
            <Text style={type(600, 16, 24)}>
              Ripeness and condition are different.
            </Text>
            <Text style={type(400, 14, 20, c.muted)}>
              Spotting alone does not establish decay. Internal quality and food
              safety cannot be assessed from a photo.
            </Text>
          </View>
          {guide.sources.length > 0 && (
            <View style={{ gap: 10 }}>
              <SectionLabel>Sources</SectionLabel>
              <GroupedCard>
                {guide.sources.map((source, i) => (
                  <Pressable
                    key={`${source.url}-${i}`}
                    accessibilityRole="link"
                    accessibilityLabel={source.title}
                    onPress={() => void openSource(source.url)}
                    style={({ pressed }) => [
                      {
                        minHeight: 56,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 14,
                        paddingHorizontal: 16,
                        paddingVertical: 12,
                      },
                      pressed && { backgroundColor: c.press },
                    ]}
                  >
                    <Text style={[type(600, 16, 22, c.accent), { flex: 1 }]}>
                      {source.title}
                    </Text>
                    <Icon name="link" size={18} color={c.accent} />
                  </Pressable>
                ))}
              </GroupedCard>
            </View>
          )}
          {differs && reference ? (
            <InfoLine>
              {`This scan used ${reference.id}, v${reference.version}. You are viewing the current guide, v${guide.version}.`}
            </InfoLine>
          ) : latestAccess ? (
            <InfoLine>{`Sources last accessed ${latestAccess}.`}</InfoLine>
          ) : null}
        </>
      )}
    </Screen>
  );
}

export function AboutScreen({
  navigation,
}: NativeStackScreenProps<RootRoutes, "About">) {
  const { colors: c } = useTheme();
  const type = useType();
  const { mode } = useAppController();
  const [fullTexts, setFullTexts] = useState(false);
  const card = { padding: 20, gap: 6 } as const;
  return (
    <Screen
      header={
        <Header title="About RipeWise" back={() => navigation.goBack()} />
      }
    >
      <View style={{ alignItems: "center", gap: 10, paddingTop: 8 }}>
        <RipeWiseLogo size={76} />
        <View style={{ alignItems: "center", gap: 2 }}>
          <Text style={[type(700, 26, 32), { letterSpacing: -0.5 }]}>
            RipeWise
          </Text>
          <Text style={type(400, 14, 20, c.muted)}>Version {appVersion}</Text>
        </View>
        <Text style={[type(400, 16, 24), { textAlign: "center" }]}>
          Understand visible ripeness, and make your own choices.
        </Text>
      </View>
      <GlassCard style={card}>
        <Text style={type(700, 13, 18, c.accent)}>Recognised today</Text>
        <Text style={type(600, 16, 24)}>Banana · Apple · Tomato</Text>
        <Text style={type(400, 14, 20, c.muted)}>
          Photos of other things may be wrongly read as one of these fruits.
          More can be added as the model learns them.
        </Text>
      </GlassCard>
      <GlassCard style={card}>
        <Text style={type(700, 13, 18, c.accent)}>How it works</Text>
        <Text style={type(400, 16, 24)}>
          {mode === "preview"
            ? "In preview mode the app shows sample results and does not analyse your photo. On this phone or with a laptop server, a vision model reads the photo and names the ripeness stage. No account is needed."
            : mode === "phone"
              ? "A vision model on this phone reads the photo and names the ripeness stage, with no network needed. In preview mode the app shows sample results instead. No account is needed."
              : "A vision model on your laptop server reads the photo and names the ripeness stage. In preview mode the app shows sample results instead. No account is needed."}
        </Text>
      </GlassCard>
      <GlassCard style={card}>
        <Text style={type(700, 13, 18, c.accent)}>Credits</Text>
        <Text style={type(400, 14, 20, c.muted)}>
          Model: Qwen3.5-0.8B with RipeWise ripeness add-ons, on this phone or
          on the laptop server.
        </Text>
      </GlassCard>
      <GlassCard style={card}>
        <Text style={type(700, 13, 18, c.accent)}>Licences and credits</Text>
        {LICENCE_CREDITS.map((item) => (
          <View key={item.name} style={{ gap: 2, paddingTop: 6 }}>
            <Text style={type(600, 15, 22)}>{item.name}</Text>
            <Text style={type(400, 14, 20, c.muted)}>{item.text}</Text>
            {item.url ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`Open ${item.name}`}
                onPress={() =>
                  void Linking.openURL(item.url ?? "").catch(() => {})
                }
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={type(600, 14, 20, c.accent)}>
                  {item.linkLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: fullTexts }}
          onPress={() => setFullTexts((v) => !v)}
          style={{ minHeight: 44, justifyContent: "center", paddingTop: 8 }}
        >
          <Text style={type(600, 14, 20, c.accent)}>
            {fullTexts ? "Hide full licence texts" : "Show full licence texts"}
          </Text>
        </Pressable>
        {fullTexts ? (
          <Text selectable style={type(400, 12, 18, c.muted)}>
            {THIRD_PARTY_NOTICES}
          </Text>
        ) : null}
      </GlassCard>
      <Text style={[type(400, 12, 16, c.muted), { textAlign: "center" }]}>
        A university project
      </Text>
    </Screen>
  );
}
