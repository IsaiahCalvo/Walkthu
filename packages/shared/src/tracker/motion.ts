// Turns raw motion samples into steps (when, how long, which way) and the barometer into Floors.
// Works in the device's own frame: it finds "down" from gravity, so it doesn't matter how the
// tracker is clipped on.
import type { BaroSample, ImuSample } from "./protocol";

export type Step = {
  t: number; // device us, at the foot strike
  length: number; // metres, before per-person scale
  yaw: number; // radians, device heading (turning left is positive), unknown fixed offset to the plan
  vertical: boolean; // on stairs (height changing while stepping)
};
export type Still = { from: number; to: number };
export type MotionResult = { steps: Step[]; still: Still[]; yawAt: (t: number) => number; gyroBiasDps: number[] };

const G = 9.80665;
type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
  const n = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export type MotionOptions = { weinbergK?: number; minStepGapS?: number; peakThreshold?: number };

export function detectMotion(imu: ImuSample[], opts: MotionOptions = {}): MotionResult {
  const K = opts.weinbergK ?? 0.47;
  const minGap = (opts.minStepGapS ?? 0.3) * 1e6;
  const thr = opts.peakThreshold ?? 1.0;
  const steps: Step[] = [];
  const still: Still[] = [];
  if (imu.length < 10) return { steps, still, yawAt: () => 0, gyroBiasDps: [0, 0, 0] };

  // 1) gyro bias from still stretches (quiet accel and gyro for >= 1.5 s)
  const win = 40;
  let bias: V3 = [0, 0, 0];
  const quiet: boolean[] = new Array(imu.length).fill(false);
  for (let i = 0; i + win < imu.length; i += win / 2) {
    let ma = 0, sa = 0, sg = 0;
    for (let k = i; k < i + win; k++) ma += Math.hypot(...imu[k].acc);
    ma /= win;
    for (let k = i; k < i + win; k++) {
      sa += (Math.hypot(...imu[k].acc) - ma) ** 2;
      sg += Math.hypot(...imu[k].gyr) ** 2;
    }
    if (Math.sqrt(sa / win) < 0.08 && Math.sqrt(sg / win) < 0.15) for (let k = i; k < i + win; k++) quiet[k] = true;
  }
  {
    let s: V3 = [0, 0, 0], n = 0, start = -1;
    for (let i = 0; i < imu.length; i++) {
      if (quiet[i]) {
        if (start < 0) start = i;
        s = [s[0] + imu[i].gyr[0], s[1] + imu[i].gyr[1], s[2] + imu[i].gyr[2]];
        n++;
      }
      if ((!quiet[i] || i === imu.length - 1) && start >= 0) {
        if (imu[i].t - imu[start].t > 1.5e6) still.push({ from: imu[start].t, to: imu[i].t });
        start = -1;
      }
    }
    if (n > 100) bias = [s[0] / n, s[1] / n, s[2] / n];
  }
  const biasAt = (_t: number): V3 => bias;

  // 2) gravity direction (complementary filter) and heading about it
  let up: V3 = norm(imu[0].acc);
  let yaw = 0;
  const yawT: number[] = [];
  const yawV: number[] = [];
  const vert: number[] = new Array(imu.length);
  for (let i = 0; i < imu.length; i++) {
    const s = imu[i];
    const dt = i ? (s.t - imu[i - 1].t) / 1e6 : 0;
    const b = biasAt(s.t);
    const w: V3 = [s.gyr[0] - b[0], s.gyr[1] - b[1], s.gyr[2] - b[2]];
    // rotate 'up' with the body (vector fixed in world: du/dt = -w x u)
    const wu = cross(w, up);
    up = norm([up[0] - wu[0] * dt, up[1] - wu[1] * dt, up[2] - wu[2] * dt]);
    const an = Math.hypot(...s.acc);
    const k = Math.abs(an - G) < 1.5 ? 0.01 : 0.002;
    up = norm([up[0] + (s.acc[0] / an - up[0]) * k, up[1] + (s.acc[1] / an - up[1]) * k, up[2] + (s.acc[2] / an - up[2]) * k]);
    yaw += dot(w, up) * dt;
    yawT.push(s.t);
    yawV.push(yaw);
    vert[i] = dot(s.acc, up) - G;
  }
  const yawAt = (t: number) => {
    let lo = 0, hi = yawT.length - 1;
    if (t <= yawT[0]) return yawV[0];
    if (t >= yawT[hi]) return yawV[hi];
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (yawT[m] <= t) lo = m;
      else hi = m;
    }
    const f = (t - yawT[lo]) / (yawT[hi] - yawT[lo] || 1);
    return yawV[lo] + f * (yawV[hi] - yawV[lo]);
  };

  // 3) steps: peaks of smoothed vertical acceleration
  const sm = new Float64Array(imu.length);
  const a = 0.25; // ~ 9 Hz low-pass at 200 Hz
  for (let i = 0; i < imu.length; i++) sm[i] = i ? sm[i - 1] + a * (vert[i] - sm[i - 1]) : vert[i];
  let lastStep = -Infinity;
  for (let i = 2; i < imu.length - 2; i++) {
    if (!(sm[i] > thr && sm[i] >= sm[i - 1] && sm[i] > sm[i + 1])) continue;
    if (imu[i].t - lastStep < minGap) continue;
    // window around the step for min/max (Weinberg length)
    let lo = Infinity, hi = -Infinity;
    for (let k = Math.max(0, i - 60); k < Math.min(imu.length, i + 60); k++) {
      lo = Math.min(lo, sm[k]);
      hi = Math.max(hi, sm[k]);
    }
    if (hi - lo < 2 * thr) continue;
    steps.push({ t: imu[i].t, length: K * Math.pow(hi - lo, 0.25), yaw: yawAt(imu[i].t), vertical: false });
    lastStep = imu[i].t;
  }
  return { steps, still, yawAt, gyroBiasDps: bias.map((x) => (x * 180) / Math.PI) };
}

