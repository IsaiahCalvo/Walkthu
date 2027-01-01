// KAL-966 (Nightly "phone-web-shell"): the phone app as Walkthru's web
// screens, the way Survey's phone app shows survey.kalvoe.com. Native signed
// in already; it hands that session to the page before the page's code runs
// and then lets the page own it (packages/shared phone-web-shell.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, Keyboard, Linking, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import NetInfo from "@react-native-community/netinfo";
import { isRunningInExpoGo } from "expo";
import { AudioModule } from "expo-audio";
import { Camera } from "expo-camera";
import * as ExpoLinking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import type { Session } from "@supabase/supabase-js";
import {
  PHONE_WEB_SHELL_GUEST_PATH,
  parseWebToShell,
  phoneWebShellBootScript,
  phoneWebShellEventScript,
  phoneWebShellUrl,
} from "@walkthrough/shared";
import { supabase } from "@/lib/supabase";
import { signOutNow } from "@/features/auth/accountActions";
import { makeStyles, useTheme } from "@/appearance";
import { activeAudioCapture } from "@/features/capture/activeAudioCapture";
import { masterAudioCaptureFailureCopy } from "@/features/capture/masterAudioCapture";
import { recordingStartInput } from "@/features/capture/recordingStartInput";
import { keepWalkOffline } from "@/sync/keepWalkOffline";
import { cacheRemoteWalkthroughs, syncOutbox } from "@/sync/syncQueue";
import { webShellAppUrl } from "./webShellAppUrl";
import { createWebShellRecordingBridge } from "./webShellRecording";
import { phoneIsOffline } from "./shellOffline";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { useOrphanedTake } from "@/features/capture/useOrphanedTake";
import { createKeyboardHold, engineReportScript, engineVersionFrom, roomRoundPage, typingFrom, typingReportScript } from "./androidRoom";
import { emptyPageReloadScript } from "./emptyPageReload";
import { createShellFileSaver } from "./shellFiles";
import { answerStore, onStoreChange, phoneStore } from "./shellStore";
import { createOfflineKeeper } from "./shellOfflineKeeper";
import { placeForAddress, shellMayLoad, shellPathForLink, shellPathOf } from "./shellLinks";
import { LOAD_STALL_MS, START_STALL_MS, createCrashGuard, retryWaitMs } from "./shellRecovery";

// The address that closes the sign-in sheet: walkthrough://drive-connected in
// the installed app, exp://…/--/drive-connected in Expo Go.
const AUTH_RETURN_TO = ExpoLinking.createURL("drive-connected");

/** Longer than the page's own head start on renewing a session (90 s). */
const SESSION_NEARLY_OVER_MS = 3 * 60_000;

/** Opens an address outside the web screens. */
async function openOutside(url: string, appUrl: string) {
  try {
    if (placeForAddress(url, appUrl) === "system") await Linking.openURL(url);
    else await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url).catch(() => undefined);
  }
}

/** The last link that opened a page, so signing in again doesn't replay it. */
let openedLink: string | null = null;

/** Android's web engine, once a page has told it: the next start knows at once. */
let knownEngine: number | null = null;

