// SPDX-License-Identifier: MIT
import type { NativeWorkerState } from "../../../../../experiments/native-worker-vio/processor.mjs";
import type { IndoorCaptureDiagnostics } from "./IndoorCaptureSession";

export type CloudWorkerStatus = Readonly<{
  protocol: "walkthu-cloud-worker-status/v2";
  phase: "idle" | "waiting-host" | "waiting-model" | "initializing" | "ready" | "failed" | "retired" | "unavailable" | "unknown";
  reason: string;
  generation: number | null;
  kernelReadyObserved: boolean;
  completedFrames: number | null;
  startupFramesNotAdmitted: number | null;
  startupImuRecordsUnknown: number | null;
  lastConsumedDerivedGridRecords: number | null;
  imuAbiCommandCount: null;
  captureGeneration: number | null;
  transportAckSuccesses: number | null;
  transportAckFailures: number | null;
  frameAckSuccesses: number | null;
  imuAckSuccesses: number | null;
  auxiliaryAckSuccesses: number | null;
  transportAckScope: "controller-instance-lifetime-all-channels";
  nativeQualified: false;
  metricPose: null;
}>;
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const ns = (value: unknown): value is string => typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= BigInt("9223372036854775807");
const phases = new Set(["waiting-host", "waiting-model", "initializing", "ready", "failed"]);
const reasons = new Set([
  "not-started", "native-runtime-host-not-ready", "real-module-and-current-model-startup-source-unadmitted",
  "actual-worker-ready-awaiting-bracketed-source", "startup-source-explicitly-unadmitted", "initial-IMU-coverage-not-yet-admitted",
  "actual-frame-completed-unqualified", "native-processor-reset-needs-fresh-context", "native-webview-host-unavailable",
  "native-runtime-context-reset", "native-first-later-source-wait-deadline", "native-processor-total-frame-deadline",
  "native-processor-frame-deadline-or-generation", "native-processor-deadline-before-post", "native-processor-late-or-retired-result",
  "native-worker-source-not-processed", "native-worker-consumed-watermark-missing", "native-derived-consumption-mismatch",
  "native-worker-frontend-result-contract", "native-processor-receipt-clock-reset", "native-webview-request-timeout",
  "basalt-worker-failed", "basalt-camera-stopped", "basalt-session-retired", "basalt-session-closed",
]);
export const initialCloudWorkerStatus = (): CloudWorkerStatus => Object.freeze({
  protocol: "walkthu-cloud-worker-status/v2", phase: "idle", reason: "not-started", generation: null,
  kernelReadyObserved: false, completedFrames: null, startupFramesNotAdmitted: null, startupImuRecordsUnknown: null,
  lastConsumedDerivedGridRecords: null, imuAbiCommandCount: null, captureGeneration: null,
  transportAckSuccesses: null, transportAckFailures: null, transportAckScope: "controller-instance-lifetime-all-channels",
  frameAckSuccesses: null, imuAckSuccesses: null, auxiliaryAckSuccesses: null,
  nativeQualified: false, metricPose: null,
});

/** Only primitive observations leave this boundary. Completed frames are published
 * by the processor AFTER fulfilled Worker processing and consumed-IMU corroboration.
 * Consumed grid records are not a count of submitted/fulfilled IMU ABI commands.
 */
