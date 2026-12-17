// The parts of Survey's phone Home that every Walkthru Home place shares
// (KAL-907 round 5): the two-row header with the ☰ title menu, the search
// field, the list panel, the empty state and the avatar's account menu.
// Numbers come from src/phoneLayout.ts; each is Survey's (hub.css phone block).
import { createContext, useContext, useRef, useState, type ComponentRef, type ComponentType, type ReactNode } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { Search, X } from "lucide-react-native";
import { fonts, radii } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { HOME_HEADER, HOME_NAV, ICON_STROKE, LIST_PANEL, MENU, SECTION_MENU, hitPad } from "@/phoneLayout";
import { HomeIcon, type HomeIconName } from "./homeIcons";
import { Popover, measureAnchor, type Anchor } from "./popover";
import { SIGN_OUT_QUESTION } from "@/features/auth/accountActions";
import { userColorFill, USER_INITIALS_INK } from "./avatar";
import { notice } from "./dialogStore";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Home's places. Archive is reached from the avatar's menu, never the ☰ menu. */
export type HomePlace = "walkthroughs" | "projects" | "templates" | "archive";

const PLACES: ReadonlyArray<readonly [Exclude<HomePlace, "archive">, HomeIconName, string]> = [
  ["walkthroughs", "document", "Documents"],
  ["projects", "folder", "Projects"],
  ["templates", "template", "Templates"],
];

export type HomeNav = { place: HomePlace; go: (place: HomePlace) => void };

/** Which place Home shows and how to go to another, for the ☰ title menu. */
export const HomeNavContext = createContext<HomeNav | null>(null);

/** The ☰ menu's rows: the places other than the one you are in. */
export function sectionMenuPlaces(place: HomePlace) {
  return PLACES.filter(([key]) => key !== place);
}

/**
 * Survey's phone title switch (HubShell MobileRailNav): the menu glyph and
 * the title are one button; it opens a small menu of the other places.
 */
