// SPDX-License-Identifier: MIT
/** Aggregate-only comparison; raw rows and assertion values never leave memory. */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { PhoneLabAdapter } from "../../packages/shared/src/indoor/phone-lab";
import type { PhoneLabAdapterResult } from "../../packages/shared/src/indoor/phone-lab";
import { activityDoubleBits, IndoorActivityTimeBinCandidate } from "../../packages/shared/src/indoor/activity-time-bin";
import type { ActivityTimeBinCue, ActivityTimeBinInput } from "../../packages/shared/src/indoor/activity-time-bin";

type RecordValue = Record<string, unknown>;
const object = (value: unknown): value is RecordValue => value !== null && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const need = (condition: unknown, code: string): void => { if (!condition) throw new Error(code); };
const digest = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
const SESSION = "private-cadence-local-audit", EPOCH = "one-existing-recording";
type Action = { kind: "ignore" } | { kind: "reset"; reason: string } | { kind: "sample"; input: ActivityTimeBinInput };

/** Literal bridge rules from prior private-audit.ts lines 104–145. The old
 * script has an unconditional CLI entry, so importing it would execute a run.
 * Its context/bit guards and fixed adapter_epoch remain explicit here. */
function priorManualAction(raw: unknown, result: PhoneLabAdapterResult): Action {
  const envelope = object(raw) ? raw : {}, data = object(envelope.data) ? envelope.data : {};
  const relevant = envelope.type === "acceleration" || envelope.type === "sensor-error" && data.sensor === "acceleration";
  const invalid = result.reason === "invalid-event-envelope" || result.reason === "out-of-order-recording-envelope";
  if (!relevant && !invalid) return { kind: "ignore" };
  const observation = result.observations.find(value => value.channel === "acceleration");
  if (!result.activityInput || !observation || observation.clock.semantics !== "acquisition" ||
      observation.clock.unit !== "s" || !finite(observation.clock.value) || !finite(data.timestamp) || !finite(envelope.elapsedMs))
    return { kind: "reset", reason: "missing-or-unqualified-phone-lab-source" };
  const contract = activityDoubleBits(data.timestamp) === activityDoubleBits(observation.clock.value) &&
    activityDoubleBits(envelope.elapsedMs) === activityDoubleBits(observation.receiptClock.value as number) &&
    ["x", "y", "z"].every((key, axis) => finite(data[key]) &&
      activityDoubleBits(data[key] as number) === activityDoubleBits(result.activityInput!.acceleration_g[axis])) &&
    observation.sourceUnit === "g" && observation.gravityIncluded === true &&
    observation.qualification === "conditional-api-profile" && observation.nativeBuildId === null &&
    observation.clock.mappedSessionMs === null && observation.clock.mappingErrorMs === null;
  if (!contract) return { kind: "reset", reason: "phone-lab-contract-mismatch" };
  return { kind: "sample", input: {
    source_clock: observation.clock.id, frame_id: observation.frameId, epoch: observation.clock.epoch,
    adapter_epoch: "identity", clock_kind: "native-source", sample_index: result.activityInput.sample_index,
    source_time: { kind: "binary64", unit: "s", value: observation.clock.value,
      semantics: "acquisition", qualification: observation.qualification },
    source_domain_available_time: null, acceleration_g: [...result.activityInput.acceleration_g],
    acceleration_unit: "g", gravity_included: true, source_to_session_mapping: null,
  } };
}

function newApiAction(result: PhoneLabAdapterResult): Action {
  if (["invalid-event-envelope", "out-of-order-recording-envelope"].includes(result.reason))
    return { kind: "reset", reason: "missing-or-unqualified-phone-lab-source" };
  if (result.activityStatus.status === "not-applicable") return { kind: "ignore" };
  return result.activityTimeBinInput ? { kind: "sample", input: result.activityTimeBinInput } :
    { kind: "reset", reason: "missing-or-unqualified-phone-lab-source" };
}

function noAuthority(cue: ActivityTimeBinCue) {
  need([cue.walking_heading_rad, cue.position_m, cue.floor, cue.physical_stationary_proof,
    cue.native_hardware_qualification, cue.source_to_session_mapping].every(value => value === null), "activity-authority-promotion");
}

function comparisonInput(input: ActivityTimeBinInput, expectedAdapterEpoch: string) {
  need(input.adapter_epoch === expectedAdapterEpoch, "unexpected-adapter-lineage");
  const { adapter_epoch: _lineage, ...rest } = input;
  return rest;
}

