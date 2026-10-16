import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

function Unavailable() { return <Text style={styles.unavailable}>Camera unavailable · motion recording continues</Text>; }
class CameraBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Unavailable /> : this.props.children; }
}

/** Native modules initialize only after the optional user action, never on normal Play. */
export function CameraObservationPanel(props) {
  const [NativePanel, setNativePanel] = useState(null), [failed, setFailed] = useState(false);
  if (failed) return <Unavailable />;
  if (NativePanel) return <CameraBoundary><NativePanel {...props} requestOnMount /></CameraBoundary>;
  return <View style={styles.row}><Text style={styles.title}>Camera · optional</Text>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Turn optional camera on" disabled={!props.running}
      style={styles.button} onPress={() => {
        try {
          const component = require('./NativeCameraObservationPanel').NativeCameraObservationPanel;
          setNativePanel(() => component);
        } catch { setFailed(true); }
      }}><Text style={styles.action}>Turn on</Text></TouchableOpacity></View>;
}
const styles = StyleSheet.create({ row: { minHeight: 44, paddingHorizontal: 12, marginTop: 10, borderRadius: 12,
  backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#43576b', fontSize: 12, fontWeight: '500' }, button: { minHeight: 44, minWidth: 72, alignItems: 'flex-end', justifyContent: 'center' },
  action: { color: '#126f70', fontSize: 12, fontWeight: '600' }, unavailable: { color: '#637587', fontSize: 11, padding: 12 } });
