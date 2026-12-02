import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  RadialGradient,
  Stop,
} from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { deleteTempPhoto } from "../tempPhoto";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAppController } from "../controller";
import { produceName } from "../compare";
import {
  type AppMode,
  type Photo,
  type Produce,
  type Ripeness,
} from "../types";
import {
  Badge,
  Button,
  Card,
  Header,
  Screen,
  useTabBarSpace,
  displayError,
  type DisplayError,
} from "./components";
import { ShineLabel } from "./shineLabel";
import { GlassButton, GlassPanel, GlassSurface } from "./glass";
import { Icon } from "./icons";
import {
  AnalysingOverlay,
  AnalysingPanel,
  Arrive,
  useLoop,
  ANALYSING_PANEL_HEIGHT,
  type AnalysingResult,
} from "./analysing";
import { reviewPhotoSize, stepsRoomy } from "./reviewLayout";
import { stageName } from "./stageScale";
import { GroupedCard, InfoLine, ListRow } from "./lists";
import { DownloadProgress, updateMb } from "./modelDownload";
import { MODEL_TOTAL_MB } from "../onPhone/manifest";
import {
  scanCardState,
  scanMainButton,
  showCameraRefusedHint,
} from "../onPhone/modelState";
import { squareCropRect } from "./squareCrop";
import {
  CAMERA_GAP,
  FRAME_INSET,
  TITLE_HEIGHT,
  WINDOW_RADIUS,
  bananaBox,
  liveWindow,
  scanCardLayout,
} from "./scanFrame";
import { handoffDelay } from "./typing";
import { showHelp, showSettings, type ScanRoutes } from "./routes";
import { radii, useReducedMotion, useTheme } from "./theme";

const banana = require("../../assets/banana-editorial.png");
const SAMPLE_PHOTO: Photo = {
  uri: "preview://banana",
  width: 1024,
  height: 1024,
  mimeType: "image/png",
};
/** The tab bar's capsule (68) and the 16 under it, without the bottom inset. */
const TAB_BAR_HEIGHT = 84;
const CAMERA_PERMISSION_DENIED =
  "Camera access is off. Enable access to photograph an item.";

/** Crops to the preview square (at most 1024 px). Falls back to the original. */
async function cropToSquare(photo: Photo): Promise<Photo> {
  const rect = squareCropRect(photo.width, photo.height);
  if (!rect) return photo;
  try {
    const result = await manipulateAsync(
      photo.uri,
      [
        {
          crop: {
            originX: rect.originX,
            originY: rect.originY,
            width: rect.side,
            height: rect.side,
          },
        },
        ...(rect.outputSide < rect.side
          ? [{ resize: { width: rect.outputSide, height: rect.outputSide } }]
          : []),
      ],
      { compress: 0.85, format: SaveFormat.JPEG },
    );
    return {
      uri: result.uri,
      width: result.width,
      height: result.height,
      mimeType: "image/jpeg",
    };
  } catch {
    return photo;
  }
}

