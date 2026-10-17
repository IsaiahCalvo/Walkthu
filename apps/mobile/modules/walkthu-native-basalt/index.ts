import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

export const NATIVE_BASALT_PROTOCOL = "walkthu-native-basalt-service/v1" as const;
export type ExactNativeNanoseconds = string;
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };
/** Caller-declared source evidence, retained separately from native consumption. No clock mapping is inferred. */
export type NativeSourceProvenance = Readonly<Record<string, JsonValue>>;
export type NativeModelDeclaration = Readonly<{
  schema: "walkthu-native-jni-model-declaration/v1";
  source_clock: string; clock_epoch: string; frame_epoch: string;
  image_processing_identity: string; processing_implementation_sha256: string;
  profile_restart_key: string; calibration_sha256: string; config_sha256: string;
  source_vector_frame: string; accel_unit: "m/s2"; gyro_unit: "rad/s";
}>;
export type NativeCreate = Readonly<{
  calibrationBase64: string; configBase64: string; declaration: NativeModelDeclaration;
  sourceProvenance: NativeSourceProvenance;
}>;
/** Already paired grid, at most 128 exact timestamps with 6 finite doubles each.
 * The caller must separately own and describe interpolation/raw-source provenance. */
export type NativePairedGrid = Readonly<{
  sourceClock: string; clockEpoch: string; frameEpoch: string;
  pairedGridSourceNs: readonly ExactNativeNanoseconds[];
  accelGyro: readonly number[]; sourceProvenance: NativeSourceProvenance;
}>;
export type NativeGrayFrame = NativePairedGrid & Readonly<{
  sourceNs: ExactNativeNanoseconds; ordinal: string; captureId: string;
  width: number; height: number; rowStride: number; grayBase64: string; sourceValid: boolean;
}>;
export type NativeUnavailable = Readonly<{
  status: "unavailable"; protocol: typeof NATIVE_BASALT_PROTOCOL; reason: string;
  nativeQualified: false; hardwareQualified: false; metricPose: null;
}>;
export type NativeCompletion = Readonly<{
  status: "completed" | "retired"; protocol: typeof NATIVE_BASALT_PROTOCOL;
  owner: string; processEpoch: string; requestId: string;
  /** Binder receipt only; backend consumption remains in nativeReplyUtf8. */
  receiptAcknowledged: boolean; requestSha256: string;
  sourceProvenanceUtf8: string | null;
  nativeReplyUtf8: string; nativeReplySha256: string; nativeFailed: boolean;
  binderDeathObserved: boolean; processExitObserved: boolean; disposed: boolean;
  processExitEvidence?: "unknown-or-unsupported" | "original-pid-start-tick-absent" | "still-observed" | "unknown-binder-death" | "unknown-late-or-clock-rollback" | "unknown-interrupted" | "unknown-exit-observation-failed";
  nativeQualified: false; hardwareQualified: false;
}>;
export type NativeInspection = NativeUnavailable | Readonly<{
  status: "available"; protocol: typeof NATIVE_BASALT_PROTOCOL;
  artifact: Readonly<{ artifactSha256: string; abi: "arm64-v8a" | "x86_64"; bytes: number;
    sourceReceiptSha256: string; identityScope: string; androidRuntimeQualified: false; hardwareQualified: false }>;
  runtimeChecked: false; nativeQualified: false; hardwareQualified: false; metricPose: null;
}>;
export type NativeWithdrawal = Readonly<{ owner: string; processEpoch: string | null; reason: string; nativeQualified: false; metricPose: null }>;
type NativeModule = {
  addListener(event: "onWithdrawal", listener: (event: NativeWithdrawal) => void): { remove(): void };
  protocol(): string; inspect(): Promise<NativeInspection>;
  create(payload: string): Promise<NativeCompletion | NativeUnavailable>;
  submit(payload: string): Promise<NativeCompletion | NativeUnavailable>;
  pump(payload: string): Promise<NativeCompletion | NativeUnavailable>;
  close(): Promise<NativeCompletion | NativeUnavailable>; withdraw(): void;
};
export type NativeBasaltPort = Readonly<{
  inspect(): Promise<NativeInspection>;
  onWithdrawal(listener: (event: NativeWithdrawal) => void): { remove(): void };
  create(request: NativeCreate): Promise<NativeCompletion | NativeUnavailable>;
  submit(request: NativeGrayFrame): Promise<NativeCompletion | NativeUnavailable>;
  pump(request: NativePairedGrid): Promise<NativeCompletion | NativeUnavailable>;
  close(): Promise<NativeCompletion | NativeUnavailable>; withdraw(): void;
}>;
/** Optional lookup never loads ELF. Missing/unsupported builds remain unavailable. */
export function getOptionalNativeBasalt(): NativeBasaltPort | null {
  if (Platform.OS !== "android") return null;
  try {
    const native = requireOptionalNativeModule<NativeModule>("WalkthuNativeBasalt");
    if (!native || native.protocol() !== NATIVE_BASALT_PROTOCOL) return null;
    return {
      inspect: () => native.inspect(),
      onWithdrawal: (listener) => native.addListener("onWithdrawal", listener),
      create: (request) => native.create(JSON.stringify(request)),
      submit: (request) => native.submit(JSON.stringify(request)),
      pump: (request) => native.pump(JSON.stringify(request)),
      close: () => native.close(), withdraw: () => native.withdraw(),
    };
  } catch { return null; }
}
