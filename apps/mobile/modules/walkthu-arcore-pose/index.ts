import type { Ref } from "react";
import { Platform, type ViewProps } from "react-native";
import { requireNativeViewManager, requireOptionalNativeModule } from "expo-modules-core";

export type ArcorePoseHandle = {
  /** Consumer must show the Google ARCore terms/privacy notice before true. May open optional service-install UI. */
  prepareService(disclosureAcknowledged: boolean): Promise<Record<string, unknown>>;
  /** Grant camera ownership only after CameraX/Expo camera has confirmed release. Never grant concurrently. */
  start(exclusiveCameraLease: string): Promise<Record<string, unknown>>;
  stop(): Promise<Record<string, unknown>>;
  acknowledgePose(token: string): Promise<boolean>;
  /** Independent status channel; ACK promptly even when pose tracking is unavailable. */
  acknowledgeStatus(token: string): Promise<boolean>;
};
export type ArcorePoseProps = ViewProps & {
  ref?: Ref<ArcorePoseHandle>;
  /** Default false. Enabling alone never prepares a service or starts the camera. */
  enabled?: boolean;
  /** Engineering range, >0 and <=8m; default8. Changing during capture stops it. Not an accuracy bound. */
  maximumReferenceDistanceMetres?: number;
  /** Default false. SDK horizontal-plane classification may supply a conditional normal, never floor/height. */
  planeUpEvidenceEnabled?: boolean;
  onPoseStatus?: (event: { nativeEvent: Record<string, unknown> }) => void;
  onPose?: (event: { nativeEvent: Record<string, unknown> }) => void;
};

export function getOptionalArcorePoseView() {
  if (Platform.OS !== "android" || !requireOptionalNativeModule("WalkthuArcorePose")) return null;
  return requireNativeViewManager<ArcorePoseProps>("WalkthuArcorePose");
}

export function getArcoreCameraLeaseState(token: string): "active" | "closing" | "released" | "unknown" {
  if (Platform.OS !== "android" || token.length > 128 || !token.trim()) return "unknown";
  const native = requireOptionalNativeModule<{ cameraLeaseState(token: string): string }>("WalkthuArcorePose");
  const state = native?.cameraLeaseState(token);
  return state === "active" || state === "closing" || state === "released" ? state : "unknown";
}
