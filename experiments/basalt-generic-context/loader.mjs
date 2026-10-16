// Original Walkthu code, MIT. Worker-local ownership; not a tracking policy.
const VERSION = 'basalt-owned-model-context-v1';
const encoder = new TextEncoder();
const digestPattern = /^[0-9a-f]{64}$/;
const fileNames = ['calibration.json', 'config.json'];
const requireValue = (value, reason) => { if (!value) throw new Error(reason); };
const canonical = value => value && typeof value === 'object'
  ? Array.isArray(value) ? value.map(canonical) : Object.fromEntries(Object.keys(value).sort().map(key => [key,canonical(value[key])])) : value;
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const label = value => typeof value === 'string' && value.length > 0 && encoder.encode(value).length <= 256;
function freeze(value) { if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); } return value; }
const copyBytes = value => {
  requireValue(value instanceof Uint8Array && value.byteLength > 0 && value.byteLength <= 16 * 1024 * 1024, 'artifact-byte-cap');
  return value.slice();
};
function utf8(value) {
  requireValue(typeof value === 'string', 'exact-file-string-required');
  const bytes = encoder.encode(value);
  requireValue(bytes.length > 0 && bytes.length <= 1024 * 1024, 'file-byte-cap');
  // TextEncoder replaces lone surrogates. Do not silently change handed-off text.
  requireValue(new TextDecoder('utf-8', {fatal:true,ignoreBOM:true}).decode(bytes) === value, 'noncanonical-utf8-string');
  return bytes;
}

/**
 * Call ONLY from the owned Worker's trusted bootstrap, never from its message
 * dispatcher. Registry + artifact reader + evaluator are privileged executable
 * dependencies. Message/profile fields cannot add an artifact or supply a hash.
 * The evaluator must execute the verified host bytes and create its WASI instance
 * with these exact copied module bytes and immutable file strings, without a
 * second fetch, mutable filesystem writer, or alternate instantiate path.
 * This JS trust boundary is explicit: C++ does not hash its filesystem itself.
 */
