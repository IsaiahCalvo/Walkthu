// SPDX-License-Identifier: MIT
import { isDeepStrictEqual } from 'node:util';
import { IndoorTrackingEngine } from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/engine/engine';
import type { IndoorPagePoint } from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/engine/types';
import { createBasaltProviderState, type BasaltConditionalCandidate as StrictCandidate, type BasaltProviderOwner, type BasaltExperimentalDeclaration } from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/strict-provider';
import type {BasaltConditionalCandidate as AcceptedCandidate} from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/provider';
import type {BasaltConditionalCandidate as V2Candidate} from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/v2/provider';
type BasaltConditionalCandidate=StrictCandidate|AcceptedCandidate|V2Candidate;

export const AUTHORITY = 'provided-TUMVI-room1-calibration-no-phone-authority/high-detail-v1';
export const SCHEDULES = [[0, 50], [33, 100], [33, 150], [33, 200]] as const;
export const TAPS: readonly IndoorPagePoint[] = [
  { documentId: 'synthetic-availability-sheet', assetId: 'synthetic-revision-1', pageIndex: 0, width: 1000, height: 1000, xPct: .45, yPct: .5 },
  { documentId: 'synthetic-availability-sheet', assetId: 'synthetic-revision-1', pageIndex: 0, width: 1000, height: 1000, xPct: .5, yPct: .5 },
];
export type PublicContext = {
  authority: typeof AUTHORITY; sourceStep: 1 | 2; owner: BasaltProviderOwner; declaration: BasaltExperimentalDeclaration;
};
export type Sample = Readonly<{
  index: number; targetNs: string; availableNs: string; state: 'waiting' | 'conditional' | 'lost'; reason: string;
  candidate: BasaltConditionalCandidate | null;
  source: Readonly<{ sourceClock: string; clockEpoch: string; frameEpoch: string; consumedNs: string | null;
    emissionSteadyNs: string | null; receiptSteadyNs: string | null; sourceToReplayMapping: null }>;
}>;
export const exactNs = (v: unknown): bigint => {
  if (typeof v !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(v) || BigInt(v) > BigInt("9223372036854775807")) throw Error('canonical-int64-ns-required');
  return BigInt(v);
};
const rowObject = (v: unknown): Record<string, any> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('saved-JSON-object-required');
  return v as Record<string, any>;
};
/** Replay the exact existing rolling provider, rather than treating a finite output as a candidate. */
export function createSavedPublicDecoder(context: PublicContext) {
  if (context.authority !== AUTHORITY) throw Error('explicit-public-authority-required');
  const gate = createBasaltProviderState(context.owner, context.declaration);
  let next = 0, previous = -BigInt("1");
  return (value: unknown): Sample => {
    const row = rowObject(value), input = rowObject(row.input), provider = rowObject(row.provider);
    const target = exactNs(input.source_ns), available = exactNs(input.available_source_ns);
    if (input.input_ordinal !== next || input.source_camera_index !== next*context.sourceStep || target <= previous || available <= target || input.width !== 480 || input.height !== 480) throw Error('public-current-index-clock-geometry');
    let result;
    if (row.output === null) {
      if (provider.state !== 'lost' || provider.reason !== 'source-failure-reset-required') throw Error('null-output-is-not-a-pose');
      result = gate.lose('source-failure-reset-required');
    } else {
      const output = rowObject(row.output);
      if (output.target_ns !== input.source_ns || exactNs(output.consumed_imu_ns) > available) throw Error('actual-input-consumption-mismatch');
      result = gate.accept({ diagnosticOutput: output, expectedCaptureId: 'room1-cam0-' + (next*context.sourceStep), expectedTargetNs: input.source_ns });
    }
    if (!isDeepStrictEqual(result, provider)) throw Error('saved-provider-does-not-match-current-pinned-policy');
    const output = row.output;
    const sample: Sample = Object.freeze({ index: next++, targetNs: input.source_ns, availableNs: input.available_source_ns,
      state: result.state, reason: result.reason, candidate: result.candidate,
      source: Object.freeze({ sourceClock: context.owner.sourceClock, clockEpoch: context.owner.clockEpoch,
        frameEpoch: context.owner.frameEpoch, consumedNs: output?.consumed_imu_ns ?? null,
        emissionSteadyNs: output?.emission_steady_ns ?? null, receiptSteadyNs: output?.receipt_steady_ns ?? null,
        sourceToReplayMapping: null }) });
    previous = target;
    return sample;
  };
}
export const scopeKey = (c: BasaltConditionalCandidate) => JSON.stringify([
  c.sourceClock, c.clockEpoch, c.frameEpoch, c.worldEpoch, c.profileId, c.profileRestartKey,
  c.artifactSha256, c.reactorHandle, c.observerInstanceEpoch, c.coordinateBasis, c.lineagePolicy,
]);
/** The clock is an authored replay receipt schedule, never an acquisition-to-host mapping. */
export function engineSession(onEvent?: import('./observer').CarryHooks['onEvent']) {
  const engine = new IndoorTrackingEngine('public-synthetic-registration-availability', {
    allowConditionalProviders: true, allowReceiptTimedProviderPoses: true,
  });
  let serial = 0;
  const send = (at: number, body: object) => {
    const event = { eventId: 'availability-event-' + ++serial, receivedSessionMs: at,
      clock: { id: 'public-usability-authored-receipt', epoch: 'replay-1', value: at, unit: 'ms',
        semantics: 'receipt-only', mappedSessionMs: null, mappingErrorMs: null }, ...body };
    const decision = engine.accept(event);
    if (!decision.accepted) throw Error('engine-rejected:' + decision.reason);
    onEvent?.(event as import('/workspace/scratch/indoor-runtime/packages/shared/src/indoor/types').IndoorTrackingEvent, at);
    return engine.snapshot(at);
  };
  const pose = (at: number, c: BasaltConditionalCandidate, tracking: 'tracking' | 'lost' = 'tracking') => send(at, {
    kind: 'provider-pose', pose: { providerId: 'provided-public-rolling-basalt',
      frameId: 'public-conditional-configured-gravity-XY-Z', frameEpoch: c.frameEpoch,
      horizontalHandedness: 'right-handed-up', xM: c.xM, yM: c.yM, upM: c.upM,
      reportedErrorM: null, tracking, qualification: 'conditional', qualificationEvidenceId: c.qualificationBasis,
      nativeBuildId: null, providerVersion: scopeKey(c), correlationGroups: ['public-Basalt-camera-IMU-shared-estimator'], physicalFloorId: null },
  });
  const fix = (at: number, page: IndoorPagePoint, physicalFloorId = 'synthetic-physical-level') => send(at, { kind: 'confirm-location', page, physicalFloorId });
  return { engine, send, pose, fix };
}
export type SafeRecord = {
  index: number; providerState: Sample['state']; state: string; reason: string; progress: string;
  estimated: boolean; registered: boolean; secondFixAlreadyAttempted: boolean; uncertainty: string;
};
/** Fixed taps happen after that query, even if there is no eligible source. They are never delayed. */
export function evaluateSchedule(samples: readonly Sample[], schedule: readonly number[], hooks: import('./observer').CarryHooks = {}) {
  if (schedule.length !== 2 || !schedule.every(Number.isSafeInteger) || schedule[0] < 0 || schedule[0] >= schedule[1]) throw Error('two-fixed-ordered-tap-indices');
  if (!samples.length || samples.length > 2048) throw Error('nonempty-bounded-fixed-denominator-required');
  const s = engineSession(hooks.onEvent), records: SafeRecord[] = [], fixes: object[] = [];
  const origin = exactNs(samples[0].targetNs); let last: BasaltConditionalCandidate | null = null, retired = false, previous = -BigInt("1");
  for (const sample of samples) {
    const stamp = exactNs(sample.targetNs);
    if (sample.index !== records.length || stamp <= previous) throw Error('chronological-sample-required');
    const delta = stamp - origin;
    if (delta > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('replay-delta-not-exact-safe-ns');
    const at = Number(delta) / 1e6;
    if (sample.candidate) {
      if (sample.state !== 'conditional') throw Error('candidate-state-mismatch');
      if (retired) throw Error('same-world-source-revival-not-allowed');
      last = sample.candidate; s.pose(at, last);
    } else if (last) { s.pose(at, last, 'lost'); retired = true; }
    for (let n = 0; n < schedule.length; n++) if (sample.index === schedule[n]) {
      const before = s.engine.snapshot(at), after = s.fix(at, TAPS[n]);
      fixes.push({ index: sample.index, tapNumber: n + 1, eligibleCurrentSource: before.availableProviderIds.length > 0,
        progressBefore: before.registrationProgress, progressAfter: after.registrationProgress, registeredAfter: after.pageEstimate !== null });
    }
    const snapshot = s.engine.snapshot(at);
    if (snapshot.pageEstimate && !sample.candidate) throw Error('no-estimate-on-ineligible-current-query');
    hooks.onQuery?.(sample.index, snapshot, at);
    records.push({ index: sample.index, providerState: sample.state, state: snapshot.state, reason: snapshot.reason,
      progress: snapshot.registrationProgress, estimated: snapshot.state === 'estimated', registered: snapshot.pageEstimate !== null,
      secondFixAlreadyAttempted: sample.index >= schedule[1], uncertainty: snapshot.uncertainty });
    previous = stamp;
  }
  return { records, fixes, scheduledTapsOutsideDenominator: schedule.filter(i => i >= samples.length) };
}
/** Existential opportunity only: never feeds an automatically selected tap back to the engine. */
export function causalSeparation(samples: readonly Sample[]) {
  if (samples.length > 2048) throw Error('bounded-feasibility-denominator');
  const intervals: Array<{ first: number; last: number; queries: number; sourceDurationNs: string;
    separationAvailable: boolean; firstSeparationIndex: number | null; maximumProviderChordM: number }> = [];
  let points: BasaltConditionalCandidate[] = [], scope: string | null = null;
  for (const sample of samples) {
    const c = sample.candidate, key = c ? scopeKey(c) : null;
    if (!c) { points = []; scope = null; continue; }
    if (!points.length || key !== scope) {
      points = []; scope = key;
      intervals.push({ first: sample.index, last: sample.index, queries: 0, sourceDurationNs: '0', separationAvailable: false, firstSeparationIndex: null, maximumProviderChordM: 0 });
    }
    const current = intervals.at(-1)!;
    for (const p of points) {
      const chord = Math.hypot(c.xM - p.xM, c.yM - p.yM);
      if (!Number.isFinite(chord)) throw Error('nonfinite-separation');
      current.maximumProviderChordM = Math.max(current.maximumProviderChordM, chord);
      if (chord >= .5 && !current.separationAvailable) { current.separationAvailable = true; current.firstSeparationIndex = sample.index; }
    }
    points.push(c); current.queries++; current.last = sample.index;
    current.sourceDurationNs = (exactNs(c.targetNs) - exactNs(points[0].targetNs)).toString();
  }
  return { intervals, feasibleIntervals: intervals.filter(x => x.separationAvailable).length,
    interpretation: 'causal existential provider-distance opportunity with fixed50px synthetic tap chord; not an executed fix plan, accuracy, or freshness guarantee' };
}
export function summarize(samples: readonly Sample[], schedule: readonly number[]) {
  const run = evaluateSchedule(samples, schedule), count = (values: readonly string[]) => Object.fromEntries([...new Set(values)].map(k => [k, values.filter(v => v === k).length]));
  const estimated = run.records.filter(r => r.estimated).map(r => r.index), registered = run.records.filter(r => r.registered).map(r => r.index);
  let longest = 0, streak = 0, longestSpan = BigInt("0"), streakStart = 0;
  for (const r of run.records) {
    if (r.estimated) { if (!streak) streakStart = r.index; streak++;
      const span = exactNs(samples[r.index].targetNs) - exactNs(samples[streakStart].targetNs);
      if (span > longestSpan) longestSpan = span;
    } else streak = 0;
    longest = Math.max(longest, streak);
  }
  return { schedule: [...schedule], queries: samples.length, fixedSyntheticTaps: run.fixes,
    scheduledTapsOutsideDenominator: run.scheduledTapsOutsideDenominator,
    stateCounts: count(run.records.map(r => r.state)), reasonCounts: count(run.records.map(r => r.reason)), progressCounts: count(run.records.map(r => r.progress)),
    estimatedQueries: estimated.length, registeredQueries: registered.length, longestConsecutiveEstimatedQueries: longest, longestConsecutiveEstimatedSourceSpanNs: longestSpan.toString(),
    firstEstimated: estimated[0] ?? null, lastEstimated: estimated.at(-1) ?? null,
    preSecondFixEstimated: estimated.filter(i => i < schedule[1]).length,
    postSecondFixQueries: run.records.filter(r => r.index > schedule[1]).length,
    postSecondFixEstimated: estimated.filter(i => i > schedule[1]).length,
    uncertaintyAlwaysUnknown: run.records.every(r => r.uncertainty === 'unknown'),
    conditionalUpOnly: true, accuracy: null, nativeQualified: false, acquisitionFreshness: null, walkingHeading: null };
}
