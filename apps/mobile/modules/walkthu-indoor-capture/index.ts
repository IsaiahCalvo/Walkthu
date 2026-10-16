import type { Ref } from "react";
import { Platform, type ViewProps } from "react-native";
import { requireNativeViewManager, requireOptionalNativeModule } from "expo-modules-core";

/** Native-build-only Android candidate source. Importing does not qualify this runtime. */
export type IndoorCaptureViewHandle = {
  acknowledgeFrame(token: string): Promise<boolean>;
  acknowledgeImu(token: string): Promise<boolean>;
};
export type IndoorCaptureProps = ViewProps & {
  ref?: Ref<IndoorCaptureViewHandle>;
  active: boolean;
  /** Default false. Local grayscale bytes must never enter session journals or uploads. */
  pixelsEnabled?: boolean;
  onCaptureStatus?: (event: { nativeEvent: Record<string, unknown> }) => void;
  onFrame?: (event: { nativeEvent: Record<string, unknown> }) => void;
  onImu?: (event: { nativeEvent: Record<string, unknown> }) => void;
};

export function getIndoorCaptureView() {
  // Called explicitly by a future capability-gated Android integration, never at module import.
  if (Platform.OS !== "android" || !requireOptionalNativeModule("WalkthuIndoorCapture")) return null;
  return requireNativeViewManager<IndoorCaptureProps>("WalkthuIndoorCapture");
}