/** Illustration of a banana used for sample assessments. */
export function BananaIllustration({
  small = false,
  fill = false,
}: {
  small?: boolean;
  fill?: boolean;
}) {
  const { colors: c } = useTheme();
  return (
    <View
      style={[
        {
          borderRadius: fill ? 0 : 32,
          overflow: "hidden",
          backgroundColor: c.soft,
          alignItems: "center",
          justifyContent: "center",
        },
        fill
          ? StyleSheet.absoluteFill
          : {
              minHeight: small ? 160 : 300,
              aspectRatio: 1,
              maxHeight: 380,
              width: "100%",
            },
      ]}
    >
      <View
        style={[local.halo, { backgroundColor: c.hero, borderColor: c.canvas }]}
      />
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

/** Two steps inline: Capture (done) then Assess (a spinner while busy). */
function StepIndicator({ busy }: { busy: boolean }) {
  const { colors: c, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const turn = useLoop(900, busy && !reduced);
  const rotate = turn.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View
        style={[
          styles.stepDot,
          { backgroundColor: c.primary, borderColor: c.primary },
        ]}
      >
        <Icon name="check" size={14} color={c.onprimary} />
      </View>
      <Text style={[s.label, { fontSize: 13, color: c.ink }]}>Capture</Text>
      <View style={{ width: 28, height: 2, backgroundColor: c.primary }} />
      <View style={[styles.stepDot, { borderColor: c.primary }]}>
        {busy ? (
          <Animated.View
            style={{ transform: [{ rotate: reduced ? "0deg" : rotate }] }}
          >
            <Svg width={20} height={20} viewBox="0 0 20 20">
              <Circle
                cx={10}
                cy={10}
                r={8}
                fill="none"
                stroke={c.track}
                strokeWidth={2.5}
              />
              <Circle
                cx={10}
                cy={10}
                r={8}
                fill="none"
                stroke={c.primary}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray={[14, 40]}
              />
            </Svg>
          </Animated.View>
        ) : (
          <Text style={[s.label, { color: c.primary }]}>2</Text>
        )}
      </View>
      <Text style={[s.label, { fontSize: 13, color: busy ? c.ink : c.muted }]}>
        Assess
      </Text>
    </View>
  );
}

/** The white lines inside the card: Home's inner line and the window's outline. */
function frameLines(dark: boolean) {
  return dark
    ? { inner: "rgba(255,255,255,0.11)", outline: "rgba(255,255,255,0.2)" }
    : { inner: "rgba(255,255,255,0.4)", outline: "rgba(255,255,255,0.7)" };
}

/**
 * The one glass card of the scan flow: clear frosted glass with the big-card
 * shadow. Home, Camera and Review all show this card. Children are placed in
 * the card's own coordinates, from its outer edge.
 */
function GlassFrame({
  width,
  height,
  painted = false,
  style,
  children,
}: {
  width: number;
  height: number;
  /** Only where the card does not scroll (see GlassPanel). */
  painted?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <GlassPanel
      tone="secondary"
      radius={radii.hero}
      painted={painted}
      shadow="hero"
      style={[{ width, height, alignSelf: "center" }, style]}
    >
      <View style={styles.frameBody}>{children}</View>
    </GlassPanel>
  );
}

/** The square window in the glass card: the live view or the photo. */
function FrameWindow({
  side,
  left,
  top,
  color,
  children,
}: {
  side: number;
  left: number;
  top: number;
  /** Shown until the camera or the photo has drawn. */
  color: string;
  children: ReactNode;
}) {
  const { dark } = useTheme();
  // The 1 dp outline is drawn around the window, not over it.
  return (
    <View
      style={[
        styles.windowOutline,
        {
          left: left - 1,
          top: top - 1,
          width: side + 2,
          height: side + 2,
          borderColor: frameLines(dark).outline,
        },
      ]}
    >
      <View style={[styles.window, { backgroundColor: color }]}>
        {children}
      </View>
    </View>
  );
}

/**
 * Inside Home's card: the thin inner line, the banana floating over its ground
 * shadow, and the mode chip.
 */
function HomeArt({
  mode,
  active,
  width,
  height,
}: {
  mode: AppMode;
  active: boolean;
  /** The card's size. */
  width: number;
  height: number;
}) {
  const { dark, colors: c, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const id = useRef(`art${Math.random().toString(36).slice(2, 8)}`).current;
  // Both loops rest at 0 when they are off, which is the still picture.
  const float = useLoop(6000, !reduced && active);
  const twinkle = useLoop(1800, !reduced && active);
  const enter = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      enter.setValue(1);
      return;
    }
    const animation = Animated.timing(enter, {
      toValue: 1,
      duration: 600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, enter]);
  const bob = float.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, -7, 0],
  });
  const tilt = float.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ["-3deg", "-1deg", "-3deg"],
  });
  // The ground shadow gets a little smaller and lighter as the banana rises.
  const shadowScale = float.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.93, 1],
  });
  const shadowFade = float.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.8, 1],
  });
  // Full strength while it does not twinkle (reduced motion, or another tab
  // in front); the loop itself rests at its dim end.
  const twinkling = !reduced && active;
  const sparkle = twinkling
    ? twinkle.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.55, 1, 0.55],
      })
    : 1;
  const box = bananaBox(width, height);
  // A soft ellipse under the banana's lower edge, sized with the banana.
  const shadowWidth = box.size * 0.92;
  const shadowHeight = box.size * 0.28;
  const shadowTint = dark ? "#000000" : "#1F3A2B";
  const shadowStrength = dark ? 0.42 : 0.2;
  return (
    <>
      <View
        pointerEvents="none"
        style={[styles.innerLine, { borderColor: frameLines(dark).inner }]}
      />
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: (width - shadowWidth) / 2,
          top: box.top + box.size * 0.822 - shadowHeight / 2,
          width: shadowWidth,
          height: shadowHeight,
          opacity: Animated.multiply(enter, shadowFade),
          transform: [{ scaleX: shadowScale }],
        }}
      >
        <Svg width={shadowWidth} height={shadowHeight} accessible={false}>
          <Defs>
            <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
              <Stop
                offset="0"
                stopColor={shadowTint}
                stopOpacity={shadowStrength}
              />
              <Stop
                offset="0.45"
                stopColor={shadowTint}
                stopOpacity={shadowStrength * 0.55}
              />
              <Stop offset="1" stopColor={shadowTint} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse
            cx={shadowWidth / 2}
            cy={shadowHeight / 2}
            rx={shadowWidth / 2}
            ry={shadowHeight / 2}
            fill={`url(#${id})`}
          />
        </Svg>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: box.left,
          top: box.top,
          width: box.size,
          height: box.size,
          opacity: enter,
          transform: [
            { translateY: bob },
            { rotate: tilt },
            {
              scale: enter.interpolate({
                inputRange: [0, 1],
                outputRange: [0.94, 1],
              }),
            },
          ],
        }}
      >
        <Image
          source={banana}
          resizeMode="contain"
          accessible={false}
          style={{ width: "100%", height: "100%" }}
        />
      </Animated.View>
      <View style={styles.modeWrap} pointerEvents="none">
        <GlassPanel tone="secondary" radius={17} style={styles.modeChip}>
          <View style={styles.modeText}>
            {mode === "phone" ? (
              <ShineLabel
                text="On-device AI"
                textStyle={[s.chip, { color: c.ink }]}
                iconColor={c.accent}
                active={active}
              />
            ) : (
              <>
                <Animated.View style={{ opacity: sparkle }}>
                  <Icon name="sparkle" size={16} color={c.accent} />
                </Animated.View>
                <Text style={[s.chip, { color: c.ink }]}>
                  {mode === "api" ? "Laptop server" : "Sample mode"}
                </Text>
              </>
            )}
          </View>
        </GlassPanel>
      </View>
    </>
  );
}

