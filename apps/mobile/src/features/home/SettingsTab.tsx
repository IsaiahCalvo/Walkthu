import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { syncOutbox } from "@/sync/syncQueue";
import { Button, SectionLabel, SheetModal } from "@/components/ui";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { confirmsAccountEmail, deleteMobileAccount } from "@/sync/accountDeletion";
import { StoreLegalLinks } from "@/components/StoreLegalLinks";
import { WalkthroughLogo } from "@/components/WalkthroughLogo";
import { fonts, radii, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { ICON_STROKE, hitPad } from "@/phoneLayout";

function providerName(session: Session) {
  const provider = session.user.app_metadata?.provider;
  if (provider === "google") return "Google";
  if (provider === "azure") return "Microsoft";
  if (provider === "apple") return "Apple";
  return "Email";
}

/** Full screen, opened from the avatar's menu as Survey's Settings is. */
export function SettingsTab({ session, onClose }: { session: Session; onClose: () => void }) {
  const { colors, type, theme } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [syncing, setSyncing] = useState(false);
  const [syncText, setSyncText] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Sync feedback and the delete error glide in instead of shoving what
  // follows (native collapse time, lib/motion.ts).
  const reduceMotion = useReduceMotion();
  useLayoutGlide(syncText ?? "", reduceMotion);
  useLayoutGlide(deleteError ? "delete-error" : "", reduceMotion);
  const email = session.user.email ?? "";
  const deleteConfirmed = confirmsAccountEmail(deleteTyped, email);

  function openDelete() {
    setDeleteTyped("");
    setDeleteError(null);
    setDeleteOpen(true);
  }

  async function deleteAccount() {
    if (!deleteConfirmed || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deleteMobileAccount({ accessToken: session.access_token, confirmation: deleteTyped });
      if (!result.ok) {
        setDeleteError(result.reason);
        return;
      }
      setDeleteOpen(false);
      // The account is gone on the server; drop this device's sign-in too.
      await supabase.auth.signOut({ scope: "local" });
    } finally {
      setDeleting(false);
    }
  }

  async function syncNow() {
    setSyncing(true);
    try {
      const result = await syncOutbox(session.user.id);
      setSyncText(
        result.outcome === "offline"
          ? "Offline. Changes stay on this device until it is back online."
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
    Alert.alert("Sign out?", "Walkthroughs saved on this device stay here until you sign in again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void supabase.auth.signOut() },
    ]);
  }

  const version = Constants.expoConfig?.version ?? "";
  const channel = mobileReleaseChannel();

  return (
    // The inset sits outside the scroller, so the title scrolls away below
    // the clock instead of under it.
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView style={styles.screen} contentContainerStyle={[styles.wrap, {
        paddingTop: 10,
        paddingBottom: insets.bottom + 24,
        paddingLeft: insets.left + 16,
        paddingRight: insets.right + 16,
      }]}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Home"
          hitSlop={hitPad(24)}
          onPress={onClose}
          style={({ pressed }) => [styles.back, pressed && styles.backPressed]}
        >
          <ChevronLeft size={20} color={colors.ink} strokeWidth={ICON_STROKE} />
        </Pressable>
        <Text accessibilityRole="header" style={type.screenTitle}>Settings</Text>
      </View>

      <SectionLabel>Account</SectionLabel>
      <View style={styles.card}>
        <Row label="Signed in as" value={session.user.email ?? "Unknown"} />
        <Row label="With" value={providerName(session)} last />
      </View>

      <SectionLabel>Sync</SectionLabel>
      <View style={[styles.card, styles.pad]}>
        <Text style={type.body}>
          Nodes, notes, photos and recordings save on this device first and send to the web when the device is online.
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

      <StoreLegalLinks />

      <Button label="Sign out" kind="danger" onPress={signOut} style={styles.signOut} />
      <Button label="Delete account" kind="quiet" onPress={openDelete} />

      <SheetModal
        visible={deleteOpen}
        title="Delete account"
        hideDone
        onClose={() => setDeleteOpen(false)}
        footer={
          <View style={styles.deleteActions}>
            <Button label="Cancel" kind="quiet" onPress={() => setDeleteOpen(false)} />
            <Button
              label={deleting ? "Deleting…" : "Delete account"}
              kind="danger"
              disabled={!deleteConfirmed || deleting}
              onPress={() => void deleteAccount()}
            />
          </View>
        }
      >
        <Text style={type.body}>
          This deletes the account {email ? `${email} ` : ""}for good, with the walkthroughs and files it owns. It is
          the same account you use for Survey, so you can no longer sign in there either. Changes on this device that
          have not synced are lost too. This can't be undone.
        </Text>
        <Text style={type.meta}>Type {email || "your email"} to confirm.</Text>
        <TextInput
          accessibilityLabel="Type your email to confirm"
          value={deleteTyped}
          onChangeText={(text) => {
            setDeleteTyped(text);
            setDeleteError(null);
          }}
          placeholder="Your email"
          placeholderTextColor={colors.inkMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          keyboardAppearance={theme}
          style={styles.deleteInput}
        />
        {deleteError ? <Text style={styles.deleteError}>{deleteError}</Text> : null}
      </SheetModal>
      </ScrollView>
    </View>
  );
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const { type } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <Text style={type.meta}>{label}</Text>
      <Text style={[type.body, styles.rowValue]}>
        {value}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  wrap: { width: "100%", maxWidth: 640, alignSelf: "center", gap: 16 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: -4 },
  back: { width: 24, height: 28, alignItems: "center", justifyContent: "center" },
  backPressed: { transform: [{ scale: 0.88 }] },
  card: { borderWidth: 1, borderColor: colors.rule, borderRadius: radii.card, backgroundColor: colors.paper },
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
  deleteActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  deleteInput: {
    height: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paper,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  deleteError: { fontFamily: fonts.regular, fontSize: 13, color: colors.dangerText },
}));
