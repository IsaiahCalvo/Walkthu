// Turns raw motion samples into steps (when, how long, which way) and the barometer into Floors.
// Works in the device's own frame: it finds "down" from gravity, so it doesn't matter how the
// tracker is clipped on.
import type { BaroSample, ImuSample, MagSample } from "./protocol";

export type Step = {
  t: number; // device us, at the foot strike
  length: number; // metres, before per-person scale
  yaw: number; // radians, device heading (turning left is positive), unknown fixed offset to the plan
  vertical: boolean; // on stairs (height changing while stepping)
};
export type Still = { from: number; to: number };
export type MotionResult = { steps: Step[]; still: Still[]; yawAt: (t: number) => number; gyroBiasDps: number[]; hardIronUt: number[] };

const G = 9.80665;
type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
  const n = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export type MotionOptions = { weinbergK?: number; minStepGapS?: number; peakThreshold?: number };

export function detectMotion(imu: ImuSample[], opts: MotionOptions = {}, mag: MagSample[] = []): MotionResult {
  const K = opts.weinbergK ?? 0.47;
  const minGap = (opts.minStepGapS ?? 0.3) * 1e6;
  const thr = opts.peakThreshold ?? 1.0;
  const steps: Step[] = [];
  const still: Still[] = [];
  if (imu.length < 10) return { steps, still, yawAt: () => 0, gyroBiasDps: [0, 0, 0], hardIronUt: [0, 0, 0] };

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
  // A worn tracker is never truly still: a person standing and talking turns a little, and that
  // slow turn reads as a false zero point. But while they stand in one spot, gravity and the
  // magnetic field at that spot do not change (however bent the field is indoors). So over each
  // pause, the turn the gyro added up is compared with the turn those two fixed directions show.
  // The difference is the gyro's zero point, measured fresh at every pause.
  const fixes: { t: number; b: V3 }[] = [];
  let hardIronUt: number[] = [0, 0, 0];
  if (mag.length > 20) {
    // The battery and board add a fixed pull to the magnetic reading ("hard iron"). It turns with the
    // device, so it must come off first: fit the centre of the ball the readings lie on.
    const hard = hardIron(mag);
    hardIronUt = hard;
    mag = mag.map((m) => ({ t: m.t, b: [m.b[0] - hard[0], m.b[1] - hard[1], m.b[2] - hard[2]] }));
    let mi = 0;
    const meanMag = (t0: number, t1: number): V3 | null => {
      while (mi > 0 && mag[mi].t > t0) mi--;
      while (mi < mag.length - 1 && mag[mi].t < t0) mi++;
      const m: V3 = [0, 0, 0];
      let c = 0;
      for (let k = mi; k < mag.length && mag[k].t <= t1; k++, c++) for (let a = 0; a < 3; a++) m[a] += mag[k].b[a];
      return c >= 3 ? [m[0] / c, m[1] / c, m[2] / c] : null;
    };
    const triad = (acc: V3, m: V3): V3[] => {
      const e1 = norm(acc), e2 = norm(cross(acc, m));
      return [e1, e2, cross(e1, e2)];
    };
    let ii = 0;
    for (const st of still) {
      if (st.to - st.from < 5e6) continue;
      const w = 0.75e6;
      while (ii > 0 && imu[ii].t > st.from) ii--;
      while (ii < imu.length - 1 && imu[ii].t < st.from) ii++;
      const i0 = ii;
      let i1 = i0;
      while (i1 < imu.length - 1 && imu[i1].t < st.to) i1++;
      const accMean = (from: number, to: number): V3 => {
        const m: V3 = [0, 0, 0];
        let c = 0;
        for (let k = i0; k <= i1; k++) if (imu[k].t >= from && imu[k].t <= to) {
          for (let a = 0; a < 3; a++) m[a] += imu[k].acc[a];
          c++;
        }
        return [m[0] / (c || 1), m[1] / (c || 1), m[2] / (c || 1)];
      };
      const mA = meanMag(st.from, st.from + w), mB = meanMag(st.to - w, st.to);
      if (!mA || !mB) continue;
      const A = triad(accMean(st.from, st.from + w), mA), B = triad(accMean(st.to - w, st.to), mB);
      // gyro: carry three world-fixed directions from the middle of the first window to the middle of the last
      const tA = st.from + w / 2, tB = st.to - w / 2;
      const G3: V3[] = A.map((v) => [...v] as V3);
      for (let k = i0 + 1; k <= i1; k++) {
        if (imu[k].t <= tA || imu[k].t > tB) continue;
        const dt = (imu[k].t - imu[k - 1].t) / 1e6;
        for (let j = 0; j < 3; j++) {
          const c = cross(imu[k].gyr, G3[j]);
          G3[j] = norm([G3[j][0] - c[0] * dt, G3[j][1] - c[1] * dt, G3[j][2] - c[2] * dt]);
        }
      }
      // small turn that takes the true directions (B) onto the gyro's (G3): -bias * time
      const e: V3 = [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        const c = cross(B[j], G3[j]);
        for (let a = 0; a < 3; a++) e[a] += c[a] / 2;
      }
      const T = (tB - tA) / 1e6;
      const b: V3 = [-e[0] / T, -e[1] / T, -e[2] / T];
      if (Math.hypot(...b) < 0.05) fixes.push({ t: (tA + tB) / 2, b }); // above about 3 deg/s it is not a zero point: skip
    }
  }
  if (fixes.length) {
    const m: V3 = [0, 0, 0];
    for (const f of fixes) for (let a = 0; a < 3; a++) m[a] += f.b[a] / fixes.length;
    bias = m;
  }
  let fi = 0;
  const biasAt = (t: number): V3 => {
    if (fixes.length < 2) return bias;
    if (t <= fixes[0].t) return fixes[0].b;
    if (t >= fixes[fixes.length - 1].t) return fixes[fixes.length - 1].b;
    while (fi < fixes.length - 2 && fixes[fi + 1].t < t) fi++;
    while (fi > 0 && fixes[fi].t > t) fi--;
    const a = fixes[fi], b = fixes[fi + 1];
    const f = (t - a.t) / (b.t - a.t || 1);
    return [a.b[0] + f * (b.b[0] - a.b[0]), a.b[1] + f * (b.b[1] - a.b[1]), a.b[2] + f * (b.b[2] - a.b[2])];
  };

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
  return { steps, still, yawAt, gyroBiasDps: bias.map((x) => (x * 180) / Math.PI), hardIronUt };
}

