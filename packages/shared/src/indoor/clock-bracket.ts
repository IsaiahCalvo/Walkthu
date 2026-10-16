/** Original MIT. A clock-read round trip bounds an API clock, not physical acquisition error. */
export type IndoorClockScope = Readonly<{
  sessionId: string; sourceClockId: string; sourceEpoch: string; hostClockId: string; hostEpoch: string;
}>;
export type IndoorClockBracket = Readonly<{
  scope: IndoorClockScope;
  sourceNanoseconds: string;
  /** Taken immediately around the actual native clock-read call, in session milliseconds. */
  hostBeforeMs: number; hostAfterMs: number;
  rate: Readonly<{
    basis: "api-common-rate" | "declared-experimental-bound";
    maxErrorPpb: number;
    evidenceId: string;
  }> | null;
}>;
export type IndoorClockBracketResult = Readonly<{
  state: "candidate" | "unknown" | "failed";
  reason: string;
  /** Raw API values stay separate from this deliberately rounded conservative interval. */
  raw: Readonly<{ sourceNanoseconds: string; bracket: IndoorClockBracket }> | null;
  mapping: Readonly<{
    earliestSessionMs: number; latestSessionMs: number;
    mappedSessionMs: number; mappingErrorMs: number;
    qualification: "conditional-api-clock-mapping";
  }> | null;
  physicalAcquisitionErrorMs: null;
}>;
const MILLION = BigInt("1000000"), BILLION = BigInt("1000000000");
const LONG_MAX = BigInt("9223372036854775807");
const scopeKeys = ["sessionId", "sourceClockId", "sourceEpoch", "hostClockId", "hostEpoch"] as const;
const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 256;
const hostTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 86_400_000;
function nanos(v: unknown): v is string {
  return typeof v === "string" && /^(0|[1-9][0-9]{0,18})$/.test(v) && BigInt(v) <= LONG_MAX;
}
function validScope(v: IndoorClockScope): boolean { return !!v && scopeKeys.every(k => id(v[k])); }
function floorDiv(n: bigint, d: bigint): bigint { return n / d - (n < BigInt(0) && n % d !== BigInt(0) ? BigInt(1) : BigInt(0)); }
const ceilDiv = (n: bigint, d: bigint) => -floorDiv(-n, d);

/**
 * Caller supplies the independently owned current scope and an actual native-read bracket.
 * A receipt timestamp or first sensor callback is not such a bracket. Rate bounds are explicit
 * input assertions requiring source evidence; this function does not verify a device's clocks.
 * Camera/IMU clock-family relationships and native-to-physical timing remain separate gates.
 */
export function mapIndoorClockBracket(sourceNanoseconds: string, bracket: IndoorClockBracket | null,
  currentScope: IndoorClockScope, receivedSessionMs: number): IndoorClockBracketResult {
  const result = (state: IndoorClockBracketResult["state"], reason: string,
    raw: IndoorClockBracketResult["raw"] = null, mapping: IndoorClockBracketResult["mapping"] = null): IndoorClockBracketResult =>
    Object.freeze({ state, reason, raw, mapping, physicalAcquisitionErrorMs: null });
  if (!nanos(sourceNanoseconds) || !validScope(currentScope) || !hostTime(receivedSessionMs)) return result("failed", "invalid-source-or-current-scope");
  if (bracket === null) return result("unknown", "native-clock-read-unavailable");
  if (!validScope(bracket.scope) || !nanos(bracket.sourceNanoseconds) ||
      !hostTime(bracket.hostBeforeMs) || !hostTime(bracket.hostAfterMs) || bracket.hostBeforeMs > bracket.hostAfterMs) return result("failed", "invalid-native-clock-read");
  const rate = bracket.rate;
  if (rate !== null && (!rate || typeof rate !== "object" || Array.isArray(rate) ||
      !["api-common-rate", "declared-experimental-bound"].includes(rate.basis) || !id(rate.evidenceId) ||
      !Number.isInteger(rate.maxErrorPpb) || rate.maxErrorPpb < 0 || rate.maxErrorPpb > 1_000_000)) return result("failed", "invalid-relative-clock-rate");
  const raw = Object.freeze({ sourceNanoseconds, bracket: Object.freeze({
    scope: Object.freeze({ sessionId: bracket.scope.sessionId, sourceClockId: bracket.scope.sourceClockId,
      sourceEpoch: bracket.scope.sourceEpoch, hostClockId: bracket.scope.hostClockId, hostEpoch: bracket.scope.hostEpoch }), sourceNanoseconds: bracket.sourceNanoseconds,
    hostBeforeMs: bracket.hostBeforeMs, hostAfterMs: bracket.hostAfterMs,
    rate: rate === null ? null : Object.freeze({ basis: rate.basis, maxErrorPpb: rate.maxErrorPpb, evidenceId: rate.evidenceId }),
  }) });
  if (scopeKeys.some(k => currentScope[k] !== bracket.scope[k])) return result("unknown", "clock-scope-mismatch", raw);
  if (receivedSessionMs < bracket.hostAfterMs) return result("unknown", "clock-read-not-yet-available", raw);
  if (bracket.hostAfterMs - bracket.hostBeforeMs > 100) return result("unknown", "clock-read-round-trip-too-wide", raw);
  if (receivedSessionMs - bracket.hostAfterMs > 1000) return result("unknown", "clock-read-expired", raw);
  if (rate === null) return result("unknown", "relative-clock-rate-unbounded", raw);
  const delta = BigInt(sourceNanoseconds) - BigInt(bracket.sourceNanoseconds);
  const absolute = delta < BigInt(0) ? -delta : delta;
  if (absolute > BILLION) return result("unknown", "source-outside-clock-read-horizon", raw);
  // Integral outward rounding avoids binary64 subtraction of large native ns values.
  // ppb bounds relative source->host rate error, rather than an inferred clock precision.
  const rateErrorMs = Number(ceilDiv(absolute * BigInt(rate.maxErrorPpb), BILLION * MILLION));
  const earliestSessionMs = Math.floor(bracket.hostBeforeMs) + Number(floorDiv(delta, MILLION)) - rateErrorMs;
  const latestSessionMs = Math.ceil(bracket.hostAfterMs) + Number(ceilDiv(delta, MILLION)) + rateErrorMs;
  if (earliestSessionMs < 0) return result("unknown", "mapping-crosses-session-origin", raw);
  if (earliestSessionMs > receivedSessionMs) return result("failed", "source-time-inconsistent-with-receipt", raw);
  return result("candidate", "conditional-native-read-bracket", raw, Object.freeze({ earliestSessionMs, latestSessionMs,
    mappedSessionMs: (earliestSessionMs + latestSessionMs) / 2, mappingErrorMs: (latestSessionMs - earliestSessionMs) / 2,
    qualification: "conditional-api-clock-mapping" }));
}
