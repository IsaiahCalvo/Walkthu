import { describe, expect, it } from "vitest";
import { mapIndoorClockBracket, type IndoorClockBracket, type IndoorClockScope } from "./clock-bracket";

const scope: IndoorClockScope = { sessionId: "s", sourceClockId: "native-elapsed", sourceEpoch: "boot-session",
  hostClockId: "host-performance", hostEpoch: "foreground-1" };
const bracket = (patch: Partial<IndoorClockBracket> = {}): IndoorClockBracket => ({ scope, sourceNanoseconds: "9223372036000000000",
  hostBeforeMs: 100.125, hostAfterMs: 102.375,
  rate: { basis: "api-common-rate", maxErrorPpb: 0, evidenceId: "authored-common-rate-assumption" }, ...patch });
const map = (ns: string, b: IndoorClockBracket | null = bracket(), current = scope, receipt = 103) => mapIndoorClockBracket(ns, b, current, receipt);

describe("actual-native-read bracket mapping contract", () => {
  it("subtracts near-Long.MAX nanoseconds exactly and rounds both host bounds outward", () => {
    const r = map("9223372036000000001");
    expect(r.mapping).toEqual({ earliestSessionMs: 100, latestSessionMs: 104, mappedSessionMs: 102,
      mappingErrorMs: 2, qualification: "conditional-api-clock-mapping" });
    expect(r.raw?.sourceNanoseconds).toBe("9223372036000000001");
    expect(r.physicalAcquisitionErrorMs).toBeNull();
  });
  it("rounds negative differences outward rather than truncating towards zero", () => {
    expect(map("9223372035999999999").mapping).toMatchObject({ earliestSessionMs: 99, latestSessionMs: 103 });
  });
  it("widens for an explicitly declared experimental relative-rate bound", () => {
    const r = map("9223372036500000000", bracket({ rate: { basis: "declared-experimental-bound", maxErrorPpb: 200_000,
      evidenceId: "authored-bound-not-a-phone-measurement" } }), scope, 603);
    expect(r.mapping).toMatchObject({ earliestSessionMs: 599, latestSessionMs: 604 });
    expect(r.raw?.bracket.rate?.basis).toBe("declared-experimental-bound");
  });
  it("does not invent mapping from missing native reads or unbounded rates", () => {
    expect(map("1", null)).toMatchObject({ state: "unknown", reason: "native-clock-read-unavailable", mapping: null });
    expect(map("9223372036000000000", bracket({ rate: null }))).toMatchObject({ state: "unknown", reason: "relative-clock-rate-unbounded", mapping: null });
  });
  it.each(["sessionId", "sourceClockId", "sourceEpoch", "hostClockId", "hostEpoch"] as const)("cannot reuse a read after %s changes", key => {
    expect(map("9223372036000000000", bracket(), { ...scope, [key]: "new" })).toMatchObject({ state: "unknown", reason: "clock-scope-mismatch", mapping: null });
  });
  it("does not use a clock read before its response or beyond its bounded age", () => {
    expect(map("9223372036000000000", bracket(), scope, 102)).toMatchObject({ reason: "clock-read-not-yet-available", mapping: null });
    expect(map("9223372036000000000", bracket(), scope, 1103)).toMatchObject({ reason: "clock-read-expired", mapping: null });
  });
  it("retains wide/rollback read failures and refuses to clamp across session origin", () => {
    expect(map("9223372036000000000", bracket({ hostAfterMs: 201 }), scope, 202)).toMatchObject({ reason: "clock-read-round-trip-too-wide", mapping: null });
    expect(map("9223372036000000000", bracket({ hostAfterMs: 99 }))).toMatchObject({ state: "failed", reason: "invalid-native-clock-read" });
    expect(map("9223372035999000000", bracket({ hostBeforeMs: 0, hostAfterMs: 1 }))).toMatchObject({ reason: "mapping-crosses-session-origin", mapping: null });
  });
  it("bounds source extrapolation independently of host receipt age", () => {
    expect(map("9223372034999999999")).toMatchObject({ reason: "source-outside-clock-read-horizon", mapping: null });
    expect(map("9223372036100000000")).toMatchObject({ state: "failed", reason: "source-time-inconsistent-with-receipt", mapping: null });
  });
  it.each(["01", "1.5", "-1", "9223372036854775808"])("rejects invalid integer source %s", value => {
    expect(map(value)).toMatchObject({ state: "failed", mapping: null });
  });
  it("copies and freezes source evidence so later callbacks cannot change a mapping", () => {
    const input = bracket(), r = map(input.sourceNanoseconds, input);
    expect(Object.isFrozen(r.raw?.bracket.scope)).toBe(true);
    expect(Object.isFrozen(r.mapping)).toBe(true);
    Object.assign(input, { hostBeforeMs: 999 });
    expect(r.raw?.bracket.hostBeforeMs).toBe(100.125);
  });
  it("fails malformed rate assertions instead of treating them as a zero-error clock", () => {
    for (const rate of [undefined, [], { basis: "guessed", maxErrorPpb: 0, evidenceId: "x" },
      { basis: "api-common-rate", maxErrorPpb: NaN, evidenceId: "x" },
      { basis: "api-common-rate", maxErrorPpb: -1, evidenceId: "x" },
      { basis: "api-common-rate", maxErrorPpb: 0, evidenceId: "" }]) {
      const input = { ...bracket(), rate } as unknown as IndoorClockBracket;
      expect(map(input.sourceNanoseconds, input)).toMatchObject({ state: "failed", reason: "invalid-relative-clock-rate", mapping: null });
    }
  });
});
