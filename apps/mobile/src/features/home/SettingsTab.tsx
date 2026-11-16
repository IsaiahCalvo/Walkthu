import { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { syncOutbox } from "@/sync/syncQueue";
import { Button, SectionLabel } from "@/components/ui";
import { WalkthroughLogo } from "@/components/WalkthroughLogo";
import { colors, fonts, radius, type } from "@/theme";

function providerName(session: Session) {
  const provider = session.user.app_metadata?.provider;
  if (provider === "google") return "Google";
  if (provider === "azure") return "Microsoft";
  return "Email";
}

export function SettingsTab({ session }: { session: Session }) {
  const insets = useSafeAreaInsets();
  const [syncing, setSyncing] = useState(false);
  const [syncText, setSyncText] = useState<string | null>(null);

  async function syncNow() {
    setSyncing(true);
    try {
      const result = await syncOutbox(session.user.id);
      setSyncText(
        result.outcome === "offline"
          ? "Offline. Changes stay on this phone until it is back online."
          : result.failed + result.deadLettered > 0
            ? "Some changes could not sync yet. They stay queued."
            : `Up to date. ${result.synced} change${result.synced === 1 ? "" : "s"} sent.`,
      );
    } catch {
      setSyncText("Could not sync. Changes stay queued.");
    } finally {
      setSyncing(false);
    }
  }

  function signOut() {
    Alert.alert("Sign out?", "Walkthroughs saved on this phone stay here until you sign in again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void supabase.auth.signOut() },
    ]);
  }

  const version = Constants.expoConfig?.version ?? "";
  const channel = mobileReleaseChannel();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 10 }]}
    >
      <Text style={type.screenTitle}>Settings</Text>

      <SectionLabel>Account</SectionLabel>
      <View style={styles.card}>
        <Row label="Signed in as" value={session.user.email ?? "Unknown"} />
        <Row label="With" value={providerName(session)} last />
      </View>

      <SectionLabel>Sync</SectionLabel>
      <View style={[styles.card, styles.pad]}>
        <Text style={type.body}>
          Nodes, notes, photos and recordings save on this phone first and send to the web when there is signal.
        </Text>
        {syncText ? <Text style={[type.meta, { color: colors.inkSoft }]}>{syncText}</Text> : null}
        <Button label={syncing ? "Syncing…" : "Sync now"} onPress={() => void syncNow()} disabled={syncing} />
      </View>

      <SectionLabel>About</SectionLabel>
      <View style={styles.card}>
        <View style={[styles.pad, styles.logo]}>
          <WalkthroughLogo size={24} color={colors.ink} />
        </View>
        <Row label="Version" value={`${version}${channel === "stable" ? "" : ` · ${channel}`}`} last />
      </View>

      <Button label="Sign out" kind="danger" onPress={signOut} style={styles.signOut} />
    </ScrollView>
  );
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <Text style={type.meta}>{label}</Text>
      <Text style={[type.body, styles.rowValue]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  wrap: { paddingHorizontal: 16, paddingBottom: 32, gap: 16 },
  card: { borderWidth: 1, borderColor: colors.rule, borderRadius: radius, backgroundColor: colors.paper },
  pad: { padding: 14, gap: 12 },
  logo: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.rule },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.rule },
  rowValue: { flexShrink: 1, color: colors.ink, fontFamily: fonts.medium },
  signOut: { marginTop: 8 },
});
