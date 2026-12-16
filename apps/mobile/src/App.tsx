import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useEffect, useRef, useState } from "react";
import { BackHandler, Platform, View } from "react-native";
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
import { AuthScreen } from "@/features/auth/AuthScreen";
import { DashboardScreen } from "@/features/dashboard/DashboardScreen";
import { CaptureScreen } from "@/features/capture/CaptureScreen";
import { activeAudioCapture } from "@/features/capture/activeAudioCapture";
import { OrphanedRecordingBar } from "@/features/capture/OrphanedRecordingBar";
import { onUnfinishedTakes, unfinishedTakesMessage } from "@/features/capture/unfinishedTakes";
import { startSyncCoordinatorController } from "@/sync/syncCoordinator";
import { TabBar, type HomeTab } from "@/features/shell/TabBar";
import { TemplatesTab } from "@/features/home/TemplatesTab";
import { ProjectsTab } from "@/features/home/ProjectsTab";
import { SettingsTab } from "@/features/home/SettingsTab";
import { AppearanceProvider, makeStyles } from "@/appearance";
import { AccountAvatarContext, AccountMenu } from "@/components/home";
import { accountInitials } from "@/components/avatar";
import { ToastHost, toast } from "@/components/Toast";
import { DialogHost, notice } from "@/components/Dialog";
import { handleBack } from "@/lib/backStack";
import { appBackAction } from "@/lib/appBack";
import { HOME_HEADER, VIEWER } from "@/phoneLayout";

const MULTI_DEVICE_RECORDING = isMobileFeatureOn("multi-device-recording");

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

function AppShell() {
  const styles = useStyles();
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    extension: ".m4a",
    isMeteringEnabled: MULTI_DEVICE_RECORDING,
  });
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeWalkthrough, setActiveWalkthrough] =
    useState<LocalWalkthrough | null>(null);
  const sessionPrincipalRef = useRef<string | null>(null);
  const sessionTransitionVersionRef = useRef(0);
  const syncCoordinatorRef = useRef<ReturnType<
    typeof startSyncCoordinatorController
  > | null>(null);
  const [tab, setTab] = useState<HomeTab>("walkthroughs");
  // Settings opens from the avatar's menu, as in Survey, not from a tab.
  const [accountOpen, setAccountOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
  // then Settings closes or the plan goes Home. Only on Home with nothing
  // open does Back leave the app.
  const backState = useRef({ settingsOpen, plan: activeWalkthrough !== null });
  backState.current = { settingsOpen, plan: activeWalkthrough !== null };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (handleBack()) return true;
      const action = appBackAction(backState.current);
      if (action === "closeSettings") {
        setSettingsOpen(false);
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

  // Give up on the splash if starting takes too long, rather than hang on it.
  useEffect(() => {
    const timer = setTimeout(hideSplash, 6000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    activeAudioCapture.setRecorder(recorder);
  }, [recorder]);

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

  // Until fonts and the session have settled the splash stays up: nothing to draw.
  if (loading || (!fontsLoaded && !fontError)) return null;

  const toastTop = !session ? 0 : activeWalkthrough ? VIEWER.headerMinHeight : settingsOpen ? 56 : HOME_HEADER_HEIGHT;

  return (
    <GestureHandlerRootView style={styles.home} onLayout={hideSplash}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <AccountAvatarContext.Provider value={session ? { id: userId, initials: avatar } : null}>
          <OrphanedRecordingBar />
          {!session ? (
            <AuthScreen />
          ) : activeWalkthrough ? (
            <CaptureScreen
              session={session}
              walkthrough={activeWalkthrough}
              onClose={() => setActiveWalkthrough(null)}
            />
          ) : (
            <View style={styles.home}>
              <SafeAreaView edges={["left", "right"]} style={styles.homeContent}>
                {tab === "walkthroughs" ? (
                  <DashboardScreen
                    key={session.user.id}
                    session={session}
                    onOpenWalkthrough={setActiveWalkthrough}
                    avatar={avatar}
                    onAvatar={() => setAccountOpen(true)}
                  />
                ) : tab === "projects" ? (
                  <ProjectsTab key={session.user.id} userId={session.user.id} onOpenWalkthrough={setActiveWalkthrough} avatar={avatar} onAvatar={() => setAccountOpen(true)} />
                ) : (
                  <TemplatesTab key={session.user.id} userId={session.user.id} plan={session.user.app_metadata?.account_plan} avatar={avatar} onAvatar={() => setAccountOpen(true)} />
                )}
              </SafeAreaView>
              {/* Documents, Projects, Templates on every channel, as Survey and the web (KAL-917). */}
              <TabBar tab={tab} onChange={setTab} projectsEnabled />
              {/* Settings opens over Home as Survey's does; Home stays mounted under it (SH-12). */}
              <SettingsTab session={session} visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
              <AccountMenu
                visible={accountOpen}
                onClose={() => setAccountOpen(false)}
                avatar={avatar}
                userId={userId}
                name={accountName}
                email={session.user.email ?? ""}
                onSettings={() => setSettingsOpen(true)}
                onSignOut={() => void signOutNow()}
              />
            </View>
          )}
          <ToastHost top={toastTop} />
          <DialogHost />
        </AccountAvatarContext.Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const useStyles = makeStyles((colors) => ({
  home: { flex: 1, backgroundColor: colors.paperDeep },
  homeContent: { flex: 1, width: "100%" as const, alignSelf: "center", maxWidth: 960 },
}));
