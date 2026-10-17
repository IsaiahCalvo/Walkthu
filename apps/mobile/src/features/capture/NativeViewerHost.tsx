import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { uuid } from "expo-modules-core";
import { WebView } from "react-native-webview";
import { NativeTrackingProvider } from "./NativeTrackingProvider";
import { NativeViewerHostBridge, type NativeViewerProviderPortProps, type NativeViewerRequest } from "./NativeViewerHostBridge";

export type NativeViewerHostProps = {
  viewerUrl: string; ownerId: string; walkthroughId: string; readOnly?: boolean;
  /** Mount the real checked native component/broker in external-location presentation.
   * Native UI reports source readiness only; absence stays unsupported.
   * The browser owns all PDF dimensions, explicit map fixes and registration.
   */
  renderProvider?: ((props: NativeViewerProviderPortProps) => ReactNode) | null;
};

function defaultProvider({ request, onEvent, onAuxiliary, onClose, onUnavailable }: NativeViewerProviderPortProps) {
  // The request is already bound to owner/walkthrough/navigation. A fresh native
  // mount uses the actual default broker; no caller token can start a camera.
  return <NativeTrackingProvider request={request} onEvent={onEvent} onAuxiliary={onAuxiliary} onClose={onClose} onUnavailable={onUnavailable} />;
}

export function NativeViewerHost({ viewerUrl, ownerId, walkthroughId, readOnly = false, renderProvider }: NativeViewerHostProps) {
  const renderSource = renderProvider === undefined ? defaultProvider : renderProvider;
  const web = useRef<WebView>(null);
  const current = useRef<NativeViewerHostBridge | null>(null);
  const [model, setModel] = useState<NativeViewerHostBridge | null>(null);
  const [requested, setRequested] = useState<{ owner: NativeViewerHostBridge; request: NativeViewerRequest } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [navigation, setNavigation] = useState(0);
  const portAvailable = renderSource !== null;
  useLayoutEffect(() => {
    let bridge: NativeViewerHostBridge;
    try {
      bridge = new NativeViewerHostBridge({ viewerUrl, ownerId, walkthroughId, readOnly, providerPortAvailable: portAvailable,
        nonce: () => uuid.v4(), inject: script => { if (current.current === bridge) web.current?.injectJavaScript(script); },
        onRequest: request => { if (current.current === bridge) setRequested(request ? { owner: bridge, request } : null); } });
      current.current = bridge;
      bridge.beginNavigation(viewerUrl); bridge.setAppActive(AppState.currentState === "active");
      setModel(bridge); setUnavailable(false);
    } catch { current.current = null; setModel(null); setUnavailable(true); return; }
    const subscription = AppState.addEventListener("change", state => {
      try { bridge.setAppActive(state === "active"); }
      catch { bridge.fail(); setUnavailable(true); }
    });
    return () => { subscription.remove(); bridge.dispose(); if (current.current === bridge) current.current = null; };
  }, [viewerUrl, ownerId, walkthroughId, readOnly, portAvailable, navigation]);
  const request = requested?.owner === model ? requested.request : null;
  return <View style={styles.root}>
    {model ? <WebView key={`${ownerId}:${walkthroughId}:${viewerUrl}:${readOnly}:${navigation}`} ref={web} style={styles.web} source={{ uri: viewerUrl }}
      // All URL schemes reach our explicit policy instead of WebView's external-Linking fallback.
      originWhitelist={["*"]} javaScriptEnabled domStorageEnabled sharedCookiesEnabled thirdPartyCookiesEnabled={false}
      allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
      mixedContentMode="never" javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false}
      mediaPlaybackRequiresUserAction mediaCapturePermissionGrantType="deny"
      injectedJavaScriptForMainFrameOnly injectedJavaScriptBeforeContentLoadedForMainFrameOnly
      onShouldStartLoadWithRequest={navigation => {
        if (current.current !== model) return false;
        if (navigation.isTopFrame === false) return false;
        const allowed = model.allowedNavigation(navigation.url);
        if (!allowed) model.fail();
        return allowed;
      }}
      onNavigationStateChange={state => {
        if (current.current !== model) return;
        try { const script = model.navigationChanged(state.url, state.loading); if (script) web.current?.injectJavaScript(script); }
        catch { model.fail(); setUnavailable(true); }
      }}
      onLoadStart={event => { if (current.current !== model) return; try { if (!model.beginNavigation(event.nativeEvent.url)) setUnavailable(true); } catch { model.fail(); setUnavailable(true); } }}
      onLoadEnd={event => { if (current.current !== model) return; try { const script = model.loaded(event.nativeEvent.url); if (script) { web.current?.injectJavaScript(script); setUnavailable(false); } } catch { model.fail(); setUnavailable(true); } }}
      onMessage={event => { if (current.current === model) model.receive(event.nativeEvent.data, event.nativeEvent.url); }}
      onError={() => { if (current.current === model) { model.fail(); setUnavailable(true); } }} onHttpError={() => { if (current.current === model) model.fail(); }}
      onContentProcessDidTerminate={() => { if (current.current === model) model.fail(); }} onRenderProcessGone={() => { if (current.current === model) { model.fail(); setUnavailable(true); } }}
      onOpenWindow={() => { if (current.current === model) model.fail(); }} /> : null}
    {unavailable ? <Text accessibilityRole="alert" style={styles.notice}>The plan viewer is unavailable. Open the current walkthrough again.</Text> : null}
    <Pressable accessibilityRole="button" onPress={() => setNavigation(value => value+1)} style={styles.return}>
      <Text>Open walkthrough</Text><Text style={styles.hint}>Sign in on the web page if asked. Your native camera starts only from this walkthrough.</Text>
    </Pressable>
    {request && model && renderSource ? <View key={`${request.navigationNonce}:${request.requestId}`} style={styles.native}>
      {renderSource({ request, onEvent: (event, diagnostic) => { model.publish(request, event, diagnostic); }, onAuxiliary: delivery => { model.publishAuxiliary(request, delivery); }, onUnavailable: () => { model.unavailable(request); }, onClose: () => model.close(request) })}
    </View> : null}
  </View>;
}
const styles = StyleSheet.create({ root: { flex: 1 }, web: { flex: 1 }, native: { height: 280 }, notice: { padding: 16, color: "#b45309" },
  return: { padding: 12, backgroundColor: "#e5e7eb" }, hint: { fontSize: 11, color: "#4b5563" } });
