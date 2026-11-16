import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { GeistMono_400Regular } from "@expo-google-fonts/geist-mono/400Regular";
import { GeistMono_500Medium } from "@expo-google-fonts/geist-mono/500Medium";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { installMobileCrashReporter } from "@/lib/crashReporter";
import {
  hasSessionPrincipalChanged,
  sessionPrincipalId,
} from "@/lib/sessionPrincipal";
import type { LocalWalkthrough } from "@/storage/localDatabase";
import { AuthScreen } from "@/features/auth/AuthScreen";
import { DashboardScreen } from "@/features/dashboard/DashboardScreen";
import { CaptureScreen } from "@/features/capture/CaptureScreen";
import { startSyncCoordinator } from "@/sync/syncCoordinator";
import { TabBar, type HomeTab } from "@/features/shell/TabBar";
import { TemplatesTab } from "@/features/home/TemplatesTab";
import { SettingsTab } from "@/features/home/SettingsTab";
import { AppearanceProvider, makeStyles, useTheme } from "@/appearance";

export default function App() {
  return (
    <AppearanceProvider>
      <AppShell />
    </AppearanceProvider>
  );
}

function AppShell() {
  const { theme } = useTheme();
  const styles = useStyles();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeWalkthrough, setActiveWalkthrough] =
    useState<LocalWalkthrough | null>(null);
  const sessionPrincipalRef = useRef<string | null>(null);
  const [tab, setTab] = useState<HomeTab>("walkthroughs");
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    GeistMono_400Regular,
    GeistMono_500Medium,
  });

  useEffect(() => installMobileCrashReporter(supabase, Platform.OS), []);

  useEffect(() => {
    const applySession = (nextSession: Session | null) => {
      if (hasSessionPrincipalChanged(sessionPrincipalRef.current, nextSession)) {
        setActiveWalkthrough(null);
      }
      sessionPrincipalRef.current = sessionPrincipalId(nextSession);
      setSession(nextSession);
    };

    supabase.auth.getSession().then(({ data }) => {
      applySession(data.session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      applySession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    return startSyncCoordinator(session.user.id);
  }, [session?.user.id]);

  if (loading || (!fontsLoaded && !fontError)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={theme === "light" ? "dark" : "light"} />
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
          <View style={styles.home}>
            {tab === "walkthroughs" ? (
              <DashboardScreen
                key={session.user.id}
                session={session}
                onOpenWalkthrough={setActiveWalkthrough}
              />
            ) : tab === "templates" ? (
              <TemplatesTab userId={session.user.id} />
            ) : (
              <SettingsTab session={session} />
            )}
          </View>
          <TabBar tab={tab} onChange={setTab} />
        </View>
      )}
    </SafeAreaProvider>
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
}));
