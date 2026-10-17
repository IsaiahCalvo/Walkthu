import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Linking, Platform, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Accelerometer, Barometer, DeviceMotion, Gyroscope, Magnetometer, MagnetometerUncalibrated, Pedometer } from 'expo-sensors';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import { appendEvent, createRecording, summarize } from './recording';
import { applyWalkthroughControl, isCurrentRecording, sensorIntervalConfiguration } from './walkthrough-controls';
import { loadPendingRecording, persistPendingRecording, sendRecording } from './upload';
import { CameraObservationPanel } from './camera-observations/CameraObservationPanel';
import { buildCameraStatus } from './camera-observations/status';

const now = () => performance.now();
const LIMIT_MS = 3 * 60 * 1000;
const SENSORS = { acceleration: Accelerometer, gyroscope: Gyroscope, motion: DeviceMotion, magnetometer: Magnetometer, magnetometerUncalibrated: MagnetometerUncalibrated, barometer: Barometer };
const MARK_LABELS = { 'test-start': 'Test start', 'turn-left': 'Left turn', 'turn-right': 'Right turn', 'back-at-start': 'Back at start' };
const LABELS = { acceleration: 'Accel.', gyroscope: 'Gyro', motion: 'Motion', magnetometer: 'Magnetic', magnetometerUncalibrated: 'Raw magnetic', barometer: 'Pressure', steps: 'Steps', location: 'Location' };
const number = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—';

function readingValue(name, value) {
  if (!value) return '—';
  if (name === 'steps') return `${value.steps ?? '—'} steps`;
  if (name === 'barometer') return `${number(value.pressure)} hPa · ${number(value.relativeAltitude)} m`;
  if (name === 'location') return Number.isFinite(value.coords?.accuracy) && value.coords.accuracy >= 0 ? `±${Math.round(value.coords.accuracy)} m` : 'Fix received';
  const vector = name === 'motion' ? value.acceleration : value;
  const magnitude = [vector?.x, vector?.y, vector?.z].every(Number.isFinite) ? Math.hypot(vector.x, vector.y, vector.z) : null;
  const unit = name === 'acceleration' ? 'g' : name === 'gyroscope' ? 'rad/s' : name === 'motion' ? 'm/s²' : 'µT';
  return `${number(magnitude, 2)} ${unit}`;
}

function Button({ title, label, onPress, disabled, secondary, style }) {
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={label ?? title} disabled={disabled} onPress={onPress}
    style={[styles.button, secondary && styles.secondary, disabled && styles.disabled, style]}>
    <Text numberOfLines={1} style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
  </TouchableOpacity>;
}

