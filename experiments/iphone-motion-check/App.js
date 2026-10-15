import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Accelerometer, Barometer, DeviceMotion, Gyroscope, Magnetometer, MagnetometerUncalibrated, Pedometer } from 'expo-sensors';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { appendEvent, createRecording, summarize } from './recording';

const now = () => performance.now();
const LIMIT_MS = 3 * 60 * 1000;

function Button({ title, onPress, disabled, secondary }) {
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
  </TouchableOpacity>;
}

export default function App() {
  const log = useRef(null);
  const subscriptions = useRef([]);
  const busy = useRef(false);
  const locationPending = useRef(false);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState('Ready for a short walking test.');
  const [elapsed, setElapsed] = useState(0);
  const [stats, setStats] = useState({});
  const [lastValues, setLastValues] = useState({});
  const recent = useRef({});

  function stop(reason = 'user') {
    const recording = log.current;
    if (!recording || recording.stoppedAt) return;
    appendEvent(recording, now(), 'stop', { reason });
    recording.stoppedAt = new Date().toISOString();
    subscriptions.current.forEach(s => s.remove());
    subscriptions.current = [];
    setStats(summarize(recording));
    setElapsed(now() - recording.initialClock.monotonicMs);
    setRunning(false);
    setMessage('Test saved in memory. Share it before closing this app.');
  }

  function record(type, data) {
    const recording = log.current;
    if (!recording || recording.stoppedAt) return;
    if (now() - recording.initialClock.monotonicMs > LIMIT_MS) {
      stop('three-minute-limit');
      return;
    }
    appendEvent(recording, now(), type, data);
    recent.current[type] = data;
  }

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => record('app-state', { state }));
    return () => {
      listener.remove();
      subscriptions.current.forEach(s => s.remove());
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

  async function start() {
    if (busy.current || (log.current && !log.current.stoppedAt)) return;
    busy.current = true;
    setStarting(true);
    setMessage('Checking Motion & Fitness access…');
    try {
      const motionPermission = await DeviceMotion.requestPermissionsAsync();
      const stepsPermission = await Pedometer.requestPermissionsAsync();
      const available = {};
      for (const [name, sensor] of Object.entries({ acceleration: Accelerometer, gyroscope: Gyroscope, motion: DeviceMotion, magnetometer: Magnetometer, magnetometerUncalibrated: MagnetometerUncalibrated, barometer: Barometer, steps: Pedometer })) {
        try { available[name] = await sensor.isAvailableAsync(); }
        catch { available[name] = false; }
      }
      log.current = createRecording({
        model: Device.modelName, os: Platform.OS, osVersion: String(Platform.Version),
        sdk: 57, runtime: 'Expo Go short foreground experiment', available,
        permissions: { motion: motionPermission.status, steps: stepsPermission.status },
        requestedIntervalMs: 50,
        units: { acceleration: 'g', gyroscope: 'rad/s', motionAcceleration: 'm/s^2', motionRotation: 'rad', motionRotationRate: 'deg/s', magnetometer: 'microtesla', pressure: 'hPa', relativeAltitude: 'm', location: 'WGS84 degrees and metres; OS-fused position with accuracy' },
        signalRelationships: 'Motion/gyro/acceleration and calibrated/uncalibrated magnetic streams can share underlying sensors. They are not independent evidence.',
        unsupportedByThisRuntime: ['arbitrary nearby Wi-Fi scans on iOS', 'BLE scanning in Expo Go'],
      }, now());
      recent.current = {};
      const currentRecording = log.current;
      setLastValues({});
      setStats({});
      setElapsed(0);
      appendEvent(log.current, now(), 'app-state', { state: AppState.currentState });
      appendEvent(log.current, now(), 'checkpoint', { label: 'test-start' });
      for (const [name, sensor] of Object.entries({ acceleration: Accelerometer, gyroscope: Gyroscope, motion: DeviceMotion, magnetometer: Magnetometer, magnetometerUncalibrated: MagnetometerUncalibrated, barometer: Barometer })) {
        if (!available[name]) continue;
        if (name === 'motion' && !motionPermission.granted) continue;
        try {
          sensor.setUpdateInterval(50);
          subscriptions.current.push(sensor.addListener(value => { if (log.current === currentRecording) record(name, value); }));
        } catch (error) { record('sensor-error', { sensor: name, message: String(error) }); }
      }
      if (available.steps && stepsPermission.granted) {
        try { subscriptions.current.push(Pedometer.watchStepCount(value => { if (log.current === currentRecording) record('steps', value); })); }
        catch (error) { record('sensor-error', { sensor: 'steps', message: String(error) }); }
      }
      if (!subscriptions.current.length) {
        stop('no-sensor-subscriptions');
        setMessage('No motion streams started. Enable Motion & Fitness for Expo Go in iPhone Settings, then try again.');
      } else {
        setRunning(true);
        setMessage('Recording. Walk a short loop, then return to your starting point.');
      }
    } catch (error) {
      if (log.current && !log.current.stoppedAt) stop('startup-error');
      setMessage(`Could not start: ${String(error)}`);
    } finally {
      busy.current = false;
      setStarting(false);
    }
  }

  async function share() {
    try {
      if (!log.current || !log.current.stoppedAt) return;
      const uri = `${FileSystem.cacheDirectory}walkthu-motion-${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(uri, JSON.stringify({ ...log.current, summary: summarize(log.current) }));
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save or share walking test' });
      else setMessage('Sharing is unavailable on this device. Run this test in Expo Go on your iPhone.');
    } catch (error) { setMessage(`Could not share: ${String(error)}`); }
  }

  async function addLocation() {
    if (!log.current || log.current.stoppedAt || locationPending.current || subscriptions.current.some(s => s.locationStream)) return;
    const recording = log.current;
    locationPending.current = true;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (log.current !== recording || recording.stoppedAt) return;
      record('location-permission', { status: permission.status });
      if (!permission.granted) return;
      const subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 0, timeInterval: 1000 }, value => {
        if (log.current === recording) record('location', value);
      });
      if (log.current !== recording || recording.stoppedAt) subscription.remove();
      else { subscription.locationStream = true; subscriptions.current.push(subscription); }
    } catch (error) {
      if (log.current === recording) record('sensor-error', { sensor: 'location', message: String(error) });
    } finally { locationPending.current = false; }
  }

  return <SafeAreaView style={styles.screen}><StatusBar style="dark" /><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>WALKTHU · PHONE EXPERIMENT</Text>
    <Text style={styles.title}>Motion check</Text>
    <Text style={styles.description}>Record motion, magnetic fields and pressure together during your walk. This does not calculate your indoor position yet.</Text>
    <View style={styles.instructions}>
      <Text style={styles.instruction}>1. Start the test and allow Motion & Fitness.</Text>
      <Text style={styles.instruction}>2. Walk for about a minute, turn, and come back.</Text>
      <Text style={styles.instruction}>3. Stop and share the recording.</Text>
    </View>
    <View style={styles.status}><Text style={styles.timer}>{Math.floor(elapsed / 1000)}s</Text><Text style={styles.statusText}>{message}</Text></View>
    <Button title={starting ? 'Checking permissions…' : running ? 'Stop test' : 'Start new test'} disabled={starting} onPress={running ? () => stop() : start} />
    <Button title="Share recording" secondary disabled={running || !log.current?.stoppedAt || starting} onPress={share} />
    {running && <View style={styles.checkpoints}>
      <Button title="Include phone location (optional)" secondary onPress={addLocation} />
      <Text style={styles.small}>Adds the phone's available location and accuracy. Indoors it may be poor; this does not unlock nearby Wi-Fi scanning.</Text>
      <Text style={styles.sectionTitle}>Mark what happened</Text>
      <Text style={styles.small}>These are timestamps for review, not position corrections.</Text>
      <View style={styles.row}>{['Turn', 'Stopped walking', 'Back at start'].map(label => <TouchableOpacity accessibilityRole="button" key={label} style={styles.chip} onPress={() => record('checkpoint', { label })}><Text style={styles.chipText}>{label}</Text></TouchableOpacity>)}</View>
      <Text style={styles.small}>Last mark: {lastValues.checkpoint?.label ?? 'test start'}</Text>
    </View>}
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Readings received</Text>
      {['acceleration', 'gyroscope', 'motion', 'magnetometer', 'magnetometerUncalibrated', 'barometer', 'steps', 'location'].map(name => <View style={styles.reading} key={name}><Text style={styles.readingName}>{name}</Text><Text style={styles.readingValue}>{stats[name]?.count ?? 0}{stats[name]?.largestGapMs > 2000 ? ` · ${(stats[name].largestGapMs / 1000).toFixed(1)}s gap` : ''}</Text></View>)}
      <Text style={styles.small}>Steps reported: {lastValues.steps?.steps ?? '—'} · Relative altitude: {typeof lastValues.barometer?.relativeAltitude === 'number' ? `${lastValues.barometer.relativeAltitude.toFixed(1)} m` : '—'}</Text>
      <Text style={styles.small}>{Device.modelName ?? Platform.OS} · {Platform.Version}</Text>
    </View>
    <Text style={styles.note}>Optional: switch to another app or lock the screen for 10 seconds, then return. The test records delivery gaps; Expo Go does not guarantee background motion capture.</Text>
    <Text style={styles.note}>Maximum 3 minutes. Data stays in memory until you share it. Save the recording before closing or reloading the app. No microphone, camera or automatic upload is used. Phone location is included only if you enable it and grant permission.</Text>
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
  button: { padding: 17, backgroundColor: '#126f70', borderRadius: 12, alignItems: 'center', marginBottom: 10 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' }, secondary: { backgroundColor: '#e2eeee' },
  secondaryText: { color: '#126f70' }, disabled: { opacity: 0.4 }, card: { padding: 18, backgroundColor: '#fff', borderRadius: 14, marginTop: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '600', color: '#223d51', marginBottom: 10 },
  reading: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 }, readingName: { color: '#43576b', fontSize: 14 }, readingValue: { color: '#126f70', fontVariant: ['tabular-nums'], fontSize: 14 },
  note: { fontSize: 12, color: '#637587', lineHeight: 18, marginTop: 16 }, small: { fontSize: 12, color: '#637587', lineHeight: 18, marginTop: 6 },
  checkpoints: { marginTop: 18 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }, chip: { borderRadius: 20, backgroundColor: '#e2eeee', paddingVertical: 11, paddingHorizontal: 13 }, chipText: { fontSize: 12, color: '#126f70' },
});
