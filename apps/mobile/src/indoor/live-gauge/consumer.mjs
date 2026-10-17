// SPDX-License-Identifier: MIT
import { createOwnedLivePlanSession } from '../../../../../experiments/ordinal-monocular-plan-session/live-session.mjs';
import { owned, freeze } from '../../../../../experiments/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import { copyLiveOwner, LIVE_PIXEL_TRANSFORM } from '../../../../../experiments/ordinal-monocular-live-session/feature-port.mjs';

export const APP_LIVE_GAUGE_PROTOCOL = 'walkthu-app-live-camera-gauge/v1';

function captureProducer(pipeline) {
  const field = Object.getOwnPropertyDescriptor(pipeline, 'localFeatureSource');
  if (!field || !('value' in field) || field.writable || field.configurable) throw Error('producer-owned-source-required');
  const original = field.value;
  if (!Object.isFrozen(original)) throw Error('immutable-producer-scope-required');
  const scope = owned(original, ['protocol','epoch','imageFrameId','pixelTransformId','width','height',
    'captureClock','nativeFrameId','sourceQualified','availability','processingDeclaration']);
  if (scope.protocol !== 'walkthu-go-local-feature-source/v1' || scope.sourceQualified !== false ||
      scope.availability !== 'construction-scope-not-camera-readiness' || scope.width !== 160 || scope.height !== 120 ||
      scope.captureClock !== null || scope.nativeFrameId !== null || scope.pixelTransformId !== LIVE_PIXEL_TRANSFORM ||
      scope.imageFrameId !== `${scope.epoch}:gl-output-pixel-frame`) throw Error('unsupported-live-producer-scope');
  if (scope.processingDeclaration === null) return null;
  const declaration = owned(scope.processingDeclaration, ['protocol','processingImplementationSha256','authority']);
  if (!Object.isFrozen(scope.processingDeclaration) || declaration.protocol !== 'walkthu-go-declared-processing-source/v1' ||
      declaration.authority !== 'caller-declared-source-not-runtime-attestation' ||
      typeof declaration.processingImplementationSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(declaration.processingImplementationSha256)) throw Error('explicit-processing-declaration-required');
  return { original, source: freeze({ epoch:scope.epoch, imageFrameId:scope.imageFrameId,
    pixelTransformId:scope.pixelTransformId, processingImplementationSha256:declaration.processingImplementationSha256 }) };
}

/** Opt-in, same-realm consumer. It never owns the recorder/pipeline lifecycle.
 * getCurrentOwner is called only on attach/events/actions, never during construction.
 * The Panel must capture this exact instance and close it before its pipeline teardown.
 */
