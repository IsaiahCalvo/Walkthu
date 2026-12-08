import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, Platform, View } from "react-native";
import { StatusBar } from "expo-status-bar";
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
import { AccountMenu } from "@/components/home";
import { avatarInitials } from "@/phoneLayout";

const MULTI_DEVICE_RECORDING = isMobileFeatureOn("multi-device-recording");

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

  // Android's back button leaves Settings for Home, like its Back arrow.
  useEffect(() => {
    if (!settingsOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setSettingsOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [settingsOpen]);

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

    supabase.auth.getSession().then(async ({ data }) => {
      await applySession(data.session);
      setLoading(false);
    });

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
        Alert.alert(count === 1 ? "Recording not saved" : "Recordings not saved", unfinishedTakesMessage(count));
      }),
    [],
  );

  const accountName = String(session?.user.user_metadata?.full_name ?? session?.user.user_metadata?.name ?? "").trim();
  const avatar = avatarInitials(accountName, session?.user.email);

  function confirmSignOut() {
    Alert.alert("Sign out?", "Documents saved on this device stay here until you sign in again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void supabase.auth.signOut() },
    ]);
  }

  if (loading || (!fontsLoaded && !fontError)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.home}>
      <SafeAreaProvider>
        <StatusBar style="light" />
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
            {settingsOpen ? (
              <SettingsTab session={session} onClose={() => setSettingsOpen(false)} />
            ) : (
              <>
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
                    <ProjectsTab key={session.user.id} avatar={avatar} onAvatar={() => setAccountOpen(true)} />
                  ) : (
                    <TemplatesTab userId={session.user.id} plan={session.user.app_metadata?.account_plan} avatar={avatar} onAvatar={() => setAccountOpen(true)} />
                  )}
                </SafeAreaView>
                {/* Documents, Projects, Templates on every channel, as Survey and the web (KAL-917). */}
                <TabBar tab={tab} onChange={setTab} projectsEnabled />
              </>
            )}
            <AccountMenu
              visible={accountOpen}
              onClose={() => setAccountOpen(false)}
              avatar={avatar}
              name={accountName}
              email={session.user.email ?? ""}
              onSettings={() => setSettingsOpen(true)}
              onSignOut={confirmSignOut}
            />
          </View>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const useStyles = makeStyles((colors) => ({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.paperDeep,
  },
  home: { flex: 1, backgroundColor: colors.paperDeep },
  homeContent: { flex: 1, width: "100%" as const, alignSelf: "center", maxWidth: 960 },
}));
