// SPDX-License-Identifier: MIT
/** Structural boundary of the actual controller's validated DTO. Free of mobile
 * implementation imports for browser ES2017 typechecking; tests check both directions. */
export type NativeDiagnostic<T> = Readonly<{state:"reported"|"unknown"|"failed";value:T|null;reason:string}>;
export type NativeAuxiliarySample = Readonly<{
  kind:"magnetic-field"|"pressure";typeRaw:2|6;registrationId:string;registrationEpoch:string;observationOrdinal:number;
  timestampNs:string;receiptElapsedRealtimeNs:string;values:readonly number[];unit:"uT"|"hPa";accuracyRaw:number;
  coordinateFrame:"android-sensor-device"|"scalar-pressure";requestedPeriodUs:NativeDiagnostic<number>;observedCadence:NativeDiagnostic<null>;
}>;
export type NativeAuxiliaryBatch = Readonly<{
  token:string;sessionEpoch:string;samples:readonly NativeAuxiliarySample[];
  droppedSamples:NativeDiagnostic<string>;droppedBatchesForUnacknowledgedAuxiliary:NativeDiagnostic<string>;
  metricPose:null;walkingHeadingRad:null;floorChange:null;
}>;
