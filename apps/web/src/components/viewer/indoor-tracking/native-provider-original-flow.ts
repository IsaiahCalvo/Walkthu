import type { NativeSourceEvent } from "./native-provider-protocol";
import { nativeId, nativeRecord } from "./native-provider-protocol";

export const ORIGINAL_FLOW_BACKEND_SHA256 = "659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701";
export const ORIGINAL_FLOW_FRONTEND_SHA256 = "fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9";
export const GENERIC_ORIGINAL_FLOW_BACKEND_SHA256 = "321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516";
export const GENERIC_ORIGINAL_FLOW_HOST_SHA256 = "dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8";
export const GENERIC_ORIGINAL_FLOW_QUALIFICATION_SHA256 = "594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3";
// Exact final native pipeline source-manifest digest; software identity only.
export const GENERIC_ORIGINAL_FLOW_PROCESSING_SHA256 = "827e55975e65206ba8cc01737de9dc2f6a3c943f1483faea08ac0b2d17a47efb";
const ns = (value: unknown): value is string => typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= BigInt("9223372036854775807");
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
export type OriginalFlowViewerEvidence = { target: bigint; consumed: bigint; emission: bigint; captureId: string; context: string };

const softwareKeys=["protocol","source","softwareQualificationScope","moduleSha256","hostSha256","qualificationReceiptSha256","creationContext"];
const creationKeys=["schema","trust_boundary","calibration_sha256","config_sha256","image_processing_identity","processing_implementation_sha256","profile_restart_key","module_instance_token","owner_binding","loader_generation","module_sha256","host_sha256","source_clock","clock_epoch","frame_epoch","physical_accuracy","native_qualified"];
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const exactKeys=(value:Record<string,unknown>,keys:readonly string[])=>Object.keys(value).sort().join(" ")===[...keys].sort().join(" ");
/** Trusted native-host software provenance, not an independent hardware/model
 * attestation. Both the actual-init source witness and emitted wrapper must bind
 * this same immutable context; changes retire the current viewer source. */
function genericContext(value:unknown,raw:Record<string,unknown>):string|null {
  const software=nativeRecord(value),context=nativeRecord(software?.creationContext);
  if(!software||!context||!exactKeys(software,softwareKeys)||!exactKeys(context,creationKeys)||
    software.protocol!=="walkthu-generic-native-software-context/v1"||software.source!=="actual-owned-worker-create-before-frame"||
    software.softwareQualificationScope!=="compiled-public-two-model-context-parity-and-lifecycle"||
    software.moduleSha256!==GENERIC_ORIGINAL_FLOW_BACKEND_SHA256||software.hostSha256!==GENERIC_ORIGINAL_FLOW_HOST_SHA256||
    software.qualificationReceiptSha256!==GENERIC_ORIGINAL_FLOW_QUALIFICATION_SHA256||
    context.schema!=="basalt-owned-model-context-v1"||context.trust_boundary!=="owned-worker-verified-immutable-wasi-files"||
    !digest(context.calibration_sha256)||!digest(context.config_sha256)||
    context.image_processing_identity!=="android-capture-gray8-floor-nearest-originalflow-v1"||
    !digest(context.processing_implementation_sha256)||context.processing_implementation_sha256!==GENERIC_ORIGINAL_FLOW_PROCESSING_SHA256||
    typeof context.profile_restart_key!=="string"||!/^native-restart-sha256:[a-f0-9]{64}$/.test(context.profile_restart_key)||
    !uuid(context.module_instance_token)||!uuid(context.owner_binding)||context.module_instance_token===context.owner_binding||
    typeof context.loader_generation!=="string"||!/^[1-9][0-9]{0,14}$/.test(context.loader_generation)||
    context.module_sha256!==GENERIC_ORIGINAL_FLOW_BACKEND_SHA256||context.host_sha256!==GENERIC_ORIGINAL_FLOW_HOST_SHA256||
    context.source_clock!==raw.sourceClock||context.clock_epoch!==raw.clockEpoch||context.frame_epoch!==raw.frameEpoch||
    context.physical_accuracy!==null||context.native_qualified!==false)return null;
  return JSON.stringify([software.protocol,software.source,software.softwareQualificationScope,...creationKeys.map(key=>context[key])]);
}

