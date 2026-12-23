import { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { SurveyIcon } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import type { PlanMark } from "./marks";
import { buildMarkRows, filterMarkRows, groupMarkRows, markSummary, type MarkKind } from "./markRows";

/**
 * The hub's Annotations tab (Survey's MarkupsPanel on the phone): every mark
 * on this floor in one list, grouped by kind. Search by words, kind or "p3";
 * narrow by kind with the chips; a tap goes to the mark and picks it.
 */
export function MarkList({ marks, floorId, pages, open }: {
  marks: readonly PlanMark[]; floorId: string | null; pages: readonly { pageIndex: number }[];
  /** Go to the mark's page and pick it; the drawer steps aside. */
  open: (mark: PlanMark) => void;
}) {
  const styles = useStyles();
  const { colors, theme } = useTheme();
  const [query, setQuery] = useState("");
  const [kinds, setKinds] = useState<ReadonlySet<MarkKind>>(new Set());
  const [closed, setClosed] = useState<ReadonlySet<MarkKind>>(new Set());
  const rows = useMemo(() => buildMarkRows(marks, floorId, pages), [marks, floorId, pages]);
  const shown = useMemo(() => filterMarkRows(rows, query, kinds), [rows, query, kinds]);
  const counts = useMemo(() => groupMarkRows(rows), [rows]);
  const groups = useMemo(() => groupMarkRows(shown), [shown]);
  const filtered = query.trim() !== "" || kinds.size > 0;
  const toggle = <T,>(set: ReadonlySet<T>, value: T) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value); else next.add(value);
    return next;
  };
  if (!rows.length) return <Text style={styles.empty}>{markSummary(0, 0, false)}</Text>;
  return <View style={styles.panel}>
    <View style={styles.search}>
      <SurveyIcon name="search" size={14} color={colors.inkMuted} />
      <TextInput accessibilityLabel="Search annotations" placeholder="Search annotations" placeholderTextColor={colors.inkMuted}
        value={query} onChangeText={setQuery} keyboardAppearance={theme} autoCorrect={false} returnKeyType="search" style={styles.input} />
    </View>
    {counts.length > 1 ? <View accessibilityRole="toolbar" accessibilityLabel="Show kinds" style={styles.chips}>
      {counts.map(group => {
        const on = kinds.has(group.kind);
        return <Pressable key={group.kind} accessibilityRole="button" accessibilityLabel={group.label + ", " + group.rows.length}
          accessibilityState={{ selected: on }} hitSlop={{ top: 10, bottom: 10 }} onPress={() => setKinds(toggle(kinds, group.kind))}
          style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
          <Text style={[styles.chipWord, on && { color: colors.ink }]}>{group.label}</Text>
          <Text style={styles.count}>{group.rows.length}</Text>
        </Pressable>;
      })}
    </View> : null}
    <View style={styles.summary}>
      <Text accessibilityLiveRegion="polite" style={styles.summaryWord}>{markSummary(rows.length, shown.length, filtered)}</Text>
      {filtered ? <Pressable accessibilityRole="button" accessibilityLabel="Clear filters" hitSlop={10}
        onPress={() => { setQuery(""); setKinds(new Set()); }}>
        <Text style={styles.clear}>Clear</Text>
      </Pressable> : null}
    </View>
    {groups.map(group => {
      const isOpen = !closed.has(group.kind);
      return <View key={group.kind}>
        <Pressable accessibilityRole="button" accessibilityLabel={group.label} accessibilityState={{ expanded: isOpen }}
          onPress={() => setClosed(toggle(closed, group.kind))} style={({ pressed }) => [styles.groupHead, pressed && styles.pressed]}>
          <SurveyIcon name={isOpen ? "down" : "next"} size={14} color={colors.inkMuted} />
          <Text style={styles.groupWord}>{group.label}</Text>
          <Text style={styles.count}>{group.rows.length}</Text>
        </Pressable>
        {isOpen ? group.rows.map(row => <Pressable key={row.id} accessibilityRole="button"
          accessibilityLabel={(row.text || row.kindLabel) + ", page " + row.pageNumber} onPress={() => open(row.mark)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <View style={[styles.dot, { backgroundColor: row.color || colors.inkMuted }]} />
          <View style={styles.main}>
            <Text numberOfLines={1} style={styles.title}>{row.text || row.kindLabel}</Text>
            {row.text ? <Text numberOfLines={1} style={styles.meta}>{row.kindLabel}</Text> : null}
          </View>
          <Text style={styles.page}>p. {row.pageNumber}</Text>
        </Pressable>) : null}
      </View>;
    })}
  </View>;
}

const useStyles = makeStyles(colors => ({
  panel: { gap: 8 },
  empty: { fontFamily: fonts.regular, fontSize: 13, color: colors.inkMuted, textAlign: "center", marginTop: 32 },
  search: { height: 36, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, borderRadius: 6,
    borderWidth: 1, borderColor: colors.edge, backgroundColor: colors.paperDeep },
  input: { flex: 1, minWidth: 0, padding: 0, color: colors.ink, fontFamily: fonts.regular, fontSize: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { height: 24, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, borderRadius: 12, backgroundColor: colors.paperRaised },
  chipOn: { backgroundColor: colors.paperRaised2 },
  chipWord: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkSoft },
  count: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkMuted, fontVariant: ["tabular-nums"] },
  summary: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  summaryWord: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  clear: { fontFamily: fonts.semibold, fontSize: 12, color: colors.accent },
  groupHead: { height: 32, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4, borderRadius: 6 },
  groupWord: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: colors.inkSoft },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 22, paddingRight: 8, borderRadius: 6 },
  pressed: { backgroundColor: colors.pressed },
  dot: { width: 8, height: 8, borderRadius: 4 },
  main: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.regular, fontSize: 14, color: colors.ink },
  meta: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  page: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkMuted, fontVariant: ["tabular-nums"] },
}));
