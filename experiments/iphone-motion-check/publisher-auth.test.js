const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readPublisherToken } = require('./publisher-auth.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'walkthu-auth-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'credential');
}

test('uses a private provisioned credential without modifying the process environment', t => {
  const file = fixture(t);
  fs.writeFileSync(file, 'example-only-not-a-real-token\n', { mode: 0o600 });
  const before = process.env.EXPO_TOKEN;
  assert.equal(readPublisherToken(file), 'example-only-not-a-real-token');
  assert.equal(process.env.EXPO_TOKEN, before);
});

test('rejects a credential readable by other users', { skip: process.platform === 'win32' }, t => {
  const file = fixture(t);
  fs.writeFileSync(file, 'example-only', { mode: 0o644 });
  fs.chmodSync(file, 0o644);
  assert.throws(() => readPublisherToken(file), /private regular file/);
});

test('rejects a credential symlink', { skip: process.platform === 'win32' }, t => {
  const file = fixture(t);
  fs.writeFileSync(`${file}.target`, 'example-only', { mode: 0o600 });
  fs.symlinkSync(`${file}.target`, file);
  assert.throws(() => readPublisherToken(file), /private regular file/);
});

test('supports securely injected credentials and missing sessions', t => {
  const file = fixture(t);
  assert.equal(readPublisherToken(file), undefined);
  assert.equal(readPublisherToken(file, ' example-only '), 'example-only');
});