/**
 * Both chips at full size need about 308 dp side by side. In a narrower card
 * they tighten up and may set their label a little smaller, to stay on one row.
 */
const TIP_ROW_WIDTH = 312;

function TipChip({
  icon,
  label,
  compact,
}: {
  icon: "sun" | "eye";
  label: string;
  compact: boolean;
}) {
  const { colors: c, styles: s } = useTheme();
  return (
    <GlassPanel tone="secondary" radius={18} style={styles.tip}>
      <View style={[styles.tipBody, compact && styles.tipBodyCompact]}>
        <Icon name={icon} size={18} color={c.accent} />
        {compact ? (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={[s.chip, { color: c.ink, flexShrink: 1 }]}
          >
            {label}
          </Text>
        ) : (
          <Text style={[s.chip, { color: c.ink }]}>{label}</Text>
        )}
      </View>
    </GlassPanel>
  );
}

/** Flash pill (92x44): glass when off, yellow when on. */
function FlashPill({ on, onPress }: { on: boolean; onPress: () => void }) {
  const { colors: c, styles: s } = useTheme();
  const label = on ? "Turn light off" : "Turn light on";
  if (on)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={[styles.flashPill, { backgroundColor: "#F2C230" }]}
      >
        <Icon name="flash" size={18} color="#1B2A20" />
        <Text style={[s.chip, { color: "#1B2A20" }]}>On</Text>
      </Pressable>
    );
  return (
    <GlassSurface
      tone="clear"
      onPress={onPress}
      label={label}
      minHeight={44}
      radius={22}
      style={{ width: 92 }}
      contentStyle={styles.flashRow}
    >
      <Icon name="flash" size={18} color={c.ink} />
      <Text style={[s.chip, { color: c.ink }]}>Off</Text>
    </GlassSurface>
  );
}

