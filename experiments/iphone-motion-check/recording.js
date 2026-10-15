const MAX_EVENTS = 30000;

function createRecording(device, clock) {
  const wall = Date.now();
  return {
    format: 'walkthu-motion-check/v1',
    device,
    startedAt: new Date(wall).toISOString(),
    initialClock: { wallMs: wall, monotonicMs: clock },
    events: [],
    stoppedAt: null,
    droppedEvents: 0,
  };
}

function appendEvent(recording, clock, type, data) {
  if (recording.stoppedAt) return;
  if (recording.events.length >= MAX_EVENTS) {
    recording.droppedEvents++;
    return;
  }
  recording.events.push({ elapsedMs: Math.max(0, clock - recording.initialClock.monotonicMs), type, data });
}

function summarize(recording) {
  const types = {};
  for (const event of recording.events) {
    const current = types[event.type] ?? { count: 0, previousMs: null, largestGapMs: 0 };
    if (current.previousMs !== null) current.largestGapMs = Math.max(current.largestGapMs, event.elapsedMs - current.previousMs);
    current.count++;
    current.previousMs = event.elapsedMs;
    types[event.type] = current;
  }
  return Object.fromEntries(Object.entries(types).map(([type, { previousMs, ...rest }]) => [type, rest]));
}

module.exports = { createRecording, appendEvent, summarize, MAX_EVENTS };
