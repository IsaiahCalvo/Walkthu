// SPDX-License-Identifier: MIT
export const PROVISIONAL_CAMERA_MODEL = Object.freeze({
  protocol:'walkthu-declared-ordinal-camera-model/v1',id:'phone-lab-provisional-120px-not-calibrated',
  width:160,height:120,K:Object.freeze([120,0,80,0,120,60,0,0,1]),
  axes:'software-image-x-right-y-down-z-forward',intrinsicsProvenance:'explicit-developer-intrinsics-not-measured',
  distortion:'declared-zero-unmeasured',physicalCameraAxes:'unknown',
});
export const GEOMETRY_READBACK_PROFILE='geometry320-v1';
export const PROVISIONAL_GEOMETRY_CAMERA_MODEL=Object.freeze({...PROVISIONAL_CAMERA_MODEL,
  id:'phone-lab-provisional-240px-320grid-not-calibrated',width:320,height:240,K:Object.freeze([240,0,160,0,240,120,0,0,1])});
export function cameraGaugePresentation(event) {
  const matrix=event.cameraGauge?.worldFromCurrentCamera;
  const position=Array.isArray(matrix)&&matrix.length===16&&matrix.every(Number.isFinite)?Object.freeze([matrix[3],matrix[7],matrix[11]]):null;
  return Object.freeze({state:event.state,reason:event.reason,position,ordinal:event.currentSource?.readOrdinal??null});
}
