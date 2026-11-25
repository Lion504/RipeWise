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
  const { mode } = useAppController();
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
                one photo. Photos are assessed by your laptop server, or you can
                try sample mode.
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
                  icon="info"
                  title="No usage data"
                  sub="RipeWise collects none."
                />
              </GroupedCard>
            </Arrive>
            <Arrive index={2} style={{ gap: 12 }}>
              <GlassButton onPress={onDone}>Agree and continue</GlassButton>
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
