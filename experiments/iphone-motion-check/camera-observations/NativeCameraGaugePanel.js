import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { NativeCameraObservationPanel } from './NativeCameraObservationPanel';
import { createCameraGaugeController, cameraGaugePresentation, GEOMETRY_READBACK_PROFILE, PROVISIONAL_GEOMETRY_CAMERA_MODEL } from './live-gauge-controller.mjs';
import processing from './live-gauge-processing.json';

const declaration = Object.freeze({ protocol: 'walkthu-go-declared-processing-source/v1',
  processingImplementationSha256: processing.processingImplementationSha256 });

/** Loaded only after the existing optional camera action. A gauge is an
 * uncalibrated software-camera result, never the user's building position.
 */
export function NativeCameraGaugePanel(props) {
  const [view, setView] = useState(null);
  const latest = useRef(props); latest.current = props;
  const mounted = useRef(true), lastPaint = useRef(-Infinity), lastKind = useRef(null);
  const controller = useRef(null);
  const makeController = () => createCameraGaugeController({ sessionKey: props.sessionKey, model: PROVISIONAL_GEOMETRY_CAMERA_MODEL,
    onChange: event => {
      if (!mounted.current) return;
      const clock = performance.now();
      // Loss/withdrawal clears a displayed gauge immediately; repeated geometry
      // can paint at most four times per second without rerendering the recorder.
      const kind = event.cameraGauge ? 'gauge' : `${event.state}:${event.reason}`;
      if (kind !== lastKind.current || clock - lastPaint.current >= 250) {
        lastKind.current = kind; lastPaint.current = clock;
        setView(cameraGaugePresentation(event));
      }
    } });
  if (!controller.current) controller.current = makeController();
  const callbacks = useRef(null);
  if (!callbacks.current) callbacks.current = {
    onLocalSource: pipeline => {
      if (!latest.current.running || AppState.currentState !== 'active') return () => {};
      return controller.current?.attachPipeline(pipeline) ?? (() => {});
    },
    onLocalFeatures: read => { controller.current?.onLocalFeatures(read); },
  };
  useEffect(() => {
    mounted.current = true;
    if (!controller.current) controller.current = makeController();
    const suspend = () => { controller.current?.setActive(false); };
    if (props.gaugeLifetime) props.gaugeLifetime.current = suspend;
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') suspend();
      else controller.current.setActive(latest.current.running);
    });
    controller.current.setActive(props.running && AppState.currentState === 'active');
    return () => {
      mounted.current = false;
      if (props.gaugeLifetime?.current === suspend) props.gaugeLifetime.current = null;
      listener.remove(); controller.current.dispose(); controller.current = null;
    };
  }, []);
  useEffect(() => { controller.current.setActive(props.running && AppState.currentState === 'active'); }, [props.running]);
  const position = view?.position;
  return <View>
    <NativeCameraObservationPanel {...props} {...callbacks.current} localProcessingDeclaration={declaration} readbackProfile={GEOMETRY_READBACK_PROFILE} />
    {view && <View style={styles.detail} accessibilityLiveRegion="polite">
      <Text style={styles.title}>{position ? 'Relative camera geometry' : view.state === 'retired' ? view.reason === 'app-gauge-explicit-close' ? 'Camera geometry off' : 'Camera geometry lost' : view.state === 'unavailable' ? 'Camera geometry unavailable' : 'Waiting for camera geometry'}</Text>
      <Text style={styles.caption}>Uncalibrated · building position unknown</Text>
      {position && <Text style={styles.caption}>{position.map(x => Number.isFinite(x) ? x.toFixed(2) : '—').join(' · ')} relative units · read {view.ordinal}</Text>}
    </View>}
  </View>;
}
const styles = StyleSheet.create({ detail: { paddingHorizontal: 12, paddingVertical: 8 },
  title: { fontSize: 12, color: '#43576b', fontWeight: '500' }, caption: { fontSize: 11, color: '#637587', marginTop: 3 } });