/** Centre of the sphere the magnetic readings lie on (least squares, gently pulled toward zero where the walk gives no evidence). */
export function hardIron(mag: MagSample[]): V3 {
  // |m|^2 = 2 m.h + c  ->  solve for [h, c]
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  const y = [0, 0, 0, 0];
  const stride = Math.max(1, Math.floor(mag.length / 4000));
  let n = 0;
  for (let i = 0; i < mag.length; i += stride) {
    const b = mag[i].b;
    const r = [2 * b[0], 2 * b[1], 2 * b[2], 1];
    const q = b[0] * b[0] + b[1] * b[1] + b[2] * b[2];
    for (let a = 0; a < 4; a++) {
      y[a] += r[a] * q;
      for (let c = 0; c < 4; c++) A[a][c] += r[a] * r[c];
    }
    n++;
  }
  for (let a = 0; a < 3; a++) A[a][a] += n * 4; // ridge: about 1 uT of prior
  // Gaussian elimination
  for (let i = 0; i < 4; i++) {
    let p = i;
    for (let k = i + 1; k < 4; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]];
    [y[i], y[p]] = [y[p], y[i]];
    if (Math.abs(A[i][i]) < 1e-9) return [0, 0, 0];
    for (let k = i + 1; k < 4; k++) {
      const f = A[k][i] / A[i][i];
      for (let c = i; c < 4; c++) A[k][c] -= f * A[i][c];
      y[k] -= f * y[i];
    }
  }
  const x = [0, 0, 0, 0];
  for (let i = 3; i >= 0; i--) {
    let v = y[i];
    for (let c = i + 1; c < 4; c++) v -= A[i][c] * x[c];
    x[i] = v / A[i][i];
  }
  return [x[0], x[1], x[2]];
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
