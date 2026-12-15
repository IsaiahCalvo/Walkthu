// The parts of Survey's phone Home that every Walkthru Home tab shares: the
// two-row header, the search field, the one rounded list panel, the empty
// state and the avatar's account menu. Numbers come from src/phoneLayout.ts.
import type { ComponentType, ReactNode } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { CircleHelp, LogOut, Search, Settings, X } from "lucide-react-native";
import { fonts, radii } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { HOME_HEADER, ICON_STROKE, LIST_PANEL, SHEET, hitPad } from "@/phoneLayout";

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
          style={({ pressed }) => [styles.avatar, pressed && styles.avatarPressed]}
        >
          <Text style={styles.avatarText}>{avatar}</Text>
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

/**
 * The avatar's menu, dropped below it on the right as Survey's is: who is
 * signed in, then Settings and Sign out (red).
 */
export function AccountMenu({
  visible,
  onClose,
  avatar,
  name,
  email,
  onSettings,
  onSignOut,
}: {
  visible: boolean;
  onClose: () => void;
  avatar: string;
  name: string;
  email: string;
  onSettings: () => void;
  onSignOut: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const rows: Array<{ label: string; Icon: IconType; run: () => void; danger?: boolean; keepOpen?: boolean }> = [
    { label: "Settings", Icon: Settings, run: onSettings },
    {
      label: "Missing documents?",
      Icon: CircleHelp,
      keepOpen: true,
      run: () => Alert.alert(
        "Missing documents?",
        "Check that you’re signed in to the same account on the web and on this device. Pull down on Documents to refresh. Let pending changes sync before switching accounts.",
      ),
    },
    { label: "Sign out", Icon: LogOut, run: onSignOut, danger: true },
  ];
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close menu" onPress={onClose} />
      <View
        style={[styles.menu, { top: insets.top + HOME_HEADER.paddingVertical + HOME_HEADER.rowHeight + 6 }]}
        accessibilityViewIsModal
      >
        <View style={styles.menuWho}>
          <View style={[styles.avatar, styles.menuAvatar]}>
            <Text style={styles.avatarText}>{avatar}</Text>
          </View>
          <View style={styles.menuWhoText}>
            <Text style={styles.menuEmail}>Signed in as</Text>
            {name ? <Text style={styles.menuName} numberOfLines={1}>{name}</Text> : null}
            {email ? <Text style={styles.menuAddress}>{email}</Text> : null}
          </View>
        </View>
        {rows.map(({ label, Icon, run, danger, keepOpen }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => {
              if (!keepOpen) onClose();
              run();
            }}
            style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
          >
            <Icon size={15} color={danger ? colors.dangerText : colors.inkSoft} strokeWidth={ICON_STROKE} />
            <Text style={[styles.menuText, danger && styles.menuDanger]}>{label}</Text>
          </Pressable>
        ))}
        {/* Survey's menu ends on the app's name and version. */}
        <Text style={styles.menuFoot}>Walkthru {Constants.expoConfig?.version ?? ""}</Text>
      </View>
    </Modal>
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
  avatar: {
    width: HOME_HEADER.avatar,
    height: HOME_HEADER.avatar,
    borderRadius: HOME_HEADER.avatar / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.paperRaised2,
  },
  avatarPressed: { transform: [{ scale: 0.88 }] },
  avatarText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ink },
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
  menu: {
    position: "absolute",
    right: HOME_HEADER.paddingHorizontal,
    width: 270,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  menuWho: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 5,
    borderBottomWidth: 1,
    borderColor: colors.rule,
  },
  menuAvatar: { width: 34, height: 34, borderRadius: 17 },
  menuWhoText: { flex: 1, minWidth: 0, gap: 2 },
  menuName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  menuEmail: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  menuAddress: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink },
  menuRow: { minHeight: SHEET.row, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10 },
  menuText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  menuDanger: { color: colors.dangerText },
  menuFoot: {
    marginTop: 5,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 3,
    borderTopWidth: 1,
    borderColor: colors.rule,
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.inkMuted,
  },
  pressed: { backgroundColor: colors.pressed },
}));