const lossCounterKeys=["droppedSamples","droppedBatchesForUnacknowledgedImu"];
const runtimeBindingKeys=["module_instance_token","owner_binding","loader_generation","calibration_sha256","config_sha256","profile_restart_key","processing_implementation_sha256"];
const startupAuthority="RN-observed-unadmitted-history/current-profile-not-native-attestation";
/** A compact declaration from the already owned RN/Worker path. Historical raw
 * counters remain visible; this never certifies lossless acquisition or resets
 * counters. The immutable fingerprint makes every later rebase retire the source. */
function imuLossContext(value:unknown,input:Record<string,unknown>,raw:Record<string,unknown>,software:unknown):string|null {
  const loss=nativeRecord(value),scope=nativeRecord(loss?.scope),registration=nativeRecord(scope?.registration),binding=nativeRecord(loss?.runtimeBinding),owner=nativeRecord(nativeRecord(software)?.creationContext),baseline=nativeRecord(loss?.rawCounterBaseline);
  if(!loss||!scope||!registration||!binding||!owner||!baseline||
    !exactKeys(loss,["protocol","authority","scope","runtimeBinding","rawCounterBaseline","startupWitness","historicalLossUnknown","losslessNativeAcquisition"])||
    loss.protocol!=="native-imu-retained-window-evidence/v1"||loss.authority!==startupAuthority||loss.historicalLossUnknown!==true||loss.losslessNativeAcquisition!==null||
    !exactKeys(scope,["profileId","sessionEpoch","worldEpoch","registration"])||scope.profileId!==raw.profileId||scope.sessionEpoch!==raw.clockEpoch||scope.worldEpoch!==raw.worldEpoch||
    !exactKeys(registration,["epoch","accelerometerId","gyroscopeId"])||registration.epoch!==`${raw.clockEpoch}:sensor-registrations`||registration.accelerometerId!==`${raw.clockEpoch}:registered-accelerometer`||registration.gyroscopeId!==`${raw.clockEpoch}:registered-gyroscope`||
    !exactKeys(binding,runtimeBindingKeys)||runtimeBindingKeys.some(key=>binding[key]!==owner[key])||!exactKeys(baseline,lossCounterKeys)||
    lossCounterKeys.some(key=>!ns(baseline[key])||BigInt(baseline[key] as string)>=BigInt("9223372036854775807")))return null;
  let witnessFingerprint:unknown=null;
  if(loss.startupWitness===null){if(lossCounterKeys.some(key=>baseline[key]!=="0"))return null;}
  else{
    const witness=nativeRecord(loss.startupWitness),counters=nativeRecord(witness?.counters),lastSource=nativeRecord(witness?.lastSourceNs);
    if(!witness||!counters||!lastSource||!exactKeys(witness,["observedBatches","counters","lastOrdinal","lastReceiptNs","lastSourceNs"])||
      !Number.isSafeInteger(witness.observedBatches)||(witness.observedBatches as number)<1||!Number.isSafeInteger(witness.lastOrdinal)||(witness.lastOrdinal as number)<1||!ns(witness.lastReceiptNs)||
      !exactKeys(counters,lossCounterKeys)||lossCounterKeys.some(key=>counters[key]!==baseline[key])||!exactKeys(lastSource,["accelerometer","gyroscope"])||
      [lastSource.accelerometer,lastSource.gyroscope].every(value=>value===null))return null;
    for(const kind of ["accelerometer","gyroscope"])if(lastSource[kind]!==null&&(!ns(lastSource[kind])||BigInt(lastSource[kind] as string)<=BigInt(0)||BigInt(lastSource[kind] as string)>BigInt(witness.lastReceiptNs)))return null;
    if(!Array.isArray(input.contributingNativeSources))return null;
    for(const item of input.contributingNativeSources){
      const row=nativeRecord(item);if(!row||typeof row.kind!=="string"||!(row.kind in lastSource)||typeof row.observationOrdinal!=="number"||row.observationOrdinal<=(witness.lastOrdinal as number)||
        !ns(row.rawReceiptElapsedRealtimeNs)||BigInt(row.rawReceiptElapsedRealtimeNs)<BigInt(witness.lastReceiptNs)||!ns(row.rawSensorTimestampNs)||
        lastSource[row.kind]!==null&&BigInt(row.rawSensorTimestampNs)<=BigInt(lastSource[row.kind] as string))return null;
    }
    witnessFingerprint=[witness.observedBatches,...lossCounterKeys.map(key=>counters[key]),witness.lastOrdinal,witness.lastReceiptNs,lastSource.accelerometer,lastSource.gyroscope];
  }
  return JSON.stringify([loss.protocol,loss.authority,scope.profileId,scope.sessionEpoch,scope.worldEpoch,registration.epoch,registration.accelerometerId,registration.gyroscopeId,...runtimeBindingKeys.map(key=>binding[key]),...lossCounterKeys.map(key=>baseline[key]),witnessFingerprint]);
}

