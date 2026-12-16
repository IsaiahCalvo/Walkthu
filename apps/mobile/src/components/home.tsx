// The parts of Survey's phone Home that every Walkthru Home tab shares: the
// two-row header, the search field, the one rounded list panel, the empty
// state and the avatar's account menu. Numbers come from src/phoneLayout.ts.
import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { CircleHelp, Search, X } from "lucide-react-native";
import { fonts, radii, shadows } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { EASE_IN, EASE_OUT, MENU_SHIFT, PRESS_SCALE, enterMs, exitMs, useReduceMotion } from "@/lib/motion";
import { useBackLayer } from "@/lib/backStack";
import { HOME_HEADER, ICON_STROKE, LIST_PANEL, SHEET, hitPad } from "@/phoneLayout";
import { SIGN_OUT_QUESTION } from "@/features/auth/accountActions";
import { SurveyIcon } from "./SurveyIcon";
import { accountDisplayName, userColorFill, USER_INITIALS_INK } from "./avatar";
import { notice } from "./dialogStore";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/**
 * Survey's Home header: row one is the title, its count and your avatar;
 * row two (children) holds the search, sort and the main button.
 */
export function HomeHeader({
  title,
  count,
  avatar,
  onAvatar,
  titleAction,
  children,
}: {
  title: string;
  count?: string;
  avatar: string;
  onAvatar: () => void;
  titleAction?: ReactNode;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const account = useContext(AccountAvatarContext);
  const reduced = useReduceMotion();
  return (
    <View style={[styles.header, { paddingTop: insets.top + HOME_HEADER.paddingVertical }]}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {count ? <Text style={styles.count}>{count}</Text> : null}
        </View>
        {titleAction}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Account"
          hitSlop={hitPad(HOME_HEADER.avatar)}
          onPress={onAvatar}
          style={({ pressed }) => [pressed && !reduced && { transform: [{ scale: PRESS_SCALE }] }]}
        >
          <Avatar id={account?.id ?? avatar} initials={account?.initials ?? avatar} size={HOME_HEADER.avatar} />
        </Pressable>
      </View>
      {children ? <View style={[styles.headerRow, styles.headerRowTwo]}>{children}</View> : null}
    </View>
  );
}

/** Survey's Home search: 28px, panel fill, edge border, 16px typed text so iOS doesn't zoom. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  compact = false,
}: {
  compact?: boolean;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
}) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.search}>
      {!compact && <Search size={13} color={colors.inkMuted} strokeWidth={ICON_STROKE} />}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={compact ? "Search" : placeholder}
        placeholderTextColor={colors.inkMuted}
        accessibilityLabel={placeholder}
        style={[styles.searchInput, !value && styles.searchPlaceholder]}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        keyboardAppearance={theme}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${placeholder.toLowerCase()}`}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} onPress={() => onChangeText("")}>
          <X size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The one rounded card a Home tab's list scrolls inside. Rows part with hairlines. */
export function ListPanel({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.panel}>{children}</View>;
}

/** Survey's empty state: an icon tile, a headline, one line and an optional button. */
export function EmptyState({
  Icon,
  title,
  text,
  action,
}: {
  Icon: IconType;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.empty}>
      <View style={styles.emptyTile}>
        <Icon size={20} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.emptyText}>{text}</Text> : null}
      {action}
    </View>
  );
}

/** Who is signed in, for every Home header's avatar (App.tsx provides it). */
export const AccountAvatarContext = createContext<{ id: string; initials: string } | null>(null);

/** A person's round avatar: their own pastel with dark initials (Survey HubShell Avatar). */
export function Avatar({ id, initials, size }: { id: string; initials: string; size: number }) {
  const styles = useStyles();
  return (
    <View style={[styles.avatarDisc, { width: size, height: size, borderRadius: size / 2, backgroundColor: userColorFill(id) }]}>
      <Text style={[styles.avatarInitials, { fontSize: Math.round(size * 0.42) }]} allowFontScaling={false}>
        {initials}
      </Text>
    </View>
  );
}

/** "Walkthru 0.2.0" and "Build abc1234": the app's version and the update it runs (Survey's menu foot). */
export function buildLabel(updateId: string | null | undefined, runtime: string | null | undefined): string {
  const id = String(updateId ?? "").replace(/-/g, "");
  if (id) return `Build ${id.slice(0, 7)}`;
  return runtime ? `Build ${runtime}` : "Build embedded";
}

