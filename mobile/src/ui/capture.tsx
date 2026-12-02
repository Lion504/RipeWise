import React, { useCallback, useEffect, useRef, useState } from "react";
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
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Path,
  RadialGradient,
  Rect,
  Stop,
  LinearGradient,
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
          borderRadius: 32,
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

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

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

/** Rounded corner brackets for a w x h box. */
function bracketPath(
  w: number,
  h: number,
  inset: number,
  arm: number,
  r: number,
) {
  const x0 = inset;
  const y0 = inset;
  const x1 = w - inset;
  const y1 = h - inset;
  return [
    `M${x0} ${y0 + arm + r}V${y0 + r}a${r} ${r} 0 0 1 ${r} -${r}h${arm}`,
    `M${x1 - arm - r} ${y0}h${arm}a${r} ${r} 0 0 1 ${r} ${r}v${arm}`,
    `M${x0} ${y1 - arm - r}v${arm}a${r} ${r} 0 0 0 ${r} ${r}h${arm}`,
    `M${x1} ${y1 - arm - r}v${arm}a${r} ${r} 0 0 1 -${r} ${r}h-${arm}`,
  ].join("");
}

/** Corner brackets like a camera frame. They breathe when `breathe` is on. */
function CameraCorners({
  breathe,
  color,
  inset = 32,
  arm = 24,
  radius = 12,
  strokeWidth = 3.5,
  duration = 2400,
}: {
  breathe: boolean;
  color: string;
  inset?: number;
  arm?: number;
  radius?: number;
  strokeWidth?: number;
  duration?: number;
}) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const beat = useLoop(duration, breathe);
  const scale = beat.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 1.03, 1],
  });
  return (
    <Animated.View
      pointerEvents="none"
      onLayout={(event) =>
        setBox({
          w: event.nativeEvent.layout.width,
          h: event.nativeEvent.layout.height,
        })
      }
      style={[
        StyleSheet.absoluteFill,
        { transform: [{ scale: breathe ? scale : 1 }] },
      ]}
    >
      {box.w > 0 && (
        <Svg width={box.w} height={box.h}>
          <Path
            d={bracketPath(box.w, box.h, inset, arm, radius)}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      )}
    </Animated.View>
  );
}

