import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Platform, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { RecordingPresets, useAudioRecorder } from "expo-audio";
import { useFonts } from "expo-font";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { GeistMono_400Regular } from "@expo-google-fonts/geist-mono/400Regular";
import { GeistMono_500Medium } from "@expo-google-fonts/geist-mono/500Medium";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { installMobileCrashReporter } from "@/lib/crashReporter";
import { isMobileFeatureOn } from "@/lib/releaseChannel";
import {
  hasSessionPrincipalChanged,
  sessionPrincipalId,
} from "@/lib/sessionPrincipal";
import type { LocalWalkthrough } from "@/storage/localDatabase";
import { signOutNow } from "@/features/auth/accountActions";
import { AuthScreen, isSignInAnswer } from "@/features/auth/AuthScreen";
import { DashboardScreen } from "@/features/dashboard/DashboardScreen";
import { CaptureScreen } from "@/features/capture/CaptureScreen";
import { WebShellScreen } from "@/features/webShell/WebShellScreen";
import { BackOnlineBar, useBackOnline } from "@/features/webShell/BackOnlineBar";
import { TopBarContext } from "@/components/screenTop";
import { useOrphanedTake } from "@/features/capture/useOrphanedTake";
import { keepScreenOnWhilePaused } from "@/features/capture/pausedTakeKeepsScreenOn";
import { withVoiceSettings } from "@/features/capture/recordingSettings";
import { activeAudioCapture } from "@/features/capture/activeAudioCapture";
import { OrphanedRecordingBar } from "@/features/capture/OrphanedRecordingBar";
import { onUnfinishedTakes, unfinishedTakesMessage } from "@/features/capture/unfinishedTakes";
import { startSyncCoordinatorController } from "@/sync/syncCoordinator";
import { TabBar } from "@/features/shell/TabBar";
import { TemplatesTab } from "@/features/home/TemplatesTab";
import { ProjectsTab } from "@/features/home/ProjectsTab";
import { SettingsTab } from "@/features/home/SettingsTab";
import { AppearanceProvider, makeStyles, useTheme } from "@/appearance";
import { AccountAvatarContext, AccountMenu, HomeNavContext, type HomePlace } from "@/components/home";
import type { Anchor } from "@/components/popover";
import { accountInitials } from "@/components/avatar";
import { ToastHost, toast } from "@/components/Toast";
import { DialogHost, notice } from "@/components/Dialog";
import { handleBack } from "@/lib/backStack";
import { appBackAction } from "@/lib/appBack";
import { HOME_HEADER, HOME_NAV, VIEWER } from "@/phoneLayout";
import { markWalkthroughOpened } from "@/features/dashboard/homeExtras";
import { settingsLink } from "@/features/home/settingsLinks";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";

const MULTI_DEVICE_RECORDING = isMobileFeatureOn("multi-device-recording");
// KAL-966: the phone shows Walkthru's web screens, as Survey's phone app does.
const PHONE_WEB_SHELL = isMobileFeatureOn("phone-web-shell");

// The splash stays up until the first real frame has laid out (SH-06), so
// the app never flashes a lone spinner between the splash and Home.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
let splashHidden = false;
function hideSplash() {
  if (splashHidden) return;
  splashHidden = true;
  void SplashScreen.hideAsync().catch(() => undefined);
}

/** Where toasts hang: just under the screen's top bar (Survey's phone toasts). */
const HOME_HEADER_HEIGHT =
  HOME_HEADER.paddingVertical * 2 + HOME_HEADER.rowHeight * 2 + HOME_HEADER.rowGap + 1;

export default function App() {
  return (
    <AppearanceProvider>
      <AppShell />
    </AppearanceProvider>
  );
}

const USUAL_RECORDING = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: ".m4a",
  isMeteringEnabled: MULTI_DEVICE_RECORDING,
};

