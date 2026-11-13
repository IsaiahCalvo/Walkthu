import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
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

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeWalkthrough, setActiveWalkthrough] =
    useState<LocalWalkthrough | null>(null);
  const sessionPrincipalRef = useRef<string | null>(null);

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

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      {!session ? (
        <AuthScreen />
      ) : activeWalkthrough ? (
        <CaptureScreen
          session={session}
          walkthrough={activeWalkthrough}
          onClose={() => setActiveWalkthrough(null)}
        />
      ) : (
        <DashboardScreen
          key={session.user.id}
          session={session}
          onOpenWalkthrough={setActiveWalkthrough}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f7f8fa",
  },
});