function comparisonCue(cue: ActivityTimeBinCue | null, expectedAdapterEpoch: string) {
  if (cue === null) return null;
  noAuthority(cue);
  const copy = { ...cue };
  for (const key of ["query_source_provenance", "first_used_source_provenance", "last_used_source_provenance"] as const) {
    const value = cue[key];
    if (value) {
      need(value.adapter_epoch === expectedAdapterEpoch, "unexpected-cue-lineage");
      // Only this predeclared adapter lineage differs. All source clock/frame,
      // exact time/vector/feature values remain unmodified in the comparison.
      copy[key] = { ...value, adapter_epoch: "declared-lineage-comparison-only" };
    }
  }
  return copy;
}

function query(candidate: IndoorActivityTimeBinCandidate, action: Action) {
  return action.kind === "ignore" ? null : action.kind === "reset" ?
    candidate.resetExternal(action.reason) : candidate.accept(action.input);
}

export function compare(input: unknown, tamper?: (action: Action) => void) {
  need(object(input) && input.format === "walkthu-motion-check/v1" && Array.isArray(input.events) &&
    input.events.length > 0 && input.events.length <= 30000 && object(input.device), "invalid-recording-contract");
  const recording = input as { device: unknown; events: unknown[]; droppedEvents?: unknown };
  const adapter = new PhoneLabAdapter({ sessionId: SESSION, epoch: EPOCH, platform: "ios", device: recording.device });
  const oldCandidate = new IndoorActivityTimeBinCandidate(20), newCandidate = new IndoorActivityTimeBinCandidate(20);
  const result = { scope: "existing-trace-exact-source-bridge-equivalence-only", events: recording.events.length,
    ignored_callbacks: 0, accepted_acceleration_inputs: 0, relevant_failure_resets: 0, no_new_query_callbacks: 0,
    emitted_queries: 0, reset_outputs: 0, completed_bin_outputs: 0, complete_windows: 0,
    native_bits_preserved: 0, receipt_bits_preserved: 0, g_vector_bits_preserved: 0,
    exact_common_input_comparisons: 0, exact_cue_comparisons: 0, exact_post_callback_state_comparisons: 0,
    action_mismatches: 0, source_or_vector_mismatches: 0, cue_mismatches: 0, authority_violations: 0,
    complete_window_states: {} as Record<string, number>, all_cue_states: {} as Record<string, number>,
    cue_reasons: {} as Record<string, number>, adapter_reasons: {} as Record<string, number>,
    all_query_statuses_retained: true, physical_FPR: null, walking_heading: null, position: null,
    floor: null, native_hardware_qualification: null, source_to_session_mapping: null,
    reported_dropped_events: Number.isSafeInteger(recording.droppedEvents) && (recording.droppedEvents as number) >= 0 ? recording.droppedEvents : null,
    lineage_difference: { prior_manual_adapter_epoch: "identity", new_api_adapter_epoch: EPOCH,
      source_clock_identity_or_epoch_changed: false, numerical_or_status_comparison_tolerance: 0 },
  };
  const increment = (map: Record<string, number>, key: string) => {
    need(/^[a-z][a-z0-9_-]{0,127}$/.test(key) && (Object.hasOwn(map, key) || Object.keys(map).length < 64), "unbounded-aggregate-key");
    map[key] = (map[key] ?? 0) + 1;
  };
  for (let index = 0; index < recording.events.length; index++) {
    const raw = recording.events[index], adapted = adapter.accept(raw, index);
    increment(result.adapter_reasons, adapted.reason);
    const oldAction = priorManualAction(raw, adapted), nextAction = newApiAction(adapted);
    if (tamper) tamper(nextAction);
    need(oldAction.kind === nextAction.kind, "activity-action-diverged");
    if (oldAction.kind === "sample" && nextAction.kind === "sample") {
      need(isDeepStrictEqual(comparisonInput(oldAction.input, "identity"), comparisonInput(nextAction.input, EPOCH)), "activity-input-diverged");
      result.exact_common_input_comparisons++;
      const envelope = raw as { elapsedMs: number; data: { timestamp: number; x: number; y: number; z: number } };
      const observation = adapted.observations.find(value => value.channel === "acceleration")!;
      const source = nextAction.input.source_time;
      need(source.kind === "binary64" && source.unit === "s" &&
        activityDoubleBits(source.value) === activityDoubleBits(envelope.data.timestamp), "native-bits-diverged");
      need(activityDoubleBits(observation.receiptClock.value as number) === activityDoubleBits(envelope.elapsedMs), "receipt-bits-diverged");
      need([envelope.data.x, envelope.data.y, envelope.data.z].every((value, axis) =>
        activityDoubleBits(value) === activityDoubleBits(nextAction.input.acceleration_g[axis])), "g-vector-bits-diverged");
      result.accepted_acceleration_inputs++; result.native_bits_preserved++;
      result.receipt_bits_preserved++; result.g_vector_bits_preserved++;
    } else if (oldAction.kind === "reset" && nextAction.kind === "reset") {
      need(oldAction.reason === nextAction.reason, "activity-reset-reason-diverged");
      result.relevant_failure_resets++;
    } else result.ignored_callbacks++;
    const beforeOld = oldCandidate.estimate(), beforeNew = newCandidate.estimate();
    const oldCue = query(oldCandidate, oldAction), nextCue = query(newCandidate, nextAction);
    need(isDeepStrictEqual(comparisonCue(oldCue, "identity"), comparisonCue(nextCue, EPOCH)), "activity-cue-diverged");
    result.exact_cue_comparisons++;
    need(isDeepStrictEqual(comparisonCue(oldCandidate.estimate(), "identity"), comparisonCue(newCandidate.estimate(), EPOCH)), "activity-state-diverged");
    result.exact_post_callback_state_comparisons++;
    if (oldAction.kind === "ignore") {
      need(isDeepStrictEqual(beforeOld, oldCandidate.estimate()) && isDeepStrictEqual(beforeNew, newCandidate.estimate()), "auxiliary-mutated-activity");
      continue;
    }
    if (nextCue === null) { result.no_new_query_callbacks++; continue; }
    result.emitted_queries++;
    if (nextCue.query_kind === "reset") result.reset_outputs++; else result.completed_bin_outputs++;
    increment(result.all_cue_states, nextCue.state); increment(result.cue_reasons, nextCue.reason);
    if (nextCue.window_end) { result.complete_windows++; increment(result.complete_window_states, nextCue.state); }
  }
  return result;
}

