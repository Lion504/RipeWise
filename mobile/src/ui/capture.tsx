import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAppController } from "../controller";
import { savePhoto } from "../photoStore";
import { type Photo, type Produce } from "../types";
import {
  Badge,
  Button,
  Card,
  ErrorPanel,
  Header,
  Screen,
  displayError,
  type DisplayError,
} from "./components";
import { Icon } from "./icons";
import { ModeNotice } from "./mode";
import { showHelp, showSettings, type ScanRoutes } from "./routes";
import { colors, styles } from "./theme";

const banana = require("../../assets/banana-editorial.png");
const SAMPLE_PHOTO: Photo = {
  uri: "preview://banana",
  width: 1024,
  height: 1024,
  mimeType: "image/png",
};
const CAMERA_PERMISSION_DENIED =
  "Camera access is off. Enable access to photograph an item.";

export function BananaIllustration({ small = false }: { small?: boolean }) {
  return (
    <View style={[local.illustration, small && { minHeight: 160 }]}>
      <View style={local.halo} />
      <Image
        source={banana}
        resizeMode="contain"
        accessible={false}
        style={{ width: "88%", height: "88%", position: "absolute" }}
      />
      <View style={{ position: "absolute", top: 16, left: 16 }}>
        <Badge>Illustration</Badge>
      </View>
    </View>
  );
}

