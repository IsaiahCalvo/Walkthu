import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Accelerometer, Barometer, DeviceMotion, Gyroscope, Magnetometer, MagnetometerUncalibrated, Pedometer } from 'expo-sensors';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import { appendEvent, createRecording, summarize } from './recording';
import { applyWalkthroughControl, isCurrentRecording, sensorIntervalConfiguration } from './walkthrough-controls';
import { loadPendingRecording, persistPendingRecording, sendRecording } from './upload';

const now = () => performance.now();
const LIMIT_MS = 3 * 60 * 1000;
const SENSORS = { acceleration: Accelerometer, gyroscope: Gyroscope, motion: DeviceMotion, magnetometer: Magnetometer, magnetometerUncalibrated: MagnetometerUncalibrated, barometer: Barometer };
const MARK_LABELS = { 'test-start': 'Test start', 'turn-left': 'Left turn', 'turn-right': 'Right turn', 'back-at-start': 'Back at start' };
const LABELS = { acceleration: 'Acceleration', gyroscope: 'Gyroscope', motion: 'Device motion', magnetometer: 'Magnetic field', magnetometerUncalibrated: 'Raw magnetic field', barometer: 'Pressure', steps: 'Pedometer', location: 'Phone location' };
const number = value => Number.isFinite(value) ? value.toFixed(2) : '—';

function readingValue(name, value) {
  if (!value) return 'No reading';
  if (name === 'steps') return `${value.steps ?? '—'} steps reported`;
  if (name === 'barometer') return `${number(value.pressure)} hPa · ${number(value.relativeAltitude)} m relative`;
  if (name === 'location') return `${number(value.coords?.latitude)}, ${number(value.coords?.longitude)}° · ±${number(value.coords?.accuracy)} m`;
  const vector = name === 'motion' ? value.acceleration : value;
  const unit = name === 'acceleration' ? 'g' : name === 'gyroscope' ? 'rad/s' : name === 'motion' ? 'm/s² acceleration' : 'µT';
  return `x ${number(vector?.x)} · y ${number(vector?.y)} · z ${number(vector?.z)} ${unit}`;
}

