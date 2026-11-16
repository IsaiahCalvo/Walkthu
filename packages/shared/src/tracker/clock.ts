// Lines up the tracker's own clock with the app's clock, so tracker data matches Walkthru's
// audio, photos and Nodes. The app sends "time sync" requests; each reply holds the device time.

export type SyncSample = { sentMs: number; receivedMs: number; deviceUs: number };
export type ClockFit = { offsetMs: number; msPerUs: number; refUs: number; samples: number; worstRttMs: number };

/** appMs = offsetMs + (deviceUs - refUs) * msPerUs. Uses the quickest round trips (least delay noise). */
export function fitClock(samples: SyncSample[], opts: { maxPpm?: number } = {}): ClockFit {
  const maxPpm = opts.maxPpm ?? 200;
  if (samples.length === 0) throw new Error("fitClock: no time-sync samples");
  const rtt = (s: SyncSample) => s.receivedMs - s.sentMs;
  const sorted = [...samples].sort((a, b) => rtt(a) - rtt(b));
  const keep = sorted.slice(0, Math.max(2, Math.ceil(sorted.length * 0.6)));
  const refUs = keep.reduce((m, s) => Math.min(m, s.deviceUs), Infinity);
  const xs = keep.map((s) => s.deviceUs - refUs);
  const ys = keep.map((s) => (s.sentMs + s.receivedMs) / 2);
  const n = keep.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
  }
  // crystals are within +-100 ppm; with a short time span fall back to the nominal rate.
  // (A tracker in light sleep runs off an RC clock and can be further out: pass a wider maxPpm.)
  let msPerUs = sxx > 0 ? sxy / sxx : 0.001;
  if (!(Math.abs(msPerUs - 0.001) < 0.001 * maxPpm * 1e-6) || (xs.length ? Math.max(...xs) : 0) < 20e6) msPerUs = 0.001;
  const offsetMs = my - mx * msPerUs;
  return { offsetMs, msPerUs, refUs, samples: n, worstRttMs: rtt(keep[keep.length - 1]) };
}

export function toAppMs(fit: ClockFit, deviceUs: number): number {
  return fit.offsetMs + (deviceUs - fit.refUs) * fit.msPerUs;
}
export function toDeviceUs(fit: ClockFit, appMs: number): number {
  return fit.refUs + (appMs - fit.offsetMs) / fit.msPerUs;
}

/**
 * One fit per tracker restart. A restart sets the device clock back to zero, so samples from
 * different restarts must never share a fit. Entry i is for the i-th restart (0 = before any);
 * null where that stretch has no time syncs.
 */
export function fitClocksByBoot(samples: (SyncSample & { boot?: number })[], opts: { maxPpm?: number } = {}): (ClockFit | null)[] {
  const groups: SyncSample[][] = [];
  for (const s of samples) (groups[s.boot ?? 0] ??= []).push(s);
  return Array.from(groups, (g) => (g?.length ? fitClock(g, opts) : null));
}
