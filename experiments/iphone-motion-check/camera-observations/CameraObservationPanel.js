import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { createCameraStatusDispatcher } from './status';

function Unavailable() { return <Text style={styles.unavailable}>Camera unavailable · motion recording continues</Text>; }
class CameraBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? <Unavailable /> : this.props.children; }
}

/** Native modules initialize only after the optional user action, never on normal Play. */
export function CameraObservationPanel(props) {
  const [NativePanel, setNativePanel] = useState(null), [failed, setFailed] = useState(null);
  const latest = useRef(props); latest.current = props;
  const statuses = useMemo(() => createCameraStatusDispatcher({ sessionKey: props.sessionKey,
    nowPerformance: () => performance.now(), nowSessionMs: () => latest.current.nowSessionMs(),
    onStatus: status => latest.current.onStatus(status) }), [props.sessionKey]);
  useEffect(() => {
    if (props.running) statuses.emit(failed === 'native-module-unavailable' ? 'unsupported' : failed ? 'failed' : 'off', failed || 'default-off');
  }, [props.running, statuses, failed]);
  if (failed) return <Unavailable />;
  if (NativePanel) return <CameraBoundary onFailure={() => {
    statuses.emit('failed', 'native-view-render-failed'); setFailed('native-view-render-failed');
  }}><NativePanel {...props} onStatus={(status, reason) => statuses.emit(status, reason)} requestOnMount /></CameraBoundary>;
  return <View style={styles.row}><Text style={styles.title}>Camera · optional</Text>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Turn optional camera on" disabled={!props.running}
      style={styles.button} onPress={() => {
        statuses.emit('warming', 'native-module-initializing');
        try {
          const component = require('./NativeCameraObservationPanel').NativeCameraObservationPanel;
          setNativePanel(() => component);
        } catch { statuses.emit('unsupported', 'native-module-unavailable'); setFailed('native-module-unavailable'); }
      }}><Text style={styles.action}>Turn on</Text></TouchableOpacity></View>;
}
const styles = StyleSheet.create({ row: { minHeight: 44, paddingHorizontal: 12, marginTop: 10, borderRadius: 12,
  backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#43576b', fontSize: 12, fontWeight: '500' }, button: { minHeight: 44, minWidth: 72, alignItems: 'flex-end', justifyContent: 'center' },
  action: { color: '#126f70', fontSize: 12, fontWeight: '600' }, unavailable: { color: '#637587', fontSize: 11, padding: 12 } });