function fixture(mixed = false) {
  const events: Array<{ type: string; elapsedMs: number; data: Record<string, unknown> }> = [];
  for (let index = 0; index <= 240; index++) {
    events.push({ type: "acceleration", elapsedMs: index * 50, data: { x: 0, y: 0, z: 1, timestamp: index / 20 } });
    if (mixed) events.push({ type: "gyroscope", elapsedMs: index * 50 + 10, data: { x: 0, y: 0, z: 0, timestamp: index / 20 } });
  }
  return { format: "walkthu-motion-check/v1", device: { os: "ios", units: { acceleration: "g" } }, events };
}

function authored() {
  const passed: string[] = [];
  const run = (name: string, check: () => void) => { check(); passed.push(name); };
  run("real-adapter-exact-bridge-and-null-authority", () => { const r = compare(fixture()); need(r.accepted_acceleration_inputs === 241 && r.complete_windows > 0, "authored-base-failed"); });
  run("mixed-gyro-is-ignored-not-reset", () => { const r = compare(fixture(true)); need(r.ignored_callbacks === 241 && r.complete_windows > 0, "authored-mixed-failed"); });
  run("receipt-jitter-does-not-retime-source", () => { const f = fixture(); f.events.forEach((e, i) => { e.elapsedMs = i * 75; }); need(compare(f).complete_windows === compare(fixture()).complete_windows, "authored-receipt-failed"); });
  run("missing-native-time-stays-unknown", () => { const f = fixture(); f.events.forEach(e => { delete e.data.timestamp; }); need(compare(f).complete_windows === 0, "authored-native-missing-failed"); });
  run("foreign-unit-contract-stays-unknown", () => { const f = fixture(); f.device.units.acceleration = "m/s2"; need(compare(f).accepted_acceleration_inputs === 0, "authored-unit-failed"); });
  run("platform-conflict-stays-unknown", () => { const f = fixture(); f.device.os = "android"; need(compare(f).accepted_acceleration_inputs === 0, "authored-platform-failed"); });
  run("native-rollback-resets-both-bridges", () => { const f = fixture(); f.events[40].data.timestamp = .5; need(compare(f).relevant_failure_resets > 0, "authored-rollback-failed"); });
  run("acceleration-error-withdraws-both-windows", () => { const f = fixture(); f.events[200] = { type: "sensor-error", elapsedMs: 10000, data: { sensor: "acceleration" } }; need(compare(f).relevant_failure_resets > 0, "authored-error-failed"); });
  run("invalid-envelope-withdraws-both-windows", () => { const f = fixture(); f.events[200].elapsedMs = -1; need(compare(f).relevant_failure_resets > 0, "authored-envelope-failed"); });
  const rejects = (change: (action: Action) => void, expected: string) => { let observed = false; try { compare(fixture(), change); } catch (error) { observed = error instanceof Error && error.message === expected; } need(observed, "authored-negative-not-detected"); };
  run("detector-catches-new-source-time-corruption", () => rejects(action => { if (action.kind === "sample" && action.input.source_time.kind === "binary64") action.input.source_time.value += .001; }, "activity-input-diverged"));
  run("detector-catches-new-g-vector-corruption", () => rejects(action => { if (action.kind === "sample") (action.input.acceleration_g as number[])[0] = .125; }, "activity-input-diverged"));
  run("user-labels-do-not-become-activity-or-position-fixes", () => { const f = fixture(); f.events[200] = { type: "walking-state", elapsedMs: 10000, data: { state: "walking" } }; need(compare(f).ignored_callbacks === 1, "authored-label-failed"); });
  return { status: "passed", authored_controls: passed.length, cases: passed, private_source_read: false,
    walking_heading: null, position: null, floor: null, native_hardware_qualification: null };
}

