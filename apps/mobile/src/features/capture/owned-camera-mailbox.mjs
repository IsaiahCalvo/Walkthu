const NS = /^(0|[1-9][0-9]{0,18})$/;
const MAX_NS = 9223372036854775807n;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const GEOMETRY = ["sessionEpoch", "frameId", "frameEpoch", "outputProfile", "outputWidth", "outputHeight", "outputRowStride", "sourceDimensions", "cropRect", "sourceRowStride", "sourcePixelStride", "pixelTransform"];

function fail(reason) { throw new Error(reason); }
function ns(value) { return typeof value === "string" && NS.test(value) && BigInt(value) <= MAX_NS; }
function label(value, limit = 16384) { return typeof value === "string" && value.length > 0 && value.length <= limit; }

// A packet must be plain, data-only JSON. Copying descriptors avoids invoking a
// getter/toJSON supplied by an untrusted envelope while acquiring ownership.
function copy(value, budget = { nodes: 0, characters: 0 }, depth = 0) {
  if (++budget.nodes > 16384 || depth > 24) fail("owned-camera-packet-bound");
  if (typeof value === "string") {
    budget.characters += value.length;
    if (budget.characters > 262144) fail("owned-camera-packet-bound");
    return value;
  }
  if (value === null || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "object") fail("owned-camera-packet-data");
  const array = Array.isArray(value);
  if (!array && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) fail("owned-camera-packet-data");
  const result = array ? [] : Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    if (array && key === "length") continue;
    if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key)) fail("owned-camera-packet-data");
    if (key.length > 256) fail("owned-camera-packet-bound");
    if (array && !/^(0|[1-9][0-9]*)$/.test(key)) fail("owned-camera-packet-data");
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !("value" in descriptor) || !descriptor.enumerable) fail("owned-camera-packet-data");
    result[key] = copy(descriptor.value, budget, depth + 1);
  }
  if (array && (result.length !== value.length || Object.keys(result).length !== value.length)) fail("owned-camera-packet-data");
  return Object.freeze(result);
}

function equal(a, b) {
  return Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((value, index) => value === b[index]) : a === b;
}