export function createLiveGaugeConsumer(options) {
  const o = owned(options, ['enabled','owner','getCurrentOwner','model','onChange']);
  if (typeof o.enabled !== 'boolean' || typeof o.getCurrentOwner !== 'function' || typeof o.onChange !== 'function') throw Error('explicit-live-gauge-options');
  const owner = copyLiveOwner(o.owner);
  let session = null, pipeline = null, producer = null, ticket = null;
  let closed = false, attached = false, busy = false, publishing = false, withdrawn = false;
  let state = o.enabled ? 'unavailable' : 'off', reason = o.enabled ? 'producer-not-attached' : 'explicit-opt-in-disabled';
  let sequence = 0, selectedLevel = null, registrationStatus = 'unknown', anchorCount = 0;
  const authority = freeze({ sourceQualified:false, calibrationQualified:false, hardwareQualified:false,
    captureClock:null, nativeFrameId:null, metricScale:null, positionM:null, physicalUp:null,
    physicalFloorId:null, walkingHeadingRad:null });
  function held() {
    try {
      const current = o.getCurrentOwner();
      if (current !== o.owner || JSON.stringify(copyLiveOwner(current)) !== JSON.stringify(owner)) return false;
      if (pipeline !== null) {
        const field = Object.getOwnPropertyDescriptor(pipeline, 'localFeatureSource');
        if (!field || !('value' in field) || field.value !== producer || field.writable || field.configurable) return false;
      }
      // Inspecting a caller pipeline can itself replace the separately held owner.
      const final = o.getCurrentOwner();
      return !closed && final === o.owner && JSON.stringify(copyLiveOwner(final)) === JSON.stringify(owner) &&
        o.getCurrentOwner() === o.owner;
    } catch { return false; }
  }
  function metadata() {
    return { protocol:APP_LIVE_GAUGE_PROTOCOL, owner, state, reason, eventSequence:sequence,
      chosenPhysicalLevel:selectedLevel, registrationStatus, anchorCount, ...authority };
  }
  function updatePlanMetadata(plan) {
    if (plan && Object.hasOwn(plan, 'level')) selectedLevel = plan.level;
    if (plan && Object.hasOwn(plan, 'registrationStatus')) registrationStatus = plan.registrationStatus;
    if (plan && Object.hasOwn(plan, 'anchorCount')) anchorCount = plan.anchorCount;
  }
  function publish(fields) {
    if (publishing) { retire('reentrant-app-gauge-publication'); return; }
    if (fields.kind !== 'withdrawn' && !held()) { retire('app-gauge-owner-or-producer-changed'); return; }
    publishing = true;
    try {
      const event = freeze({ ...metadata(), ...fields, eventSequence:++sequence });
      const result = o.onChange(event);
      if (!closed && !held()) retire('app-gauge-owner-or-producer-changed');
      if (result !== undefined) {
        try { Promise.prototype.then.call(result, () => {}, () => {}); } catch { /* Not a Promise. */ }
        retire('app-gauge-change-sink-must-return-undefined');
      }
    } catch { retire('app-gauge-change-sink-failed'); }
    finally { publishing = false; }
    withdraw();
  }
  function withdraw() {
    if (!closed || publishing || withdrawn) return;
    withdrawn = true;
    publish({ kind:'withdrawn', currentSource:null, cameraGauge:null, conditionalPlan:null,
      canConfirmCurrent:false, actionResult:null });
  }
  function retire(why, unavailable = false) {
    if (closed) return;
    closed = true; ticket = null; state = unavailable ? 'unavailable' : 'retired'; reason = why;
    registrationStatus = 'unknown'; anchorCount = 0;
    try { session?.close(); } catch { /* Future actions are already forbidden. */ }
    withdraw();
  }
  function action(fn) {
    if (!o.enabled || closed) return;
    if (busy || publishing) { retire('reentrant-app-gauge-action'); return; }
    busy = true;
    try {
      if (!held()) { retire('app-gauge-owner-or-producer-changed'); return; }
      fn();
      if (!closed && !held()) retire('app-gauge-owner-or-producer-changed');
    } catch { retire('app-gauge-action-failed'); }
    finally { busy = false; }
  }
  function changed(result) {
    if (closed || !held()) { retire('app-gauge-owner-or-producer-changed'); return; }
    updatePlanMetadata(result);
    publish({ kind:'action', currentSource:null, cameraGauge:null, conditionalPlan:null,
      canConfirmCurrent:false, actionResult:result });
  }
  return Object.freeze({
    attachPipeline(value) {
      action(() => {
        if (attached) { retire('app-gauge-pipeline-already-attached'); return; }
        attached = true;
        const captured = captureProducer(value);
        if (!captured) { retire('explicit-processing-source-unknown', true); return; }
        pipeline = value; producer = captured.original;
        if (!held()) { retire('app-gauge-owner-or-producer-changed'); return; }
        try { session = createOwnedLivePlanSession({ owner:o.owner, source:captured.source, model:o.model,
          onEvent:event => {
            if (closed) return;
            if (!held()) { retire('app-gauge-owner-or-producer-changed'); return; }
            ticket = null;
            if (event.kind === 'withdrawn') { retire(event.reason); return; }
            updatePlanMetadata(event.planState); state = event.kind === 'camera-gauge' ? 'tracking' : 'waiting';
            reason = event.reason;
            if (event.kind === 'camera-gauge' && event.currentSource !== null && event.confirmation !== null) ticket = event.confirmation;
            publish({ kind:event.kind, currentSource:event.currentSource, cameraGauge:event.cameraGauge,
              conditionalPlan:event.conditionalPlan, canConfirmCurrent:ticket !== null, actionResult:null });
          } }); }
        catch { retire('explicit-camera-model-invalid-or-unknown', true); return; }
        state = 'waiting'; reason = 'waiting-for-first-owned-feature-read';
        publish({ kind:'status', currentSource:null, cameraGauge:null, conditionalPlan:null,
          canConfirmCurrent:false, actionResult:null });
      });
    },
    onLocalFeatures(read) {
      ticket = null; // Invalidate the old UI opportunity BEFORE parsing any new read.
      action(() => {
        if (!session) { retire('feature-read-before-source-handoff', true); return; }
        session.deliver(read, o.owner);
      });
    },
    setPhysicalLevel(value) {
      ticket = null;
      action(() => {
        if (!session) { retire('physical-level-before-source-handoff', true); return; }
        changed(session.setPhysicalLevel(value, o.owner));
      });
    },
    confirmHere(value) {
      const current = ticket; ticket = null;
      action(() => {
        if (!session || current === null) {
          changed(freeze({ actionStatus:'unknown', actionReason:'no-current-camera-confirmation' })); return;
        }
        const fix = owned(value, ['fixEventId','page']);
        if (!held()) { retire('app-gauge-owner-or-producer-changed'); return; }
        changed(session.confirmHere({ confirmation:current, fixEventId:fix.fixEventId, page:fix.page }, o.owner));
      });
    },
    resetRegistration() {
      ticket = null;
      action(() => { if (session) changed(session.resetRegistration(o.owner)); });
    },
    close() { retire('app-gauge-explicit-close'); },
    snapshot() {
      return freeze({ ...metadata(), closed, attached, currentSource:null, cameraGauge:null,
        conditionalPlan:null, canConfirmCurrent:false, actionResult:null });
    },
  });
}