function privateRun(plan: RecordValue) {
  const configPath = String(plan.external_handoff_path);
  const info = lstatSync(configPath);
  need(info.isFile() && !info.isSymbolicLink() && info.size <= 4096, "private-handoff-shape-failed");
  const configBody = readFileSync(configPath);
  need(digest(configBody) === plan.external_handoff_sha256, "private-handoff-changed");
  const config: unknown = JSON.parse(configBody.toString("utf8"));
  need(object(config) && typeof config.inputPath === "string", "private-handoff-contract-failed");
  const source = resolve((config as { inputPath: string }).inputPath), stat = lstatSync(source);
  need(stat.isFile() && !stat.isSymbolicLink() && stat.size === 1_759_280 && realpathSync(source) === source, "private-input-shape-failed");
  const body = readFileSync(source), before = digest(body);
  need(before === plan.private_input_sha256, "private-input-hash-failed");
  const result = compare(JSON.parse(body.toString("utf8")));
  need(result.events === 6567 && result.accepted_acceleration_inputs === 1613 && result.complete_windows === 763 &&
    result.complete_window_states.locomotion_candidate === 366 && result.complete_window_states.stationary_candidate === 122 &&
    result.complete_window_states.unknown === 275 && result.reset_outputs === 1, "prior-regression-aggregate-drift");
  need(digest(readFileSync(source)) === before && digest(readFileSync(configPath)) === plan.external_handoff_sha256, "private-input-postguard-failed");
  return { status: "passed", input_bytes: body.byteLength, observed_input_sha256: before, ...result,
    complete_file_parsed: true, private_details_written: false,
    evidence_limit: "Known existing regression recording and prior source contract; not independent walking/stationarity/position truth or native hardware attestation." };
}

function main() {
  const [mode, planPath, expectedPlanSha, outputPath] = process.argv.slice(2);
  let output: string | null = null;
  try {
    need(["--authored", "--private"].includes(mode), "fixed-mode-required");
    need(lstatSync(planPath).size <= 65536, "bounded-plan-required");
    const planBody = readFileSync(planPath);
    need(digest(planBody) === expectedPlanSha, "exact-plan-required");
    const plan: unknown = JSON.parse(planBody.toString("utf8"));
    need(object(plan) && plan.enabled === true, "runtime-disabled");
    output = resolve(outputPath);
    need(output.startsWith(String((plan as RecordValue).output_path) + "/") && !existsSync(output), "fresh-controlled-output-required");
    const result = mode === "--authored" ? authored() : privateRun(plan as RecordValue);
    writeFileSync(output, JSON.stringify(result, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    console.log(JSON.stringify({ status: "passed", mode, aggregate_only: true }));
  } catch (error) {
    const code = error instanceof Error && /^[a-z][a-z0-9-]{0,63}$/.test(error.message) ? error.message : "private-equivalence-failed";
    if (output && !existsSync(output)) writeFileSync(output, JSON.stringify({ status: "failed", error: code, raw_values_withheld: true }) + "\n", { flag: "wx", mode: 0o600 });
    console.error(JSON.stringify({ status: "failed", error: code, raw_values_withheld: true }));
    process.exitCode = 1;
  }
}

main();
