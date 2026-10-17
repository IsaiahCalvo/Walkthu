/** Authored analytic pinhole scenes only. No camera frames, benchmark input or truth is loaded. */
import { AXES, FRAME_PROTOCOL } from './contract.mjs';
export const CONFIG = Object.freeze({ epoch: 'authored-readback-epoch', ownerEpoch: 'authored-local-owner', imageFrameId: 'authored-software-pixel-grid',
  processingImplementationSha256: 'a'.repeat(64), pixelTransformId: 'authored-unrotated-top-down-gray', model: Object.freeze({
    protocol: 'walkthu-declared-ordinal-camera-model/v1', id: 'authored-pinhole-K', width: 640, height: 480,
    K: Object.freeze([400, 0, 320, 0, 410, 240, 0, 0, 1]), axes: AXES,
    intrinsicsProvenance: 'explicit-developer-intrinsics-not-measured', distortion: 'declared-zero-unmeasured', physicalCameraAxes: 'unknown' }) });
export function scene({ planar = false, rotationOnly = false, staticScene = false, smallBaseline = false } = {}) {
  const angle = staticScene ? 0 : .035, c = Math.cos(angle), s = Math.sin(angle);
  const R = [c, 0, s, 0, 1, 0, -s, 0, c], t = staticScene || rotationOnly ? [0, 0, 0] : smallBaseline ? [.005, 0, 0] : [.7, .04, .03];
  const anchor = [], current = [];
  for (let row = 0; row < 6; row++) for (let col = 0; col < 10; col++) {
    const X = [(col-4.5)*.45, (row-2.5)*.45, planar ? 6 : 4 + ((col*7+row*3)%11)*.32];
    const Y = [c*X[0]+s*X[2]+t[0], X[1]+t[1], -s*X[0]+c*X[2]+t[2]];
    anchor.push({ id: row*10+col, point: [400*X[0]/X[2]+320, 410*X[1]/X[2]+240] });
    current.push({ id: row*10+col, point: [400*Y[0]/Y[2]+320, 410*Y[1]/Y[2]+240] });
  }
  return { anchor, current, R, t, pairs: anchor.map((a, i) => ({ id: a.id, a: a.point, b: current[i].point })) };
}
export function frame(modelKey, features, request = 1, ordinal = request-1) {
  return { protocol: FRAME_PROTOCOL, epoch: CONFIG.epoch, ownerEpoch: CONFIG.ownerEpoch, imageFrameId: CONFIG.imageFrameId,
    requestId: `${CONFIG.ownerEpoch}:request:${request}`, requestSequence: request, readOrdinal: ordinal, skippedReadAttempts: 0,
    processingImplementationSha256: CONFIG.processingImplementationSha256, pixelTransformId: CONFIG.pixelTransformId,
    modelKey, width: CONFIG.model.width, height: CONFIG.model.height, axes: AXES,
    receipt: { id: 'expo-js-performance', epoch: CONFIG.epoch, unit: 'ms', semantics: 'receipt-only', beforeMs: request*125, afterMs: request*125+1 },
    captureClock: null, rawCaptureTimestampNs: null, nativeFrameId: null, sourceCameraOrdinal: null,
    features: features.map(p => ({ id: p.id, point: [...p.point] })) };
}
