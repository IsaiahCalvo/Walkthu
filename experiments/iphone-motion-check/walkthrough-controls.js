const { appendEvent } = require('./recording');

function applyWalkthroughControl(recording, clock, action) {
  if (!recording || recording.stoppedAt) return false;
  if (action === 'pause' || action === 'resume') {
    const state = action === 'pause' ? 'paused' : 'walking';
    if ((recording.walkingState ?? 'walking') === state) return false;
    recording.walkingState = state;
    appendEvent(recording, clock, 'walking-state', { state, label: action === 'pause' ? 'stopped-walking' : 'resumed-walking' });
    return true;
  }
  if (!['turn-left', 'turn-right', 'back-at-start'].includes(action)) return false;
  appendEvent(recording, clock, 'checkpoint', { label: action });
  return true;
}

function isCurrentRecording(recording, currentRecording) {
  return Boolean(recording && recording === currentRecording && !recording.stoppedAt);
}

function sensorIntervalConfiguration(name, platform, sdk, desiredIntervalMs = 50) {
  // expo-sensors 57.0.3 iOS raw magnetometer passes its API argument to Core Motion
  // as seconds, while the other modules convert milliseconds to seconds.
  const rawMagnetometerSecondsWorkaround = name === 'magnetometerUncalibrated' && platform === 'ios' && sdk === 57;
  return {
    desiredIntervalMs,
    argument: rawMagnetometerSecondsWorkaround ? desiredIntervalMs / 1000 : desiredIntervalMs,
    rawMagnetometerSecondsWorkaround,
  };
}

module.exports = { applyWalkthroughControl, isCurrentRecording, sensorIntervalConfiguration };