function ownFrame(frame, scope) {
  const packet = copy(frame);
  for (const key of GEOMETRY) if (!equal(packet[key], scope[key])) fail("owned-camera-scope");
  if (![0, 90, 180, 270].includes(packet.rotationDegreesToUpright)) fail("owned-camera-rotation-hint");
  const source = packet.sourceClock, receipt = packet.receiptClock;
  const prefix = `${scope.sessionEpoch}:frame-transport:callback-`;
  if (!label(packet.token, 512) || !packet.token.startsWith(prefix) || !/^[1-9][0-9]{0,18}$/.test(packet.token.slice(prefix.length)) ||
    BigInt(packet.token.slice(prefix.length)) > MAX_NS || !source || !receipt || source.id !== "android-camera-imageinfo" || receipt.id !== "android-elapsed-realtime" ||
    source.epoch !== scope.sessionEpoch || receipt.epoch !== scope.sessionEpoch || source.unit !== "ns" || receipt.unit !== "ns" ||
    source.semantics !== "api-image-timestamp" || receipt.semantics !== "receipt-only" || !ns(source.value) || !ns(receipt.value)) fail("owned-camera-clocks");
  const pixels = packet.outputWidth * packet.outputHeight, text = packet.pixelsBase64;
  const maxWidth = scope.outputProfile === "diagnostic-160x120" ? 160 : 320;
  const maxHeight = scope.outputProfile === "diagnostic-160x120" ? 120 : 240;
  if (!Number.isSafeInteger(packet.outputWidth) || !Number.isSafeInteger(packet.outputHeight) || packet.outputWidth < 1 || packet.outputHeight < 1 ||
    packet.outputWidth > maxWidth || packet.outputHeight > maxHeight || pixels > maxWidth * maxHeight || packet.outputRowStride !== packet.outputWidth ||
    typeof text !== "string" || text.length !== Math.ceil(pixels / 3) * 4) fail("owned-camera-gray-size");
  // Canonical validation allocates actual independent gray bytes before ACK. The
  // retained packet owns its immutable Base64 string, never a borrowed image view.
  const gray = new Uint8Array(pixels); let offset = 0;
  for (let i = 0; i < text.length; i += 4) {
    const last = i + 4 === text.length, pad = last ? (3 - pixels % 3) % 3 : 0;
    const a = ALPHABET.indexOf(text[i]), b = ALPHABET.indexOf(text[i + 1]);
    const c = text[i + 2] === "=" ? 0 : ALPHABET.indexOf(text[i + 2]), d = text[i + 3] === "=" ? 0 : ALPHABET.indexOf(text[i + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0 ||
      (pad === 2 ? text[i + 2] !== "=" || text[i + 3] !== "=" || (b & 15) !== 0 : text[i + 2] === "=") ||
      (pad === 1 ? text[i + 3] !== "=" || (c & 3) !== 0 : pad === 0 && text[i + 3] === "=")) fail("owned-camera-gray-base64");
    gray[offset++] = a * 4 + (b >> 4);
    if (offset < pixels) gray[offset++] = ((b & 15) << 4) + (c >> 2);
    if (offset < pixels) gray[offset++] = ((c & 3) << 6) + d;
  }
  return packet;
}

/** Publication ownership only. This module never acknowledges backend consumption. */
export function createOwnedCameraMailbox(options) {
  const { owner, profileKey, isCurrent, acknowledgeFrame, processFrame, onOwned, onCompleted, onRetire, dispose } = options;
  if (!owner || typeof owner !== "object" || !label(profileKey, 262144) ||
    [isCurrent, acknowledgeFrame, processFrame, onOwned, onCompleted, onRetire, dispose].some(value => typeof value !== "function")) fail("owned-camera-options");
  const selectedScope = Object.create(null);
  for (const key of GEOMETRY) {
    const descriptor = Object.getOwnPropertyDescriptor(options.scope, key);
    if (!descriptor || !("value" in descriptor)) fail("owned-camera-scope");
    selectedScope[key] = descriptor.value;
  }
  // Structural typing permits a full packet at this API. Retain geometry only,
  // never that first packet's image/metadata as a hidden third retained frame.
  const scope = copy(selectedScope);
  if (!label(scope.sessionEpoch, 256) || !label(scope.frameId, 256) || !ns(scope.frameEpoch) ||
    !["diagnostic-160x120", "tracking-320x240"].includes(scope.outputProfile)) fail("owned-camera-scope");
  let phase = "active", reason = "owned-camera-ready", pending = null, active = null, ackFlight = null, offering = false;
  let lastSource = null, lastReceipt = null, lastTokenOrdinal = null, sequence = 0, disposePromise = null;
  const work = new Set();
  const counts = { offered: 0, copied: 0, replaced: 0, discardedOnRetire: 0, ownershipAcksRequested: 0, ownershipAcksFulfilled: 0,
    processingStarted: 0, processingFulfilled: 0, completionCallbacks: 0, lateResultsSuppressed: 0, ackFailures: 0 };
  const track = promise => { work.add(promise); void promise.then(() => work.delete(promise), () => work.delete(promise)); return promise; };
  const current = () => {
    try { return phase === "active" && isCurrent(owner, profileKey) === true; } catch { return false; }
  };
  function retire(why) {
    if (phase !== "active") return;
    phase = "retired"; reason = why;
    if (pending) { counts.discardedOnRetire++; pending = null; }
    // This callback must synchronously withdraw/reset the downstream owner.
    // Async disposal follows it; no later result can publish after this boundary.
    try { onRetire(why); } catch { reason = "owned-camera-retirement-callback-failed"; }
    try {
      disposePromise = track(Promise.resolve(dispose()).then(() => undefined, () => { reason = "owned-camera-dispose-failed"; }));
    } catch { reason = "owned-camera-dispose-failed"; disposePromise = Promise.resolve(); }
  }
  function pump() {
    if (!current()) { retire("owned-camera-stale-owner"); return; }
    if (!active && pending?.ackState === "confirmed") {
      const selected = pending; pending = null; active = selected; counts.processingStarted++;
      const operation = Promise.resolve().then(() => {
        if (!current()) { retire("owned-camera-stale-owner"); return { suppressed: true }; }
        return Promise.resolve(processFrame(selected.frame, Object.freeze({ owner, profileKey, sequence: selected.sequence })))
          .then(result => ({ result }));
      }).then(value => {
        if (!value.suppressed) counts.processingFulfilled++;
        if (!current()) { counts.lateResultsSuppressed++; retire("owned-camera-stale-owner"); return; }
        if (value.suppressed) return;
        onCompleted(selected.frame, value.result, Object.freeze({ owner, profileKey, sequence: selected.sequence }));
        counts.completionCallbacks++;
      }).catch(() => retire("owned-camera-processing-failed")).finally(() => {
        if (active === selected) active = null;
        if (phase === "active") pump();
      });
      track(operation);
    }
    if (ackFlight || !pending || pending.ackState !== "waiting") return;
    const ticket = Object.freeze({ sequence: pending.sequence, token: pending.frame.token });
    pending.ackState = "started"; ackFlight = ticket; counts.ownershipAcksRequested++;
    // The ACK continuation captures only a small token/ticket, never replaced
    // frame bytes. There is one ACK flight and at most one not-yet-ACKed packet.
    let response;
    try { response = acknowledgeFrame(ticket.token); } catch { response = Promise.reject(new Error("ack-threw")); }
    track(Promise.resolve(response).then(okay => {
      if (phase !== "active") return;
      if (!current()) { retire("owned-camera-stale-owner"); return; }
      if (okay !== true) { counts.ackFailures++; retire("owned-camera-ownership-ack-failed"); return; }
      counts.ownershipAcksFulfilled++;
      if (pending?.sequence === ticket.sequence) pending.ackState = "confirmed";
    }, () => {
      if (phase === "active") { counts.ackFailures++; retire("owned-camera-ownership-ack-failed"); }
    }).finally(() => {
      if (ackFlight === ticket) ackFlight = null;
      if (phase === "active") pump();
    }));
  }
  function snapshot() {
    return Object.freeze({ phase, reason, ...counts, processingSequence: active?.sequence ?? null, pendingSequence: pending?.sequence ?? null,
      retainedFrames: Number(active !== null) + Number(pending !== null), ackInFlight: ackFlight !== null,
      backendConsumedWatermark: null, nativeImageRelease: "independent-of-packet-ack", metricPose: null });
  }
  return Object.freeze({
    offer(incomingOwner, incomingProfileKey, frame) {
      counts.offered++;
      if (phase !== "active") return Object.freeze({ accepted: false, reason });
      try {
        if (offering) fail("owned-camera-reentrant-offer");
        offering = true;
        if (!current() || incomingOwner !== owner || incomingProfileKey !== profileKey) fail("owned-camera-stale-owner");
        const packet = ownFrame(frame, scope), source = BigInt(packet.sourceClock.value), receipt = BigInt(packet.receiptClock.value);
        const ordinal = BigInt(packet.token.slice(`${scope.sessionEpoch}:frame-transport:callback-`.length));
        if (lastSource !== null && source <= lastSource) fail("owned-camera-source-order");
        if (lastReceipt !== null && receipt < lastReceipt) fail("owned-camera-receipt-order");
        if (lastTokenOrdinal !== null && ordinal <= lastTokenOrdinal) fail("owned-camera-token-order");
        // A native producer cannot publish another frame before we have at least
        // issued the prior packet's ACK. Do not silently hide such a violation.
        if (pending?.ackState === "waiting") fail("owned-camera-unacknowledged-publication");
        if (!Number.isSafeInteger(sequence + 1)) fail("owned-camera-sequence-exhausted");
        onOwned(packet, sequence + 1);
        if (!current()) fail("owned-camera-stale-owner");
        lastSource = source; lastReceipt = receipt; lastTokenOrdinal = ordinal;
        const entry = { frame: packet, sequence: ++sequence, ackState: "waiting" };
        if (pending) counts.replaced++;
        pending = entry; counts.copied++; pump();
        return Object.freeze({ accepted: phase === "active", sequence: entry.sequence, ownership: "independent-immutable-gray-packet", reason });
      } catch (error) {
        retire(error instanceof Error ? error.message : "owned-camera-invalid-packet");
        return Object.freeze({ accepted: false, reason });
      } finally { offering = false; }
    },
    stop(why = "owned-camera-stopped") { retire(label(why, 512) ? why : "owned-camera-stopped"); },
    async close(why = "owned-camera-closed") {
      retire(why);
      while (work.size) await Promise.allSettled([...work]);
      if (disposePromise) await disposePromise;
      return snapshot();
    },
    snapshot,
  });
}
