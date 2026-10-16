import type { Ref } from "react";
import { Platform, type ViewProps } from "react-native";
import { requireNativeViewManager, requireOptionalNativeModule } from "expo-modules-core";
import { getOptionalCameraHandoff, type NativeArcoreReservation } from "../walkthu-camera-handoff";

export type ArcorePoseHandle = {
  /** Consumer must show the Google ARCore terms/privacy notice before true. May open optional service-install UI. */
  prepareService(disclosureAcknowledged: boolean): Promise<Record<string, unknown>>;
  /** Deprecated: arbitrary caller tokens are rejected; use native reserve/startReserved. */
  start(exclusiveCameraLease: string): Promise<Record<string, unknown>>;
  reserve(ownerScope: string, requestId: string): Promise<
    { state: "reserved"; reservation: NativeArcoreReservation } | { state: "unknown" | "failed"; reason: string }>;
  startReserved(reservationId: string): Promise<
    { state: "started"; sessionEpoch: string } | { state: "unknown" | "failed"; reason: string }>;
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

/** Method adapter only: it does not declare camera history or create native proof.
 * The app must register unbrokered use before each media-camera mount. A later real
 * CameraX OPEN -> requested CLOSED may recover target ownership in the native broker.
 * Native proof fields remain untrusted until the consuming coordinator validates them.
 */
export function getOptionalArcoreNativeHandoff(view: ArcorePoseHandle | null) {
  const broker = getOptionalCameraHandoff();
  if (!broker) return null;
  if (!view || typeof view.reserve !== "function" || typeof view.startReserved !== "function") return null;
  return {
    protocol: "native-checked-arcore-reservation-v1" as const,
    reserve: ({ ownerScope, requestId }: Readonly<{ ownerScope: string; requestId: string }>) => view.reserve(ownerScope, requestId),
    startReserved: (reservation: NativeArcoreReservation) => view.startReserved(reservation.reservationId),
    release: async (reservation: NativeArcoreReservation) => ({ state: broker.cancelReservation(reservation.reservationId) }),
  };
}
