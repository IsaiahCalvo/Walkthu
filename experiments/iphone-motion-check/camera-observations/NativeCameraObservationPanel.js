import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Camera, CameraView } from 'expo-camera';
import { GLView } from 'expo-gl';
import { VisualFeatureTracker } from '@walkthu/visual-features/tracker.js';
import { FeatureObservationAdapter } from '@walkthu/visual-features/feature-observations.js';
import { CameraModeGate, createCameraObservationPipeline } from './pipeline';
import { createCameraSessionCallbacks } from './session-callbacks';
import { cameraModeStatus } from './status';
import { createLocalSourceLease } from './local-source-lease';

function CameraSession({ sessionKey, nowSessionMs, onSummary, onFailure, onLocalFeatures, onLocalSource, localProcessingDeclaration, readbackProfile }) {
  const camera = useRef(null), surface = useRef(null), pipeline = useRef(null), lifetime = useRef(null);
  const localLease = useRef(null);
  const [ready, setReady] = useState(false), [context, setContext] = useState(null);
  const callbacks = useRef({ nowSessionMs, onSummary, onFailure });
  callbacks.current = { nowSessionMs, onSummary, onFailure };
  if (!lifetime.current) lifetime.current = createCameraSessionCallbacks({
    onReady: () => setReady(true), onContext: value => setContext(value),
    onSummary: value => callbacks.current.onSummary(value),
    onFailure: reason => callbacks.current.onFailure(reason),
  });
  const guarded = lifetime.current.callbacks;
  useEffect(() => {
    lifetime.current.setActive(true);
    return () => { lifetime.current.setActive(false); localLease.current?.close(); localLease.current = null; pipeline.current?.dispose(); pipeline.current = null; };
  }, []);
  useEffect(() => {
    if (!ready || !context || !camera.current || !surface.current) return;
    const view = surface.current, source = camera.current;
    let lease;
    const current = createCameraObservationPipeline({ gl: context, sessionKey, Tracker: VisualFeatureTracker, localProcessingDeclaration, readbackProfile,
      createCameraTextureAsync: () => view.createCameraTextureAsync(source),
      destroyCameraTextureAsync: texture => view.destroyObjectAsync(texture),
      nowPerformance: () => performance.now(), nowSessionMs: () => callbacks.current.nowSessionMs(),
      onSummary: guarded.onSummary, onFailure: guarded.onFailure,
      onLocalSourceRetired: () => lease?.close(),
      ...(typeof onLocalFeatures === 'function' ? { ObservationAdapter: FeatureObservationAdapter,
        onLocalFeatures: value => { if (pipeline.current === current) lease?.deliver(value); } } : {}) });
    pipeline.current = current;
    lease = createLocalSourceLease({ pipeline: current, onSource: onLocalSource, onFeatures: onLocalFeatures });
    localLease.current = lease;
    void current.start();
    return () => { lease.close(); current.dispose(); if (localLease.current === lease) localLease.current = null; if (pipeline.current === current) pipeline.current = null; };
  }, [ready, context, sessionKey, onLocalFeatures, onLocalSource, localProcessingDeclaration, readbackProfile]);
  return <View style={styles.preview}>
    <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" mode="picture" mute
      onCameraReady={guarded.onReady} onMountError={() => guarded.onFailure('camera-preview-unavailable')} />
    <GLView ref={surface} style={styles.gl} msaaSamples={0} onContextCreate={guarded.onContext} />
  </View>;
}

/** Camera stays off unless explicitly enabled during an existing foreground test. */
export function NativeCameraObservationPanel({ running, sessionKey, nowSessionMs, onSummary, onStatus, onLocalFeatures, onLocalSource, localProcessingDeclaration, readbackProfile, requestOnMount = false }) {
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [mode, setMode] = useState({ enabled: false, pending: false, reason: 'off' });
  const [summary, setSummary] = useState(null);
  const gate = useRef(null), mounted = useRef(false);
  const statusCallback = useRef(onStatus); statusCallback.current = onStatus;
  useEffect(() => {
    mounted.current = true;
    gate.current = new CameraModeGate({ requestPermission: () => Camera.requestCameraPermissionsAsync(),
      onChange: next => { if (mounted.current) { setMode(next); statusCallback.current(...cameraModeStatus(next)); } } });
    gate.current.setActive(running && AppState.currentState === 'active');
    if (requestOnMount) void gate.current.enable();
    const listener = AppState.addEventListener('change', state => {
      const active = state === 'active';
      if (!active) gate.current.setActive(false, 'app-background');
      setForeground(active);
    });
    return () => { mounted.current = false; listener.remove(); gate.current.dispose(); };
  }, []);
  useEffect(() => { gate.current.setActive(running && foreground, !running ? 'test-stopped' : 'app-background'); }, [running, foreground]);
  const enabled = running && foreground && mode.enabled;
  return <View style={styles.card}>
    <View style={styles.row}><Text style={styles.title}>Camera · optional</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={mode.enabled ? 'Turn optional camera off' : 'Turn optional camera on'}
        disabled={!running || !foreground || mode.pending} onPress={() => mode.enabled ? gate.current.disable() : gate.current.enable()}
        style={styles.toggle}><Text style={styles.action}>{mode.pending ? 'Checking…' : enabled ? 'Turn off' : 'Turn on'}</Text></TouchableOpacity></View>
    {enabled && <CameraSession sessionKey={sessionKey} nowSessionMs={nowSessionMs} onLocalFeatures={onLocalFeatures}
      onLocalSource={onLocalSource} localProcessingDeclaration={localProcessingDeclaration} readbackProfile={readbackProfile}
      onFailure={reason => gate.current.disable(reason)} onSummary={next => { setSummary(next); onSummary(next); }} />}
    {enabled && summary && <Text style={styles.detail}>{summary.state} · {summary.quality.retained} tracks</Text>}
    {!enabled && ['camera-denied', 'camera-unavailable', 'camera-preview-unavailable', 'camera-texture-unavailable', 'camera-readback-or-frontend-failed'].includes(mode.reason) &&
      <Text style={styles.detail}>Camera unavailable · motion recording continues</Text>}
  </View>;
}
const styles = StyleSheet.create({ card: { backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 12, marginTop: 10 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 12, color: '#43576b', fontWeight: '500' }, toggle: { minHeight: 44, minWidth: 72, justifyContent: 'center', alignItems: 'flex-end' },
  action: { color: '#126f70', fontSize: 12, fontWeight: '600' }, preview: { height: 120, marginBottom: 8, overflow: 'hidden', borderRadius: 8 },
  gl: { position: 'absolute', width: 1, height: 1, opacity: 0.01 }, detail: { fontSize: 11, color: '#637587', marginBottom: 8 } });