function sourceContext(value: unknown, raw: Record<string, unknown>): string | null {
  const input = nativeRecord(value), camera = nativeRecord(input?.rawCameraSourceClock), receipt = nativeRecord(input?.rawCameraReceiptClock), scope = nativeRecord(input?.metadataScope);
  if (input?.protocol !== "original-flow-native-source-evidence/v1" || input.nativeQualified !== false || input.sourceToHostMapping !== null ||
      input.consumptionMeaning !== "dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop" || input.captureId !== raw.captureId ||
      input.profileRestartKey !== raw.profileRestartKey || input.actualBackendConsumedNs !== raw.consumedImuNs || !scope ||
      input.rawCameraFrameId !== `${raw.clockEpoch}:image-coordinates` || !ns(input.rawCameraFrameEpoch)) return null;
  const session = raw.clockEpoch;
  if (camera?.id !== "android-camera-imageinfo" || camera.epoch !== session || camera.unit !== "ns" || camera.value !== raw.targetNs ||
      camera.semantics !== "api-image-timestamp" || camera.timestampSource !== "api-reported-realtime" ||
      receipt?.id !== "android-elapsed-realtime" || receipt.epoch !== session || receipt.unit !== "ns" || !ns(receipt.value) ||
      receipt.semantics !== "receipt-only" || BigInt(receipt.value) < BigInt(raw.targetNs as string) ||
      !(receipt.timestampSource === undefined || receipt.timestampSource === null) ||
      scope.sessionEpoch !== session || scope.cameraBindingEpoch !== `${session}:camera-binding` ||
      scope.opticalFrameId !== `${session}:logical-camera-output` || scope.opticalEpoch !== input.rawCameraFrameEpoch) return null;
  const grid = input.backendConsumedGridTimes, sources = input.contributingNativeSources;
  if (!Array.isArray(grid) || grid.length < 1 || grid.length > 64 || !grid.every(ns) ||
      !Array.isArray(sources) || sources.length < 2 || sources.length > 192) return null;
  const consumed = BigInt(raw.consumedImuNs as string), target = BigInt(raw.targetNs as string);
  let previousGrid = BigInt(0), previousOrdinal = 0;
  const gyroTimes = new Set<string>(), kinds = new Set<string>(), registrations = new Set<string>();
  for (const time of grid) {
    const stamp = BigInt(time);
    if (stamp <= previousGrid || stamp > consumed) return null;
    previousGrid = stamp;
  }
  for (const value of sources) {
    const row = nativeRecord(value);
    if (!row || (row.kind !== "accelerometer" && row.kind !== "gyroscope") || !ns(row.rawSensorTimestampNs) || !ns(row.rawReceiptElapsedRealtimeNs) ||
        BigInt(row.rawSensorTimestampNs) <= BigInt(0) || BigInt(row.rawReceiptElapsedRealtimeNs) < BigInt(row.rawSensorTimestampNs) ||
        BigInt(row.rawSensorTimestampNs) > target + BigInt(20_000_000) ||
        row.registrationId !== `${session}:registered-${row.kind}` || row.registrationEpoch !== `${session}:sensor-registrations` ||
        row.unit !== (row.kind === "accelerometer" ? "m/s2" : "rad/s") || row.coordinateFrame !== "android-sensor-device" ||
        row.registrationEvidence !== "api-reported-not-physical-attestation" ||
        typeof row.observationOrdinal !== "number" || !Number.isSafeInteger(row.observationOrdinal) || row.observationOrdinal <= previousOrdinal) return null;
    previousOrdinal = row.observationOrdinal;
    kinds.add(row.kind);
    if (row.kind === "gyroscope") gyroTimes.add(row.rawSensorTimestampNs);
    registrations.add(JSON.stringify([row.kind, row.registrationId, row.registrationEpoch, row.unit, row.coordinateFrame]));
  }
  if (kinds.size !== 2 || !grid.every(time => gyroTimes.has(time))) return null;
  return JSON.stringify([input.rawCameraFrameId, input.rawCameraFrameEpoch, camera.id, camera.epoch, receipt.id, receipt.epoch,
    scope.sessionEpoch, scope.cameraBindingEpoch, scope.opticalFrameId, scope.opticalEpoch, [...registrations].sort()]);
}

