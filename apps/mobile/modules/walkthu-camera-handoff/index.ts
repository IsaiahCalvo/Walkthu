import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

type NativeHandoff = {
  protocol(): string;
  cancelReservation(reservationId: string): "released" | "closing" | "unknown";
  inspectReservation(reservationId: string): string;
  markUnbrokeredCameraUse(): void;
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