export function CaptureScreen({
  navigation,
}: NativeStackScreenProps<ScanRoutes, "Capture">) {
  const { mode, phone } = useAppController();
  const { colors: c, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  // Height of Home's block under the card. It starts as the usual buttons and
  // is then measured; the camera keeps the last value, so its card starts
  // where Home's did and is never smaller.
  const [lower, setLower] = useState(mode === "preview" ? 124 : 56);
  // The title blocks are at least TITLE_HEIGHT; with large system fonts they
  // are taller, and the card gives up that much. Home's and the camera's are
  // measured apart, so neither is laid out with the other's height.
  const [homeTitle, setHomeTitle] = useState(TITLE_HEIGHT);
  const [liveTitle, setLiveTitle] = useState(TITLE_HEIGHT);
  const measureHomeTitle = (event: LayoutChangeEvent) =>
    setHomeTitle(Math.round(event.nativeEvent.layout.height));
  const measureLiveTitle = (event: LayoutChangeEvent) =>
    setLiveTitle(Math.round(event.nativeEvent.layout.height));
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [torch, setTorch] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pictureSize, setPictureSize] = useState<string>();
  const camera = useRef<CameraView>(null);
  const focused = useIsFocused();
  const active = useRef(true);
  const focusedRef = useRef(focused);
  const shutter = useRef(new Animated.Value(0)).current;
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
      setTorch(false);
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

  // A short white flash over the frame before the review screen opens.
  const flashShutter = () =>
    new Promise<void>((resolve) => {
      if (reduced) return resolve();
      shutter.setValue(0);
      Animated.sequence([
        Animated.timing(shutter, {
          toValue: 0.9,
          duration: 90,
          useNativeDriver: true,
        }),
        Animated.timing(shutter, {
          toValue: 0,
          duration: 240,
          useNativeDriver: true,
        }),
      ]).start(() => resolve());
    });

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
      const original: Photo = {
        uri: photo.uri,
        width: photo.width,
        height: photo.height,
        mimeType: photo.format === "png" ? "image/png" : "image/jpeg",
      };
      // Cut the centred square the preview shows; keep the original if it fails.
      const squared = await cropToSquare(original);
      // The full-size camera file is not needed once the square exists.
      if (squared.uri !== original.uri) deleteTempPhoto(original.uri);
      await flashShutter();
      if (active.current && focusedRef.current)
        navigation.navigate("Review", { photo: squared });
    } catch {
      if (active.current)
        setMessage("The photo could not be taken. Please try again.");
    } finally {
      if (active.current) setTaking(false);
    }
  };

  const denied = !!permission && !permission.granted && !permission.canAskAgain;
  const live = !!(enabled && permission?.granted && focused);
  // One card for Home and Camera, in the same place; the camera's is the
  // same size unless Home had more under its card than the shutter row.
  const card = scanCardLayout({
    width,
    height,
    top: insets.top,
    // Until the tab bar has been measured, take its usual height.
    bar: tabSpace > 0 ? tabSpace : TAB_BAR_HEIGHT + insets.bottom,
    lower,
    title: live ? liveTitle : homeTitle,
    // A message above the shutter row needs the room back, so the card does
    // not grow while one is shown.
    live: live && !message,
  });
  const view = liveWindow(card.width, card.height);
  const compactTips = card.width - 2 * FRAME_INSET < TIP_ROW_WIDTH;
  const modelCard = scanCardState({
    mode,
    supported: phone.support.supported,
    model: phone.model,
  });
  const mainButton = scanMainButton(modelCard.button, denied);
  // The red message already says it right after a refusal; the hint stays until that is cleared.
  const refusedHint =
    !message &&
    !!permission &&
    showCameraRefusedHint({
      status: permission.status,
      granted: permission.granted,
      canAskAgain: permission.canAskAgain,
      mainButton,
    });

  // Home and Camera are one screen with one card, so the card stays where it
  // is while the camera opens and closes. What is inside it changes, and its
  // lower edge moves down where Home had more under it than the shutter row.
  return (
    <Screen
      header={<Header title="RipeWise" settings={showSettings} />}
      fill
      backdrop={live ? "calm" : "home"}
      contentStyle={styles.screen}
    >
      <View style={styles.page}>
        {live ? (
          <View
            key="live"
            onLayout={measureLiveTitle}
            style={[styles.titleBlock, { gap: 4, justifyContent: "center" }]}
          >
            <Text style={s.titleSm}>Fit one item inside the square</Text>
            <Text style={[s.secondary, { fontSize: 14 }]}>
              What you see here is what gets assessed.
            </Text>
          </View>
        ) : (
          <View
            key="home"
            onLayout={measureHomeTitle}
            style={[styles.titleBlock, { gap: 8 }]}
          >
            <Text style={[s.title, { lineHeight: 38 }]}>How ripe is it?</Text>
            <Text style={[s.secondary, { fontSize: 16, lineHeight: 24 }]}>
              Photograph one fruit or vegetable and see its ripeness stage.
            </Text>
          </View>
        )}
        {denied && !live ? (
          <Card soft style={{ marginTop: card.gap }}>
            <Icon name="camera" size={36} />
            <Text style={s.heading}>Camera access is off</Text>
            <Text style={s.body}>
              Enable camera access in your phone settings to take a photo.
            </Text>
          </Card>
        ) : (
          <GlassFrame
            width={card.width}
            height={card.height}
            painted
            style={{ marginTop: card.gap }}
          >
            {live ? (
              <>
                <FrameWindow
                  side={view.side}
                  left={view.left}
                  top={view.top}
                  color="#D9D6CF"
                >
                  <CameraView
                    ref={camera}
                    style={StyleSheet.absoluteFill}
                    facing="back"
                    enableTorch={torch}
                    pictureSize={pictureSize}
                    onMountError={() => {
                      setMessage(
                        "Camera preview is unavailable. Check camera access or try again.",
                      );
                      setTorch(false);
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
                            .filter(
                              (v) => v.pixels > 0 && v.pixels <= 3_000_000,
                            )
                            .sort((a, b) => b.pixels - a.pixels);
                          if (suitable[0]) setPictureSize(suitable[0].value);
                        })
                        .catch(() => {});
                    }}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFill,
                      { backgroundColor: "#FFFFFF", opacity: shutter },
                    ]}
                  />
                  {!ready && (
                    // A dark panel in both themes, so the white text reads.
                    <View style={[StyleSheet.absoluteFill, styles.waiting]}>
                      <ActivityIndicator color="#FFFFFF" />
                      <Text style={[s.body, { color: "#FFFFFF" }]}>
                        Opening camera…
                      </Text>
                    </View>
                  )}
                </FrameWindow>
                {view.tips && (
                  <View
                    style={[
                      styles.tips,
                      { top: view.top + view.side },
                      compactTips && { gap: 6 },
                    ]}
                  >
                    <TipChip
                      icon="sun"
                      label="Even light"
                      compact={compactTips}
                    />
                    <TipChip
                      icon="eye"
                      label="Surface clearly visible"
                      compact={compactTips}
                    />
                  </View>
                )}
              </>
            ) : (
              <HomeArt
                mode={mode}
                active={focused}
                width={card.width}
                height={card.height}
              />
            )}
          </GlassFrame>
        )}
        {live ? (
          <>
            {message && (
              <Text
                accessibilityRole="alert"
                style={[
                  s.body,
                  { color: c.error, textAlign: "center", marginTop: 12 },
                ]}
              >
                {message}
              </Text>
            )}
            <View style={[styles.controls, { marginTop: CAMERA_GAP }]}>
              <FlashPill on={torch} onPress={() => setTorch(!torch)} />
              <GlassSurface
                tone="clear"
                onPress={() => void takePhoto()}
                disabled={!ready}
                busy={taking}
                label="Take photo"
                minHeight={88}
                radius={44}
                style={{ width: 88 }}
                contentStyle={{ padding: 5 }}
              >
                <GlassPanel
                  tone="primary"
                  radius={38}
                  style={{ width: 76, height: 76 }}
                >
                  <View style={styles.shutterInner}>
                    {taking ? (
                      <ActivityIndicator color={c.glass.onPrimary} />
                    ) : (
                      <Icon name="camera" size={26} color={c.glass.onPrimary} />
                    )}
                  </View>
                </GlassPanel>
              </GlassSurface>
              <View style={{ width: 92 }} />
            </View>
          </>
        ) : (
          <View
            onLayout={(event) =>
              setLower(Math.ceil(event.nativeEvent.layout.height))
            }
            style={{ gap: 12, marginTop: card.lowerGap }}
          >
            {message && (
              <Text
                accessibilityRole="alert"
                style={[s.body, { color: c.error }]}
              >
                {message}
              </Text>
            )}
            {mode === "preview" && !denied && (
              <Button
                secondary
                painted
                onPress={() =>
                  navigation.navigate("Review", {
                    photo: SAMPLE_PHOTO,
                    sample: true,
                  })
                }
              >
                Explore sample
              </Button>
            )}
            {modelCard.card !== "none" && (
              <GroupedCard>
                {modelCard.card === "update-ready" ? (
                  <ListRow
                    icon="download"
                    title="Model update ready"
                    sub={`${updateMb(phone.model)} MB to download. Scans still work until you update.`}
                    onPress={() => phone.startDownload(true)}
                  />
                ) : modelCard.card === "update-failed" ? (
                  <ListRow
                    icon="download"
                    danger
                    title="Update download failed"
                    sub={phone.model.error ?? "Tap to try again."}
                    onPress={() => phone.startDownload(true)}
                  />
                ) : modelCard.card === "missing" ? (
                  <ListRow
                    icon="download"
                    title="The model is not on this phone yet"
                    sub={`${MODEL_TOTAL_MB} MB, one-time download. After that, scans need no network.`}
                  />
                ) : (
                  <View style={{ padding: 16 }}>
                    <DownloadProgress phone={phone} />
                  </View>
                )}
              </GroupedCard>
            )}
            {refusedHint && (
              <InfoLine>
                Camera access was refused. Tap Open camera to allow it.
              </InfoLine>
            )}
            {mainButton === "permission" ? (
              <Button
                painted
                onPress={() => {
                  if (Platform.OS === "web") showHelp();
                  else void Linking.openSettings();
                }}
              >
                {Platform.OS === "web"
                  ? "Camera access help"
                  : "Open phone settings"}
              </Button>
            ) : mainButton === "camera" ? (
              <Button painted icon="camera" onPress={() => void openCamera()}>
                Open camera
              </Button>
            ) : mainButton !== "none" ? (
              <Button painted onPress={() => phone.startDownload(true)}>
                {mainButton === "download"
                  ? "Download model"
                  : mainButton === "resume"
                    ? "Resume download"
                    : "Try again"}
              </Button>
            ) : null}
          </View>
        )}
      </View>
    </Screen>
  );
}

