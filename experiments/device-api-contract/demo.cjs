#!/usr/bin/env node
'use strict';
const { assessCapabilities, createClock, createNormalizer, sharedEvidenceGroups } = require('./contract.cjs');

// Deliberately simulated anchors; no claim that browser and native clocks were
// physically synchronized. A native adapter must establish its own clock pair.
const capabilities = assessCapabilities({
  platform: 'ios', runtime: 'expo-go',
  probes: { acceleration: true, gyroscope: true, 'magnetic-field': true, pressure: false, 'ble-advertisements': true },
  permissions: { acceleration: 'granted', gyroscope: 'granted', 'magnetic-field': 'granted', pressure: 'granted', location: 'denied' },
});
const source = createNormalizer({ sessionId: 'simulated-walk', deviceId: 'simulated-phone', capabilities, clock: createClock({ clockId: 'simulated-core-motion-boot', unit: 's', sourceAnchor: 1000, sessionAnchorMs: 0, uncertaintyMs: 1 }) });
const observations = [
  { profile: 'expo-ios-acceleration', streamId: 'acceleration', timestamp: 1000.01, value: { x: 0, y: 0, z: -1 } },
  { profile: 'expo-ios-magnetic', streamId: 'mag-calibrated', timestamp: 1000.02, value: { x: 10, y: 5, z: -30 } },
  { profile: 'expo-ios-magnetic-raw', streamId: 'mag-raw', timestamp: 1000.025, value: { x: 11, y: 7, z: -29 } },
  { profile: 'expo-ios-acceleration', streamId: 'acceleration', timestamp: 1000.005, value: { x: 0, y: 0, z: -1 } },
  { profile: 'expo-ios-pressure', streamId: 'pressure', timestamp: 1000.03, value: { pressure: 1012 } },
];
const results = observations.map(observation => source.ingest({ ...observation, clockId: 'simulated-core-motion-boot', arrivalSessionMs: 40 }));
console.log(JSON.stringify({
  verification: 'simulated-only',
  capabilities,
  results,
  correlatedMagneticGroups: sharedEvidenceGroups(results[1].sample, results[2].sample),
}, null, 2));