/** Home panel: drifting glows, thick turning dial, corner brackets and the floating banana. */
function HomeHero({ mode, active }: { mode: AppMode; active: boolean }) {
  const { dark, colors: c, styles: s } = useTheme();
  const reduced = useReducedMotion();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const id = useRef(`hero${Math.random().toString(36).slice(2, 8)}`).current;
  const drift = useLoop(9000, !reduced && active);
  const spin = useLoop(7000, !reduced && active);
  const float = useLoop(6000, !reduced && active);
  const zoom = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const draw = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const twinkle = useLoop(1800, !reduced && active);
  useEffect(() => {
    if (reduced) {
      zoom.setValue(1);
      draw.setValue(1);
      return;
    }
    const animation = Animated.parallel([
      Animated.timing(zoom, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(draw, {
        toValue: 1,
        duration: 1300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [reduced, zoom, draw]);
  const stops = dark
    ? ["#15221A", "#1A1E14", "#11211A"]
    : ["#DCF3D0", "#EEF6CB", "#D2F0E0"];
  const ringTrack = dark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.55)";
  const ringArc = dark ? "rgba(160,235,185,0.5)" : "rgba(255,255,255,0.95)";
  const bracket = dark ? "rgba(255,255,255,0.6)" : "rgba(31,58,43,0.55)";
  const glowA = dark ? "#3FAE70" : "#8FE0B0";
  const glowB = dark ? "#8CBE5A" : "#F4DE6E";
  const driftX = drift.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [-14, 14, -14],
  });
  const driftY = drift.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [10, -10, 10],
  });
  const turn = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });
  const turnBack = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "-360deg"],
  });
  const bob = float.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, -7, 0],
  });
  const tilt = float.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ["-3deg", "-1deg", "-3deg"],
  });
  const dashOffset = draw.interpolate({
    inputRange: [0, 1],
    outputRange: [300, 0],
  });
  const dial = Math.min(box.w, box.h) * 0.88;
  const sparkle = twinkle.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.55, 1, 0.55],
  });
  return (
    <Animated.View
      onLayout={(event) =>
        setBox({
          w: event.nativeEvent.layout.width,
          h: event.nativeEvent.layout.height,
        })
      }
      style={{
        flex: 1,
        borderRadius: radii.hero,
        overflow: "hidden",
        opacity: zoom,
        transform: [
          {
            scale: zoom.interpolate({
              inputRange: [0, 1],
              outputRange: [0.94, 1],
            }),
          },
        ],
      }}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={`${id}bg`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={stops[0]} />
            <Stop offset="0.55" stopColor={stops[1]} />
            <Stop offset="1" stopColor={stops[2]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${id}bg)`} />
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            left: "-18%",
            top: "-10%",
            transform: [
              { translateX: reduced ? 0 : driftX },
              { translateY: reduced ? 0 : driftY },
            ],
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Defs>
            <RadialGradient
              id={`${id}ga`}
              cx="50"
              cy="50"
              r="50"
              gradientUnits="userSpaceOnUse"
            >
              <Stop
                offset="0"
                stopColor={glowA}
                stopOpacity={dark ? 0.45 : 0.6}
              />
              <Stop offset="1" stopColor={glowA} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx="50" cy="50" r="50" fill={`url(#${id}ga)`} />
        </Svg>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            right: "-20%",
            bottom: "-12%",
            transform: [
              { translateX: reduced ? 0 : driftY },
              { translateY: reduced ? 0 : driftX },
            ],
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Defs>
            <RadialGradient
              id={`${id}gb`}
              cx="50"
              cy="50"
              r="50"
              gradientUnits="userSpaceOnUse"
            >
              <Stop
                offset="0"
                stopColor={glowB}
                stopOpacity={dark ? 0.2 : 0.7}
              />
              <Stop offset="1" stopColor={glowB} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx="50" cy="50" r="50" fill={`url(#${id}gb)`} />
        </Svg>
      </Animated.View>
      {dial > 0 && (
        <>
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: dial,
              height: dial,
              left: (box.w - dial) / 2,
              top: (box.h - dial) / 2,
              transform: [{ rotate: reduced ? "0deg" : turn }],
            }}
          >
            <Svg width={dial} height={dial} viewBox="0 0 300 300">
              <Circle
                cx="150"
                cy="150"
                r="118"
                fill="none"
                stroke={ringTrack}
                strokeWidth={24}
              />
              <AnimatedCircle
                cx="150"
                cy="150"
                r="118"
                fill="none"
                stroke={ringArc}
                strokeWidth={24}
                strokeLinecap="round"
                strokeDasharray={[300, 742]}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 150 150)"
              />
            </Svg>
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: dial,
              height: dial,
              left: (box.w - dial) / 2,
              top: (box.h - dial) / 2,
              transform: [{ rotate: reduced ? "0deg" : turnBack }],
            }}
          >
            <Svg width={dial} height={dial} viewBox="0 0 300 300">
              <Circle
                cx="150"
                cy="150"
                r="88"
                fill="none"
                stroke={ringArc}
                strokeWidth={5}
                strokeLinecap="round"
                strokeDasharray={[120, 433]}
                opacity={0.8}
              />
            </Svg>
          </Animated.View>
        </>
      )}
      <CameraCorners
        breathe={!reduced && active}
        color={bracket}
        inset={26}
        arm={20}
        radius={16}
        strokeWidth={3}
        duration={2600}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            alignItems: "center",
            justifyContent: "center",
            transform: [
              { translateY: reduced ? 0 : bob },
              { rotate: reduced ? "-3deg" : tilt },
            ],
          },
        ]}
      >
        <Image
          source={banana}
          resizeMode="contain"
          accessible={false}
          style={{ width: "88%", height: "88%" }}
        />
      </Animated.View>
      <View style={styles.modeWrap} pointerEvents="none">
        <GlassPanel tone="secondary" radius={17} style={styles.modeChip}>
          <View style={styles.modeText}>
            <Animated.View style={{ opacity: reduced ? 1 : sparkle }}>
              <Icon name="sparkle" size={16} color={c.accent} />
            </Animated.View>
            <Text style={[s.chip, { color: c.ink }]}>
              {mode === "api"
                ? "Laptop server"
                : mode === "phone"
                  ? "On this phone"
                  : "Sample mode"}
            </Text>
          </View>
        </GlassPanel>
      </View>
    </Animated.View>
  );
}