export function createOwnedGenericLoader({registry, readArtifact, instantiateVerified = instantiateVerifiedIife, crypto: webCrypto = globalThis.crypto}) {
  requireValue(registry && Object.getPrototypeOf(registry) === Object.prototype, 'trusted-registry-required');
  const admitted = new Map();
  for (const [id, value] of Object.entries(registry)) {
    requireValue(label(id) && value?.contextProtocol === VERSION && digestPattern.test(value.moduleSha256) && digestPattern.test(value.hostSha256), 'registry-entry');
    requireValue(value.qualified === true && digestPattern.test(value.qualificationReceiptSha256), 'unqualified-artifact-not-admitted');
    requireValue(value.processing && Object.keys(value.processing).length > 0 && Object.keys(value.processing).length <= 16, 'owned-processing-registry-required');
    const processing = {};
    for (const [identity, implementation] of Object.entries(value.processing)) {
      requireValue(label(identity) && digestPattern.test(implementation), 'processing-registry-entry');
      processing[identity] = implementation;
    }
    admitted.set(id, Object.freeze({moduleSha256:value.moduleSha256, hostSha256:value.hostSha256,qualificationReceiptSha256:value.qualificationReceiptSha256,processing:Object.freeze(processing)}));
  }
  requireValue(typeof readArtifact === 'function' && typeof instantiateVerified === 'function' && webCrypto?.subtle && typeof webCrypto.randomUUID === 'function', 'trusted-bootstrap-capabilities');
  const hash = async bytes => [...new Uint8Array(await webCrypto.subtle.digest('SHA-256', bytes))].map(v => v.toString(16).padStart(2,'0')).join('');
  let generation = 0, current = null;
  const pending = new Set();
  function retire(ticket, reason) {
    ticket.retired = true; ticket.reason = reason;
    if (current === ticket) current = null;
    // A late fulfilled instantiate is disposed in open()'s ownership check.
    if (ticket.session && !ticket.disposed) {
      ticket.disposed = true;
      return ticket.session.dispose();
    }
    return null;
  }
  function owned(ticket) { return current === ticket && !ticket.retired && ticket.generation === generation; }
  return Object.freeze({
    async open({artifactId, owner, scope, profile}) {
      requireValue(!current, 'owner-already-active');
      const pin = admitted.get(artifactId);
      requireValue(pin && owner && typeof owner === 'object', 'admitted-artifact-and-owner-required');
      const scopeCopy = {};
      for (const key of ['source_clock','clock_epoch','frame_epoch']) { requireValue(label(scope?.[key]), 'scope-required'); scopeCopy[key] = scope[key]; }
      requireValue(profile && label(profile.imageProcessingIdentity) && label(profile.restartKey), 'declared-profile-context-required');
      requireValue(Object.hasOwn(pin.processing, profile.imageProcessingIdentity), 'processing-not-admitted-by-bootstrap');
      requireValue(profile.files && same(Object.keys(profile.files).sort(), fileNames), 'exact-two-profile-files');
      // Snapshot EVERYTHING synchronously before the first await. Caller mutation
      // of profile, scope or registry cannot retarget a pending acquisition.
      const files = Object.freeze(Object.fromEntries(fileNames.map(name => {
        const value = profile.files[name]; utf8(value); return [name,value];
      })));
      const declaration = {imageProcessingIdentity:profile.imageProcessingIdentity, restartKey:profile.restartKey};
      Object.freeze(scopeCopy);
      requireValue(Number.isSafeInteger(generation) && generation < 999999999999999, 'loader-generation-cap');
      requireValue(pending.size < 2, 'retired-acquisition-backpressure');
      const ticket = {generation:++generation, owner, retired:false, disposed:false, session:null};
      pending.add(ticket);
      current = ticket;
      const check = () => requireValue(owned(ticket), 'retired-or-stale-loader-generation');
      try {
        const moduleInstanceToken = webCrypto.randomUUID();
        const ownerBinding = webCrypto.randomUUID();
        const module = copyBytes(await readArtifact(artifactId, 'module')); check();
        requireValue(await hash(module) === pin.moduleSha256, 'module-byte-hash'); check();
        const host = copyBytes(await readArtifact(artifactId, 'host')); check();
        requireValue(await hash(host) === pin.hostSha256, 'host-byte-hash'); check();
        const context = Object.freeze({
          schema:VERSION, trust_boundary:'owned-worker-verified-immutable-wasi-files',
          calibration_sha256:await hash(utf8(files['calibration.json'])),
          config_sha256:await hash(utf8(files['config.json'])),
          image_processing_identity:declaration.imageProcessingIdentity,
          processing_implementation_sha256:pin.processing[declaration.imageProcessingIdentity],
          profile_restart_key:declaration.restartKey,
          module_instance_token:moduleInstanceToken, owner_binding:ownerBinding,
          loader_generation:String(ticket.generation), module_sha256:pin.moduleSha256, host_sha256:pin.hostSha256,
          source_clock:scopeCopy.source_clock, clock_epoch:scopeCopy.clock_epoch, frame_epoch:scopeCopy.frame_epoch,
          physical_accuracy:null, native_qualified:false,
        });
        check();
        const mounted = Object.freeze({...files, 'generic-context.json':JSON.stringify(context)});
        ticket.session = await instantiateVerified(Object.freeze({module,host,files:mounted}));
        check();
        requireValue(ticket.session && typeof ticket.session.call === 'function' && typeof ticket.session.dispose === 'function', 'actual-session-required');
        const created = ticket.session.call({action:'create', mode:'mono', qualification:'unqualified-source', ...scopeCopy});
        check();
        const registration = created?.continuity_registration;
        requireValue(created?.status === 'created' && Number.isInteger(created.handle) && created.handle > 0, 'fulfilled-create-required');
        requireValue(same(created.generic_context, context), 'creation-context-mismatch');
        requireValue(registration?.complete === true && registration.frame_sequence_at_registration === 0 && registration.initialization_count === 1 && registration.world_establishment_count === 0, 'fresh-complete-registration-required');
        requireValue(same(registration.context, {calibration_sha256:context.calibration_sha256,config_sha256:context.config_sha256,image_processing_identity:context.image_processing_identity}), 'creation-model-mismatch');
        for (const key of ['source_clock','clock_epoch','frame_epoch']) requireValue(registration[key] === scopeCopy[key], 'creation-scope-mismatch');
        requireValue(registration.handle === created.handle, 'creation-handle-mismatch');
        for (const key of ['engine_generation','source_owned_engine_generation','world_generation','observer_local_instance_epoch','diagnostic_owner_epoch']) requireValue(/^[1-9][0-9]{0,19}$/.test(registration[key]), 'creation-generation-required');
        const registrationCopy = JSON.stringify(registration);
        let finished = false, lastSequence = 0n;
        return Object.freeze({
          admission:freeze({context, registration:JSON.parse(registrationCopy), status:'actual-created-before-first-frame', artifactId,qualificationReceiptSha256:pin.qualificationReceiptSha256}),
          call(callerOwner, input) {
            check(); requireValue(callerOwner === owner, 'wrong-owner');
            requireValue(input && ['imu','camera','pump','finish'].includes(input.action), 'owned-action-required');
            requireValue(!finished, 'engine-finished');
            for (const key of ['source_clock','clock_epoch','frame_epoch','handle','context','generic_context']) requireValue(!(key in input), 'caller-context-override');
            try {
              const response = ticket.session.call({...input,...scopeCopy,handle:created.handle});
              check();
              requireValue(!['invalid','failed-reset-required','closed'].includes(response?.status), 'backend-failed');
              if (response?.status === 'emitted') {
                const output = response.diagnostic_output;
                requireValue(same(output?.generic_context, context), 'emission-context-mismatch');
                const certificate = output?.solver_continuity;
                requireValue(certificate?.complete === true && same(certificate.registration, JSON.parse(registrationCopy)), 'emission-registration-mismatch');
                requireValue(typeof certificate.frame_sequence === 'string' && /^[1-9][0-9]{0,19}$/.test(certificate.frame_sequence) && BigInt(certificate.frame_sequence) === lastSequence + 1n, 'emission-sequence-mismatch');
                lastSequence++;
              }
              if (input.action === 'finish') { requireValue(response?.status === 'finished', 'finish-not-fulfilled'); finished = true; }
              return response;
            } catch (error) { retire(ticket, 'backend-or-binding-failed'); throw error; }
          },
          close(callerOwner) {
            requireValue(callerOwner === owner, 'wrong-owner');
            if (!owned(ticket)) return null;
            return retire(ticket, 'explicit-close');
          },
        });
      } catch (error) { retire(ticket, 'creation-or-ownership-failed'); throw error; }
      finally { pending.delete(ticket); }
    },
    cancel(owner) {
      if (!current || current.owner !== owner) return false;
      retire(current, 'owner-retired'); return true;
    },
  });
}

// Default evaluator for the pinned host IIFE shape. The registry must pin the
// separately derived three-file host, not the current two-file production host.
// No fetch/import or global factory lookup follows hash verification.
export async function instantiateVerifiedIife({module,host,files}) {
  const source = new TextDecoder('utf-8', {fatal:true}).decode(host);
  const factory = new Function(source + '\nreturn WalkthuBasaltReactor;')();
  requireValue(factory && typeof factory.create === 'function', 'verified-host-factory-required');
  return factory.create({module,files});
}