/** The owned native adapter already validates the current camera model and actual
 * reactor emission. This bounded wire check retains that declaration and raw
 * source provenance; it cannot attest hardware, matrices or acquisition age. */
export function originalFlowViewerEvidence(source: NativeSourceEvent, diagnostic: Record<string, unknown> | null, nativeSessionEpoch: string): OriginalFlowViewerEvidence | null {
  const raw = nativeRecord(diagnostic?.raw), projection = nativeRecord(diagnostic?.projectionEvidence);
  if(!raw||(raw.artifactSha256!==ORIGINAL_FLOW_BACKEND_SHA256&&raw.artifactSha256!==GENERIC_ORIGINAL_FLOW_BACKEND_SHA256))return null;
  const backend=raw.artifactSha256,generic=backend===GENERIC_ORIGINAL_FLOW_BACKEND_SHA256,input=nativeRecord(diagnostic?.sourceInput);
  const softwareContext=generic?genericContext(diagnostic?.genericSoftwareContext,raw):null;
  if(generic&&(softwareContext===null||softwareContext!==genericContext(input?.genericSoftwareContext,raw)))return null;
  if(!generic&&(diagnostic?.genericSoftwareContext!==undefined||input?.genericSoftwareContext!==undefined||input?.imuLossAdmission!==undefined))return null;
  if (source.kind !== "provider-pose" || source.pose.providerId !== (generic?"generic-original-flow-observer-conditional":"original-flow-observer-conditional") || source.pose.frameId !== "OriginalFlow-configured-world-XY-Z" ||
      source.pose.qualification !== "conditional" || source.pose.horizontalHandedness !== "right-handed-up" || source.pose.physicalFloorId != null ||
      source.pose.qualificationEvidenceId !== "explicit-unmeasured-Basalt-model-and-current-graph-lineage" ||
      source.pose.providerVersion !== `${generic?"OriginalFlow-generic-observed-reactor":"OriginalFlow-observed-reactor"}:${backend}` ||
      source.clock.id !== "original-flow-js-receipt" || !nativeId(source.clock.epoch) || source.clock.semantics !== "receipt-only" || source.clock.unit !== "ms" ||
      !finite(source.clock.value) || source.clock.value < 0 || source.clock.mappedSessionMs !== null || source.clock.mappingErrorMs !== null ||
      diagnostic?.state !== "conditional" || diagnostic.nativeQualified !== false || diagnostic.physicalAccuracy !== null ||
      diagnostic.frontendArtifactSha256 !== ORIGINAL_FLOW_FRONTEND_SHA256 || diagnostic.numericalParity !== "failed" || diagnostic.geometricVerification !== null ||
      raw?.source !== "walkthu-original-flow-viewer-source-v1" || raw.lineagePolicy !== "rolling-four-mature-sets-v1" ||
      raw.sessionEpoch !== nativeSessionEpoch || raw.clockEpoch !== nativeSessionEpoch || source.pose.frameEpoch !== raw.frameEpoch ||
      raw.qualification !== "conditional" || raw.qualificationBasis !== "explicit-unmeasured-Basalt-model-and-current-graph-lineage" ||
      raw.coordinateBasis !== "Basalt-world-XY-and-positive-Z-from-configured-gravity-model" || raw.nativeQualified !== false ||
      raw.sourceClock !== "android-api-common-timebase-explicit-prior" || raw.frameEpoch !== raw.worldEpoch ||
      raw.profileId !== "developer-camera2-back-facing-sensor-orientation-prior/v1" ||
      projection?.basis !== "conditional-configured-basalt-gravity-model" || projection.physicalUp !== "unknown") return null;
  for (const field of ["physicalUp", "reportedErrorM", "walkingHeading", "physicalFloor", "geometricInlierVerification", "visualObservability", "sameWorldRecoveryQualified"])
    if (raw[field] !== null) return null;
  for (const field of ["clockEpoch", "frameEpoch", "worldEpoch", "profileId", "captureId"]) if (!nativeId(raw[field])) return null;
  if (typeof raw.profileRestartKey !== "string" || !raw.profileRestartKey.length || raw.profileRestartKey.length > 16384 ||
      typeof raw.reactorHandle !== "number" || !Number.isSafeInteger(raw.reactorHandle) || raw.reactorHandle < 1 || raw.reactorHandle > 2147483647 ||
      typeof raw.observerInstanceEpoch !== "string" || !/^[1-9][0-9]{0,19}$/.test(raw.observerInstanceEpoch) || BigInt(raw.observerInstanceEpoch) > BigInt("18446744073709551615") ||
      !["targetNs", "consumedImuNs", "emissionSteadyNs", "receiptSteadyNs"].every(field => ns(raw[field])) ||
      ![raw.xM, raw.yM, raw.upM].every(finite) || raw.xM !== source.pose.xM || raw.yM !== source.pose.yM || raw.upM !== source.pose.upM ||
      typeof raw.continuousLandmarks !== "number" || !Number.isSafeInteger(raw.continuousLandmarks) || raw.continuousLandmarks < 8 || raw.continuousLandmarks > 4096 || raw.consecutiveSupportedEmissions !== 3 ||
      !Array.isArray(raw.quaternionWxyz) || raw.quaternionWxyz.length !== 4 || !raw.quaternionWxyz.every(finite) || Math.abs(Math.hypot(...raw.quaternionWxyz)-1) > .001) return null;
  const target = BigInt(raw.targetNs as string), consumed = BigInt(raw.consumedImuNs as string), emission = BigInt(raw.emissionSteadyNs as string);
  if (target <= BigInt(0) || consumed < target || consumed-target > BigInt(10_000_000) || BigInt(raw.receiptSteadyNs as string) < emission) return null;
  const inputContext = sourceContext(diagnostic.sourceInput, raw);
  if (inputContext === null) return null;
  const lossContext=generic&&input?imuLossContext(input.imuLossAdmission,input,raw,diagnostic?.genericSoftwareContext):null;
  if(generic&&lossContext===null)return null;
  const context=[source.pose.providerId,source.pose.frameId,source.pose.frameEpoch,source.clock.epoch,
    raw.sourceClock,raw.clockEpoch,raw.frameEpoch,raw.worldEpoch,raw.profileId,raw.profileRestartKey,
    raw.artifactSha256,raw.reactorHandle,raw.observerInstanceEpoch,inputContext];
  if(softwareContext!==null)context.push(softwareContext);
  if(lossContext!==null)context.push(lossContext);
  return {target,consumed,emission,captureId:raw.captureId as string,context:JSON.stringify(context)};
}
