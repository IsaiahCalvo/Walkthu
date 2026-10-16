import { createHash } from "node:crypto";
import { closeSync, existsSync, lstatSync, openSync, readFileSync, realpathSync, writeFileSync, writeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import assert from "node:assert/strict";
import { PhoneLabAdapter } from "../../packages/shared/src/indoor/phone-lab";
import { activityDoubleBits, exactActivitySourceTime, IndoorActivityTimeBinCandidate } from "../../packages/shared/src/indoor/activity-time-bin";
import type { ActivityTimeBinCue } from "../../packages/shared/src/indoor/activity-time-bin";

type Json = Record<string, unknown>;
type Fraction = { n: bigint; d: bigint };
const object = (value: unknown): value is Json => value !== null && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const hash = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
const EXTERNAL = "/workspace/scratch/motion-private-cadence-external";
const increment = (counts: Record<string, number>, key: string) => {
  const name = key.length <= 128 && (Object.hasOwn(counts,key) || Object.keys(counts).length < 64) ? key : "other";
  const value = (Object.hasOwn(counts,name) ? counts[name] : 0) + 1;
  Object.defineProperty(counts,name,{value,writable:true,enumerable:true,configurable:true});
};
const noAuthority = (cue: ActivityTimeBinCue) => [cue.walking_heading_rad, cue.position_m, cue.floor,
  cue.physical_stationary_proof, cue.native_hardware_qualification, cue.source_to_session_mapping].every(value => value === null);
const ordered = (a: Fraction, b: Fraction) => a.n*b.d < b.n*a.d ? -1 : a.n*b.d > b.n*a.d ? 1 : 0;
const normalized = (n: bigint, d: bigint): Fraction => {
  let a=n<0n?-n:n;let b=d;while(b!==0n)[a,b]=[b,a%b];return {n:n/a,d:d/a};
};
const difference = (a: Fraction, b: Fraction) => normalized(a.n*b.d-b.n*a.d,a.d*b.d);
const milliseconds = (value: Fraction) => {
  const n=Number(value.n);const d=Number(value.d);const result=n/d*1000;
  return Number.isFinite(n) && Number.isFinite(d) && Number.isFinite(result) && (result!==0 || value.n===0n) ? result : null;
};
const EVENT_TYPES = new Set(["acceleration","gyroscope","motion","magnetometer","magnetometerUncalibrated",
  "barometer","steps","location","sensor-error","location-permission","walking-state","mark","app-state"]);

function sourceSeconds(value: number): Fraction {
  const coordinate = exactActivitySourceTime({ kind: "binary64", unit: "s", value,
    semantics: "acquisition", qualification: "conditional-api-profile" }).coordinate;
  return { n: BigInt(coordinate.numerator), d: BigInt(coordinate.denominator) };
}

/** Receipt-domain arithmetic only; it never creates an acquisition-semantic object. */
function receiptSeconds(value: number): Fraction {
  const word = BigInt(`0x${activityDoubleBits(value)}`);
  const exponent = Number((word>>52n)&0x7ffn);
  let n = word&((1n<<52n)-1n);
  if (exponent !== 0) n += 1n<<52n;
  let d = 1000n;
  const power = exponent === 0 ? -1074 : exponent-1023-52;
  if (power >= 0) n <<= BigInt(power); else d <<= BigInt(-power);
  return normalized(n,d);
}

/** Aggregate only. Absolute source coordinates remain in the caller's external opaque record. */
function intervalSummary(intervals: Fraction[]) {
  const sorted = [...intervals].sort(ordered);
  const bands: Record<string, number> = {};
  for (const value of intervals) {
    const band = value.n <= 0n ? "nonincreasing" : ordered(value,{n:30n,d:1000n}) < 0 ? "below30ms" :
      ordered(value,{n:70n,d:1000n}) <= 0 ? "30through70ms" : ordered(value,{n:100n,d:1000n}) <= 0 ? "above70through100ms" : "above100ms";
    increment(bands,band);
  }
  return { count: sorted.length, bands,
    minimum_ms: sorted.length ? milliseconds(sorted[0]) : null,
    median_ms: sorted.length ? milliseconds(sorted[Math.floor(sorted.length/2)]) : null,
    maximum_ms: sorted.length ? milliseconds(sorted[sorted.length-1]) : null,
    coordinate_kind: "exact-source-Double-difference; aggregate-display-converted-to-ms",
    display_precision: "binary64 aggregate rendering; null if conversion unavailable; exact bands retained" };
}

export function analyze(input: unknown, emit: (row: Json) => void = () => {}) {
  if (!object(input) || input.format !== "walkthu-motion-check/v1" || !Array.isArray(input.events) ||
      input.events.length < 1 || input.events.length > 30000 || !object(input.device)) throw new TypeError("invalid-recording-contract");
  const adapter = new PhoneLabAdapter({ sessionId: "private-cadence-local-audit", epoch: "one-existing-recording",
    platform: "ios", device: input.device });
  const candidate = new IndoorActivityTimeBinCandidate(20);
  const result = { scope: "existing-source-cadence-and-conditional-API-contract-only", input_events: input.events.length,
    reported_dropped_events: Number.isSafeInteger(input.droppedEvents) && (input.droppedEvents as number) >= 0 ? input.droppedEvents : null,
    events_by_type: {} as Record<string, number>, adapter_reasons: {} as Record<string, number>,
    activity_status_reasons: {} as Record<string, number>,acceleration_signal_status_reasons: {} as Record<string, number>,
    cue_reasons: {} as Record<string, number>, all_cue_states: {} as Record<string, number>, complete_window_states: {} as Record<string, number>,
    acceleration_events: 0, accepted_source_samples: 0, reset_outputs: 0, completed_bin_outputs: 0, complete_windows: 0,
    source_native_bits_preserved: 0, source_receipt_bits_preserved: 0, source_vector_bits_preserved: 0,
    source_contract_mismatches: 0, missing_native_source_inputs: 0, missing_or_failed_acceleration: 0,
    no_new_query_callbacks:0,invalid_envelope_resets:0,
    authority_violations: 0, global_receipt_rollbacks: 0, native_hardware_qualification: null,
    walking_direction: null, position_truth: null, source_to_session_mapping: null, source_unit: "g-conditional-API-profile",
    source_profile: "ios-expo-API-hypothesis-not-native-binary-attestation", native_build_id: null };
  let previousNative: Fraction | null = null;
  let previousReceipt: Fraction | null = null;
  let lastGlobalReceipt: number | null = null;
  const nativeIntervals: Fraction[] = []; const receiptIntervals: Fraction[] = [];
  for (let index = 0; index < input.events.length; index++) {
    const event: unknown = input.events[index];
    const envelope = object(event) ? event : {};
    const type = typeof envelope.type === "string" ? envelope.type : "unknown";
    increment(result.events_by_type,EVENT_TYPES.has(type)?type:"other-or-unknown");
    if (finite(envelope.elapsedMs)) {
      if (lastGlobalReceipt !== null && envelope.elapsedMs < lastGlobalReceipt) result.global_receipt_rollbacks++;
      lastGlobalReceipt = envelope.elapsedMs;
    }
    const adapted = adapter.accept(event,index);
    increment(result.adapter_reasons,adapted.reason);
    const data = object(envelope.data) ? envelope.data : {};
    const relevant = type === "acceleration" || (type === "sensor-error" && data.sensor === "acceleration");
    const invalidEnvelope = adapted.reason === "invalid-event-envelope" || adapted.reason === "out-of-order-recording-envelope";
    if (!relevant && !invalidEnvelope) continue;
    if(invalidEnvelope)result.invalid_envelope_resets++;
    if (type === "acceleration") result.acceleration_events++;
    increment(result.activity_status_reasons,adapted.activityStatus.reason);
    for(const status of adapted.trackingEvents){
      if(status.kind==="signal-status"&&status.signal==="acceleration")increment(result.acceleration_signal_status_reasons,status.reason);
    }
    const observation = adapted.observations.find(value => value.channel === "acceleration");
    let cue: ActivityTimeBinCue | null;
    const nativeBits=finite(data.timestamp)?activityDoubleBits(data.timestamp):null;
    const receiptBits=finite(envelope.elapsedMs)?activityDoubleBits(envelope.elapsedMs):null;
    if (!adapted.activityInput || !observation || observation.clock.semantics !== "acquisition" ||
        observation.clock.unit !== "s" || !finite(observation.clock.value) || !finite(data.timestamp) || !finite(envelope.elapsedMs)) {
      result.missing_or_failed_acceleration++;
      if (type==="acceleration"&&!finite(data.timestamp)) result.missing_native_source_inputs++;
      cue = candidate.resetExternal("missing-or-unqualified-phone-lab-source");
    } else {
      const nativeMatch = nativeBits === activityDoubleBits(observation.clock.value);
      const receiptMatch = receiptBits === activityDoubleBits(observation.receiptClock.value as number);
      const vectorMatch = ["x","y","z"].every((key,axis) => finite(data[key]) &&
        activityDoubleBits(data[key] as number) === activityDoubleBits(adapted.activityInput!.acceleration_g[axis]));
      const contract = nativeMatch && receiptMatch && vectorMatch && observation.sourceUnit === "g" &&
        observation.gravityIncluded === true && observation.qualification === "conditional-api-profile" && observation.nativeBuildId === null &&
        observation.clock.mappedSessionMs === null && observation.clock.mappingErrorMs === null;
      if (!contract) {
        result.source_contract_mismatches++; cue = candidate.resetExternal("phone-lab-contract-mismatch");
      } else {
        result.source_native_bits_preserved++; result.source_receipt_bits_preserved++; result.source_vector_bits_preserved++;
        const current = sourceSeconds(observation.clock.value);
        const receiptValue = receiptSeconds(envelope.elapsedMs);
        if (previousNative) nativeIntervals.push(difference(current,previousNative));
        if (previousReceipt) receiptIntervals.push(difference(receiptValue,previousReceipt));
        previousNative = current; previousReceipt = receiptValue;
        result.accepted_source_samples++;
        cue = candidate.accept({ source_clock: observation.clock.id, frame_id: observation.frameId,
          epoch: observation.clock.epoch, adapter_epoch: "identity", clock_kind: "native-source",
          sample_index: adapted.activityInput.sample_index,
          source_time: { kind: "binary64", unit: "s", value: observation.clock.value,
            semantics: "acquisition", qualification: observation.qualification },
          source_domain_available_time: null, acceleration_g: adapted.activityInput.acceleration_g,
          acceleration_unit: "g", gravity_included: true, source_to_session_mapping: null });
      }
    }
    if (cue) {
      increment(result.all_cue_states,cue.state); increment(result.cue_reasons,cue.reason);
      if (cue.query_kind === "reset") result.reset_outputs++; else result.completed_bin_outputs++;
      if (cue.window_end) { result.complete_windows++; increment(result.complete_window_states,cue.state); }
      if (!noAuthority(cue)) result.authority_violations++;
    }else result.no_new_query_callbacks++;
    emit({ event_index:index, input_native_value:finite(data.timestamp)?data.timestamp:null,
      input_receipt_value:finite(envelope.elapsedMs)?envelope.elapsedMs:null,
      input_native_bits:nativeBits,input_receipt_bits:receiptBits,
      adapted_native_bits:observation && finite(observation.clock.value)?activityDoubleBits(observation.clock.value):null,
      adapted_receipt_bits:observation && finite(observation.receiptClock.value)?activityDoubleBits(observation.receiptClock.value):null,
      cue });
  }
  return { ...result, native_source_intervals:intervalSummary(nativeIntervals), receipt_intervals:intervalSummary(receiptIntervals),
    evidence_limits:["private trace has no independent position/walking/stationarity truth",
      "JSON-parsed Double bits are preserved; original native acquisition precision/build remains unknown",
      "source and receipt are unmapped; no acquisition latency or clock-origin equivalence claimed",
      "periodicity/low variation are not walking/carry/ZUPT/heading/position evidence"] };
}

function fixture() {
  return { format:"walkthu-motion-check/v1",device:{os:"ios",units:{acceleration:"g"}},droppedEvents:0,
    events:Array.from({length:241},(_,index) => ({type:"acceleration",elapsedMs:index*50,
      data:{timestamp:index/20,x:0,y:0,z:1}})) };
}

function authored() {
  const passed: string[] = [];
  const first = analyze(fixture());
  assert.equal(first.accepted_source_samples,241); assert.equal(first.source_native_bits_preserved,241);
  assert.equal(first.source_receipt_bits_preserved,241); assert.equal(first.source_vector_bits_preserved,241);
  assert.ok(first.complete_windows > 0); assert.equal(first.authority_violations,0); passed.push("native-and-receipt-Double-bits-and-null-authorities");
  const delayed = fixture(); delayed.events.forEach((event,index) => {event.elapsedMs=index*75;});
  const second = analyze(delayed);
  assert.deepEqual(second.native_source_intervals,first.native_source_intervals);
  assert.deepEqual(second.complete_window_states,first.complete_window_states); passed.push("receipt-clock-cannot-retime-acquisition");
  const missing = fixture(); missing.events.forEach(event => { delete (event.data as Partial<typeof event.data>).timestamp; });
  assert.equal(analyze(missing).complete_windows,0); passed.push("receipt-only-cannot-fill-native-clock");
  const wrong = fixture(); wrong.device.units.acceleration="m/s2";
  assert.equal(analyze(wrong).accepted_source_samples,0); passed.push("wrong-reported-unit-abstains");
  const platform = fixture(); platform.device.os="android";
  assert.equal(analyze(platform).accepted_source_samples,0); passed.push("platform-conflict-abstains");
  const rollback = fixture(); rollback.events[40].data.timestamp=.5;
  assert.ok(analyze(rollback).missing_or_failed_acceleration > 0); passed.push("native-rollback-abstains");
  assert.throws(() => analyze({format:"wrong",device:{},events:[]})); passed.push("bad-recording-contract-rejected");
  assert.throws(() => analyze({...fixture(),events:Array(30001).fill({})})); passed.push("event-count-bound");
  return {status:"complete",passed:true,authored_checks:passed.length,cases:passed,native_qualified_positions:0};
}

let activeOutput: string | null = null;
function main() {
const args = process.argv.slice(2);
if (args.length === 2 && args[0] === "--authored") {
  const output = resolve(args[1]); writeFileSync(output,JSON.stringify(authored(),null,2)+"\n");
  console.log(JSON.stringify({status:"complete",authored_checks:8}));
} else if (args.length === 3 && args[0] === "--private" && args[1] === "--output") {
  const output = resolve(args[2]);
  if (existsSync(output)) throw new TypeError("one-shot-output-already-exists");
  activeOutput=output;
  writeFileSync(output,JSON.stringify({status:"pending",passed:false,scope:"private-contract-only"})+"\n");
  const configPath=join(EXTERNAL,"authorized-input.json");const configInfo=lstatSync(configPath);
  if (!configInfo.isFile() || configInfo.isSymbolicLink() || configInfo.size>4096) throw new TypeError("bad-authorized-input-handoff");
  const config = readFileSync(configPath);
  const authorized: unknown = JSON.parse(config.toString("utf8"));
  if (!object(authorized) || typeof authorized.inputPath !== "string") throw new TypeError("missing-authorized-input-handoff");
  const input = resolve(authorized.inputPath);
  const info = lstatSync(input);
  if (!info.isFile() || info.isSymbolicLink() || info.size !== 1_759_280) throw new TypeError("wrong-authorized-input-shape");
  if (realpathSync(input) !== input) throw new TypeError("input-link-alias-rejected");
  const buffer = readFileSync(input); const before = hash(buffer);
  if (authorized.expectedSha256 != null && authorized.expectedSha256 !== before) throw new TypeError("authorized-input-hash-mismatch");
  if (realpathSync(EXTERNAL)!==EXTERNAL) throw new TypeError("output-link-alias-rejected");
  for (let cursor = EXTERNAL; ;cursor=dirname(cursor)) {
    if (existsSync(join(cursor,".git"))) throw new TypeError("raw-output-inside-git-rejected");
    if (dirname(cursor)===cursor) break;
  }
  const detailPath = join(EXTERNAL,"private-source-decisions.jsonl");
  const descriptor = openSync(detailPath,"wx",0o600); let bytes = 0;
  let aggregate: ReturnType<typeof analyze>;
  try {
    aggregate = analyze(JSON.parse(buffer.toString("utf8")),row => {
      const text = JSON.stringify(row)+"\n"; bytes+=Buffer.byteLength(text);
      if (bytes>32*1024*1024) throw new TypeError("private-decision-output-cap");
      writeSync(descriptor,text);
    });
  } finally {closeSync(descriptor);}
  if (hash(readFileSync(input)) !== before) throw new TypeError("input-changed-during-audit");
  if (hash(readFileSync(configPath))!==hash(config)) throw new TypeError("input-handoff-changed-during-audit");
  const passed=aggregate.authority_violations===0 && aggregate.source_contract_mismatches===0;
  writeFileSync(output,JSON.stringify({status:"complete",passed,
    input_bytes:buffer.byteLength,input_sha256:before,external_handoff_sha256:hash(config),
    external_decision_bytes:bytes,external_decision_sha256:hash(readFileSync(detailPath)),...aggregate},null,2)+"\n");
  console.log(JSON.stringify({status:"complete",passed,private_input_audited:true,position_truth:null}));
  process.exitCode=passed?0:1;
} else throw new TypeError("fixed-authored-or-private-mode-required");
}
try {main();}
catch (error) {
  // Filesystem/JSON errors may contain a private path or source text; never copy those to Git logs.
  const reason=error instanceof TypeError && /^[a-z][a-z0-9-]{0,63}$/.test(error.message)?error.message:"private-audit-failed";
  if (activeOutput) writeFileSync(activeOutput,JSON.stringify({status:"failed",passed:false,failure:reason})+"\n");
  console.error(JSON.stringify({status:"failed",failure:reason}));process.exitCode=1;
}
