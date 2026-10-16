import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

type NativeHandoff = {
  protocol(): string;
  cancelReservation(reservationId: string): "released" | "closing" | "unknown";
  inspectReservation(reservationId: string): string;
  markUnbrokeredCameraUse(): void;
  prepareUnbrokeredCameraUse?(): boolean;
};
export type NativeCameraProof = Readonly<{
  kind: "camerax-camera-state-closed" | "arcore-session-close";
  sourceSessionEpoch: string;
  cameraBindingEpoch: string;
  cameraId: string;
  receiptElapsedRealtimeNs: string;
}> | Readonly<{
  kind: "fresh-broker-process-no-registered-camera-history";
  brokerProcessEpoch: string;
  receiptElapsedRealtimeNs: string;
  physicalCameraAbsence: null;
}>;
export type NativeArcoreReservation = Readonly<{
  reservationId: string;
  ownerScope: string;
  requestId: string;
  selectedCameraId: string;
  nativeProof: NativeCameraProof;
}>;
export function getOptionalCameraHandoff() {
  if (Platform.OS !== "android") return null;
  const native = requireOptionalNativeModule<NativeHandoff>("WalkthuCameraHandoff");
  return native?.protocol() === "native-checked-arcore-reservation-v1" ? native : null;
}

/** Must be called BEFORE mounting any camera path not registered with this native broker.
 * It only tightens admission. It cannot certify closure or reset history to fresh.
 * Media history predating broker initialization remains unknown at app integration.
 */
export function markUnbrokeredCameraUse() {
  getOptionalCameraHandoff()?.markUnbrokeredCameraUse();
}

/** Call synchronously immediately BEFORE mounting media camera. False means retry only
 * after the native owner actually closes; no JS release/closure is asserted. The app
 * must also serialize its camera mounts and prevent stale async restarts. A missing
 * optional module preserves old-app media behavior, not a native closure guarantee.
 * Native exceptions propagate so the caller can refuse mounting.
 */
export function prepareUnbrokeredCameraUse(): boolean {
  if (Platform.OS !== "android") return true;
  const native = requireOptionalNativeModule<NativeHandoff>("WalkthuCameraHandoff");
  if (!native) return true;
  if (native.protocol() !== "native-checked-arcore-reservation-v1" ||
    typeof native.prepareUnbrokeredCameraUse !== "function") return false;
  return native.prepareUnbrokeredCameraUse() === true;
}
