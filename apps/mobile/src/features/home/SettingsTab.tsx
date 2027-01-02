import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { CreditCard, ExternalLink, Link, Mic, ShieldCheck, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import type { Session } from "@supabase/supabase-js";
import { useScreenTop } from "@/components/screenTop";
import { supabase } from "@/lib/supabase";
import { mobileAppUrl } from "@/lib/env";
import { connectedServices, linkedProviders, settingsLink, webSettings, type WebSettingsTab } from "./settingsLinks";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { confirmSignOut } from "@/features/auth/accountActions";
import { settingsSyncMessage } from "@/features/dashboard/dashboardRefresh";
import { syncOutbox } from "@/sync/syncQueue";
import { Button, SheetModal } from "@/components/ui";
import { TextField } from "@/components/TextField";
import { Avatar } from "@/components/home";
import { SurveyIcon } from "@/components/SurveyIcon";
import { accountDisplayName, accountInitials } from "@/components/avatar";
import { notice } from "@/components/dialogStore";
import { DIALOG_SCALE, EASE_IN, EASE_OUT, MOTION_MS, PRESS_SCALE, useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { useBackLayer } from "@/lib/backStack";
import { haptics } from "@/lib/haptics";
import { isSheetDrag, sheetReleaseAction, sheetSpringConfig } from "@/lib/sheetGesture";
import { confirmsAccountEmail, deleteMobileAccount } from "@/sync/accountDeletion";
import { StoreLegalLinks, openInApp } from "@/components/StoreLegalLinks";
import { WalkthroughLogo } from "@/components/WalkthroughLogo";
import { accountExportDoneText, type ExportProgress } from "@walkthrough/shared";
import { accountsUrl } from "../../../../web/src/vendor/survey-home/kalvoeAccounts";
import { runDownloadMyData } from "./accountExport";
import { fonts, radii } from "@/theme";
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

/** The icon of each section, by its name in Survey's list. */
function SectionIcon({ name, size, color }: { name: (typeof webSettings)[number]["icon"]; size: number; color: string }) {
  if (name === "settings" || name === "node" || name === "sync") return <SurveyIcon name={name} size={size} color={color} strokeWidth={ICON_STROKE} />;
  const Lucide = name === "shieldCheck" ? ShieldCheck : name === "mic" ? Mic : name === "formatHyperlink" ? Link : CreditCard;
  return <Lucide size={size} color={color} strokeWidth={ICON_STROKE} />;
}

/**
 * Survey's phone Settings (AccountSettings.css): a full-screen page on the
 * panel colour, opened from the avatar's menu. A header with "Settings" and an
 * X, every section down the left at once (KAL-1088: Survey's settingsRail.css),
 * and the chosen section beside them with ground wells. It opens as Survey's dialogs do, fading and growing from 98%
 * over 150ms, and leaves over 120ms; Home stays mounted underneath. The X,
 * Android Back, the screen reader's escape and a pull down on the header past
 * 82pt close it.
 */
export function SettingsTab({
  session,
  onClose,
  visible = true,
  exportData = runDownloadMyData,
}: {
  session: Session;
  onClose: () => void;
  visible?: boolean;
  /** Tests pass their own; the app uses Survey's export (accountExport.ts). */
  exportData?: (onProgress: (progress: ExportProgress) => void) => ReturnType<typeof runDownloadMyData>;
}) {
  const { colors, type, appearance, setAppearance } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const top = useScreenTop();
  const reduceMotion = useReduceMotion();
  // An upright phone gets a slim rail, the icon over its words; one on its side, words beside the icon.
  const upright = useWindowDimensions().width <= 640;
  const [section, setSection] = useState<WebSettingsTab>("general");
  const opening = useRef(false);
  const [openingTab, setOpeningTab] = useState<WebSettingsTab | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncText, setSyncText] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // null, or { done, total } while "Download my data" runs (Survey's exportProgress).
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportNote, setExportNote] = useState<{ kind: "done" | "error"; text: string } | null>(null);
  // Sync feedback and the delete error glide in instead of shoving what
  // follows (native collapse time, lib/motion.ts).
  useLayoutGlide(syncText ?? "", reduceMotion);
  useLayoutGlide(deleteError ? "delete-error" : "", reduceMotion);
  useLayoutGlide(exportNote?.text ?? "", reduceMotion);
  const email = session.user.email ?? "";
  const deleteConfirmed = confirmsAccountEmail(deleteTyped, email);
  const name = String(session.user.user_metadata?.full_name ?? session.user.user_metadata?.name ?? "").trim();

  // The page's own arrival and leaving (a dialog's), and the header pull.
  const [mounted, setMounted] = useState(visible);
  const [progress] = useState(() => new Animated.Value(0));
  const [pull] = useState(() => new Animated.Value(0));
  const [swap] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (visible) {
      setMounted(true);
      pull.setValue(0);
      Animated.timing(progress, { toValue: 1, duration: reduceMotion ? 0 : MOTION_MS.dialog, easing: EASE_OUT, useNativeDriver: true }).start();
      return;
    }
    Animated.timing(progress, { toValue: 0, duration: reduceMotion ? 0 : MOTION_MS.dialogExit, easing: EASE_IN, useNativeDriver: true }).start(
      ({ finished }) => {
        if (!finished) return;
        setMounted(false);
        setSection("general");
      },
    );
    // reduceMotion is read when the page opens or closes, not watched.
  }, [visible, progress, pull]);
  useBackLayer(visible, onClose);
  const latest = useRef({ onClose, reduceMotion });
  latest.current = { onClose, reduceMotion };
  const [headerPan] = useState(() => {
    const settle = (vy: number) => {
      if (latest.current.reduceMotion) pull.setValue(0);
      else Animated.spring(pull, { ...sheetSpringConfig(vy), useNativeDriver: true }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 0 && isSheetDrag(g.dx, g.dy),
      onPanResponderGrant: () => pull.stopAnimation(),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => pull.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (sheetReleaseAction(Math.max(0, g.dy), g.vy) === "close") latest.current.onClose();
        else settle(g.vy);
      },
      onPanResponderTerminate: () => settle(0),
    });
  });

  function choose(next: WebSettingsTab) {
    if (next === section) return;
    haptics.selection();
    setSection(next);
    swap.setValue(reduceMotion ? 1 : 0);
    Animated.timing(swap, { toValue: 1, duration: reduceMotion ? 0 : MOTION_MS.state, easing: EASE_OUT, useNativeDriver: true }).start();
  }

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
        haptics.error();
        setDeleteError(result.reason);
        return;
      }
      haptics.success();
      setDeleteOpen(false);
      // The account is gone on the server; drop this device's sign-in too.
      const { error } = await supabase.auth.signOut({ scope: "local" }).catch(() => ({ error: true }));
      if (error) void notice({ title: "Account deleted", message: "Close Walkthru and reopen it to finish signing out." });
    } catch {
      haptics.error();
      setDeleteError("Could not complete the request. Check your connection and try again.");
    } finally {
      setDeleting(false);
    }
  }

  async function downloadMyData() {
    if (exportProgress) return;
    setExportNote(null);
    setExportProgress({ done: 0, total: 0 });
    try {
      const result = await exportData((progress) => setExportProgress(progress));
      if (result) {
        setExportNote({ kind: "done", text: accountExportDoneText(result) });
        haptics.success();
      }
    } catch (err) {
      setExportNote({ kind: "error", text: (err instanceof Error && err.message) || "Your data couldn’t be downloaded." });
      haptics.error();
    } finally {
      setExportProgress(null);
    }
  }

  async function syncNow() {
    setSyncing(true);
    try {
      const result = await syncOutbox(session.user.id);
      setSyncText(settingsSyncMessage(result));
      haptics.success();
    } catch {
      setSyncText("Could not sync. Changes stay queued.");
      haptics.error();
    } finally {
      setSyncing(false);
    }
  }

  async function openSettings(tab: WebSettingsTab) {
    if (opening.current) return;
    opening.current = true;
    setOpeningTab(tab);
    try {
      await openInApp(settingsLink(mobileAppUrl(), mobileReleaseChannel(), tab), colors);
    } finally {
      setOpeningTab(null);
      opening.current = false;
    }
  }

  const version = Constants.expoConfig?.version ?? "";
  const channel = mobileReleaseChannel();
  const linked = linkedProviders(session.user);
  const plan = typeof session.user.app_metadata?.account_plan === "string" ? session.user.app_metadata.account_plan : "";

  if (!mounted && !visible) return null;

  const webButton = (tab: WebSettingsTab, label = "Open on the web") => (
    <Button
      label={label}
      busy={openingTab === tab}
      disabled={openingTab !== null && openingTab !== tab}
      icon={<ExternalLink size={16} color={colors.inkSoft} strokeWidth={ICON_STROKE} />}
      onPress={() => void openSettings(tab)}
    />
  );
  const onTheWeb = (tab: WebSettingsTab, what: string) => (
    <View style={styles.well}>
      <Text style={type.body}>{what} are set in Walkthru on the web. Check that you’re signed in to the same account there.</Text>
      {webButton(tab)}
    </View>
  );

  return (
    <Animated.View
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
      pointerEvents={visible ? "auto" : "none"}
      style={[
        styles.page,
        {
          opacity: progress,
          transform: [
            { translateY: pull },
            { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [DIALOG_SCALE, 1] }) },
          ],
        },
      ]}
    >
      <View {...headerPan.panHandlers} style={[styles.header, { paddingTop: top + 14, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        <Text accessibilityRole="header" style={styles.title}>Settings</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close settings"
          hitSlop={hitPad(24)}
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && !reduceMotion && { transform: [{ scale: PRESS_SCALE }] }]}
        >
          <X size={20} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
        </Pressable>
      </View>
      <View style={styles.beside}>
      <View
        accessibilityRole="tablist"
        style={[styles.rail, upright ? styles.railUpright : styles.railWide, { paddingLeft: insets.left + 4, paddingBottom: insets.bottom + 6 }]}
      >
        {webSettings.map(({ tab, label, icon }) => {
          const chosen = tab === section;
          return (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: chosen }}
              accessibilityLabel={label}
              onPress={() => choose(tab)}
              style={({ pressed }) => [styles.railItem, upright ? styles.railItemUpright : styles.railItemWide, chosen && styles.railItemChosen, pressed && styles.railItemPressed]}
            >
              <SectionIcon name={icon} size={upright ? 20 : 16} color={chosen ? colors.ink : colors.inkMuted} />
              <Text style={[styles.railLabel, upright ? styles.railLabelUpright : styles.railLabelWide, chosen && styles.railLabelChosen]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Animated.View style={[styles.body, { opacity: swap }]}>
        <ScrollView
          contentContainerStyle={[styles.wrap, { paddingBottom: insets.bottom + 24, paddingRight: insets.right + 14 }]}
        >
          {section === "general" ? (
            <>
              <Text style={styles.sectionLabel}>Profile</Text>
              <View style={styles.well}>
                <View style={styles.profile}>
                  <Avatar id={session.user.id} initials={accountInitials(name, email)} size={40} />
                  <View style={styles.profileText}>
                    <Text style={styles.profileName} numberOfLines={1}>{accountDisplayName(name, email)}</Text>
                    <Text style={type.meta}>{email || "Unknown"}</Text>
                  </View>
                </View>
                {webButton("general", "Edit profile on the web")}
              </View>

              {/* KAL-907: the same Appearance row as Survey's, Plot's and the web's. */}
              <Text style={styles.sectionLabel}>Appearance</Text>
              <View style={styles.well}>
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

              <Text style={styles.sectionLabel}>About</Text>
              <View style={[styles.well, styles.flush]}>
                <View style={[styles.pad, styles.logo]}>
                  <WalkthroughLogo size={24} color={colors.ink} />
                </View>
                <Row label="Version" value={`${version}${channel === "stable" ? "" : ` · ${channel}`}`} last />
              </View>

              <StoreLegalLinks />

              <Text style={styles.sectionLabel}>Account</Text>
              <View style={[styles.well, styles.flush]}>
                {/* KAL-907: Survey's and the web's row, in the same words. */}
                <AccountRow
                  label="Your data"
                  note="One ZIP file with your walkthroughs, plans, notes, photos and audio, your Survey documents, your Plot jobs, and account details."
                  status={exportNote ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      accessibilityRole={exportNote.kind === "error" ? "alert" : undefined}
                      style={[type.meta, exportNote.kind === "error" ? styles.exportError : styles.exportDone]}
                    >
                      {exportNote.text}
                    </Text>
                  ) : null}
                >
                  <Button
                    label={exportProgress === null
                      ? "Download my data"
                      : exportProgress.total
                        ? `Downloading files ${exportProgress.done} of ${exportProgress.total}…`
                        : "Gathering your data…"}
                    busy={exportProgress !== null}
                    onPress={() => void downloadMyData()}
                  />
                </AccountRow>
                <AccountRow label="Sign out" note={`Signed in with ${providerName(session)}.`}>
                  <Button label="Sign out" onPress={() => void confirmSignOut()} />
                </AccountRow>
                <AccountRow label="Delete account" note="Deletes the account and everything it owns." last>
                  <Button label="Delete account" kind="dangerQuiet" onPress={openDelete} />
                </AccountRow>
              </View>
            </>
          ) : section === "security" ? (
            <View style={[styles.well, styles.flush]}>
              <AccountRow label="Password" note="One password for Survey, Walkthru and Plot.">
                <Button label="Change" onPress={() => void openInApp(accountsUrl("password", { returnTo: mobileAppUrl() }), colors)} />
              </AccountRow>
              <AccountRow
                label="Passkeys and two-step sign-in"
                note="Sign in with your face or finger, and ask for a code after your password."
                last
              >
                <Button label="Manage" onPress={() => void openInApp(accountsUrl("security", { returnTo: mobileAppUrl() }), colors)} />
              </AccountRow>
            </View>
          ) : section === "sync" ? (
            <View style={styles.well}>
              <Text style={type.body}>
                Nodes, notes, photos and recordings save on this device first and send to the web when the device is online.
              </Text>
              {syncText ? <Text accessibilityLiveRegion="polite" style={[type.meta, { color: colors.inkSoft }]}>{syncText}</Text> : null}
              <Button label={syncing ? "Syncing…" : "Sync now"} busy={syncing} onPress={() => void syncNow()} />
            </View>
          ) : section === "nodes" ? (
            onTheWeb("nodes", "Node settings")
          ) : section === "capture" ? (
            onTheWeb("capture", "Capture & Audio settings")
          ) : section === "connected-services" ? (
            <View style={[styles.well, styles.flush]}>
              {connectedServices.map(({ provider, label }, index) => (
                <AccountRow
                  key={provider}
                  label={label}
                  note={provider === "email" ? (linked.has("email") ? email : "Not set up") : linked.has(provider) ? "Linked" : "Not linked"}
                  last={index === connectedServices.length - 1}
                >
                  <Button
                    label="Manage"
                    busy={openingTab === "connected-services"}
                    disabled={openingTab !== null && openingTab !== "connected-services"}
                    onPress={() => void openSettings("connected-services")}
                  />
                </AccountRow>
              ))}
            </View>
          ) : (
            <View style={styles.well}>
              {/* The plan by name only: the store apps sell nothing and link to nothing sold outside them. */}
              <Row label="Plan" value={plan ? plan.charAt(0).toUpperCase() + plan.slice(1) : "Not known yet"} last />
            </View>
          )}
        </ScrollView>
      </Animated.View>
      </View>

      <SheetModal
        visible={deleteOpen}
        title="Delete account"
        hideDone
        closeButton={false}
        onClose={() => { if (!deleting) setDeleteOpen(false); }}
        footer={
          <View style={styles.deleteActions}>
            <Button label="Cancel" disabled={deleting} onPress={() => setDeleteOpen(false)} />
            <Button
              label={deleting ? "Deleting…" : "Delete account"}
              kind="danger"
              busy={deleting}
              disabled={!deleteConfirmed}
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
        <TextField
          accessibilityLabel="Type your email to confirm"
          value={deleteTyped}
          busy={deleting}
          onChangeText={(text) => {
            setDeleteTyped(text);
            setDeleteError(null);
          }}
          placeholder="Your email"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
        />
        {deleteError ? <Text style={styles.deleteError}>{deleteError}</Text> : null}
      </SheetModal>
    </Animated.View>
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

/** Survey's account rows: words on the left, one button on the right. */
function AccountRow({ label, note, status, last, children }: {
  label: string;
  note?: string;
  /** A result line under the note (Your data's saved or error words). */
  status?: ReactNode;
  last?: boolean;
  children: ReactNode;
}) {
  const { type } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <View style={styles.rowWords}>
        <Text style={styles.rowLabel}>{label}</Text>
        {note ? <Text style={type.meta}>{note}</Text> : null}
        {status}
      </View>
      {children}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  // Survey's phone Settings is the panel colour, over everything, with Home under it.
  page: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 60, elevation: 30, backgroundColor: colors.paper },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
  },
  title: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, letterSpacing: -0.54, color: colors.ink },
  close: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  beside: { flex: 1, flexDirection: "row" },
  // Survey's settingsRail.css: nothing scrolls, the rows share the height there is.
  rail: { flexGrow: 0, flexShrink: 0, gap: 2, paddingTop: 6, paddingRight: 4, borderRightWidth: 1, borderColor: colors.rule, backgroundColor: colors.paperDeep },
  railUpright: { minWidth: 84 },
  railWide: { minWidth: 200 },
  railItem: { flexShrink: 1, alignItems: "center", borderRadius: radii.control },
  railItemUpright: { flexGrow: 1, flexBasis: 0, maxHeight: 64, width: 75, justifyContent: "center", gap: 4, paddingHorizontal: 2 },
  railItemWide: { flexBasis: 44, flexDirection: "row", gap: 10, paddingHorizontal: 10 },
  railItemChosen: { backgroundColor: colors.paperRaised2 },
  railItemPressed: { backgroundColor: colors.pressed },
  railLabel: { fontFamily: fonts.medium, color: colors.inkMuted },
  railLabelUpright: { fontSize: 11, lineHeight: 12, textAlign: "center" },
  railLabelWide: { flexShrink: 1, fontSize: 13, lineHeight: 16 },
  railLabelChosen: { color: colors.ink },
  body: { flex: 1 },
  wrap: { width: "100%", maxWidth: 640, alignSelf: "center", gap: 12, paddingTop: 16, paddingLeft: 14 },
  sectionLabel: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.inkMuted, marginTop: 4 },
  // Fields and groups sit in ground wells on the panel page.
  well: { borderWidth: 1, borderColor: colors.rule, borderRadius: radii.card, backgroundColor: colors.paperDeep, padding: 14, gap: 12 },
  flush: { padding: 0, gap: 0 },
  pad: { padding: 14, gap: 12 },
  profile: { flexDirection: "row", alignItems: "center", gap: 12 },
  profileText: { flex: 1, minWidth: 0, gap: 2 },
  profileName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  logo: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.rule },
  row: {
    flexDirection: "row",
    // Beside the slim rail a button too wide to stand by its words goes under them.
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 16,
    rowGap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.rule },
  rowValue: { flexShrink: 1, color: colors.ink, fontFamily: fonts.medium },
  rowWords: { flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 0, gap: 2 },
  rowLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  deleteActions: { flex: 1, flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  deleteError: { fontFamily: fonts.regular, fontSize: 13, color: colors.dangerText },
  exportDone: { color: colors.inkSoft, marginTop: 4 },
  exportError: { color: colors.dangerText, marginTop: 4 },
  // The web's Settings segment (Survey's ButtonGroup): one edge line round
  // the row, a line between picks, the chosen pick raised-2 in full ink.
  segment: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radii.control,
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