export function ReviewScreen({
  navigation,
  route,
}: NativeStackScreenProps<ScanRoutes, "Review">) {
  const { service, mode, recordScan, phone } = useAppController();
  const { colors: c, styles: s } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  // Sized once, for the busy layout (the tallest), so the photo never jumps
  // between idle and analysing: header 64, steps 24 + gap 16, gap 20, the
  // status panel, the Cancel footer (48 + 12 + 12) and the tab bar, plus the
  // screen's content padding (24 top and bottom).
  const space = {
    width,
    height,
    topInset: insets.top,
    bottomSpace: tabSpace > 0 ? tabSpace : insets.bottom + 16,
    // The compact panel: the roomy steps card takes its extra from the band
    // above Cancel, not from the photo.
    panelHeight: ANALYSING_PANEL_HEIGHT,
  };
  const photoSize = reviewPhotoSize(space);
  const roomy = stepsRoomy(space);
  const reduced = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [resultLinesState, setResultLines] = useState<AnalysingResult | null>(
    null,
  );
  const [error, setError] = useState<DisplayError>();
  const [locked, setLocked] = useState<{
    ripeness: Ripeness | null;
    produce: Produce | null;
  } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = useRef(false);
  // The temporary photo is deleted when this screen goes away, unless the
  // result screen takes it over (it shows the photo and deletes it itself).
  const handedOff = useRef(false);
  const photoUri = useRef(route.params.photo.uri);
  // The history copy of the photo is made from this file: never delete it first.
  const saving = useRef<Promise<unknown> | null>(null);
  useEffect(
    () => () => {
      if (handedOff.current) return;
      const remove = () => deleteTempPhoto(photoUri.current);
      if (saving.current) void saving.current.then(remove, remove);
      else remove();
    },
    [],
  );
  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useFocusEffect(
    useCallback(
      () => () => {
        controller.current?.abort();
        clearTimer();
        setBusy(false);
        setLocked(null);
        setResultLines(null);
      },
      [],
    ),
  );
  useEffect(() => clearTimer, []);
  useEffect(() => {
    setError(undefined);
    controller.current?.abort();
    setBusy(false);
  }, [service]);
  const cancel = () => {
    controller.current?.abort();
    clearTimer();
    setBusy(false);
    setLocked(null);
    setResultLines(null);
  };
  const analyse = async () => {
    if (busy) return;
    if (route.params.sample && mode !== "preview") {
      setError({
        code: "SAMPLE_IN_API",
        message:
          "Take a camera photo to get a real assessment. The illustration cannot be assessed.",
        retryable: false,
      });
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setLocked(null);
    setResultLines(null);
    setError(undefined);
    let finished = false;
    try {
      const scan = await service.analysePhoto(
        route.params.photo,
        request.signal,
      );
      // Keep a local copy for history and apply the history limit. A failure
      // here never changes the result.
      const savable =
        !route.params.sample && route.params.photo.uri.startsWith("file://")
          ? route.params.photo.uri
          : null;
      saving.current = recordScan(scan.id, savable).catch(() => undefined);
      await saving.current;
      if (request.signal.aborted) return;
      finished = true;
      // Type three lines from the real result, lock the scale on the real
      // stage, then open the result.
      const lines = resultLines(
        scan,
        mode === "preview" || !!route.params.sample,
      );
      typed.current = false;
      setLocked({ ripeness: scan.ripeness, produce: scan.produce });
      setResultLines({ lines });
      const open = () => {
        handedOff.current = true;
        navigation.replace("Result", {
          scan,
          photo: route.params.photo,
          sample: route.params.sample,
        });
      };
      // Open at the planned time once typing is done; if typing is late, wait
      // at most 300 ms more (the lines are then shown in full).
      timer.current = setTimeout(
        () => {
          if (typed.current) open();
          else timer.current = setTimeout(open, 300);
        },
        handoffDelay(lines, reduced),
      );
    } catch (reason) {
      if (!request.signal.aborted) setError(displayError(reason));
    } finally {
      if (!finished && !request.signal.aborted) setBusy(false);
    }
  };
  const sample = !!route.params.sample;
  const busyCopy =
    mode === "preview"
      ? "Preparing a sample assessment…"
      : mode === "phone"
        ? phone.loadState === "loading"
          ? "Loading the model on this phone…"
          : "Assessing on this phone…"
        : "Sending photo and waiting for assessment…";
  const modeName =
    mode === "preview"
      ? "Sample mode"
      : mode === "phone"
        ? "On-device AI"
        : "Laptop server";
  return (
    <Screen
      fill
      // Roomy steps card: use the empty band above Cancel (24 here, 16 more
      // with the panel's negative margin) for its extra 40 dp.
      contentStyle={busy && roomy ? { paddingBottom: 0 } : undefined}
      header={<Header title="Review photo" back={() => navigation.goBack()} />}
      footer={
        busy ? (
          locked ? undefined : (
            <GlassButton variant="secondary" height={48} onPress={cancel}>
              Cancel
            </GlassButton>
          )
        ) : (
          <View style={{ gap: 4 }}>
            {!error && (
              <Button icon="sparkle" onPress={() => void analyse()}>
                {mode === "preview"
                  ? "Show sample assessment"
                  : "Analyse photo"}
              </Button>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retake"
              onPress={() => navigation.goBack()}
              style={({ pressed }) => [
                styles.retake,
                pressed && { opacity: 0.6 },
              ]}
            >
              <Text style={[s.button, { color: c.accent }]}>Retake</Text>
            </Pressable>
          </View>
        )
      }
    >
      <View style={styles.reviewPage}>
        <View style={{ gap: 16, alignItems: "center" }}>
          <View style={{ alignSelf: "flex-start" }}>
            <StepIndicator busy={busy} />
          </View>
          {/* Not painted glass: this screen scrolls when its content is
              taller than the space above the footer. */}
          <GlassFrame width={photoSize} height={photoSize}>
            <FrameWindow
              side={photoSize - 2 * FRAME_INSET}
              left={FRAME_INSET}
              top={FRAME_INSET}
              color={c.soft}
            >
              {sample ? (
                <BananaIllustration fill />
              ) : (
                <Image
                  source={{ uri: route.params.photo.uri }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                  accessibilityLabel="Current photo for review"
                />
              )}
              {busy && (
                <AnalysingOverlay
                  radius={WINDOW_RADIUS}
                  // Under the sample's "Illustration" badge.
                  chipTop={sample ? 52 : undefined}
                />
              )}
            </FrameWindow>
          </GlassFrame>
        </View>
        <View
          style={[styles.reviewLower, busy && roomy && { marginBottom: -16 }]}
        >
          {busy ? (
            <AnalysingPanel
              roomy={roomy}
              modeLabel={modeName}
              mode={mode}
              loadingModel={mode === "phone" && phone.loadState === "loading"}
              progress={locked ? "Assessment ready." : busyCopy}
              produce={locked?.produce ?? null}
              locked={locked}
              result={resultLinesState}
              onCancel={cancel}
              hideCancel
              onTyped={() => {
                typed.current = true;
              }}
            />
          ) : (
            <>
              <Arrive index={0} style={{ gap: 8 }}>
                <Text style={s.titleMd}>Use this photo?</Text>
                <Text style={s.body}>
                  {mode === "preview"
                    ? "Preview mode shows a sample result.\nIt does not analyse this photo."
                    : mode === "phone"
                      ? "Your photo is assessed on this phone.\nIt is not sent anywhere."
                      : "Your photo is sent to your laptop server\nto assess visible ripeness."}
                </Text>
              </Arrive>
              {error && (
                <GroupedCard>
                  <ListRow
                    icon="info"
                    danger
                    title="Could not assess the photo"
                    sub={error.message}
                  />
                  {error.retryable && (
                    <ListRow
                      icon="sparkle"
                      title="Try again"
                      onPress={() => void analyse()}
                    />
                  )}
                  {(error.code === "CONNECTION_ERROR" ||
                    error.code === "MODEL_UNAVAILABLE") && (
                    <ListRow
                      icon="settings"
                      title={
                        mode === "phone" ? "Open Settings" : "Check connection"
                      }
                      onPress={showSettings}
                    />
                  )}
                </GroupedCard>
              )}
            </>
          )}
        </View>
      </View>
    </Screen>
  );
}

/** Three lines typed on the analysing screen, taken from the real result. */
function resultLines(
  scan: {
    status: "assessed" | "unclear" | "unsupported";
    produce: Produce | null;
    ripeness: Ripeness | null;
    observations: string[];
    selection_note: string;
  },
  sample: boolean,
): string[] {
  const lines: string[] = [];
  if (scan.status === "assessed" && scan.produce) {
    lines.push(
      sample
        ? "Sample result."
        : `One ${produceName(scan.produce).toLowerCase()} found.`,
    );
    if (scan.observations[0]) lines.push(scan.observations[0]);
    if (scan.ripeness)
      lines.push(`Closest stage: ${stageName(scan.ripeness).toLowerCase()}.`);
    return lines;
  }
  lines.push(
    scan.selection_note ||
      (scan.status === "unsupported"
        ? "This item is not supported yet."
        : "The photo is not clear enough."),
  );
  if (scan.observations[0]) lines.push(scan.observations[0]);
  return lines;
}

const styles = StyleSheet.create({
  // The title block starts right under the header, and the page ends 24
  // above the tab bar (20 of it from the screen itself).
  screen: { paddingTop: 0, paddingBottom: 4 },
  page: { flex: 1 },
  titleBlock: { minHeight: TITLE_HEIGHT, paddingTop: 8 },
  // Reaches over the glass panel's 1 px border to the card's outer edge.
  frameBody: { position: "absolute", left: -1, top: -1, right: -1, bottom: -1 },
  innerLine: {
    position: "absolute",
    left: FRAME_INSET,
    top: FRAME_INSET,
    right: FRAME_INSET,
    bottom: FRAME_INSET,
    borderRadius: WINDOW_RADIUS,
    borderWidth: 1,
  },
  windowOutline: {
    position: "absolute",
    borderRadius: WINDOW_RADIUS + 1,
    borderWidth: 1,
  },
  window: { flex: 1, borderRadius: WINDOW_RADIUS, overflow: "hidden" },
  // The strip under the live view; the chips sit in its middle.
  tips: {
    position: "absolute",
    left: FRAME_INSET,
    right: FRAME_INSET,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  modeWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 22,
    alignItems: "center",
  },
  modeChip: { height: 34, alignSelf: "center" },
  modeText: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    alignSelf: "center",
    width: "100%",
    maxWidth: 342,
  },
  flashPill: {
    width: 92,
    height: 44,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  flashRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  reviewPage: { flex: 1, gap: 20, justifyContent: "space-between" },
  reviewLower: {
    minHeight: 120,
    gap: 16,
    justifyContent: "flex-start",
  },
  retake: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  // The height is spelled out (36 plus the 1 px edge on each side): a glass
  // panel otherwise grows to fill the strip it sits in.
  tip: { flexShrink: 1, height: 38 },
  tipBody: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 36,
  },
  tipBodyCompact: { gap: 6, paddingHorizontal: 10 },
  waiting: {
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#141B17",
  },
  shutterInner: { flex: 1, alignItems: "center", justifyContent: "center" },
});

const local = StyleSheet.create({
  halo: {
    position: "absolute",
    width: "80%",
    aspectRatio: 1,
    borderRadius: 999,
    borderWidth: 1,
  },
});
