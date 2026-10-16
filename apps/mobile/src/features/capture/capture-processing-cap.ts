// SPDX-License-Identifier: MIT
/** An explicit software transport bound, never tracking quality or feature count. */
export type CaptureProcessingCapabilities =
  | Readonly<{ protocol: "walkthu-capture-processing/v1"; maxFeatureCount: 80 }>
  | Readonly<{ protocol: "walkthu-original-flow-native-runtime/v1"; maxFeatureCount: 512 }>;
export function captureProcessingFeatureCap(value?: CaptureProcessingCapabilities): 80 | 512 {
  if (value === undefined) return 80;
  if (value && Object.keys(value).sort().join() === "maxFeatureCount,protocol" &&
      (value.protocol === "walkthu-capture-processing/v1" && value.maxFeatureCount === 80 ||
       value.protocol === "walkthu-original-flow-native-runtime/v1" && value.maxFeatureCount === 512)) return value.maxFeatureCount;
  throw Error("versioned-capture-processing-cap-required");
}
