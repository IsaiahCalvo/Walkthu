// The phone's taps on the hand (SH-13, KAL-946), through expo-haptics.
//
// What Survey does (the standard): its phone app is a web view, and it taps
// the phone in two places only, both a short light tick under a finger:
//   - 8ms when a row's swipe crosses its full-swipe line
//     (src/components/SwipeActionsRow.jsx:291, touch only, once per crossing);
//   - 10ms when a long press on a media thumb fires
//     (src/components/SurveyMediaStrip.jsx:69).
// Both are `light` here. Walkthru also taps on a tab change (selection), a
// sheet's drag passing its close line (light), Sync now finishing (success)
// and a failed sign-in or account delete (error).
//
// The system setting decides, never the app:
//   - iOS: UIFeedbackGenerator (selectionAsync, impactAsync,
//     notificationAsync) does nothing when Settings > Sounds & Haptics >
//     System Haptics is off.
//   - Android: View.performHapticFeedback (performAndroidHapticsAsync) does
//     nothing when the system's touch feedback is off, and needs no VIBRATE
//     permission. expo-haptics' other Android calls drive the vibrator
//     directly and would ignore that setting, so they are never used there.
// Reduce motion does not turn taps off (iOS keeps haptics on under it).
//
// It never throws and never waits: a build without the native module (an
// old dev client, a test) simply does nothing.

import type * as ExpoHaptics from "expo-haptics";

export type HapticEngine = {
  /** A tab, a segment or a picker step changed. */
  selection: () => void;
  /** A long press opened a menu, a swipe crossed its line, a sheet's drag passed its close line. */
  light: () => void;
  success: () => void;
  error: () => void;
};

export type HapticsModule = Pick<
  typeof ExpoHaptics,
  | "selectionAsync"
  | "impactAsync"
  | "notificationAsync"
  | "performAndroidHapticsAsync"
  | "ImpactFeedbackStyle"
  | "NotificationFeedbackType"
  | "AndroidHaptics"
>;

type Os = "ios" | "android" | (string & {});

const noop = () => undefined;
export const SILENT_ENGINE: HapticEngine = { selection: noop, light: noop, success: noop, error: noop };

/** Runs one native call; a refusal (or a throw) moves on to the next, and the last one is dropped. */
function attempt(calls: Array<() => Promise<unknown>>): void {
  const [first, ...rest] = calls;
  if (!first) return;
  let pending: Promise<unknown>;
  try {
    pending = first();
  } catch {
    attempt(rest);
    return;
  }
  void Promise.resolve(pending).catch(() => attempt(rest));
}

/**
 * The four taps on one platform. On Android the newer feedback types
 * (CONFIRM, REJECT: Android 11) fall back to ones every Android has.
 */
export function createHapticEngine(mod: HapticsModule | null, os: Os): HapticEngine {
  if (!mod) return SILENT_ENGINE;
  if (os === "ios") {
    return {
      selection: () => attempt([() => mod.selectionAsync()]),
      light: () => attempt([() => mod.impactAsync(mod.ImpactFeedbackStyle.Light)]),
      success: () => attempt([() => mod.notificationAsync(mod.NotificationFeedbackType.Success)]),
      error: () => attempt([() => mod.notificationAsync(mod.NotificationFeedbackType.Error)]),
    };
  }
  if (os === "android") {
    const feel = (...types: ExpoHaptics.AndroidHaptics[]) => () =>
      attempt(types.map((type) => () => mod.performAndroidHapticsAsync(type)));
    const { AndroidHaptics } = mod;
    return {
      selection: feel(AndroidHaptics.Clock_Tick),
      light: feel(AndroidHaptics.Context_Click),
      success: feel(AndroidHaptics.Confirm, AndroidHaptics.Virtual_Key),
      error: feel(AndroidHaptics.Reject, AndroidHaptics.Long_Press),
    };
  }
  return SILENT_ENGINE;
}

declare const require: ((id: string) => unknown) | undefined;

/**
 * expo-haptics and the platform, read on the first tap and not before: the
 * module pulls in Expo's runtime, which a unit test (Node) cannot load.
 */
function loadNative(): { mod: HapticsModule | null; os: Os } {
  try {
    // Metro resolves these at build time. Under Node (tests) `require` is
    // missing or the module fails to load, and the taps stay silent.
    if (typeof require !== "function") return { mod: null, os: "unknown" };
    const mod = require("expo-haptics") as HapticsModule;
    const os = (require("react-native") as typeof import("react-native")).Platform.OS;
    return { mod, os };
  } catch {
    return { mod: null, os: "unknown" };
  }
}

let engine: HapticEngine | null = null;
const current = (): HapticEngine => {
  if (!engine) {
    const { mod, os } = loadNative();
    engine = createHapticEngine(mod, os);
  }
  return engine;
};

/** Tests only: put an engine in place (or null to load the real one again). */
export function setHapticEngineForTests(next: HapticEngine | null): void {
  engine = next;
}

export const haptics: HapticEngine = {
  selection: () => current().selection(),
  light: () => current().light(),
  success: () => current().success(),
  error: () => current().error(),
};
