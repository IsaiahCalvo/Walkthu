const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createUploader, byteLength } = require('./upload-core');

const id = '810ce46f-5e10-4d79-a78a-2e204b99409a';
const recording = () => ({ format: 'walkthu-motion-check/v1', device: { model: 'synthetic' }, startedAt: '2026-10-15T00:00:00Z', stoppedAt: '2026-10-15T00:01:00Z', events: [{ elapsedMs: 0, type: 'checkpoint', data: { label: 'test-start' } }] });
function fixture(fetchImpl) {
  let saved = null;
  const storage = { load: async () => saved, save: async value => { saved = structuredClone(value); }, clear: async () => { saved = null; } };
  return { uploader: createUploader({ storage, fetchImpl, uuid: () => id, endpoint: 'https://example.invalid', publishableKey: 'public-test-key' }), pending: () => saved };
}

test('network failure keeps a durable test and reuses its receipt ID when retried', async () => {
  let attempts = 0;
  const { uploader, pending } = fixture(async (_, options) => {
    assert.equal(JSON.parse(options.body).id, id);
    if (++attempts === 1) throw new Error('offline');
    return { status: 201 };
  });
  await assert.rejects(uploader.sendRecording(recording()), /offline/);
  assert.equal(pending().uploadId, id);
  assert.deepEqual(await uploader.sendRecording(recording()), { id });
  assert.equal(pending(), null);
});

test('double tap creates one request and one receipt', async () => {
  let calls = 0;
  const { uploader } = fixture(async () => { calls++; return { status: 201 }; });
  const a = uploader.sendRecording(recording());
  const b = uploader.sendRecording(recording());
  assert.equal(a, b);
  await a;
  assert.equal(calls, 1);
});

test('a primary-key retry confirms delivery but unrelated conflicts do not', async () => {
  const good = fixture(async () => ({ status: 409, json: async () => ({ code: '23505', message: 'duplicate key value violates unique constraint "phone_lab_recordings_pkey"' }) }));
  assert.deepEqual(await good.uploader.sendRecording(recording()), { id });
  const bad = fixture(async () => ({ status: 409, json: async () => ({ code: '23505', message: 'another_constraint' }) }));
  await assert.rejects(bad.uploader.sendRecording(recording()), /did not confirm/);
  assert.ok(bad.pending());
});

test('new tests cannot overwrite a different pending test', async () => {
  const { uploader } = fixture(async () => ({ status: 201 }));
  await uploader.persistPendingRecording(recording());
  const other = { ...recording(), startedAt: '2026-10-16T00:00:00Z' };
  await assert.rejects(uploader.persistPendingRecording(other), /earlier test/);
  assert.equal((await uploader.loadPendingRecording()).uploadId, id);
});

test('unfinished and oversized recordings cannot be uploaded', async () => {
  const { uploader } = fixture(async () => { throw new Error('must not send'); });
  await assert.rejects(uploader.sendRecording({ ...recording(), stoppedAt: null }), /completed/);
  const large = recording(); large.device.extra = 'x'.repeat(6000001);
  await assert.rejects(uploader.sendRecording(large), /too large/);
});

test('UTF-8 accounting handles sensor units and surrogate pairs', () => {
  assert.equal(byteLength('xµ😀'), Buffer.byteLength('xµ😀'));
});