export function createCloudWorkerStatus() {
  let value = initialCloudWorkerStatus(), retired = false;
  const publish = (patch: Partial<CloudWorkerStatus>) => (value = Object.freeze({ ...value, ...patch }));
  const invalid = () => publish({ phase: "failed", reason: "worker-status-invalid", kernelReadyObserved: false, lastConsumedDerivedGridRecords: null });
  return Object.freeze({
    snapshot: () => value,
    worker(state: NativeWorkerState): CloudWorkerStatus {
      if (retired) return value;
      if (!state || !phases.has(state.phase) || !count(state.generation) || !count(state.completedFrames) ||
          !count(state.startupFramesNotAdmitted) || !count(state.startupImuRecordsUnknown) || state.nativeQualified !== false || state.metricPose !== null) return invalid();
      if (value.generation !== null && state.generation < value.generation) return value;
      const fresh = value.generation !== state.generation;
      if (!fresh && value.phase === "failed") return value;
      if (!fresh && value.completedFrames !== null && state.completedFrames < value.completedFrames) return invalid();
      let grid: number | null = fresh ? null : value.lastConsumedDerivedGridRecords;
      if (state.completedFrames > 0) {
        const backend = state.lastBackend as { actualConsumedNs?: unknown; backendConsumedGridTimes?: unknown } | null;
        grid = null;
        if (backend && ns(backend.actualConsumedNs) && Array.isArray(backend.backendConsumedGridTimes) && backend.backendConsumedGridTimes.length <= 64) {
          const times = backend.backendConsumedGridTimes;
          if (times.every((time: unknown, index: number) => ns(time) && BigInt(time) <= BigInt(backend.actualConsumedNs as string) &&
              (index === 0 || BigInt(time) > BigInt(times[index - 1])))) grid = times.length;
        }
      }
      return publish({ phase: state.phase as CloudWorkerStatus["phase"],
        reason: reasons.has(state.reason) ? state.reason : state.phase === "failed" ? "worker-failure-unclassified" : "worker-reason-unrecognized",
        generation: state.generation, completedFrames: state.completedFrames,
        startupFramesNotAdmitted: state.startupFramesNotAdmitted, startupImuRecordsUnknown: state.startupImuRecordsUnknown,
        kernelReadyObserved: state.phase === "failed" ? false : state.phase === "ready" || (!fresh && value.kernelReadyObserved),
        lastConsumedDerivedGridRecords: state.phase === "failed" ? null : grid });
    },
    capture(summary: IndoorCaptureDiagnostics): CloudWorkerStatus {
      if (retired) return value;
      if (!summary || summary.counterScope !== "controller-instance-lifetime" || !count(summary.generation) ||
          !count(summary.transportAckSuccesses) || !count(summary.transportAckFailures) || !count(summary.frameAckSuccesses) ||
          !count(summary.imuAckSuccesses) || !count(summary.auxiliaryAckSuccesses) ||
          BigInt(summary.frameAckSuccesses) + BigInt(summary.imuAckSuccesses) + BigInt(summary.auxiliaryAckSuccesses) !== BigInt(summary.transportAckSuccesses)) return invalid();
      if (value.captureGeneration !== null && summary.generation < value.captureGeneration) return value;
      if (value.captureGeneration === summary.generation &&
          (value.transportAckSuccesses !== null && summary.transportAckSuccesses < value.transportAckSuccesses ||
           value.transportAckFailures !== null && summary.transportAckFailures < value.transportAckFailures)) return invalid();
      if (value.captureGeneration === summary.generation &&
          (value.frameAckSuccesses !== null && summary.frameAckSuccesses < value.frameAckSuccesses ||
           value.imuAckSuccesses !== null && summary.imuAckSuccesses < value.imuAckSuccesses ||
           value.auxiliaryAckSuccesses !== null && summary.auxiliaryAckSuccesses < value.auxiliaryAckSuccesses)) return invalid();
      return publish({ captureGeneration: summary.generation, transportAckSuccesses: summary.transportAckSuccesses,
        transportAckFailures: summary.transportAckFailures, frameAckSuccesses: summary.frameAckSuccesses,
        imuAckSuccesses: summary.imuAckSuccesses, auxiliaryAckSuccesses: summary.auxiliaryAckSuccesses });
    },
    retire(reason: string): CloudWorkerStatus {
      if (retired) return value;
      retired = true;
      return publish({ phase: value.phase === "failed" ? "failed" : "retired",
        reason: value.phase === "failed" ? value.reason : reasons.has(reason) ? reason : "source-retired",
        kernelReadyObserved: false, lastConsumedDerivedGridRecords: null,
        transportAckSuccesses: null, transportAckFailures: null, frameAckSuccesses: null, imuAckSuccesses: null, auxiliaryAckSuccesses: null });
    },
    unavailable(): CloudWorkerStatus {
      if (retired) return value;
      return publish({ phase: "unavailable", reason: "offline-assets-unavailable", kernelReadyObserved: false, lastConsumedDerivedGridRecords: null });
    },
  });
}