export function CaptureScreen({
  navigation,
}: NativeStackScreenProps<ScanRoutes, "Capture">) {
  const { mode } = useAppController();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pictureSize, setPictureSize] = useState<string>();
  const camera = useRef<CameraView>(null);
  const focused = useIsFocused();
  const dimensions = useWindowDimensions();
  const active = useRef(true);
  const focusedRef = useRef(focused);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    focusedRef.current = focused;
  }, [focused]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void getPermission();
    });
    return () => subscription.remove();
  }, [getPermission]);
  useEffect(() => {
    if (permission?.granted) {
      setMessage((current) =>
        current === CAMERA_PERMISSION_DENIED ? null : current,
      );
    }
  }, [permission?.granted]);
  useEffect(() => {
    if (!focused) {
      setEnabled(false);
      setReady(false);
    }
  }, [focused]);

  const openCamera = async () => {
    setMessage(null);
    try {
      const result = permission?.granted
        ? permission
        : await requestPermission();
      if (result.granted) setEnabled(true);
      else setMessage(CAMERA_PERMISSION_DENIED);
    } catch {
      setMessage(
        "The camera could not be opened. Check camera permission and try again.",
      );
    }
  };

  const takePhoto = async () => {
    if (!ready || taking || !camera.current) return;
    setTaking(true);
    setMessage(null);
    try {
      const photo = await camera.current.takePictureAsync({
        quality: 0.85,
        exif: false,
        base64: false,
      });
      if (active.current && focusedRef.current)
        navigation.navigate("Review", {
          photo: {
            uri: photo.uri,
            width: photo.width,
            height: photo.height,
            mimeType: photo.format === "png" ? "image/png" : "image/jpeg",
          },
        });
    } catch {
      if (active.current)
        setMessage("The photo could not be taken. Please try again.");
    } finally {
      if (active.current) setTaking(false);
    }
  };

  const denied = !!permission && !permission.granted && !permission.canAskAgain;
  const live = enabled && permission?.granted && focused;
  return (
    <Screen
      header={
        <Header title="RipeWise" help={showHelp} settings={showSettings} />
      }
    >
      <ModeNotice />
      <View style={{ gap: 8 }}>
        <Text style={styles.label}>SEE YOUR FRUIT DIFFERENTLY</Text>
        <Text style={styles.title}>A closer look.</Text>
        <Text style={[styles.body, { color: colors.muted }]}>
          Start with one item in good light.
        </Text>
      </View>
      {live ? (
        <View
          style={[
            local.cameraFrame,
            {
              height: Math.min(
                dimensions.width - 48,
                dimensions.height > dimensions.width ? 360 : 260,
              ),
            },
          ]}
        >
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing="back"
            pictureSize={pictureSize}
            onMountError={() => {
              setMessage(
                "Camera preview is unavailable. Check camera access or try again.",
              );
              setEnabled(false);
            }}
            onCameraReady={() => {
              setReady(true);
              void camera.current
                ?.getAvailablePictureSizesAsync()
                .then((sizes) => {
                  if (!active.current) return;
                  const suitable = sizes
                    .map((value) => ({
                      value,
                      pixels: value
                        .split("x")
                        .reduce((total, v) => total * Number(v), 1),
                    }))
                    .filter((v) => v.pixels > 0 && v.pixels <= 3_000_000)
                    .sort((a, b) => b.pixels - a.pixels);
                  if (suitable[0]) setPictureSize(suitable[0].value);
                })
                .catch(() => {});
            }}
          />
          <View pointerEvents="none" style={local.frameCorners}>
            <View style={local.cornerTop} />
            <View style={local.cornerBottom} />
          </View>
          {!ready && (
            <View style={local.cameraWaiting}>
              <ActivityIndicator color="white" />
              <Text style={[styles.body, { color: "white" }]}>
                Opening camera…
              </Text>
            </View>
          )}
        </View>
      ) : denied ? (
        <Card soft>
          <Icon name="camera" size={36} />
          <Text style={styles.heading}>Camera access is off</Text>
          <Text style={styles.body}>
            Enable camera access in your phone settings to take a photo.
          </Text>
        </Card>
      ) : (
        <BananaIllustration />
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
        <View style={local.tip}>
          <Icon name="sun" size={20} />
          <Text style={styles.secondary}>Even light</Text>
        </View>
        <View style={local.tip}>
          <Icon name="eye" size={20} />
          <Text style={styles.secondary}>Surface clearly visible</Text>
        </View>
      </View>
      {message && (
        <Text
          accessibilityRole="alert"
          style={[styles.body, { color: colors.error }]}
        >
          {message}
        </Text>
      )}
      {live ? (
        <View style={{ alignItems: "center", gap: 12 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            accessibilityState={{ disabled: !ready || taking, busy: taking }}
            disabled={!ready || taking}
            onPress={() => void takePhoto()}
            style={({ pressed }) => [
              local.shutter,
              pressed && { opacity: 0.65 },
              (!ready || taking) && { opacity: 0.5 },
            ]}
          >
            <View style={local.shutterInner}>
              {taking ? (
                <ActivityIndicator color={colors.ink} />
              ) : (
                <Icon name="camera" color={colors.ink} />
              )}
            </View>
          </Pressable>
          <Text style={[styles.body, { fontWeight: "700" }]}>Take photo</Text>
        </View>
      ) : denied ? (
        <Button
          onPress={() => {
            if (Platform.OS === "web") showHelp();
            else void Linking.openSettings();
          }}
        >
          {Platform.OS === "web" ? "Camera access help" : "Open phone settings"}
        </Button>
      ) : (
        <Button icon="camera" onPress={() => void openCamera()}>
          Open camera
        </Button>
      )}
      {mode === "preview" && (
        <Button
          secondary
          onPress={() =>
            navigation.navigate("Review", { photo: SAMPLE_PHOTO, sample: true })
          }
        >
          Explore sample
        </Button>
      )}
      <Text style={[styles.secondary, { textAlign: "center" }]}>
        Visible appearance. Your choice.
      </Text>
    </Screen>
  );
}

export function ReviewScreen({
  navigation,
  route,
}: NativeStackScreenProps<ScanRoutes, "Review">) {
  const { service, mode } = useAppController();
  const [busy, setBusy] = useState(false);
  const [selectedProduce, setSelectedProduce] = useState<Produce>("banana");
  const [error, setError] = useState<DisplayError>();
  const controller = useRef<AbortController | null>(null);
  useFocusEffect(
    useCallback(
      () => () => {
        controller.current?.abort();
        setBusy(false);
      },
      [],
    ),
  );
  useEffect(() => {
    setError(undefined);
    controller.current?.abort();
    setBusy(false);
  }, [service]);
  const analyse = async () => {
    if (busy) return;
    if (route.params.sample && mode !== "preview") {
      setError({
        code: "SAMPLE_IN_API",
        message:
          "Take a camera photo to use API mode. The illustration cannot be sent for assessment.",
        retryable: false,
      });
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError(undefined);
    try {
      const scan = await service.analysePhoto(
        route.params.photo,
        request.signal,
        selectedProduce,
      );
      // Keep a local copy for history. A failed save never changes the result.
      if (!route.params.sample && route.params.photo.uri.startsWith("file://"))
        void savePhoto(scan.id, route.params.photo.uri).catch(() => undefined);
      if (!request.signal.aborted)
        navigation.replace("Result", {
          scan,
          photo: route.params.photo,
          sample: route.params.sample,
        });
    } catch (reason) {
      if (!request.signal.aborted) setError(displayError(reason));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  };
  return (
    <Screen
      header={
        <Header
          title="Review photo"
          back={() => navigation.goBack()}
          help={showHelp}
        />
      }
    >
      <ModeNotice />
      <View style={local.tip}>
        <Text style={styles.label}>01 CAPTURE</Text>
        <Text style={styles.secondary}>02 ASSESS</Text>
      </View>
      {route.params.sample ? (
        <BananaIllustration />
      ) : (
        <Image
          source={{ uri: route.params.photo.uri }}
          style={local.reviewPhoto}
          resizeMode="contain"
          accessibilityLabel="Current photo for review"
        />
      )}
      <Text style={[styles.title, { fontSize: 28, lineHeight: 36 }]}>
        Ready for a closer look?
      </Text>
      <Text style={styles.body}>
        {mode === "preview"
          ? "Preview mode shows a sample result. It does not analyse this photo."
          : "Your photo will be sent to the laptop to assess visible ripeness and condition."}
      </Text>
      <View style={{ gap: 8, marginVertical: 4 }}>
        <Text style={styles.label}>WHAT ARE YOU SCANNING?</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {(["banana", "apple", "tomato"] as const).map((p) => {
            const isSelected = selectedProduce === p;
            return (
              <Pressable
                key={p}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                onPress={() => setSelectedProduce(p)}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  paddingHorizontal: 8,
                  borderRadius: 20,
                  alignItems: "center",
                  backgroundColor: isSelected ? colors.accent : colors.soft,
                }}
              >
                <Text
                  style={{
                    color: isSelected ? colors.white : colors.ink,
                    fontWeight: isSelected ? "700" : "500",
                    textTransform: "capitalize",
                    fontSize: 14,
                  }}
                >
                  {p}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {busy && (
        <Card soft>
          <ActivityIndicator color={colors.accent} />
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {mode === "preview"
              ? "Preparing a sample assessment…"
              : "Sending photo and waiting for assessment…"}
          </Text>
        </Card>
      )}
      {error && (
        <ErrorPanel
          error={error}
          retry={() => void analyse()}
          connection={
            error.code === "CONNECTION_ERROR" ||
            error.code === "MODEL_UNAVAILABLE"
              ? showSettings
              : undefined
          }
        />
      )}
      {!error && (
        <Button busy={busy} onPress={() => void analyse()}>
          {mode === "preview" ? "Show sample assessment" : "Analyse photo"}
        </Button>
      )}
      <Button secondary disabled={busy} onPress={() => navigation.goBack()}>
        Retake
      </Button>
      <Text style={[styles.secondary, { textAlign: "center" }]}>
        Photos stay on this phone with your scan history.
      </Text>
    </Screen>
  );
}

const local = StyleSheet.create({
  illustration: {
    borderRadius: 32,
    minHeight: 300,
    aspectRatio: 1,
    maxHeight: 380,
    width: "100%",
    overflow: "hidden",
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    width: "80%",
    aspectRatio: 1,
    borderRadius: 999,
    backgroundColor: "#D5ECC9",
    borderWidth: 1,
    borderColor: colors.canvas,
  },
  cameraFrame: {
    width: "100%",
    borderRadius: 32,
    backgroundColor: colors.ink,
    overflow: "hidden",
  },
  cameraWaiting: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.ink,
  },
  frameCorners: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    margin: 20,
  },
  cornerTop: {
    width: 28,
    height: 28,
    borderLeftWidth: 2,
    borderTopWidth: 2,
    borderColor: "white",
    alignSelf: "flex-start",
  },
  cornerBottom: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: "white",
  },
  tip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  shutter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.leaf,
    alignItems: "center",
    justifyContent: "center",
  },
  reviewPhoto: {
    width: "100%",
    aspectRatio: 1,
    minHeight: 220,
    maxHeight: 380,
    borderRadius: 32,
    backgroundColor: colors.soft,
  },
});
