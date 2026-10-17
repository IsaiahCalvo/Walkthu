// SPDX-License-Identifier: MIT
import { createLiveGaugeConsumer } from '../../../apps/mobile/src/indoor/live-gauge/consumer.mjs';
export { PROVISIONAL_CAMERA_MODEL, GEOMETRY_READBACK_PROFILE, PROVISIONAL_GEOMETRY_CAMERA_MODEL, cameraGaugePresentation } from './gauge-worker/model.mjs';
import { PROVISIONAL_CAMERA_MODEL } from './gauge-worker/model.mjs';

/** Each producer owns a fresh local consumer. No observations or poses enter the
 * recording inbox, and this controller cannot dispose the producer camera.
 */
export function createCameraGaugeController({ sessionKey, onChange, model = PROVISIONAL_CAMERA_MODEL }) {
  let active = false, disposed = false, current = null, sequence = 0;
  function retire() {
    const previous = current;
    if (!previous) return;
    // Keep the exact owner held during its synchronous withdrawal callback.
    previous.consumer.close();
    if (current === previous) current = null;
  }
  const controller = {
    setActive(value) {
      active = value === true && !disposed;
      if (!active) retire();
    },
    attachPipeline(pipeline) {
      retire();
      if (!active || disposed) return () => {};
      const epoch = `phone-lab:${sessionKey}:${++sequence}`;
      const owner = Object.freeze({ ownerId: 'local-phone-lab', walkthroughId: 'unregistered-phone-lab',
        navigationNonce: epoch, requestId: epoch, webSessionId: sessionKey, ownerEpoch: epoch });
      const scope = Object.getOwnPropertyDescriptor(pipeline, 'localFeatureSource');
      const entry = { owner, consumer: null, sourceEpoch: scope && 'value' in scope ? scope.value?.epoch : null };
      current = entry;
      entry.consumer = createLiveGaugeConsumer({ enabled: true, owner,
        getCurrentOwner: () => current?.owner ?? null, model,
        onChange: event => { if (current === entry) onChange(event); } });
      entry.consumer.attachPipeline(pipeline);
      return () => {
        // A delayed old camera cleanup must never close its replacement.
        entry.consumer.close();
        if (current === entry) current = null;
      };
    },
    onLocalFeatures(read) {
      if (!active || disposed || !current) return;
      // A delayed old producer callback cannot retire or feed a newer map.
      let epoch;
      try { epoch = Object.getOwnPropertyDescriptor(read, 'epoch'); } catch { return; }
      if (!epoch || !('value' in epoch) || epoch.value !== current.sourceEpoch) return;
      current.consumer.onLocalFeatures(read);
    },
    dispose() { active = false; disposed = true; retire(); },
  };
  return Object.freeze(controller);
}
