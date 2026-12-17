import { useRef, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ChevronLeft, ExternalLink } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { mobileAppUrl } from "@/lib/env";
import { settingsLink, webSettings, type WebSettingsTab } from "./settingsLinks";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { confirmSignOut } from "@/features/auth/accountActions";
import { settingsSyncMessage } from "@/features/dashboard/dashboardRefresh";
import { syncOutbox } from "@/sync/syncQueue";
import { Button, SectionLabel, SheetModal } from "@/components/ui";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { confirmsAccountEmail, deleteMobileAccount } from "@/sync/accountDeletion";
import { StoreLegalLinks } from "@/components/StoreLegalLinks";
import { WalkthroughLogo } from "@/components/WalkthroughLogo";
import { fonts, radii, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { ICON_STROKE, hitPad } from "@/phoneLayout";
import { APPEARANCE_OPTIONS } from "@/lib/appearance";

function providerName(session: Session) {
  const provider = session.user.app_metadata?.provider;
  if (provider === "google") return "Google";
  if (provider === "azure") return "Microsoft";
  if (provider === "apple") return "Apple";
  return "Email";
}

/** Full screen, opened from the avatar's menu as Survey's Settings is. */
export function SettingsTab({ session, onClose }: { session: Session; onClose: () => void }) {
  const { colors, type, theme, appearance, setAppearance } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const opening = useRef(false);
  const [openingTab, setOpeningTab] = useState<WebSettingsTab | null>(null);
  const [linkFailure, setLinkFailure] = useState(false);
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
      const { error } = await supabase.auth.signOut({ scope: "local" }).catch(() => ({ error: true }));
      if (error) Alert.alert("Account deleted", "Close Walkthru and reopen it to finish signing out.");
    } catch {
      setDeleteError("Could not complete the request. Check your connection and try again.");
    } finally {
      setDeleting(false);
    }
  }

  async function syncNow() {
    setSyncing(true);
    try {
      const result = await syncOutbox(session.user.id);
      setSyncText(settingsSyncMessage(result));
    } catch {
      setSyncText("Could not sync. Changes stay queued.");
    } finally {
      setSyncing(false);
    }
  }

  async function openSettings(tab: WebSettingsTab) {
    if (opening.current) return;
    opening.current = true;
    setLinkFailure(false);
    setOpeningTab(tab);
    try {
      await Linking.openURL(settingsLink(mobileAppUrl(), mobileReleaseChannel(), tab));
    } catch {
      setLinkFailure(true);
    } finally {
      setOpeningTab(null);
      opening.current = false;
    }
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

      {/* KAL-907: the same Appearance row as Survey's, Plot's and the web's. */}
      <SectionLabel>Appearance</SectionLabel>
      <View style={[styles.card, styles.pad]}>
        <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
          {APPEARANCE_OPTIONS.map((option, index) => {
            const selected = option.value === appearance;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setAppearance(option.value)}
                style={({ pressed }) => [
                  styles.segmentItem,
                  index > 0 && styles.segmentDivider,
                  selected && styles.segmentSelected,
                  pressed && !selected && styles.segmentPressed,
                ]}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={type.meta}>Match system follows your device. Saved on this device, not on your account.</Text>
      </View>

      <SectionLabel>Sync</SectionLabel>
      <View style={[styles.card, styles.pad]}>
        <Text style={type.body}>
          Nodes, notes, photos and recordings save on this device first and send to the web when the device is online.
        </Text>
        {syncText ? <Text accessibilityLiveRegion="polite" style={[type.meta, { color: colors.inkSoft }]}>{syncText}</Text> : null}
        <Button label={syncing ? "Syncing…" : "Sync now"} onPress={() => void syncNow()} disabled={syncing} />
      </View>

      <SectionLabel>Settings on the web</SectionLabel>
      <View style={[styles.card, styles.pad]}>
        <Text style={type.body}>These open Walkthru in your browser. Check that you’re signed in to the same account.</Text>
        {webSettings.map(({ tab, label }) => (
          <Button
            key={tab}
            label={openingTab === tab ? "Opening…" : label}
            icon={<ExternalLink size={16} color={colors.inkSoft} strokeWidth={ICON_STROKE} />}
            disabled={openingTab !== null}
            onPress={() => void openSettings(tab)}
          />
        ))}
        {linkFailure ? (
          <Text accessibilityRole="alert" style={type.body}>Could not open the browser. Tap a setting to try again.</Text>
        ) : null}
      </View>

      <SectionLabel>About</SectionLabel>
      <View style={styles.card}>
        <View style={[styles.pad, styles.logo]}>
          <WalkthroughLogo size={24} color={colors.ink} />
        </View>
        <Row label="Version" value={`${version}${channel === "stable" ? "" : ` · ${channel}`}`} last />
      </View>

      <StoreLegalLinks />

      <Button label="Sign out" kind="danger" onPress={confirmSignOut} style={styles.signOut} />
      <Button label="Delete account" kind="quiet" onPress={openDelete} />

      <SheetModal
        visible={deleteOpen}
        title="Delete account"
        hideDone
        onClose={() => { if (!deleting) setDeleteOpen(false); }}
        footer={
          <View style={styles.deleteActions}>
            <Button label="Cancel" kind="quiet" disabled={deleting} onPress={() => setDeleteOpen(false)} />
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
          editable={!deleting}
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
  // The web's Settings segment (Survey's ButtonGroup): one edge line round
  // the row, a line between picks, the chosen pick raised-2 in full ink.
  segment: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    overflow: "hidden",
    backgroundColor: colors.paper,
  },
  segmentItem: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  segmentDivider: { borderLeftWidth: 1, borderColor: colors.ruleStrong },
  segmentSelected: { backgroundColor: colors.paperRaised2 },
  segmentPressed: { backgroundColor: colors.pressed },
  segmentText: { fontFamily: fonts.medium, fontSize: 14, color: colors.inkSoft },
  segmentTextSelected: { fontFamily: fonts.semibold, color: colors.ink },
}));