export default function App() {
  const log = useRef(null);
  const gaugeLifetime = useRef(null);
  const subscriptions = useRef([]);
  const busy = useRef(false);
  const sendBusy = useRef(false);
  const sent = useRef(false);
  const mounted = useRef(true);
  const saveTask = useRef(Promise.resolve());
  const intro = useRef(new Animated.Value(1)).current;
  const reduceMotion = useRef(false);
  const [introHeight, setIntroHeight] = useState(0);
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

  function collapseIntro() {
    Animated.timing(intro, { toValue: 0, duration: reduceMotion.current ? 0 : 260, useNativeDriver: false }).start();
  }

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => { reduceMotion.current = enabled; }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => { reduceMotion.current = enabled; });
    return () => listener.remove();
  }, []);

  function stop(reason = 'user') {
    const recording = log.current;
    if (!recording || recording.stoppedAt) return;
    gaugeLifetime.current?.();
    const clock = now();
    appendEvent(recording, clock, 'camera-status', buildCameraStatus({ sessionKey: recording.startedAt,
      status: 'off', reason: 'test-stopped', receiptMs: clock, receivedSessionMs: clock - recording.initialClock.monotonicMs }));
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
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') gaugeLifetime.current?.();
      record('app-state', { state });
    });
    Promise.allSettled([DeviceMotion.getPermissionsAsync(), Pedometer.getPermissionsAsync(), Location.getForegroundPermissionsAsync()]).then(results => {
      if (mounted.current && !busy.current && !log.current) setPermissions(Object.fromEntries(['motion', 'steps', 'location'].map((name, index) => [name, results[index].status === 'fulfilled' ? results[index].value.status : 'unavailable'])));
    });
    loadPendingRecording().then(recording => {
      if (!mounted.current || log.current || busy.current || !recording) return;
      log.current = recording;
      collapseIntro();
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
      gaugeLifetime.current?.();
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
    collapseIntro();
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
  const status = recovering ? 'Loading…' : starting ? 'Checking access…' : sending ? 'Sending…' : running ? paused ? 'Paused · sensors on' : 'Recording' : receipt ? 'Received' : hasUnsentTest ? 'Saved · ready to send' : 'Ready';
  const notice = /^(Could not|No motion streams|Test is still in memory)/.test(message) ? message : null;
  const blockedPermissions = log.current ? Object.entries({ motion: 'Motion', steps: 'Steps', location: 'Location' }).filter(([name]) => ['denied', 'unavailable'].includes(permissions[name])).map(([, label]) => label) : [];
  const clock = `${String(Math.floor(elapsed / 60000)).padStart(2, '0')}:${String(Math.floor(elapsed / 1000) % 60).padStart(2, '0')}`;
  return <SafeAreaView style={styles.screen}><StatusBar style="dark" />
    <View style={styles.fixedControls}>
      <Animated.View style={{ overflow: 'hidden', height: introHeight ? intro.interpolate({ inputRange: [0, 1], outputRange: [0, introHeight] }) : undefined, opacity: intro }}>
        <Animated.View onLayout={event => setIntroHeight(event.nativeEvent.layout.height)} style={{ paddingBottom: 20, transform: [{ translateY: intro.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }] }}>
          <Text style={styles.eyebrow}>WALKTHU</Text>
          <Text style={styles.title}>Walking test</Text>
        </Animated.View>
      </Animated.View>
      <View style={styles.status}>
        <Text accessibilityLabel={`Elapsed ${clock}`} style={styles.timer}>{clock}<Text style={styles.timerLimit}> / 03:00</Text></Text>
        <View style={styles.statusLabel}><View style={[styles.dot, { backgroundColor: running ? paused ? '#b87913' : '#126f70' : '#8b99a5' }]} /><Text numberOfLines={1} style={styles.statusText}>{status}</Text></View>
      </View>
      <View style={styles.controls}>
        <Button title="←" label="Mark turn left" secondary disabled={!running} onPress={() => control('turn-left')} style={styles.sideControl} />
        <Button title={starting || recovering ? '…' : running && !paused ? 'Ⅱ' : '▶'} label={running ? paused ? 'Resume walking' : 'Pause walking' : 'Start walking test'} disabled={starting || recovering || sending || (!running && hasUnsentTest)} onPress={running ? () => control(paused ? 'resume' : 'pause') : start} style={styles.playControl} />
        <Button title="→" label="Mark turn right" secondary disabled={!running} onPress={() => control('turn-right')} style={styles.sideControl} />
      </View>
      <View style={styles.secondaryControls}>
        <Button title="■  Stop" label="Stop test" secondary disabled={!running || starting} onPress={() => stop()} style={styles.secondaryControl} />
        <Button title="Back at start" secondary disabled={!running} onPress={() => control('back-at-start')} style={styles.secondaryControl} />
      </View>
      {lastValues.checkpoint && <Text numberOfLines={1} style={styles.lastMark}>{MARK_LABELS[lastValues.checkpoint.label] ?? lastValues.checkpoint.label}</Text>}
      {log.current?.stoppedAt && <Button title={sending ? 'Sending…' : receipt ? '✓  Received' : 'Send test'} disabled={starting || sending || Boolean(receipt)} onPress={send} style={styles.sendButton} />}
      {blockedPermissions.length > 0 && <TouchableOpacity accessibilityRole="button" onPress={() => Linking.openSettings().catch(() => {})}><Text numberOfLines={2} style={styles.warning}>{blockedPermissions.join(' · ')} unavailable · Settings ↗</Text></TouchableOpacity>}
      {notice && <Text accessibilityRole="alert" style={styles.warning}>{notice}</Text>}
    </View>
    <ScrollView style={styles.sensorScroll} contentContainerStyle={styles.sensorContent}>
      <View style={styles.card}>
        <View style={styles.sensorHeader}><Text style={styles.sectionTitle}>Sensors</Text><Text style={styles.columnLabel}>Live value</Text><Text style={styles.metricHeading}>Hz / samples</Text></View>
      {Object.entries(LABELS).map(([name, label]) => {
        const summary = stats[name];
        const age = summary ? Math.max(0, elapsed - summary.lastElapsedMs) : null;
        const stale = !['steps', 'location'].includes(name) && age !== null && age > 2500;
        const rate = summary?.observedHz;
        const value = readingValue(name, lastValues[name]);
        const metrics = summary ? `${['steps', 'location'].includes(name) || rate == null ? '—' : rate.toFixed(1)} / ${summary.count}` : '—';
        return <View style={styles.reading} key={name}>
          <Text numberOfLines={1} style={styles.readingName}>{label}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.readingValue, stale && styles.stale]} accessibilityLabel={`${label}: ${value}${stale ? `, last reading ${(age / 1000).toFixed(0)} seconds ago` : ''}`}>{stale ? '◷ ' : ''}{value}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.readingMetrics}>{metrics}</Text>
        </View>;
      })}
      </View>
      <CameraObservationPanel key={log.current?.startedAt ?? 'inactive-test'} gaugeLifetime={gaugeLifetime} running={running} sessionKey={log.current?.startedAt ?? 'inactive-test'}
        nowSessionMs={() => log.current ? Math.max(0, now() - log.current.initialClock.monotonicMs) : 0}
        onSummary={summary => record('camera-observation', summary)}
        onStatus={status => { if (status.sessionKey === log.current?.startedAt) record('camera-status', status); }} />
      <View style={styles.footer}><Text style={styles.footerText}>{(log.current?.events.length ?? 0).toLocaleString()} events</Text>{log.current?.droppedEvents > 0 && <Text style={styles.stale}>{log.current.droppedEvents} dropped</Text>}</View>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f7fb' }, fixedControls: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.7, color: '#557083' },
  title: { fontSize: 30, fontWeight: '700', color: '#132b3d', marginTop: 4 },
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14 },
  timer: { fontSize: 32, fontWeight: '600', color: '#132b3d', fontVariant: ['tabular-nums'] }, timerLimit: { fontSize: 12, color: '#7b8b98', fontWeight: '400' },
  statusLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }, dot: { width: 6, height: 6, borderRadius: 3 }, statusText: { fontSize: 12, color: '#43576b', flexShrink: 1 },
  controls: { flexDirection: 'row', gap: 10 }, sideControl: { flex: 1 }, playControl: { flex: 1.5 },
  secondaryControls: { flexDirection: 'row', gap: 10, marginTop: 8 }, secondaryControl: { flex: 1, minHeight: 44, paddingVertical: 11 },
  button: { minHeight: 56, paddingVertical: 14, paddingHorizontal: 12, backgroundColor: '#126f70', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' }, secondary: { backgroundColor: '#e2eeee' },
  secondaryText: { color: '#126f70' }, disabled: { opacity: 0.35 }, sendButton: { marginTop: 10, minHeight: 44, paddingVertical: 11 },
  lastMark: { fontSize: 11, color: '#637587', marginTop: 8 }, warning: { color: '#9b4f10', fontSize: 12, lineHeight: 17, marginTop: 8 },
  sensorScroll: { flex: 1 }, sensorContent: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }, card: { paddingHorizontal: 12, backgroundColor: '#fff', borderRadius: 14 },
  sensorHeader: { flexDirection: 'row', alignItems: 'center', height: 38 }, sectionTitle: { width: 84, fontSize: 13, fontWeight: '600', color: '#223d51' }, columnLabel: { flex: 1, fontSize: 10, color: '#7b8b98', textAlign: 'right' }, metricHeading: { width: 88, textAlign: 'right', fontSize: 10, color: '#7b8b98' },
  reading: { minHeight: 41, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#edf1f5', paddingVertical: 10 },
  readingName: { width: 84, color: '#43576b', fontSize: 12, fontWeight: '500' }, readingValue: { flex: 1, textAlign: 'right', color: '#126f70', fontVariant: ['tabular-nums'], fontSize: 11 }, readingMetrics: { width: 88, textAlign: 'right', color: '#637587', fontVariant: ['tabular-nums'], fontSize: 10 },
  stale: { color: '#9b4f10', fontSize: 11 }, footer: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10, paddingHorizontal: 2 }, footerText: { color: '#7b8b98', fontSize: 11 },
});