/**
 * The avatar's menu, dropped below it on the right as Survey's ProfileMenu
 * is: who is signed in, then Settings / Account, the help row and Sign out,
 * which turns into its own confirm inside the menu. It slides 8px down and
 * fades in over 100ms, and leaves over 80ms (SUITE-RULES Motion, menus).
 */
export function AccountMenu({
  visible,
  onClose,
  avatar,
  userId = "",
  name,
  email,
  onSettings,
  onSignOut,
}: {
  visible: boolean;
  onClose: () => void;
  avatar: string;
  userId?: string;
  name: string;
  email: string;
  onSettings: () => void;
  /** Signs out. The menu has already asked. */
  onSignOut: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reduced = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const [confirming, setConfirming] = useState(false);
  const [progress] = useState(() => new Animated.Value(visible ? 1 : 0));
  useEffect(() => {
    if (visible) {
      setMounted(true);
      setConfirming(false);
      Animated.timing(progress, { toValue: 1, duration: enterMs("menu", reduced), easing: EASE_OUT, useNativeDriver: true }).start();
      return;
    }
    Animated.timing(progress, { toValue: 0, duration: exitMs("menu", reduced), easing: EASE_IN, useNativeDriver: true }).start(
      ({ finished }) => {
        if (finished) setMounted(false);
      },
    );
  }, [visible, progress, reduced]);
  // Android Back steps out of the confirm first, then closes the menu.
  useBackLayer(visible, () => (confirming ? setConfirming(false) : onClose()));
  if (!mounted && !visible) return null;
  const shownName = accountDisplayName(name, email);
  const rows: Array<{ label: string; icon: ReactNode; run: () => void; keepOpen?: boolean }> = [
    { label: "Settings / Account", icon: <SurveyIcon name="settings" size={15} color={colors.inkMuted} />, run: onSettings },
    {
      label: "Missing documents?",
      icon: <CircleHelp size={15} color={colors.inkMuted} strokeWidth={ICON_STROKE} />,
      run: () =>
        void notice({
          title: "Missing documents?",
          message:
            "Check that you’re signed in to the same account on the web and on this device. Pull down on Documents to refresh. Let pending changes sync before switching accounts.",
        }),
    },
  ];
  const updateId = (Updates as { updateId?: string | null }).updateId;
  const runtime = typeof Constants.expoConfig?.runtimeVersion === "string" ? Constants.expoConfig.runtimeVersion : null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? "box-none" : "none"}>
      {/* Survey's menu scrim is clear: a tap outside only closes it. */}
      <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close menu" importantForAccessibility="no" onPress={onClose} />
      <Animated.View
        style={[
          styles.menu,
          {
            top: insets.top + HOME_HEADER.paddingVertical + HOME_HEADER.rowHeight + 6,
            right: insets.right + HOME_HEADER.paddingHorizontal,
            opacity: progress,
            transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-MENU_SHIFT, 0] }) }],
          },
        ]}
        accessibilityViewIsModal
        accessibilityLabel="Account menu"
        onAccessibilityEscape={onClose}
      >
        <View style={styles.menuWho}>
          <Avatar id={userId || email || shownName} initials={avatar} size={34} />
          <View style={styles.menuWhoText}>
            <Text style={styles.menuName} numberOfLines={1}>{shownName}</Text>
            {email ? <Text style={styles.menuAddress}>{email}</Text> : null}
          </View>
        </View>
        <View style={styles.menuActions}>
          {rows.map(({ label, icon, run, keepOpen }) => (
            <Pressable
              key={label}
              accessibilityRole="menuitem"
              accessibilityLabel={label}
              onPress={() => {
                if (!keepOpen) onClose();
                run();
              }}
              style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
            >
              {icon}
              <Text style={styles.menuText}>{label}</Text>
            </Pressable>
          ))}
          {confirming ? (
            <View style={styles.signOutConfirm} accessibilityRole="alert" accessibilityLabel={SIGN_OUT_QUESTION}>
              <Text style={styles.signOutCopy}>{SIGN_OUT_QUESTION}</Text>
              <View style={styles.signOutButtons}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  onPress={() => setConfirming(false)}
                  style={({ pressed }) => [styles.signOutButton, pressed && styles.signOutButtonPressed]}
                >
                  <Text style={styles.signOutButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Sign out"
                  onPress={() => {
                    onClose();
                    onSignOut();
                  }}
                  style={({ pressed }) => [styles.signOutButton, styles.signOutDanger, pressed && styles.signOutDangerPressed]}
                >
                  <Text style={[styles.signOutButtonText, styles.signOutDangerText]}>Sign out</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              accessibilityRole="menuitem"
              accessibilityLabel="Sign out"
              onPress={() => setConfirming(true)}
              style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
            >
              <SurveyIcon name="signout" size={15} color={colors.danger} />
              <Text style={[styles.menuText, styles.menuDanger]}>Sign out</Text>
            </Pressable>
          )}
        </View>
        {/* Survey's menu ends on the app's name and version, and its build. */}
        <View style={styles.menuFoot}>
          <Text style={styles.menuFootText}>Walkthru {Constants.expoConfig?.version ?? ""}</Text>
          <Text style={styles.menuFootText}>{buildLabel(updateId, runtime)}</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  header: {
    paddingHorizontal: HOME_HEADER.paddingHorizontal,
    paddingBottom: HOME_HEADER.paddingVertical,
    gap: HOME_HEADER.rowGap,
    backgroundColor: colors.paperDeep,
    borderBottomWidth: 1,
    borderColor: colors.rule,
  },
  headerRow: { height: HOME_HEADER.rowHeight, flexDirection: "row", alignItems: "center", gap: 8 },
  headerRowTwo: { gap: 8 },
  titleWrap: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: 8 },
  title: { flexShrink: 1, fontFamily: fonts.bold, fontSize: HOME_HEADER.title, color: colors.ink },
  count: { fontFamily: fonts.medium, fontSize: HOME_HEADER.count, color: colors.inkMuted },
  avatarDisc: { alignItems: "center", justifyContent: "center" },
  // Survey: the initials are a fixed near-black on any pastel, weight 600 at 42% of the disc.
  avatarInitials: { fontFamily: fonts.semibold, color: USER_INITIALS_INK },
  search: {
    flex: 1,
    minWidth: 0,
    height: HOME_HEADER.control,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: colors.paper,
  },
  searchInput: { flex: 1, paddingVertical: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  searchPlaceholder: { fontSize: 12 },
  panel: {
    flex: 1,
    marginHorizontal: LIST_PANEL.marginHorizontal,
    marginVertical: LIST_PANEL.marginVertical,
    borderRadius: LIST_PANEL.radius,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
    overflow: "hidden",
  },
  empty: { alignItems: "center", paddingVertical: 40, paddingHorizontal: 16, gap: 8 },
  emptyTile: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperRaised2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink, textAlign: "center" },
  emptyText: {
    maxWidth: 320,
    marginBottom: 8,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkMuted,
    textAlign: "center",
  },
  // Survey's ProfileMenu (HubShell.jsx, hub.css): 270 wide, panel fill, a
  // thin line, 10px corners and the popover shadow.
  menu: {
    position: "absolute",
    width: 270,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
    overflow: "hidden",
    ...shadows.popover,
  },
  menuWho: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderBottomWidth: 1,
    borderColor: colors.rule,
  },
  menuWhoText: { flex: 1, minWidth: 0 },
  menuName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  menuAddress: { fontFamily: fonts.regular, fontSize: 11, color: colors.inkMuted },
  menuActions: { padding: 4 },
  menuRow: {
    minHeight: SHEET.row,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    borderRadius: radii.chip,
  },
  menuText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 16, color: colors.ink },
  menuDanger: { color: colors.dangerText },
  // Survey's in-menu sign-out confirm: a soft red box, the question, then Cancel and a solid red Sign out.
  signOutConfirm: {
    gap: 8,
    marginTop: 2,
    paddingVertical: 9,
    paddingHorizontal: 10,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radii.card,
  },
  signOutCopy: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  signOutButtons: { flexDirection: "row", gap: 8 },
  signOutButton: {
    flex: 1,
    height: 30,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    backgroundColor: colors.paperRaised,
    alignItems: "center",
    justifyContent: "center",
  },
  signOutButtonPressed: { backgroundColor: colors.pressedOnRaised },
  signOutDanger: { borderColor: colors.dangerFill, backgroundColor: colors.dangerFill },
  signOutDangerPressed: { borderColor: colors.dangerPress, backgroundColor: colors.dangerPress },
  signOutButtonText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  signOutDangerText: { color: colors.onDanger },
  menuFoot: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  menuFootText: { fontFamily: fonts.regular, fontSize: 11, color: colors.inkMuted },
  pressed: { backgroundColor: colors.pressed },
}));
