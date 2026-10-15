const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRecording, appendEvent, summarize } = require('./recording');
const { applyWalkthroughControl, isCurrentRecording, sensorIntervalConfiguration } = require('./walkthrough-controls');

test('pause labels stationary interval while sensors continue and resume begins walking', () => {
  const recording = createRecording({}, 0);
  applyWalkthroughControl(recording, 10, 'pause');
  assert.equal(recording.walkingState, 'paused');
  appendEvent(recording, 20, 'acceleration', { x: 0 });
  assert.equal(applyWalkthroughControl(recording, 25, 'pause'), false);
  applyWalkthroughControl(recording, 30, 'resume');
  assert.equal(recording.walkingState, 'walking');
  assert.deepEqual(recording.events.map(e => [e.elapsedMs, e.type]), [[10, 'walking-state'], [20, 'acceleration'], [30, 'walking-state']]);
});

test('turn sides and return marker retain their order; stopped controls are rejected', () => {
  const recording = createRecording({}, 0);
  for (const [index, action] of ['turn-left', 'turn-right', 'back-at-start'].entries()) applyWalkthroughControl(recording, index, action);
  recording.stoppedAt = new Date().toISOString();
  assert.equal(applyWalkthroughControl(recording, 5, 'pause'), false);
  assert.deepEqual(recording.events.map(e => e.data.label), ['turn-left', 'turn-right', 'back-at-start']);
});

test('old-session sensor callbacks cannot be mistaken for the new recording', () => {
  const old = createRecording({}, 0);
  const current = createRecording({}, 100);
  assert.equal(isCurrentRecording(old, current), false);
  assert.equal(isCurrentRecording(current, current), true);
  current.stoppedAt = new Date().toISOString();
  assert.equal(isCurrentRecording(current, current), false);
});

test('two raw magnetic samples show their actual rate and last delivery time', () => {
  const recording = createRecording({}, 0);
  appendEvent(recording, 10, 'magnetometerUncalibrated', { x: 1 });
  appendEvent(recording, 3010, 'magnetometerUncalibrated', { x: 1 });
  const summary = summarize(recording).magnetometerUncalibrated;
  assert.equal(summary.count, 2);
  assert.equal(summary.lastElapsedMs, 3010);
  assert.equal(summary.observedHz, 1 / 3);
});

test('pedometer samples are cumulative step counts, not callback counts', () => {
  const recording = createRecording({}, 0);
  appendEvent(recording, 100, 'steps', { steps: 4 });
  appendEvent(recording, 200, 'steps', { steps: 8 });
  const summary = summarize(recording).steps;
  assert.equal(summary.count, 2);
  assert.equal(summary.stepsReported, 8);
});

test('raw magnetometer interval workaround is limited to iOS SDK 57', () => {
  assert.deepEqual(sensorIntervalConfiguration('magnetometerUncalibrated', 'ios', 57), { desiredIntervalMs: 50, argument: 0.05, rawMagnetometerSecondsWorkaround: true });
  for (const [name, platform, sdk] of [['magnetometer', 'ios', 57], ['magnetometerUncalibrated', 'android', 57], ['magnetometerUncalibrated', 'ios', 58]]) {
    assert.equal(sensorIntervalConfiguration(name, platform, sdk).argument, 50);
    assert.equal(sensorIntervalConfiguration(name, platform, sdk).rawMagnetometerSecondsWorkaround, false);
  }
});
