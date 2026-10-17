// SPDX-License-Identifier: MIT
// Output pixel grids only; neither profile measures native camera calibration.
const profiles = Object.freeze({
  'observation160-v1': Object.freeze({ width: 160, height: 120,
    pixelTransformId: 'normalized-texture-uv:160x120:readPixels-bottom-up-to-top-down' }),
  'geometry320-v1': Object.freeze({ width: 320, height: 240,
    pixelTransformId: 'normalized-texture-uv:320x240:readPixels-bottom-up-to-top-down' }),
});
function resolveReadbackProfile(id = 'observation160-v1') {
  if (typeof id !== 'string' || !Object.hasOwn(profiles, id)) throw TypeError('unsupported-camera-readback-profile');
  return profiles[id];
}
module.exports = { resolveReadbackProfile };