function Button({ title, label, onPress, disabled, secondary, style }) {
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={label ?? title} disabled={disabled} onPress={onPress}
    style={[styles.button, secondary && styles.secondary, disabled && styles.disabled, style]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
  </TouchableOpacity>;
}

export default function App() {
  const log = useRef(null);
  const subscriptions = useRef([]);
  const busy = useRef(false);
  const sendBusy = useRef(false);
  const sent = useRef(false);
  const mounted = useRef(true);
  const saveTask = useRef(Promise.resolve());
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [starting, setStarting] = useState(false);
  const [recovering, setRecovering] = useState(true);
  const [sending, setSending] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [permissions, setPermissions] = useState({ motion: 'checking', steps: 'checking', location: 'checking' });
  const [message, setMessage] = useState('Ready for a short walking test.');
  const [elapsed, setElapsed] = useState(0);
  const [stats, setStats] = useState({});
  const [lastValues, setLastValues] = useState({});
  const recent = useRef({});

  function stop(reason = 'user') {
    const recording = log.current;
    if (!recording || recording.stoppedAt) return;
    const clock = now();
    appendEvent(recording, clock, 'stop', { reason });
    recording.stoppedAt = new Date().toISOString();
    recording.finalElapsedMs = clock - recording.initialClock.monotonicMs;
    recording.stopReason = reason;
    subscriptions.current.forEach(subscription => subscription.remove());
    subscriptions.current = [];
    setStats(summarize(recording));
    setLastValues({ ...recent.current });
    setElapsed(recording.finalElapsedMs);
    setRunning(false);
    setPaused(false);
    setMessage('Test stopped. Tap Send test to deliver the recording.');
    const snapshot = { ...recording, summary: summarize(recording) };
    saveTask.current = persistPendingRecording(snapshot).catch(error => {
      if (mounted.current && log.current === recording) setMessage(`Test is still in memory, but local saving failed: ${String(error)}. Tap Send test before closing.`);
    });
  }

  function record(type, data, expectedRecording = log.current) {
    const recording = log.current;
    if (!mounted.current || !isCurrentRecording(expectedRecording, recording)) return;
    if (now() - recording.initialClock.monotonicMs >= LIMIT_MS) {
      stop('three-minute-limit');
      return;
    }
    appendEvent(recording, now(), type, data);
    recent.current[type] = data;
  }

  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener('change', state => record('app-state', { state }));
    Promise.allSettled([DeviceMotion.getPermissionsAsync(), Pedometer.getPermissionsAsync(), Location.getForegroundPermissionsAsync()]).then(results => {
      if (mounted.current && !busy.current && !log.current) setPermissions(Object.fromEntries(['motion', 'steps', 'location'].map((name, index) => [name, results[index].status === 'fulfilled' ? results[index].value.status : 'unavailable'])));
    });
    loadPendingRecording().then(recording => {
      if (!mounted.current || log.current || busy.current || !recording) return;
      log.current = recording;
      sent.current = false;
      recent.current = Object.fromEntries(recording.events.map(event => [event.type, event.data]));
      setLastValues({ ...recent.current });
      setStats(summarize(recording));
      setElapsed(recording.finalElapsedMs ?? recording.events.at(-1)?.elapsedMs ?? 0);
      setPermissions(recording.device?.permissions ?? { motion: 'unknown', steps: 'unknown', location: 'unknown' });
      setMessage('Recovered an unsent test. Tap Send test before starting another.');
    }).catch(error => {
      if (mounted.current) setMessage(`Could not check saved tests: ${String(error)}. Reload before starting so an unsent test is not overwritten.`);
      // Keep Start disabled when the pending queue could not be checked safely.
      throw error;
    }).then(() => { if (mounted.current) setRecovering(false); }).catch(() => {});
    return () => {
      mounted.current = false;
      listener.remove();
      subscriptions.current.forEach(subscription => subscription.remove());
      subscriptions.current = [];
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const recording = log.current;
      if (!recording || recording.stoppedAt) return;
      const duration = now() - recording.initialClock.monotonicMs;
      setElapsed(duration);
      setStats(summarize(recording));
      setLastValues({ ...recent.current });
      if (duration >= LIMIT_MS) stop('three-minute-limit');
    }, 500);
    return () => clearInterval(timer);
  }, [running]);

  async function requestPermission(name, request) {
    try {
      const permission = await request();
      if (mounted.current) setPermissions(previous => ({ ...previous, [name]: permission.status }));
      return permission;
    } catch (error) {
      if (mounted.current) setPermissions(previous => ({ ...previous, [name]: 'unavailable' }));
      return { status: 'unavailable', granted: false, error: String(error) };
    }
  }

  async function start() {
    if (!mounted.current || recovering || busy.current || sendBusy.current || (log.current && !sent.current)) return;
    busy.current = true;
    setStarting(true);
    setMessage('Checking Motion & Fitness and phone location access…');
    try {
      const motionPermission = await requestPermission('motion', () => DeviceMotion.requestPermissionsAsync());
      const stepsPermission = await requestPermission('steps', () => Pedometer.requestPermissionsAsync());
      const locationPermission = await requestPermission('location', () => Location.requestForegroundPermissionsAsync());
      const available = {};
      for (const [name, sensor] of Object.entries({ ...SENSORS, steps: Pedometer })) {
        try { available[name] = await sensor.isAvailableAsync(); }
        catch { available[name] = false; }
      }
      if (!mounted.current) return;
      const currentRecording = createRecording({
        model: Device.modelName, os: Platform.OS, osVersion: String(Platform.Version),
        sdk: 57, runtime: 'Expo Go short foreground experiment', available,
        permissions: { motion: motionPermission.status, steps: stepsPermission.status, location: locationPermission.status },
        requestedIntervalMs: 50,
        sensorPackageVersion: '57.0.3',
        samplingConfiguration: Object.fromEntries(Object.keys(SENSORS).map(name => [name, sensorIntervalConfiguration(name, Platform.OS, 57)])),
        units: { acceleration: 'g', gyroscope: 'rad/s', motionAcceleration: 'm/s^2', motionRotation: 'rad', motionRotationRate: 'deg/s', magnetometer: 'microtesla', pressure: 'hPa', relativeAltitude: 'm', location: 'WGS84 degrees and metres; OS-fused position with accuracy' },
        signalRelationships: 'Motion/gyro/acceleration and calibrated/uncalibrated magnetic streams can share underlying sensors. They are not independent evidence.',
        unsupportedByThisRuntime: ['arbitrary nearby Wi-Fi scans on iOS', 'BLE scanning in Expo Go'],
      }, now());
      log.current = currentRecording;
      sent.current = false;
      recent.current = {};
      setReceipt(null);
      setLastValues({});
      setStats({});
      setElapsed(0);
      setPaused(false);
      appendEvent(currentRecording, now(), 'app-state', { state: AppState.currentState });
      appendEvent(currentRecording, now(), 'checkpoint', { label: 'test-start' });
      appendEvent(currentRecording, now(), 'walking-state', { state: 'walking', label: 'started-walking' });
      record('location-permission', { status: locationPermission.status }, currentRecording);
      for (const [name, sensor] of Object.entries(SENSORS)) {
        if (!available[name] || (name === 'motion' && !motionPermission.granted)) continue;
        try {
          sensor.setUpdateInterval(sensorIntervalConfiguration(name, Platform.OS, 57).argument);
          subscriptions.current.push(sensor.addListener(value => record(name, value, currentRecording)));
        } catch (error) { record('sensor-error', { sensor: name, message: String(error) }, currentRecording); }
      }
      if (available.steps && stepsPermission.granted) {
        try { subscriptions.current.push(Pedometer.watchStepCount(value => record('steps', value, currentRecording))); }
        catch (error) { record('sensor-error', { sensor: 'steps', message: String(error) }, currentRecording); }
      }
      if (!subscriptions.current.length) {
        stop('no-sensor-subscriptions');
        setMessage('No motion streams started. Send this diagnostic test, then check Motion & Fitness for Expo Go in iPhone Settings.');
        return;
      }
      setRunning(true);
      setMessage('Recording your walk. Mark turns, pause when you stand still, then return.');
      if (locationPermission.granted) {
        Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 0, timeInterval: 1000 }, value => record('location', value, currentRecording)).then(subscription => {
          if (!mounted.current || !isCurrentRecording(currentRecording, log.current)) subscription.remove();
          else subscriptions.current.push(subscription);
        }).catch(error => record('sensor-error', { sensor: 'location', message: String(error) }, currentRecording));
      }
    } catch (error) {
      if (!mounted.current) return;
      if (log.current && !log.current.stoppedAt) stop('startup-error');
      setMessage(`Could not start: ${String(error)}`);
    } finally {
      busy.current = false;
      if (mounted.current) setStarting(false);
    }
  }

  function control(action) {
    const recording = log.current;
    if (!recording || recording.stoppedAt) return;
    if (now() - recording.initialClock.monotonicMs >= LIMIT_MS) { stop('three-minute-limit'); return; }
    if (!applyWalkthroughControl(recording, now(), action)) return;
    if (action === 'pause' || action === 'resume') {
      setPaused(action === 'pause');
      setMessage(action === 'pause' ? 'Standing still. Sensors keep recording for calibration; press Play when you walk again.' : 'Walking resumed. Sensors continue recording.');
    } else {
      recent.current.checkpoint = { label: action };
      setLastValues({ ...recent.current });
    }
  }

  async function send() {
    const recording = log.current;
    if (!recording?.stoppedAt || sendBusy.current || sent.current) return;
    sendBusy.current = true;
    setSending(true);
    setMessage('Sending your test…');
    try {
      await saveTask.current;
      const result = await sendRecording({ ...recording, summary: summarize(recording) });
      if (typeof result?.id !== 'string' || !result.id) throw new Error('The server did not return a receipt. Please retry.');
      if (!mounted.current || log.current !== recording) return;
      sent.current = true;
      setReceipt(result.id);
      setMessage('Test received. You can start another test.');
    } catch (error) {
      if (mounted.current && log.current === recording) setMessage(`Could not send: ${String(error)}. Your test is retained; tap Send test to retry.`);
    } finally {
      sendBusy.current = false;
      if (mounted.current) setSending(false);
    }
  }

  const hasUnsentTest = Boolean(log.current?.stoppedAt && !receipt);
  return <SafeAreaView style={styles.screen}><StatusBar style="dark" /><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>WALKTHU · PHONE EXPERIMENT</Text>
    <Text style={styles.title}>Walking test</Text>
    <Text style={styles.description}>Record your phone's motion, magnetic field, pressure and available location. This does not calculate indoor position yet.</Text>
    <View style={styles.instructions}>
      <Text style={styles.instruction}>1. Press Play and allow requested phone permissions.</Text>
      <Text style={styles.instruction}>2. Walk a short loop. Mark left/right turns as you make them.</Text>
      <Text style={styles.instruction}>3. Mark Back at start, press Stop, then Send test.</Text>
    </View>
    <View style={styles.status}><Text style={styles.timer}>{Math.floor(elapsed / 1000)}s</Text><Text style={styles.statusText}>{message}</Text></View>
    <View style={styles.controls}>
      <Button title="←" label="Mark turn left" secondary disabled={!running} onPress={() => control('turn-left')} style={styles.sideControl} />
      <Button title={starting ? 'Checking…' : recovering ? 'Loading…' : running ? paused ? '▶' : 'Ⅱ' : '▶'} label={running ? paused ? 'Resume walking' : 'Pause walking' : 'Start walking test'} disabled={starting || recovering || sending || (!running && hasUnsentTest)} onPress={running ? () => control(paused ? 'resume' : 'pause') : start} style={styles.playControl} />
      <Button title="→" label="Mark turn right" secondary disabled={!running} onPress={() => control('turn-right')} style={styles.sideControl} />
    </View>
    <Text style={styles.controlHelp}>{running ? paused ? 'Paused walking · sensors still recording' : 'Walking · Pause means you stopped walking' : 'Play starts a new walking test'}</Text>
    <Button title="■  Stop test" disabled={!running || starting} onPress={() => stop()} />
    <Button title="Back at start" secondary disabled={!running} onPress={() => control('back-at-start')} />
    <Text style={styles.small}>Turn and return buttons add timestamps. They do not change your estimated position.</Text>
    {lastValues.checkpoint && <Text style={styles.small}>Last mark: {MARK_LABELS[lastValues.checkpoint.label] ?? lastValues.checkpoint.label}</Text>}
    <Button title={sending ? 'Sending…' : receipt ? 'Test sent' : 'Send test'} disabled={!log.current?.stoppedAt || running || starting || sending || Boolean(receipt)} onPress={send} style={{ marginTop: 16 }} />
    {receipt && <Text selectable style={styles.receipt}>Received · {receipt}</Text>}
    {hasUnsentTest && <Text style={styles.small}>Send this test before starting another. Unsent tests are saved privately on this phone after Stop.</Text>}
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Phone permissions</Text>
      {Object.entries({ motion: 'Motion & Fitness', steps: 'Step counting', location: 'Foreground location' }).map(([name, label]) => <Text key={name} style={styles.small}>{label}: {permissions[name] ?? 'unknown'}</Text>)}
      <Text style={styles.small}>Already granted? iOS will not ask again. Location is requested automatically when you start; a denied permission stays visible.</Text>
    </View>
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Actual sensor readings</Text>
      {Object.entries(LABELS).map(([name, label]) => {
        const summary = stats[name];
        const age = summary ? Math.max(0, elapsed - summary.lastElapsedMs) : null;
        const stale = !['steps', 'location'].includes(name) && age !== null && age > 2500;
        return <View style={styles.reading} key={name}>
          <Text style={styles.readingName}>{label}{stale ? ' · STALE' : ''}</Text>
          <Text style={[styles.readingValue, stale && styles.stale]}>{summary?.count ?? 0} samples · {summary?.observedHz != null ? `${summary.observedHz.toFixed(2)} Hz observed` : 'rate unavailable'}{age !== null ? ` · last ${(age / 1000).toFixed(1)}s ago` : ' · no samples'}</Text>
          <Text style={styles.small}>{readingValue(name, lastValues[name])}</Text>
          {summary?.largestGapMs > 2000 && <Text style={styles.stale}>Largest delivery gap: {(summary.largestGapMs / 1000).toFixed(1)}s</Text>}
        </View>;
      })}
      <Text style={styles.small}>Events kept: {log.current?.events.length ?? 0} · Dropped at limit: {log.current?.droppedEvents ?? 0}</Text>
      <Text style={styles.small}>Pedometer samples are updates, not steps. Steps reported: {stats.steps?.stepsReported ?? '—'}.</Text>
      <Text style={styles.small}>Rates and gaps show what your phone delivered. Missing readings are not filled in. Step and location updates may be quiet while you stand still.</Text>
      <Text style={styles.small}>{Device.modelName ?? Platform.OS} · {Platform.Version}</Text>
    </View>
    <Text style={styles.note}>Pause labels a stationary interval and keeps every sensor recording. Stop ends the test. The 3-minute wall-clock limit includes pauses; up to 30,000 events are kept.</Text>
    <Text style={styles.note}>You may switch apps or lock the screen briefly, then return. Expo Go does not guarantee background motion capture; missing readings remain visible.</Text>
    <Text style={styles.note}>No microphone or camera is used. Send test uploads this sensor recording and phone diagnostics for analysis. Phone location may be inaccurate indoors.</Text>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f7fb' }, content: { padding: 24, paddingBottom: 50 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5, color: '#557083', marginTop: 14 },
  title: { fontSize: 35, fontWeight: '700', color: '#132b3d', marginTop: 10 },
  description: { fontSize: 16, lineHeight: 24, color: '#43576b', marginTop: 12 },
  instructions: { marginVertical: 22, gap: 10 }, instruction: { fontSize: 15, color: '#223d51', lineHeight: 22 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 15, marginBottom: 22 },
  timer: { fontSize: 38, fontWeight: '600', color: '#126f70', minWidth: 66 }, statusText: { flex: 1, fontSize: 14, color: '#43576b', lineHeight: 21 },
  controls: { flexDirection: 'row', gap: 12 }, sideControl: { flex: 1 }, playControl: { flex: 1.4 },
  controlHelp: { color: '#43576b', fontSize: 12, textAlign: 'center', marginBottom: 16 },
  button: { padding: 17, backgroundColor: '#126f70', borderRadius: 12, alignItems: 'center', marginBottom: 10 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: '600' }, secondary: { backgroundColor: '#e2eeee' },
  secondaryText: { color: '#126f70' }, disabled: { opacity: 0.4 }, card: { padding: 18, backgroundColor: '#fff', borderRadius: 14, marginTop: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '600', color: '#223d51', marginBottom: 10 },
  reading: { paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#edf1f5' }, readingName: { color: '#223d51', fontSize: 14, fontWeight: '600' }, readingValue: { color: '#43576b', fontVariant: ['tabular-nums'], fontSize: 12, marginTop: 5 },
  stale: { color: '#9b4f10', fontSize: 12, marginTop: 5 }, receipt: { color: '#126f70', fontSize: 13, marginTop: 6 },
  note: { fontSize: 12, color: '#637587', lineHeight: 18, marginTop: 16 }, small: { fontSize: 12, color: '#637587', lineHeight: 18, marginTop: 6 },
});
