import type { NativeCaptureOutputProfile } from "./capture-output-profile";
import type { Ref } from "react";
import { Platform, type ViewProps } from "react-native";
import { requireNativeViewManager, requireOptionalNativeModule } from "expo-modules-core";

export { DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE, NATIVE_CAPTURE_OUTPUT_PROFILES } from "./capture-output-profile";
export type { NativeCaptureOutputProfile } from "./capture-output-profile";

/** Native read captured during the view call, never a camera acquisition timestamp. */
export type NativeElapsedRealtimeClockRead = {
  status: "available" | "unavailable" | "failed";
  reason: string;
  sessionEpoch: string | null;
  clockId: "android-elapsed-realtime";
  valueNs: string | null;
  unit: "ns";
  semantics: "native-read";
};

/** Native-build-only Android candidate source. Importing does not qualify this runtime. */
export type IndoorCaptureViewHandle = {
  acknowledgeFrame(token: string): Promise<boolean>;
  acknowledgeImu(token: string): Promise<boolean>;
  acknowledgeAuxiliary?(token: string): Promise<boolean>;
  /** Optional because an older or unsupported runtime may not expose this method. */
  readElapsedRealtimeClock?(): Promise<NativeElapsedRealtimeClockRead>;
};
export type IndoorCaptureProps = ViewProps & {
  ref?: Ref<IndoorCaptureViewHandle>;
  active: boolean;
  /** Default false. Local grayscale bytes must never enter session journals or uploads. */
  pixelsEnabled?: boolean;
  /** Explicit processing budget; active changes retire capture and require a fresh start. */
  outputProfile?: NativeCaptureOutputProfile;
  onCaptureStatus?: (event: { nativeEvent: Record<string, unknown> }) => void;
  onFrame?: (event: { nativeEvent: Record<string, unknown> }) => void;
  onImu?: (event: { nativeEvent: Record<string, unknown> }) => void;
  /** Separate raw µT/hPa candidates, never an IMU/heading/floor or pose stream. */
  onAuxiliary?: (event: { nativeEvent: Record<string, unknown> }) => void;
};

export function getIndoorCaptureView() {
  // Called explicitly by a future capability-gated Android integration, never at module import.
  if (Platform.OS !== "android" || !requireOptionalNativeModule("WalkthuIndoorCapture")) return null;
  return requireNativeViewManager<IndoorCaptureProps>("WalkthuIndoorCapture");
}

/** Implementation capability only. Actual matching native CLOSED remains broker-owned. */
export function getIndoorCaptureHandoffProtocol(): "native-camerax-handoff-v1" | null {
  if (Platform.OS !== "android") return null;
  try {
    const native = requireOptionalNativeModule<{ cameraHandoffProtocol?: () => unknown }>("WalkthuIndoorCapture");
    return native?.cameraHandoffProtocol?.() === "native-camerax-handoff-v1" ? "native-camerax-handoff-v1" : null;
  } catch {
    return null;
  }
}

/** Call synchronously before mounting. Exceptions must prevent the camera mount. */
export function prepareIndoorCaptureHandoff(): "native-participant" | "unbrokered-history-recorded" | "unavailable" {
  if (getIndoorCaptureHandoffProtocol() === "native-camerax-handoff-v1") return "native-participant";
  if (Platform.OS !== "android") return "unavailable";
  const broker = requireOptionalNativeModule<{
    protocol?: () => unknown;
    markUnbrokeredCameraUse?: () => void;
  }>("WalkthuCameraHandoff");
  if (broker?.protocol?.() !== "native-checked-arcore-reservation-v1") return "unavailable";
  if (typeof broker.markUnbrokeredCameraUse !== "function") throw new Error("native-camera-history-method-missing");
  broker.markUnbrokeredCameraUse();
  return "unbrokered-history-recorded";
}
