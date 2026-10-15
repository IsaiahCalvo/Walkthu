const MAX_UPLOAD_BYTES = 6000000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateRecording(recording) {
  if (recording?.format !== 'walkthu-motion-check/v1' || !recording.device || !Array.isArray(recording.events) || recording.events.length < 1 || recording.events.length > 30000 || !Number.isFinite(Date.parse(recording.stoppedAt)) || !Number.isFinite(Date.parse(recording.startedAt))) {
    throw new Error('Only a completed walking test can be sent.');
  }
}

function sessionKey(recording) {
  return `${recording.startedAt}/${recording.initialClock?.wallMs ?? ''}`;
}

function byteLength(text) {
  let bytes = 0;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code < 0x80) bytes++;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length && text.charCodeAt(index + 1) >= 0xdc00 && text.charCodeAt(index + 1) <= 0xdfff) { bytes += 4; index++; }
    else bytes += 3;
  }
  return bytes;
}

function createUploader({ storage, fetchImpl, uuid, endpoint, publishableKey, timeoutMs = 30000 }) {
  let operation = Promise.resolve();
  const sending = new Map();
  const serialized = action => {
    const next = operation.then(action);
    operation = next.catch(() => {});
    return next;
  };

  async function prepare(recording) {
    validateRecording(recording);
    const pending = await storage.load();
    if (pending && sessionKey(pending) !== sessionKey(recording)) throw new Error('An earlier test is waiting to be sent. Reopen the app to recover it first.');
    const snapshot = pending ?? { ...recording, uploadId: UUID.test(recording.uploadId ?? '') ? recording.uploadId : uuid() };
    validateRecording(snapshot);
    if (!UUID.test(snapshot.uploadId ?? '')) throw new Error('The saved test has an invalid receipt identifier. It has been retained.');
    if (byteLength(JSON.stringify(snapshot)) > MAX_UPLOAD_BYTES) throw new Error('This test is too large for the research inbox. It has been retained on this phone.');
    if (!pending) await storage.save(snapshot);
    return snapshot;
  }

  const persistPendingRecording = recording => serialized(() => prepare(recording));
  const loadPendingRecording = () => serialized(async () => {
    const recording = await storage.load();
    if (recording) validateRecording(recording);
    return recording;
  });

  function sendRecording(recording) {
    const key = sessionKey(recording);
    if (sending.has(key)) return sending.get(key);
    const task = serialized(async () => {
      const snapshot = await prepare(recording);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { apikey: publishableKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ id: snapshot.uploadId, recording: snapshot }),
          signal: controller.signal,
        });
        if (response.status !== 201) {
          const error = await response.json().catch(() => ({}));
          // A lost acknowledgement can cause a retry of this same immutable test.
          // Only its UUID primary-key conflict is a previous successful receipt.
          const alreadyReceived = response.status === 409 && error.code === '23505' && String(error.message).includes('phone_lab_recordings_pkey');
          if (!alreadyReceived) {
            if (error.code === '2200H') throw new Error('The research inbox is full. Your test is saved on this phone.');
            throw new Error(`The inbox did not confirm receipt (HTTP ${response.status}).`);
          }
        }
        try { await storage.clear(); }
        catch { throw new Error('The inbox received your test, but local cleanup failed. Tap Send test to finish safely.'); }
        return { id: snapshot.uploadId };
      } catch (error) {
        if (error.name === 'AbortError') throw new Error('The connection timed out. Your test is saved; tap Send test to retry.');
        throw error;
      } finally { clearTimeout(timeout); }
    });
    sending.set(key, task);
    task.then(() => sending.delete(key), () => sending.delete(key));
    return task;
  }

  return { persistPendingRecording, loadPendingRecording, sendRecording };
}

module.exports = { createUploader, byteLength, validateRecording, MAX_UPLOAD_BYTES };