export type FloorChange = { t: number; from: number; to: number; kind: "stairs" | "elevator"; startedAt: number };
export type FloorTrack = { changes: FloorChange[]; heightAt: (t: number) => number; floorAt: (t: number) => number };

/** Floors from air pressure. Pressure falls ~0.12 hPa per metre up. Weather drift is removed while on a Floor. */
export function detectFloors(baro: BaroSample[], steps: Step[], floorHeightM: number, startFloor = 0): FloorTrack {
  const changes: FloorChange[] = [];
  if (baro.length === 0) return { changes, heightAt: () => 0, floorAt: () => startFloor };
  const p0 = baro.slice(0, 25).reduce((s, b) => s + b.hPa, 0) / Math.min(25, baro.length);
  const raw = baro.map((b) => 44330 * (1 - Math.pow(b.hPa / p0, 1 / 5.255)));
  // 1.2 s moving average
  const H: number[] = [];
  let acc = 0;
  const W = 30;
  for (let i = 0; i < raw.length; i++) {
    acc += raw[i] - (i >= W ? raw[i - W] : 0);
    H.push(acc / Math.min(i + 1, W));
  }
  let floor = startFloor;
  let ref = 0; // height of the current Floor in the drifting pressure frame
  let pendingSince = -1;
  const floorAtIdx: number[] = [];
  const heights: number[] = [];
  for (let i = 0; i < H.length; i++) {
    const rel = H[i] - ref;
    if (Math.abs(rel) > 0.55 * floorHeightM) {
      if (pendingSince < 0) pendingSince = i;
      // settled for 2 s near a whole Floor?
      const target = Math.round(rel / floorHeightM);
      const settled = i - pendingSince > 50 && Math.abs(H[i] - H[i - 50]) < 0.25 && Math.abs(rel - target * floorHeightM) < 0.35 * floorHeightM;
      if (target !== 0 && settled) {
        // where did the climb start? walk back to when height left the old Floor
        let s = pendingSince;
        while (s > 0 && Math.abs(H[s] - ref) > 0.25) s--;
        const tStart = baro[s].t;
        const tEnd = baro[i].t;
        const nSteps = steps.filter((st) => st.t >= tStart && st.t <= tEnd).length;
        const rate = nSteps / Math.max(1, (tEnd - tStart) / 1e6);
        changes.push({ t: tEnd, from: floor, to: floor + target, kind: rate > 0.6 ? "stairs" : "elevator", startedAt: tStart });
        floor += target;
        ref += target * floorHeightM;
        pendingSince = -1;
      }
    } else {
      pendingSince = -1;
      // slow drift removal: pull ref toward the measured height while staying on this Floor
      ref += (H[i] - ref) * 0.0005;
    }
    floorAtIdx.push(floor);
    heights.push(H[i] - ref + floor * floorHeightM);
  }
  const idx = (t: number) => {
    let lo = 0, hi = baro.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (baro[m].t <= t) lo = m;
      else hi = m;
    }
    return t >= baro[hi].t ? hi : lo;
  };
  // steps taken while height is changing are stair steps (shorter across the plan)
  for (const st of steps) {
    const a = idx(st.t - 1.5e6), b = idx(st.t + 1.5e6);
    const dt = (baro[b].t - baro[a].t) / 1e6;
    if (dt > 1 && Math.abs(H[b] - H[a]) / dt > 0.08) st.vertical = true;
  }
  return { changes, heightAt: (t) => heights[idx(t)], floorAt: (t) => (t < baro[0].t ? startFloor : floorAtIdx[idx(t)]) };
}