function TipChip({ icon, label }: { icon: "sun" | "eye"; label: string }) {
  const { colors: c, styles: s } = useTheme();
  return (
    <GlassPanel tone="secondary" radius={18} style={styles.tip}>
      <View style={styles.tipBody}>
        <Icon name={icon} size={18} color={c.accent} />
        <Text style={[s.chip, { color: c.ink }]}>{label}</Text>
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
  const { colors: c, styles: s, dark } = useTheme();
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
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
  const live = enabled && permission?.granted && focused;
  const frame = Math.min(width - 48, 342);
  const header = <Header title="RipeWise" settings={showSettings} />;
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

  if (!live) {
    return (
      <Screen header={header} fill backdrop="home">
        <View style={styles.page}>
          <View style={{ gap: 8 }}>
            <Text style={s.title}>How ripe is it?</Text>
            <Text style={[s.secondary, { fontSize: 16, lineHeight: 24 }]}>
              Photograph one fruit or vegetable and see its ripeness stage.
            </Text>
          </View>
          {denied ? (
            <Card soft>
              <Icon name="camera" size={36} />
              <Text style={s.heading}>Camera access is off</Text>
              <Text style={s.body}>
                Enable camera access in your phone settings to take a photo.
              </Text>
            </Card>
          ) : (
            <View style={styles.heroBox}>
              <HomeHero mode={mode} active={focused} />
            </View>
          )}
          <View style={{ gap: 12 }}>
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
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header} fill>
      <View style={styles.page}>
        <View style={{ gap: 6 }}>
          <Text style={s.titleSm}>Fit one item inside the square</Text>
          <Text style={[s.secondary, { fontSize: 14 }]}>
            What you see here is what gets assessed.
          </Text>
        </View>
        <View style={{ alignItems: "center" }}>
          <View
            style={{
              width: frame,
              height: frame,
              borderRadius: 36,
              backgroundColor: "#D9D6CF",
              overflow: "hidden",
            }}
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
                      .filter((v) => v.pixels > 0 && v.pixels <= 3_000_000)
                      .sort((a, b) => b.pixels - a.pixels);
                    if (suitable[0]) setPictureSize(suitable[0].value);
                  })
                  .catch(() => {});
              }}
            />
            <CameraCorners
              breathe={!reduced && ready && focused}
              color="#FFFFFF"
            />
            <Animated.View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: "#FFFFFF", opacity: shutter },
              ]}
            />
            {!ready && (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.waiting,
                  { backgroundColor: c.ink },
                ]}
              >
                <ActivityIndicator color="#FFFFFF" />
                <Text style={[s.body, { color: "#FFFFFF" }]}>
                  Opening camera…
                </Text>
              </View>
            )}
          </View>
        </View>
        <View style={{ gap: 12 }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 10,
              justifyContent: "center",
            }}
          >
            <TipChip icon="sun" label="Even light" />
            <TipChip icon="eye" label="Surface clearly visible" />
          </View>
          {message && (
            <Text
              accessibilityRole="alert"
              style={[s.body, { color: c.error, textAlign: "center" }]}
            >
              {message}
            </Text>
          )}
        </View>
        <View style={styles.controls}>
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
  const photoSize = Math.max(
    180,
    Math.min(
      width - 48,
      342,
      height -
        insets.top -
        64 -
        48 -
        40 -
        20 -
        ANALYSING_PANEL_HEIGHT -
        72 -
        (tabSpace > 0 ? tabSpace : insets.bottom + 16) -
        12,
    ),
  );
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
        ? "On this phone"
        : "Laptop server";
  return (
    <Screen
      fill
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
          <View
            style={{
              width: photoSize,
              height: photoSize,
              borderRadius: 36,
              overflow: "hidden",
              backgroundColor: c.soft,
            }}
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
            {busy && <AnalysingOverlay />}
          </View>
        </View>
        <View style={styles.reviewLower}>
          {busy ? (
            <AnalysingPanel
              modeLabel={modeName}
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
  glow: { position: "absolute", width: "70%", aspectRatio: 1 },
  page: { flex: 1, gap: 16, justifyContent: "space-between" },
  heroBox: { flex: 1, minHeight: 240, maxHeight: 438 },
  modeWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 20,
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
  tip: { alignSelf: "flex-start" },
  tipBody: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    height: 36,
  },
  waiting: { justifyContent: "center", alignItems: "center", gap: 12 },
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
