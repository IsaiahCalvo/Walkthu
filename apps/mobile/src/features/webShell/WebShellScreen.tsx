// KAL-966 (Nightly "phone-web-shell"): the phone app as Walkthru's web
// screens, the way Survey's phone app shows survey.kalvoe.com. Native signed
// in already; it hands that session to the page before the page's code runs
// and then lets the page own it (packages/shared phone-web-shell.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, Linking, Pressable, Text, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import NetInfo from "@react-native-community/netinfo";
import type { Session } from "@supabase/supabase-js";
import {
  parseWebToShell,
  phoneWebShellBootScript,
  phoneWebShellEventScript,
  phoneWebShellUrl,
} from "@walkthrough/shared";
import { supabase } from "@/lib/supabase";
import { signOutNow } from "@/features/auth/accountActions";
import { makeStyles } from "@/appearance";
import { activeAudioCapture } from "@/features/capture/activeAudioCapture";
import { masterAudioCaptureFailureCopy } from "@/features/capture/masterAudioCapture";
import { recordingStartInput } from "@/features/capture/recordingStartInput";
import { syncOutbox } from "@/sync/syncQueue";
import { webShellAppUrl } from "./webShellAppUrl";
import { createWebShellRecordingBridge } from "./webShellRecording";
import { phoneIsOffline } from "./shellOffline";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { emptyPageReloadScript } from "./emptyPageReload";

export function WebShellScreen({
  session,
  onOffline,
}: {
  session: Session;
  /** The page can't open because the phone is offline: show the phone's own screens. */
  onOffline: () => void;
}) {
  const styles = useStyles();
  const webRef = useRef<WebView<object>>(null);
  const canGoBack = useRef(false);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // The page is loaded once with the session native had at that moment;
  // later sessions come from the page, so a new token must not reload it.
  const firstSession = useRef(session);
  const source = useMemo(() => ({ uri: phoneWebShellUrl(webShellAppUrl()) }), []);
  const bootScript = useMemo(() => {
    const s = firstSession.current;
    return phoneWebShellBootScript({
      v: 1,
      session: { accessToken: s.access_token, refreshToken: s.refresh_token, userId: s.user.id },
      recording: true,
    });
  }, []);

  // The page refreshes the tokens; native refreshing the same token too
  // would make Supabase revoke the pair.
  useEffect(() => {
    void supabase.auth.stopAutoRefresh();
    return () => {
      void supabase.auth.startAutoRefresh();
    };
  }, []);

  // The page's Start and Stop record with the phone's own recorder, so a
  // take keeps going with the screen off (KAL-966 phase B).
  const recording = useMemo(
    () =>
      createWebShellRecordingBridge({
        capture: activeAudioCapture,
        startInput: (walkthroughId) => recordingStartInput(firstSession.current.user.id, walkthroughId),
        afterKeep: (take) => {
          void syncOutbox(take.ownerId, { afterWrite: true }).catch(() => undefined);
        },
        persistFailureText: (error) => masterAudioCaptureFailureCopy(error).alert,
        send: (message) => webRef.current?.injectJavaScript(phoneWebShellEventScript(message)),
      }),
    [],
  );
  useEffect(() => () => recording.dispose(), [recording]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      void recording.appStateChanged(next);
    });
    return () => sub.remove();
  }, [recording]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canGoBack.current) return false;
      webRef.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    const message = parseWebToShell(event.nativeEvent.data);
    if (!message) return;
    if (recording.handle(message)) return;
    if (message.type === "session") {
      if (message.session.userId !== firstSession.current.user.id) return;
      void supabase.auth.setSession({
        access_token: message.session.accessToken,
        refresh_token: message.session.refreshToken,
      });
    } else if (message.type === "signed-out") {
      void signOutNow();
    } else if (message.type === "open-external") {
      void Linking.openURL(message.url).catch(() => undefined);
    }
  }, [recording]);

  if (failed) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Couldn’t open Walkthru</Text>
        <Text style={styles.body}>Check your connection, then try again.</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.button}
          onPress={() => {
            setFailed(false);
            setReloadKey((k) => k + 1);
          }}
        >
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <WebView<object>
      key={reloadKey}
      ref={webRef}
      testID="phone-web-shell"
      source={source}
      style={styles.web}
      containerStyle={styles.web}
      injectedJavaScriptBeforeContentLoaded={bootScript}
      onMessage={onMessage}
      // An empty answer (seen as a new web build went live) is not a load
      // error: check the app is there, and reload if it is not.
      onLoadEnd={() => webRef.current?.injectJavaScript(emptyPageReloadScript)}
      onNavigationStateChange={(nav: { canGoBack: boolean }) => {
        canGoBack.current = nav.canGoBack;
      }}
      onError={() => {
        void NetInfo.fetch()
          .then((net) => (phoneIsOffline(net) ? onOffline() : setFailed(true)))
          .catch(() => setFailed(true));
      }}
      startInLoadingState
      renderLoading={() => (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      )}
      // The web app draws under the notch and home bar itself
      // (viewport-fit=cover and env(safe-area-inset-*)).
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      bounces={false}
      overScrollMode="never"
      allowsBackForwardNavigationGestures
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      // Web recordings and photos ask once, as Walkthru's own app.
      mediaCapturePermissionGrantType="grant"
      allowsLinkPreview={false}
      setSupportMultipleWindows={false}
      pullToRefreshEnabled={false}
      textInteractionEnabled
      // Nightly only: Safari's Web Inspector can open the web screens on a
      // test phone or the simulator (off by default since iOS 16.4).
      webviewDebuggingEnabled={mobileReleaseChannel() === "nightly"}
    />
  );
}

const useStyles = makeStyles((colors) => ({
  web: { flex: 1, backgroundColor: colors.paperDeep },
  center: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 12,
    padding: 24,
    backgroundColor: colors.paperDeep,
  },
  title: { color: colors.ink, fontSize: 17, fontFamily: "Geist_600SemiBold" },
  body: { color: colors.inkMuted, fontSize: 15, fontFamily: "Geist_400Regular", textAlign: "center" as const },
  button: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.accent,
  },
  buttonText: { color: colors.onAccent, fontSize: 15, fontFamily: "Geist_600SemiBold" },
}));