function TitleSwitch({ title }: { title: string }) {
  const nav = useContext(HomeNavContext);
  const { colors } = useTheme();
  const styles = useStyles();
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [open, setOpen] = useState(false);
  if (!nav || HOME_NAV !== "menu") {
    return <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>{title}</Text>;
  }
  return (
    <>
      <Pressable
        ref={ref}
        accessibilityRole="button"
        accessibilityLabel={`${title}, go to`}
        accessibilityState={{ expanded: open }}
        hitSlop={{ top: 11, bottom: 11, left: 6, right: 6 }}
        onPress={() => {
          if (open) return setOpen(false);
          void measureAnchor(ref).then((next) => {
            setAnchor(next);
            setOpen(true);
          });
        }}
        style={styles.switch}
      >
        {({ pressed }) => (
          <>
            <View style={pressed ? styles.glyphPressed : undefined}>
              <HomeIcon name="menu" size={SECTION_MENU.glyph} strokeWidth={2} color={open || pressed ? colors.ink : colors.inkSoft} />
            </View>
            <Text accessibilityRole="header" style={[styles.title, pressed && styles.titlePressed]} numberOfLines={1}>{title}</Text>
          </>
        )}
      </Pressable>
      <Popover
        visible={open}
        anchor={anchor}
        align="left"
        gap={SECTION_MENU.menuGap}
        minWidth={SECTION_MENU.minWidth}
        kind="section"
        label="Go to"
        cardStyle={styles.sectionCard}
        onClose={() => setOpen(false)}
      >
        <View style={styles.sectionRows}>
          {sectionMenuPlaces(nav.place).map(([key, icon, label]) => (
            <Pressable
              key={key}
              accessibilityRole="menuitem"
              accessibilityLabel={label}
              onPress={() => {
                // Survey switches places at once; the menu fades on its own.
                setOpen(false);
                nav.go(key);
              }}
              style={({ pressed }) => [styles.sectionRow, pressed && styles.pressed]}
            >
              <HomeIcon name={icon} size={SECTION_MENU.icon} color={colors.inkMuted} />
              <Text style={styles.sectionText}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </Popover>
    </>
  );
}

/** "12 files": the number in bold, as Survey's count. */
function CountText({ count }: { count: string }) {
  const styles = useStyles();
  const match = /^(\d+)( .*)$/.exec(count);
  return (
    <Text style={styles.count} numberOfLines={1}>
      {match ? <><Text style={styles.countNumber}>{match[1]}</Text>{match[2]}</> : count}
    </Text>
  );
}

/**
 * Survey's Home header (hub.css "mobile hub header"): row one is the ☰
 * title, its count on the title's baseline, then Select (titleAction) and
 * your avatar at the right end; row two (children) holds the search, the
 * Show / Sort control and the main button, or Select mode's actions.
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
  onAvatar: (anchor: Anchor | null) => void;
  titleAction?: ReactNode;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const avatarRef = useRef<ComponentRef<typeof View> | null>(null);
  const account = useContext(AccountAvatarContext);
  return (
    <View style={[styles.header, { paddingTop: insets.top + HOME_HEADER.paddingVertical }]}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <TitleSwitch title={title} />
          {count ? <CountText count={count} /> : null}
        </View>
        {titleAction}
        <Pressable
          ref={avatarRef}
          accessibilityRole="button"
          accessibilityLabel="Open account menu"
          hitSlop={hitPad(HOME_HEADER.avatar)}
          onPress={() => void measureAnchor(avatarRef).then(onAvatar)}
          style={({ pressed }) => [pressed && styles.avatarPressed]}
        >
          <Avatar id={account?.id ?? avatar} initials={account?.initials ?? avatar} size={HOME_HEADER.avatar} />
        </Pressable>
      </View>
      {children ? <View style={[styles.headerRow, styles.headerRowTwo]}>{children}</View> : null}
    </View>
  );
}

/** Survey's Home search (HubShell Search): 28px, panel fill, edge border,
 * a 13px glyph, 12px hint, 16px typed text so iOS doesn't zoom. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  label,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  /** What a screen reader calls the field, when the hint is shorter. */
  label?: string;
}) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const input = useRef<ComponentRef<typeof TextInput> | null>(null);
  return (
    // A tap anywhere on the box (or its 44px pad) puts the caret in the field.
    <Pressable style={styles.search} hitSlop={{ top: 8, bottom: 8 }} onPress={() => input.current?.focus()} accessible={false}>
      <Search size={13} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkMuted}
        accessibilityLabel={label ?? placeholder}
        style={[styles.searchInput, !value && styles.searchPlaceholder]}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        keyboardAppearance={theme}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${(label ?? placeholder).toLowerCase()}`}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} onPress={() => onChangeText("")}>
          <X size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

/** The one rounded card a Projects or Templates list scrolls inside. */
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
      <Text style={text ? styles.emptyTitle : styles.emptyLine}>{title}</Text>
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

/** "Build 1a2b3c4": the over-the-air update the app runs, else its runtime (Survey's menu foot). */
export function buildLabel(updateId: string | null | undefined, runtime: string | null | undefined): string {
  const id = String(updateId ?? "").replace(/-/g, "");
  if (id) return `Build ${id.slice(0, 7)}`;
  return runtime ? `Build ${runtime}` : "Build embedded";
}

export const HELP_TEXT =
  "Check that you’re signed in to the same account on the web and on this device. Pull down on Documents to refresh. Let pending changes sync before switching accounts.";

/** The app's version and build, as Survey's menu footer shows them. */
export function buildLine(version: string | null | undefined, build: string | null | undefined): [string, string | null] {
  return [version ? `Walkthru ${version}` : "Walkthru", build ? `Build ${build}` : null];
}

/**
 * Survey's account menu (HubShell ProfileMenu), dropped below the avatar on
 * the right: you (picture, name, email once), Archive, Settings / Account,
 * Connected Storage, Help & support, Sign out with its own confirm inside
 * the menu, then the app's version and build.
 */
export function AccountMenu({
  visible,
  anchor,
  onClose,
  avatar,
  userId = "",
  name,
  email,
  archiveOpen,
  onArchive,
  onSettings,
  onConnectedStorage,
  onSignOut,
}: {
  visible: boolean;
  anchor: Anchor | null;
  onClose: () => void;
  avatar: string;
  userId?: string;
  name: string;
  email: string;
  archiveOpen?: boolean;
  onArchive: () => void;
  onSettings: () => void;
  onConnectedStorage: () => void;
  onSignOut: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [confirming, setConfirming] = useState(false);
  const after = useRef<(() => void) | null>(null);
  const shownName = name || email.split("@")[0] || "You";
  const [version, nativeBuild] = buildLine(Constants.expoConfig?.version, Constants.nativeBuildVersion);
  // The update it runs names the build best; else the store build.
  const updateId = (Updates as { updateId?: string | null }).updateId;
  const build = updateId ? buildLabel(updateId, null) : nativeBuild;
  const close = (then?: () => void) => {
    after.current = then ?? null;
    setConfirming(false);
    onClose();
  };
  const rows: Array<{ key: string; label: string; icon: HomeIconName; run: () => void; active?: boolean }> = [
    { key: "archive", label: "Archive", icon: "archive", run: onArchive, active: archiveOpen },
    { key: "settings", label: "Settings / Account", icon: "settings", run: onSettings },
    { key: "storage", label: "Connected Storage", icon: "cloud", run: onConnectedStorage },
    { key: "help", label: "Help & support", icon: "info", run: () => void notice({ title: "Help & support", message: HELP_TEXT }) },
  ];
  return (
    <Popover
      visible={visible}
      anchor={anchor}
      align="right"
      width={270}
      label="Account menu"
      cardStyle={styles.accountCard}
      onClose={() => close()}
      // Android Back steps out of the sign-out question first.
      onBack={() => (confirming ? setConfirming(false) : close())}
      onExited={() => {
        const run = after.current;
        after.current = null;
        setConfirming(false);
        run?.();
      }}
    >
      <View style={styles.who}>
        <Avatar id={userId || email || shownName} initials={avatar} size={34} />
        <View style={styles.whoText}>
          <Text style={styles.menuName} numberOfLines={1}>{shownName}</Text>
          {/* The whole address, never cut: two accounts can share a long prefix. */}
          {email ? <Text style={styles.menuEmail}>{email}</Text> : null}
        </View>
      </View>
      <View style={styles.whoLine} />
      <View style={styles.accountRows}>
        {rows.map(({ key, label, icon, run, active }) => (
          <Pressable
            key={key}
            accessibilityRole="menuitem"
            accessibilityLabel={label}
            accessibilityState={{ selected: Boolean(active) }}
            onPress={() => close(run)}
            style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
          >
            <HomeIcon name={icon} size={MENU.icon} color={active ? colors.accent : colors.inkMuted} />
            <Text style={[styles.menuText, active && styles.menuTextActive]}>{label}</Text>
          </Pressable>
        ))}
        {confirming ? (
          <View style={styles.confirm} accessibilityRole="alert" accessibilityLabel={SIGN_OUT_QUESTION}>
            <Text style={styles.confirmText}>{SIGN_OUT_QUESTION}</Text>
            <View style={styles.confirmButtons}>
              <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={() => setConfirming(false)}
                hitSlop={8} style={({ pressed }) => [styles.confirmButton, pressed && styles.pressed]}>
                <Text style={styles.confirmButtonText}>Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => close(onSignOut)}
                hitSlop={8} style={({ pressed }) => [styles.confirmButton, styles.confirmDanger, pressed && styles.confirmDangerPressed]}>
                <Text style={[styles.confirmButtonText, styles.confirmDangerText]}>Sign out</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable accessibilityRole="menuitem" accessibilityLabel="Sign out" onPress={() => setConfirming(true)}
            style={({ pressed }) => [styles.menuRow, pressed && styles.signOutPressed]}>
            <HomeIcon name="signOut" size={MENU.icon} color={colors.danger} />
            <Text style={[styles.menuText, styles.menuDanger]}>Sign out</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.foot}>
        <Text style={styles.footText}>{version}</Text>
        {build ? <Text style={styles.footText}>{build}</Text> : null}
      </View>
    </Popover>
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
  switch: { flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SECTION_MENU.gap },
  glyphPressed: { transform: [{ scale: 0.88 }] },
  title: { flexShrink: 1, fontFamily: fonts.bold, fontSize: HOME_HEADER.title, lineHeight: 23, letterSpacing: 0, color: colors.ink },
  titlePressed: { opacity: 0.82 },
  count: { flexShrink: 0, fontFamily: fonts.medium, fontSize: HOME_HEADER.count, color: colors.inkMuted },
  countNumber: { fontFamily: fonts.bold, color: colors.inkSoft },
  avatarPressed: { transform: [{ scale: 0.88 }] },
  avatarDisc: { alignItems: "center", justifyContent: "center" },
  // Survey: the initials are a fixed near-black on any pastel, weight 600 at 42% of the disc.
  avatarInitials: { fontFamily: fonts.semibold, color: USER_INITIALS_INK },
  search: {
    flex: 1,
    minWidth: 0,
    height: HOME_HEADER.control,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 9,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: colors.paper,
  },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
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
  empty: { alignItems: "center", paddingVertical: 40, paddingHorizontal: 16, gap: 10 },
  emptyTile: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperRaised2,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink, textAlign: "center" },
  emptyLine: { fontFamily: fonts.regular, fontSize: 13, color: colors.inkMuted, textAlign: "center" },
  emptyText: {
    maxWidth: 320,
    marginTop: -6,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.inkMuted,
    textAlign: "center",
  },
  sectionCard: { padding: SECTION_MENU.padding },
  sectionRows: { gap: SECTION_MENU.rowGap },
  sectionRow: {
    minHeight: SECTION_MENU.row,
    flexDirection: "row",
    alignItems: "center",
    gap: SECTION_MENU.rowIconGap,
    paddingLeft: SECTION_MENU.rowPadLeft,
    paddingRight: SECTION_MENU.rowPadRight,
    borderRadius: SECTION_MENU.rowRadius,
  },
  sectionText: { flex: 1, fontFamily: fonts.semibold, fontSize: SECTION_MENU.font, letterSpacing: -0.12, color: colors.ink },
  accountCard: { padding: 0, borderRadius: radii.panel, shadowRadius: 20, shadowOffset: { width: 0, height: 16 } },
  who: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  whoText: { flex: 1, minWidth: 0 },
  menuName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  menuEmail: { fontFamily: fonts.regular, fontSize: 11, color: colors.inkMuted },
  whoLine: { height: 1, backgroundColor: colors.rule },
  accountRows: { padding: MENU.padding },
  menuRow: {
    minHeight: MENU.row,
    flexDirection: "row",
    alignItems: "center",
    gap: MENU.rowGap,
    paddingHorizontal: MENU.rowPadX,
    borderRadius: radii.chip,
  },
  menuText: { fontFamily: fonts.regular, fontSize: MENU.font, lineHeight: 16, color: colors.ink },
  menuTextActive: { fontFamily: fonts.semibold },
  menuDanger: { color: colors.dangerText },
  signOutPressed: { backgroundColor: colors.dangerTint },
  confirm: { gap: 8, marginTop: 2, paddingVertical: 9, paddingHorizontal: 10, borderRadius: radii.chip, backgroundColor: colors.dangerTint },
  confirmText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  confirmButtons: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  confirmButton: {
    minHeight: 28,
    paddingHorizontal: 10,
    justifyContent: "center",
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.edge,
  },
  confirmButtonText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ink },
  confirmDanger: { backgroundColor: colors.danger, borderColor: colors.danger },
  confirmDangerPressed: { backgroundColor: colors.dangerText },
  confirmDangerText: { color: colors.onDanger },
  foot: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  footText: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkMuted },
  pressed: { backgroundColor: colors.pressed },
}));
