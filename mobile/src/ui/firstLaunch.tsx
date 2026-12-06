import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAppController } from "../controller";
import { Arrive } from "./analysing";
import { Backdrop } from "./backdrop";
import { GroupedCard, ListRow } from "./lists";
import { GlassButton } from "./glass";
import { RipeWiseLogo } from "./logo";
import { useTheme } from "./theme";
import { MODEL_TOTAL_MB } from "../onPhone/manifest";
import { DownloadProgress } from "./modelDownload";

export const FIRST_LAUNCH_KEY = "ripewise.first-launch.v1";

/**
 * Whether the one-time "Before you start" screen has been agreed to.
 * `null` while the flag is being read. A storage failure counts as seen, so the
 * app is never blocked behind a screen that cannot be dismissed for good.
 */
export function useFirstLaunch() {
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(FIRST_LAUNCH_KEY)
      .then((value) => {
        if (!cancelled) setSeen(value === "1");
      })
      .catch(() => {
        if (!cancelled) setSeen(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const accept = useCallback(() => {
    setSeen(true);
    void AsyncStorage.setItem(FIRST_LAUNCH_KEY, "1").catch(() => undefined);
  }, []);
  return { seen, accept };
}

/** One-time "Before you start" screen. */
export function FirstLaunchScreen({ onDone }: { onDone: () => void }) {
  const { colors: c, styles: s } = useTheme();
  const { mode, phone } = useAppController();
  const [downloading, setDownloading] = useState(false);
  const canDownload =
    phone.support.supported &&
    phone.model.phase !== "checking" &&
    phone.model.phase !== "ready";
  // Leave this screen by itself once the model is complete.
  useEffect(() => {
    if (downloading && phone.model.phase === "ready") onDone();
  }, [downloading, phone.model.phase, onDone]);
  if (downloading)
    return (
      <View style={[styles.root, { backgroundColor: c.canvas }]}>
        <Backdrop />
        <SafeAreaView
          style={styles.root}
          edges={["top", "bottom", "left", "right"]}
        >
          <View style={[styles.content, { flex: 1, justifyContent: "center" }]}>
            <Arrive index={0} style={{ gap: 16 }}>
              <RipeWiseLogo size={72} />
              <Text accessibilityRole="header" style={s.title}>
                Getting the model
              </Text>
              <Text style={[s.secondary, { fontSize: 16, lineHeight: 24 }]}>
                The ripeness model is being saved on this phone, so scans work
                with no network. This happens once. If the connection drops, the
                download continues where it stopped.
              </Text>
            </Arrive>
            <Arrive index={1} style={{ gap: 12 }}>
              <GroupedCard>
                <View style={{ padding: 16 }}>
                  <DownloadProgress phone={phone} />
                </View>
              </GroupedCard>
              {(phone.model.phase === "error" ||
                phone.model.phase === "absent") && (
                <GlassButton onPress={() => phone.startDownload(true)}>
                  {phone.model.phase === "error"
                    ? "Try again"
                    : "Resume download"}
                </GlassButton>
              )}
              <GlassButton
                variant="secondary"
                onPress={() => {
                  phone.cancelDownload();
                  onDone();
                }}
              >
                Skip for now
              </GlassButton>
              <Text style={[s.secondary, { textAlign: "center" }]}>
                You can download it later in Settings.
              </Text>
            </Arrive>
          </View>
        </SafeAreaView>
      </View>
    );
  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Backdrop />
      <SafeAreaView
        style={styles.root}
        edges={["top", "bottom", "left", "right"]}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>
            <Arrive index={0} style={{ gap: 16 }}>
              <RipeWiseLogo size={72} />
              <Text accessibilityRole="header" style={s.title}>
                Before you start
              </Text>
              <Text style={[s.secondary, { fontSize: 16, lineHeight: 24 }]}>
                RipeWise reads the ripeness stage of a fruit or vegetable from
                one photo. Photos are assessed by the model on this phone after
                a one-time download, by your laptop server, or you can try
                sample mode.
              </Text>
            </Arrive>
            <Arrive index={1}>
              <GroupedCard>
                <ListRow
                  icon="camera"
                  title="Camera"
                  sub="To photograph the item. Your phone asks once."
                />
                <ListRow
                  icon="laptop"
                  title={
                    mode === "preview"
                      ? "Your photos stay here"
                      : "Photos go to your laptop"
                  }
                  sub={
                    mode === "preview"
                      ? "Sample mode does not send photos anywhere. Delete scans any time in History."
                      : "Each photo is sent to your own laptop server to be assessed. Delete scans any time in History."
                  }
                />
                <ListRow
                  icon="flash"
                  title="Model download"
                  sub={
                    phone.support.supported
                      ? `The on-phone model is about ${MODEL_TOTAL_MB} MB, saved in the app's own storage. Wi-Fi is best. You can skip it and use a laptop server or sample mode.`
                      : `${phone.support.reason} Use a laptop server or sample mode.`
                  }
                />
                <ListRow
                  icon="info"
                  title="No usage data"
                  sub="RipeWise collects none."
                />
              </GroupedCard>
            </Arrive>
            <Arrive index={2} style={{ gap: 12 }}>
              {canDownload ? (
                <>
                  <GlassButton
                    onPress={() => {
                      setDownloading(true);
                      phone.startDownload(true);
                    }}
                  >
                    {`Agree and download ${MODEL_TOTAL_MB} MB`}
                  </GlassButton>
                  <GlassButton variant="secondary" onPress={onDone}>
                    Agree and skip the download
                  </GlassButton>
                </>
              ) : (
                <GlassButton onPress={onDone}>Agree and continue</GlassButton>
              )}
              <Text style={[s.secondary, { textAlign: "center" }]}>
                You can change these choices in Settings.
              </Text>
            </Arrive>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: "center", alignItems: "center" },
  content: { width: "100%", maxWidth: 480, padding: 24, gap: 24 },
});
