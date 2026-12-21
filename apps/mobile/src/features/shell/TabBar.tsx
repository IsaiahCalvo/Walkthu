import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SurveyIcon, type SurveyIconName } from "@/components/SurveyIcon";
import { haptics } from "@/lib/haptics";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { ICON_STROKE, TAB_BAR, homeTabs, type HomeTab } from "@/phoneLayout";

export type { HomeTab } from "@/phoneLayout";

// Survey's own glyphs (Icons.jsx document, folder, template), the ones
// Walkthru web's Home rail draws too (SUITE-RULES "One icon for one thing").
const TAB_INFO: Record<HomeTab, { label: string; icon: SurveyIconName }> = {
  // Called Documents, as Survey's first tab is (owner 2026-12-07).
  walkthroughs: { label: "Documents", icon: "document" },
  projects: { label: "Projects", icon: "folder" },
  templates: { label: "Templates", icon: "template" },
};

/**
 * Survey's bar insets (hub.css): sides clear the screen's rounded corners,
 * max(safe side, min(8, safe bottom - 10)), and the foot takes 3pt off the
 * home-bar inset.
 */
export function tabBarInsets(insets: { left: number; right: number; bottom: number }) {
  const corner = Math.min(8, Math.max(0, insets.bottom - 10));
  return {
    left: Math.max(insets.left, corner),
    right: Math.max(insets.right, corner),
    bottom: insets.bottom - Math.min(3, Math.max(0, insets.bottom - 10)),
  };
}

/**
 * The bar's box as Survey lays out `.mobile-home-tabs` in its iPhone shell:
 * 56pt plus the whole home-bar inset tall, 4pt above the buttons, 4pt plus
 * the foot inset below them, and the side insets alone at the sides (Survey
 * adds no 4pt there, so the buttons start 8pt from a rounded screen's edge).
 */
export function tabBarFrame(insets: { left: number; right: number; bottom: number }) {
  const pad = tabBarInsets(insets);
  return {
    height: TAB_BAR.height + insets.bottom,
    paddingTop: TAB_BAR.padding,
    paddingBottom: pad.bottom + TAB_BAR.padding,
    paddingLeft: pad.left,
    paddingRight: pad.right,
  };
}

/**
 * Survey's phone bottom bar (its native-shell `.mobile-home-tabs`): equal
 * 48px rounded buttons, a 16px icon over an 11px label, and the open tab on
 * the raised fill with an accent line along its top. Settings opens from the
 * avatar, as in Survey, so it is not a tab.
 */
export function TabBar({ tab, onChange, projectsEnabled = false }: {
  tab: HomeTab;
  onChange: (tab: HomeTab) => void;
  projectsEnabled?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const frame = tabBarFrame(useSafeAreaInsets());
  return (
    <View
      style={[styles.bar, frame]}
      accessibilityRole="tablist"
    >
      {homeTabs(projectsEnabled).map((id) => {
        const { label, icon } = TAB_INFO[id];
        const active = id === tab;
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={label}
            onPress={() => {
              if (!active) haptics.selection();
              onChange(id);
            }}
            style={({ pressed }) => [styles.tab, active && styles.tabActive, pressed && !active && styles.tabPressed]}
          >
            {active ? <View pointerEvents="none" style={styles.activeLine} /> : null}
            <SurveyIcon name={icon} size={TAB_BAR.icon} strokeWidth={ICON_STROKE} color={active ? colors.ink : colors.inkMuted} />
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    flexDirection: "row",
    // Survey's grid sets each button at the foot of the bar (align-items: end).
    alignItems: "flex-end",
    backgroundColor: colors.paperDeep,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  tab: {
    flex: 1,
    height: TAB_BAR.buttonHeight,
    alignItems: "center",
    justifyContent: "center",
    gap: TAB_BAR.gap,
    borderRadius: TAB_BAR.buttonRadius,
    overflow: "hidden",
  },
  tabActive: { backgroundColor: colors.paperRaised2 },
  // A press on a tab resting on ground: ground-pressed (SUITE-RULES colours).
  tabPressed: { backgroundColor: colors.groundPressed },
  // Survey draws this as `inset 0 2px var(--accent)`, which follows the round
  // corners and thins out down them. A top-only border on a box of the tab's
  // own radius draws that same curve; a clipped 2px strip looked cut off.
  activeLine: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: TAB_BAR.buttonRadius,
    borderTopWidth: TAB_BAR.activeLine, borderTopColor: colors.accent },
  label: { fontFamily: fonts.medium, fontSize: TAB_BAR.label, color: colors.inkMuted },
  labelActive: { color: colors.ink },
}));