function AppShell() {
  const { theme } = useTheme();
  const styles = useStyles();
  const recorder = useAudioRecorder(USUAL_RECORDING);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeWalkthrough, setActiveWalkthrough] =
    useState<LocalWalkthrough | null>(null);
  const sessionPrincipalRef = useRef<string | null>(null);
  const sessionTransitionVersionRef = useRef(0);
  const syncCoordinatorRef = useRef<ReturnType<
    typeof startSyncCoordinatorController
  > | null>(null);
  // Documents, Projects, Templates, or Archive from the avatar's menu.
  const [place, setPlace] = useState<HomePlace>("walkthroughs");
  const tab = place === "archive" ? "walkthroughs" : place;
  // Settings opens from the avatar's menu, as in Survey, not from a tab.
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountAnchor, setAccountAnchor] = useState<Anchor | null>(null);
  const openAccount = (anchor: Anchor | null) => {
    setAccountAnchor(anchor);
    setAccountOpen(true);
  };
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The web screens couldn't open offline, so the phone's own screens show
  // until the person opens the full app again (KAL-966 phase B2).
  const [shellOffline, setShellOffline] = useState(false);
  // With no account the web Home opens over the files kept on this phone, as
  // Survey's phone app does (KAL-992); its Sign in opens the phone's own
  // sign-in over it. `next` is the page to open once signed in.
  const [signIn, setSignIn] = useState<{ next: string | null } | null>(null);
  const afterSignIn = useRef<string | null>(null);
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    GeistMono_400Regular,
    GeistMono_500Medium,
  });

  // Android's Back (SH-01): the newest sheet, dialog or menu closes first
  // (lib/backStack.ts), then the screen's own Back (the plan registers one),
  // then Settings closes, the plan goes Home or Archive goes back to
  // Documents. Only on Home with nothing open does Back leave the app.
  const backState = useRef({ settingsOpen, plan: activeWalkthrough !== null, archive: place === "archive" });
  backState.current = { settingsOpen, plan: activeWalkthrough !== null, archive: place === "archive" };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (handleBack()) return true;
      const action = appBackAction(backState.current);
      if (action === "closeSettings") {
        setSettingsOpen(false);
        return true;
      }
      if (action === "leaveArchive") {
        setPlace("walkthroughs");
        return true;
      }
      if (action === "leavePlan") {
        // Back from the plan stops and keeps a live take first, as the plan's
        // own Back button does, then goes Home.
        void activeAudioCapture.handleBack(() => setActiveWalkthrough(null)).catch(() => setActiveWalkthrough(null));
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  const signInRef = useRef(signIn);
  signInRef.current = signIn;
  const openSignIn = useCallback((next: string | null) => setSignIn({ next }), []);
  const closeSignIn = useCallback(() => setSignIn(null), []);
  useEffect(() => {
    // The phone closed the app during a sign-in: its answer opens the app again.
    if (!PHONE_WEB_SHELL) return;
    void Linking.getInitialURL()
      .then((url) => { if (isSignInAnswer(url ?? null) && !sessionPrincipalRef.current) setSignIn({ next: null }); })
      .catch(() => undefined);
  }, []);

  // Give up on the splash if starting takes too long, rather than hang on it.
  useEffect(() => {
    const timer = setTimeout(hideSplash, 6000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    activeAudioCapture.setRecorder(withVoiceSettings(recorder, USUAL_RECORDING));
  }, [recorder]);

  useEffect(() => keepScreenOnWhilePaused(), []);

  useEffect(() => installMobileCrashReporter(supabase, Platform.OS), []);

  useEffect(() => {
    const applySession = async (nextSession: Session | null) => {
      const version = ++sessionTransitionVersionRef.current;
      const principalChanged = hasSessionPrincipalChanged(
        sessionPrincipalRef.current,
        nextSession,
      );
      if (principalChanged) {
        // Keep any active take before CaptureScreen unmounts on session change (#624).
        // If Stop still fails, OrphanedRecordingBar keeps a Stop control on screen.
        await activeAudioCapture.endTakeForPrincipalChange().catch(() => undefined);
        if (sessionTransitionVersionRef.current !== version) return;
        setActiveWalkthrough(null);
        setSettingsOpen(false);
        setAccountOpen(false);
        setPlace("walkthroughs");
        setShellOffline(false);
        afterSignIn.current = nextSession ? signInRef.current?.next ?? null : null;
        setSignIn(null);
      }
      sessionPrincipalRef.current = sessionPrincipalId(nextSession);
      setSession(nextSession);
    };

    void supabase.auth.getSession().then(async ({ data }) => {
      await applySession(data.session);
    }).catch(() => {
      toast.error("Couldn't restore your session. Sign in again to open your documents.");
    }).finally(() => setLoading(false));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void applySession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      syncCoordinatorRef.current = null;
      return;
    }
    const controller = startSyncCoordinatorController(session.user.id);
    syncCoordinatorRef.current = controller;
    return () => {
      if (syncCoordinatorRef.current === controller) {
        syncCoordinatorRef.current = null;
      }
      controller.stop();
    };
  }, [session?.user.id]);

  // The web screens have opened at it by now; a later start goes Home.
  useEffect(() => {
    afterSignIn.current = null;
  }, [session?.user.id]);

  useEffect(() => {
    if (!session?.access_token) return;
    syncCoordinatorRef.current?.resume();
  }, [session?.user.id, session?.access_token]);

  // A take cut off by the app closing has no playable sound; recovery drops
  // it and this tells the person once (Walkthu #939).
  useEffect(
    () =>
      onUnfinishedTakes((count) => {
        void notice({ title: count === 1 ? "Recording not saved" : "Recordings not saved", message: unfinishedTakesMessage(count) });
      }),
    [],
  );

  const accountName = String(session?.user.user_metadata?.full_name ?? session?.user.user_metadata?.name ?? "").trim();
  const avatar = accountInitials(accountName, session?.user.email);
  const userId = session?.user.id ?? "";

  const recordingBar = useOrphanedTake();
  const backOnlineBar = useBackOnline(Boolean(PHONE_WEB_SHELL && shellOffline && session)) && !recordingBar;

  // Until fonts and the session have settled the splash stays up: nothing to draw.
  if (loading || (!fontsLoaded && !fontError)) return null;

  const toastTop = !session ? 0 : activeWalkthrough ? VIEWER.headerMinHeight : settingsOpen ? 56 : HOME_HEADER_HEIGHT;

  return (
    <GestureHandlerRootView style={styles.home} onLayout={hideSplash}>
      <SafeAreaProvider>
        <StatusBar style={theme === "light" ? "dark" : "light"} />
        <AccountAvatarContext.Provider value={session ? { id: userId, initials: avatar } : null}>
          <OrphanedRecordingBar />
          <TopBarContext.Provider value={recordingBar || backOnlineBar}>
          {backOnlineBar ? (
            <BackOnlineBar
              onOpenFullApp={() => {
                setActiveWalkthrough(null);
                setShellOffline(false);
              }}
            />
          ) : null}
          {!session ? (
            PHONE_WEB_SHELL ? (
              <View style={styles.home}>
                <WebShellScreen key="no-account" session={null} onSignIn={openSignIn} />
                {signIn ? (
                  <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
                    <AuthScreen onClose={closeSignIn} />
                  </View>
                ) : null}
              </View>
            ) : (
              <AuthScreen />
            )
          ) : PHONE_WEB_SHELL && !shellOffline ? (
            <WebShellScreen key={session.user.id} session={session} startPath={afterSignIn.current} onOffline={() => setShellOffline(true)} />
          ) : activeWalkthrough ? (
            <CaptureScreen
              session={session}
              walkthrough={activeWalkthrough}
              onClose={() => setActiveWalkthrough(null)}
            />
          ) : (
            <HomeNavContext.Provider value={{ place, go: setPlace }}>
              <View style={styles.home}>
                <SafeAreaView edges={["left", "right"]} style={styles.homeContent}>
                  {tab === "walkthroughs" ? (
                    <DashboardScreen
                      key={session.user.id}
                      session={session}
                      onOpenWalkthrough={setActiveWalkthrough}
                      avatar={avatar}
                      onAvatar={openAccount}
                      archive={place === "archive"}
                    />
                  ) : tab === "projects" ? (
                    <ProjectsTab key={session.user.id} userId={session.user.id} avatar={avatar} onAvatar={openAccount}
                      onOpenWalkthrough={(walkthrough) => {
                        void markWalkthroughOpened(walkthrough.id);
                        setActiveWalkthrough(walkthrough);
                      }} />
                  ) : (
                    <TemplatesTab key={session.user.id} userId={session.user.id} plan={session.user.app_metadata?.account_plan} avatar={avatar} onAvatar={openAccount} />
                  )}
                </SafeAreaView>
                {/* Survey's phone app Home: the bottom bar (phoneLayout HOME_NAV). */}
                {HOME_NAV === "tabs" ? <TabBar tab={tab} onChange={setPlace} projectsEnabled /> : null}
                {/* Settings opens over Home as Survey's does; Home stays mounted under it (SH-12). */}
                <SettingsTab session={session} visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
                <AccountMenu
                  visible={accountOpen}
                  anchor={accountAnchor}
                  onClose={() => setAccountOpen(false)}
                  avatar={avatar}
                  userId={userId}
                  name={accountName}
                  email={session.user.email ?? ""}
                  archiveOpen={place === "archive" && !settingsOpen}
                  onArchive={() => { setSettingsOpen(false); setPlace("archive"); }}
                  onSettings={() => setSettingsOpen(true)}
                  onConnectedServices={() => void Linking.openURL(settingsLink(mobileAppUrl(), mobileReleaseChannel(), "connected-services"))
                    .catch(() => toast.error("Couldn’t open Connected services. Try again."))}
                  onSignOut={() => void signOutNow()}
                />
              </View>
            </HomeNavContext.Provider>
          )}
          <ToastHost top={toastTop} screen />
          <DialogHost />
          </TopBarContext.Provider>
        </AccountAvatarContext.Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const useStyles = makeStyles((colors) => ({
  home: { flex: 1, backgroundColor: colors.paperDeep },
  homeContent: { flex: 1, width: "100%" as const, alignSelf: "center", maxWidth: 960 },
}));