export function WebShellScreen({
  session,
  startPath,
  onOffline,
  onSignIn,
}: {
  /** Null with nobody signed in: Home over the files kept on this phone. */
  session: Session | null;
  /** The page to open first; Home without it. */
  startPath?: string | null;
  /**
   * The page can't open because the phone is offline: show the phone's own
   * screens. Without it (they need an account) this screen says so itself.
   */
  onOffline?: () => void;
  /** The page asks for the phone's sign-in; `next` is the page to open after. */
  onSignIn?: (next: string | null) => void;
}) {
  const styles = useStyles();
  const webRef = useRef<WebView<object>>(null);
  const canGoBack = useRef(false);
  const appUrl = useMemo(() => webShellAppUrl(), []);
  const [failure, setFailure] = useState<"connection" | "crash" | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const { setAppearance } = useTheme();
  const insets = useSafeAreaInsets();
  const [engine, setEngine] = useState(knownEngine);
  const recordingBar = useOrphanedTake();
  const [heldHeight, setHeldHeight] = useState<number | null>(null);
  const keyboardHold = useRef(createKeyboardHold({ keyboardUp: () => Keyboard.isVisible(), onChange: setHeldHeight })).current;
  useEffect(() => {
    if (Platform.OS !== "android") return;
    // The height comes without the bottom bar the keyboard stands on.
    const tell = (height: number) =>
      webRef.current?.injectJavaScript(phoneWebShellEventScript({ v: 1, type: "keyboard", height }));
    const subs = [
      Keyboard.addListener("keyboardDidShow", (event) => tell(event.endCoordinates.height)),
      Keyboard.addListener("keyboardDidHide", () => {
        tell(0);
        keyboardHold.keyboardHidden();
      }),
    ];
    return () => {
      subs.forEach((sub) => sub.remove());
      keyboardHold.dispose();
    };
  }, [keyboardHold]);

  // The page the person is on, to come back to when the web view starts again.
  const currentUrl = useRef("");
  const homePath = session ? "/" : PHONE_WEB_SHELL_GUEST_PATH;
  const path = useRef(startPath ?? homePath);

  // Each start of the web view hands over the session native holds then;
  // later sessions come from the page, so a new token must not reload it.
  const firstSession = useRef(session);
  const latestSession = useRef(session);
  latestSession.current = session;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const source = useMemo(() => ({ uri: phoneWebShellUrl(appUrl, path.current) }), [appUrl, reloadKey]);
  const capsScript = useCallback(() => {
    const s = latestSession.current;
    const boot = phoneWebShellBootScript({
      v: 1,
      session: s && { accessToken: s.access_token, refreshToken: s.refresh_token, userId: s.user.id },
      // A take belongs to an account.
      recording: s !== null,
      files: true,
      authReturnTo: AUTH_RETURN_TO,
      signIn: s === null,
      asks: Platform.OS === "android",
      // A plan belongs to an account.
      store: s !== null && phoneStore !== null,
    });
    return Platform.OS === "android" ? `${engineReportScript}${typingReportScript}${boot}` : boot;
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bootScript = useMemo(capsScript, [reloadKey]);

  const start = useCallback(() => {
    currentUrl.current = "";
    setFailure(null);
    setReloadKey((key) => key + 1);
  }, []);

  // A load that fails or stalls: offline, the phone's own screens take over;
  // otherwise this screen says so and keeps trying.
  const stall = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failedTries = useRef(0);
  const loadFailed = useCallback(() => {
    if (stall.current) clearTimeout(stall.current);
    stall.current = null;
    void NetInfo.fetch()
      .then((net) => (onOffline && phoneIsOffline(net) ? onOffline() : setFailure("connection")))
      .catch(() => setFailure("connection"));
  }, [onOffline]);
  // Once the page has started it owns the screen: one slow picture must not
  // count as a stalled load.
  const pageReady = useRef(false);
  const watchLoad = useCallback((limit = LOAD_STALL_MS) => {
    if (stall.current) clearTimeout(stall.current);
    if (pageReady.current) return;
    const since = Date.now();
    stall.current = setTimeout(() => {
      // The phone slept in between: give the load its full time again.
      if (Date.now() - since > limit * 1.5) watchLoad(limit);
      else loadFailed();
    }, limit);
  }, [loadFailed]);
  const loadDone = useCallback(() => {
    if (stall.current) clearTimeout(stall.current);
    stall.current = null;
  }, []);
  useEffect(() => loadDone, [loadDone]);
  // A web view whose process never comes up says nothing, not even that it
  // began to load, so each start is watched from the start itself.
  const watchStart = useRef(watchLoad);
  watchStart.current = watchLoad;
  useEffect(() => {
    pageReady.current = false;
    watchStart.current(START_STALL_MS);
  }, [reloadKey]);

  useEffect(() => {
    if (failure !== "connection") return;
    const again = () => {
      failedTries.current += 1;
      start();
    };
    const timer = setTimeout(again, retryWaitMs(failedTries.current));
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") again();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [failure, start]);

  // The phone ends a web view's process to free memory, mostly while the app
  // is in the background. The screen would stay blank, so load the page again.
  const crashGuard = useRef(createCrashGuard()).current;
  const endedAway = useRef(false);
  const processEnded = useCallback(() => {
    // Away from the app this is the phone saving memory, not a fault in the
    // page, and a load would stop halfway: wait for the person to come back.
    if (AppState.currentState !== "active") endedAway.current = true;
    else if (crashGuard.mayReload()) start();
    else setFailure("crash");
  }, [crashGuard, start]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active" || !endedAway.current) return;
      endedAway.current = false;
      start();
    });
    return () => sub.remove();
  }, [start]);

  // A link to a walk opens that walk.
  useEffect(() => {
    const open = (link: string | null) => {
      const next = shellPathForLink(link);
      if (!next) return;
      path.current = next;
      start();
    };
    void Linking.getInitialURL().then((link) => {
      // The app was opened by this link, once: a later start keeps its page.
      if (link && link !== openedLink) {
        openedLink = link;
        open(link);
      }
    }).catch(() => undefined);
    const sub = Linking.addEventListener("url", (event) => {
      openedLink = event.url;
      open(event.url);
    });
    return () => sub.remove();
  }, [start]);

  // The page refreshes the tokens; native refreshing the same token too
  // would make Supabase revoke the pair.
  const userId = firstSession.current?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    void supabase.auth.stopAutoRefresh();
    return () => {
      void supabase.auth.startAutoRefresh();
    };
  }, [userId]);

  // The page's Start and Stop record with the phone's own recorder, so a
  // take keeps going with the screen off (KAL-966 phase B).
  const recording = useMemo(
    () =>
      userId === null ? null : createWebShellRecordingBridge({
        capture: activeAudioCapture,
        startInput: (walkthroughId) => recordingStartInput(userId, walkthroughId),
        afterKeep: (take) => {
          void syncOutbox(take.ownerId, { afterWrite: true }).catch(() => undefined);
        },
        persistFailureText: (error) => masterAudioCaptureFailureCopy(error).alert,
        send: (message) => webRef.current?.injectJavaScript(phoneWebShellEventScript(message)),
      }),
    [userId],
  );
  useEffect(() => () => recording?.dispose(), [recording]);

  // The walks the page opens are saved on the phone too, for when the web
  // screens can't open.
  const keeper = useMemo(() => {
    if (userId === null) return null;
    // The page renews the session shortly before it runs out. Native asking
    // for data then would renew it too and end the pair, so it holds off.
    const mayRun = () => (latestSession.current?.expires_at ?? 0) * 1000 - Date.now() > SESSION_NEARLY_OVER_MS;
    return createOfflineKeeper({
      mayRun,
      saveList: () => cacheRemoteWalkthroughs({ userId }),
      saveWalk: async (walkthroughId) => (await keepWalkOffline({ userId, walkthroughId }, mayRun)).length === 0,
    });
  }, [userId]);
  useEffect(() => () => keeper?.dispose(), [keeper]);

  const saver = useMemo(
    () =>
      createShellFileSaver((id, ok) =>
        webRef.current?.injectJavaScript(phoneWebShellEventScript({ v: 1, type: "file-result", id, ok })),
      ),
    [],
  );
  useEffect(
    () => onStoreChange(() => webRef.current?.injectJavaScript(phoneWebShellEventScript({ v: 1, type: "store-change" }))),
    [],
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      void recording?.appStateChanged(next);
      keeper?.appStateChanged(next);
    });
    return () => sub.remove();
  }, [keeper, recording]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canGoBack.current) return false;
      webRef.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    const version = engineVersionFrom(event.nativeEvent.data);
    if (version !== null) {
      knownEngine = version;
      setEngine(version);
      return;
    }
    const typing = typingFrom(event.nativeEvent.data);
    if (typing !== null) {
      keyboardHold.typing(typing);
      return;
    }
    const message = parseWebToShell(event.nativeEvent.data);
    if (!message) return;
    if (recording?.handle(message)) return;
    // Android: the page's own code began before the boot script had run.
    if (message.type === "caps") {
      webRef.current?.injectJavaScript(capsScript());
      return;
    }
    if (message.type === "ready") {
      pageReady.current = true;
      loadDone();
      keeper?.pageReady();
      return;
    }
    if (message.type === "session") {
      // With nobody signed in here, a session the page still holds signs the
      // phone in (the page checked it with the server first).
      if (userId !== null && message.session.userId !== userId) return;
      void supabase.auth.setSession({
        access_token: message.session.accessToken,
        refresh_token: message.session.refreshToken,
      });
    } else if (message.type === "signed-out") {
      if (userId !== null) void signOutNow();
    } else if (message.type === "appearance") {
      setAppearance(message.appearance);
    } else if (message.type === "sign-in") {
      onSignIn?.(message.next);
    } else if (message.type === "open-external") {
      void openOutside(message.url, appUrl);
    } else if (message.type === "file-chunk") {
      void saver.take(message);
    } else if (message.type === "open-auth") {
      const answer = (url: string | null) =>
        webRef.current?.injectJavaScript(phoneWebShellEventScript({ v: 1, type: "auth-result", id: message.id, url }));
      void WebBrowser.openAuthSessionAsync(message.url, AUTH_RETURN_TO)
        .then((result) => answer(result.type === "success" ? result.url : null))
        .catch(() => answer(null));
    } else if (message.type === "store") {
      void answerStore(message).then((answer) => webRef.current?.injectJavaScript(phoneWebShellEventScript(answer)));
    } else if (message.type === "ask") {
      const answer = (ok: boolean) =>
        webRef.current?.injectJavaScript(phoneWebShellEventScript({ v: 1, type: "ask-result", id: message.id, ok }));
      // The web view keeps the camera app's photo in a folder Expo Go does not
      // share, and then opens nothing at all. The page offers the phone's photos.
      if (message.media === "photo" && isRunningInExpoGo()) return answer(false);
      const asked = message.media === "microphone"
        ? AudioModule.requestRecordingPermissionsAsync()
        : Camera.requestCameraPermissionsAsync();
      void asked.then((result) => answer(result.granted)).catch(() => answer(false));
    }
  }, [appUrl, capsScript, keeper, keyboardHold, loadDone, onSignIn, recording, saver, setAppearance, userId]);

  if (failure) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{failure === "crash" ? "Walkthru had to close" : "Couldn’t open Walkthru"}</Text>
        <Text style={styles.body}>
          {failure === "crash"
            ? "This device ran out of memory to show it. Close other apps, then open it again."
            : "Check your connection. Walkthru keeps trying."}
        </Text>
        <Pressable
          accessibilityRole="button"
          style={styles.button}
          onPress={() => {
            crashGuard.reset();
            // After crashes, Home is the lighter place to start.
            if (failure === "crash") path.current = homePath;
            start();
          }}
        >
          <Text style={styles.buttonText}>{failure === "crash" ? "Open Walkthru" : "Try again"}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.web, roomRoundPage(engine, insets, recordingBar)]}>
      <View
        style={heldHeight === null ? styles.web : { height: heldHeight }}
        onLayout={
          Platform.OS === "android"
            ? ({ nativeEvent: { layout } }) => keyboardHold.laidOut(layout.width, layout.height)
            : undefined
        }
      >
        <WebView<object>
          key={reloadKey}
          ref={webRef}
          testID="phone-web-shell"
          // Android enlarges a page's words with the phone's own text size, the
          // words drawn on a plan too. An iPhone does not (textZoom.test.ts).
          textZoom={100}
          source={source}
          style={styles.web}
          containerStyle={styles.web}
          injectedJavaScriptBeforeContentLoaded={bootScript}
          onMessage={onMessage}
          onLoadStart={() => {
            pageReady.current = false;
            watchLoad();
          }}
          onLoadProgress={(event) => {
            if (event.nativeEvent.progress < 1) watchLoad();
            else loadDone();
          }}
          onLoad={() => {
            failedTries.current = 0;
          }}
          // An empty answer (seen as a new web build went live) is not a load
          // error: check the app is there, and reload if it is not.
          onLoadEnd={() => {
            loadDone();
            webRef.current?.injectJavaScript(emptyPageReloadScript);
          }}
          onNavigationStateChange={(nav: { canGoBack: boolean; url: string }) => {
            canGoBack.current = nav.canGoBack;
            currentUrl.current = nav.url;
            path.current = shellPathOf(nav.url, appUrl) ?? path.current;
            keeper?.pathChanged(path.current);
          }}
          onError={loadFailed}
          onHttpError={(event) => {
            // The site is down or restarting; a missing page still shows itself.
            if (event.nativeEvent.statusCode >= 500 && shellPathOf(event.nativeEvent.url, appUrl)) loadFailed();
          }}
          onContentProcessDidTerminate={processEnded}
          onRenderProcessGone={processEnded}
          // Another site opens over the app, never in its place.
          onShouldStartLoadWithRequest={(request) => {
            if (shellMayLoad(request, currentUrl.current, appUrl)) return true;
            void openOutside(request.url, appUrl);
            return false;
          }}
          onOpenWindow={(event) => {
            const url = event.nativeEvent.targetUrl;
            if (/^https?:/.test(url)) void openOutside(url, appUrl);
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
      </View>
    </View>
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
