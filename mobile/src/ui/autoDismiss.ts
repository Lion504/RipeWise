import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated } from "react-native";
import { NOTICE_FADE_MS, noticeDelayMs } from "../noticeTiming";
import { useReducedMotion } from "./theme";

// Success notices go away by themselves. `visible` is true while the notice is
// shown and `key` changes when a new notice replaces the old one (each gets a
// full delay). The timer is cleared on unmount, on a manual close and on a new
// notice. Returns the opacity to put on the notice.
export function useAutoDismiss(
  visible: boolean,
  key: unknown,
  onDismiss: () => void,
) {
  const reduced = useReducedMotion();
  const [screenReader, setScreenReader] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((value) => {
        if (active) setScreenReader(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      setScreenReader,
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    opacity.setValue(1);
    const timer = setTimeout(() => {
      if (reduced) {
        dismiss.current();
        return;
      }
      Animated.timing(opacity, {
        toValue: 0,
        duration: NOTICE_FADE_MS,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) dismiss.current();
      });
    }, noticeDelayMs(screenReader));
    return () => {
      clearTimeout(timer);
      opacity.stopAnimation();
    };
  }, [visible, key, reduced, screenReader, opacity]);

  return opacity;
}
