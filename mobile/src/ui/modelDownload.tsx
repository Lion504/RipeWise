import React from "react";
import { Text, View } from "react-native";
import { MODEL_TOTAL_MB } from "../onPhone/manifest";
import { updateProgress } from "../onPhone/modelState";
import type { PhoneModel } from "../controller";
import { GlassButton } from "./glass";
import { useTheme } from "./theme";
import { useType } from "./lists";

const mb = (bytes: number) => Math.round(bytes / 1e6);

/** Size of the update still to download, in MB. */
export const updateMb = (model: PhoneModel["model"]) =>
  mb(model.totalBytes - model.doneBytes);

/**
 * Update download progress; null for a normal download of the whole model.
 * Before an update download has started in this app run, nothing of it counts
 * as done yet.
 */
const updatePart = (model: PhoneModel["model"]) =>
  model.update
    ? updateProgress({
        doneBytes: model.doneBytes,
        totalBytes: model.totalBytes,
        base: model.updateBase ?? model.doneBytes,
      })
    : null;

/** One line about the download, for rows and cards. */
export function downloadLine(model: PhoneModel["model"]): string {
  if (model.phase === "downloading") {
    if (model.verifying) return "Checking the downloaded files…";
    const part = updatePart(model);
    return part
      ? `Downloading the update: ${part.doneMb} of ${part.totalMb} MB`
      : `Downloading ${mb(model.doneBytes)} of ${mb(model.totalBytes)} MB`;
  }
  if (model.phase === "error")
    return model.error ?? "The download failed. Try again.";
  if (model.phase === "absent" && model.update)
    return `A model update of ${updateMb(model)} MB is ready to download.`;
  if (
    model.phase === "absent" &&
    model.doneBytes > 0 &&
    model.doneBytes < model.totalBytes
  )
    return `${mb(model.doneBytes)} of ${MODEL_TOTAL_MB} MB downloaded. It continues where it stopped.`;
  return `The model is about ${MODEL_TOTAL_MB} MB.`;
}

/** Progress bar with the download line and a cancel button while it runs. */
export function DownloadProgress({ phone }: { phone: PhoneModel }) {
  const { colors: c, dark } = useTheme();
  const type = useType();
  const { model } = phone;
  const fraction =
    updatePart(model)?.fraction ??
    Math.min(1, model.doneBytes / Math.max(1, model.totalBytes));
  return (
    <View style={{ gap: 10 }}>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{
          min: 0,
          max: 100,
          now: Math.round(fraction * 100),
        }}
        style={{
          height: 10,
          borderRadius: 5,
          // c.soft almost disappears on the dark surfaces, so the track is lighter there.
          backgroundColor: dark ? "rgba(255,255,255,0.22)" : c.soft,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: `${Math.round(fraction * 100)}%`,
            height: "100%",
            backgroundColor: c.accent,
          }}
        />
      </View>
      <Text style={type(500, 14, 20, c.muted)}>{downloadLine(model)}</Text>
      {model.phase === "downloading" && (
        <GlassButton
          variant="secondary"
          height={48}
          onPress={phone.cancelDownload}
        >
          Pause download
        </GlassButton>
      )}
    </View>
  );
}
