const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRecording, appendEvent, summarize, MAX_EVENTS } = require('./recording');

test('records a background gap without inserting fictitious samples', () => {
  const log = createRecording({}, 100);
  appendEvent(log, 150, 'acceleration', { x: 1, timestamp: 1.25 });
  appendEvent(log, 160, 'app-state', 'background');
  appendEvent(log, 10150, 'acceleration', { x: 2, timestamp: 11.25 });
  assert.equal(summarize(log).acceleration.largestGapMs, 10000);
  assert.equal(log.events.length, 3);
  assert.equal(log.events[0].data.timestamp, 1.25);
});

test('stopping excludes late sensor callbacks and preserves earlier events', () => {
  const log = createRecording({}, 0);
  appendEvent(log, 1, 'checkpoint', 'entrance');
  log.stoppedAt = new Date().toISOString();
  appendEvent(log, 2, 'acceleration', { x: 3 });
  assert.equal(log.events.length, 1);
});

test('bounded recording reports dropped events rather than silently overwriting', () => {
  const log = createRecording({}, 0);
  for (let i = 0; i < MAX_EVENTS + 2; i++) appendEvent(log, i, 'sample', i);
  assert.equal(log.events.length, MAX_EVENTS);
  assert.equal(log.droppedEvents, 2);
  assert.equal(log.events[0].data, 0);
});
