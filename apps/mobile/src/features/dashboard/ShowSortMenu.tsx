// The phone's Show / Sort control and menu (KAL-907 round 5): Survey's
// documents-mobile-sort-control. The button names what narrows the list (a
// view, a label, a project, an edit range), else the sort, and wears the
// selected fill while the list is narrowed. Its menu: Show (All files,
// Shared by me, Shared with me with counts, then your labels), Project,
// Edited (audit decision 13), Sort (Survey's seven, ↑ / ↓ on the one in
// use), the list sizes, then Export list (CSV).
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { fonts, radii } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { HomeIcon } from "@/components/homeIcons";
import { Popover, measureAnchor, type Anchor } from "@/components/popover";
import { SHOW_MENU } from "@/phoneLayout";
import {
  EDITED_RANGES,
  HOME_SORTS,
  HOME_VIEWS,
  LIST_SIZES,
  sortLabel,
  type EditedRange,
  type HomeSort,
  type HomeSortKey,
  type HomeView,
  type ListSize,
} from "./homeLibrary";

export type ShowState = {
  view: HomeView;
  label: string | null;
  projects: readonly string[];
  edited: EditedRange;
};

/** What the Show / Sort button says: the narrowing first, else the sort. */
export function showButtonLabel(show: ShowState, sort: HomeSort, projectNames: ReadonlyMap<string, string>): { text: string; filtered: boolean } {
  if (show.label) return { text: show.label, filtered: true };
  if (show.view !== "all") return { text: HOME_VIEWS.find(([key]) => key === show.view)![1], filtered: true };
  if (show.projects.length === 1) return { text: projectNames.get(show.projects[0]!) ?? "1 project", filtered: true };
  if (show.projects.length > 1) return { text: `${show.projects.length} projects`, filtered: true };
  if (show.edited !== "any") return { text: EDITED_RANGES.find(([key]) => key === show.edited)![1], filtered: true };
  return { text: sortLabel(sort.key), filtered: false };
}

export type ShowSortPick =
  | { kind: "view"; view: HomeView }
  | { kind: "label"; label: string }
  | { kind: "project"; key: string }
  | { kind: "edited"; range: EditedRange }
  | { kind: "sort"; key: HomeSortKey }
  | { kind: "size"; size: ListSize }
  | { kind: "export" };

export function ShowSortControl({
  show,
  sort,
  size,
  viewCounts,
  labels,
  projects,
  canExport,
  onPick,
}: {
  show: ShowState;
  sort: HomeSort;
  size: ListSize;
  /** null: still being counted (a grey bar, never a 0 that changes). */
  viewCounts: Record<HomeView, number | null>;
  labels: ReadonlyArray<{ label: string; count: number }>;
  projects: ReadonlyArray<{ key: string; name: string; count: number }>;
  canExport: boolean;
  onPick: (pick: ShowSortPick) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [open, setOpen] = useState(false);
  const pending = useRef<ShowSortPick | null>(null);
  const names = new Map(projects.map((project) => [project.key, project.name]));
  const button = showButtonLabel(show, sort, names);
  const pick = (next: ShowSortPick) => {
    // Export opens the share sheet, which waits for the menu to be gone.
    if (next.kind === "export") pending.current = next;
    else onPick(next);
    setOpen(false);
  };
  const Row = ({ on, children, mark, onPress, role = "menuitemradio" }: {
    on: boolean; children: ReactNode; mark: string; onPress: () => void; role?: "menuitem" | "menuitemradio";
  }) => (
    <Pressable
      accessibilityRole={role === "menuitemradio" ? "radio" : "menuitem"}
      accessibilityState={role === "menuitemradio" ? { checked: on } : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.row, on && styles.rowOn, pressed && styles.pressed]}
    >
      <View style={styles.rowLabel}>{children}</View>
      <Text style={[styles.mark, on && styles.textOn]}>{mark}</Text>
    </Pressable>
  );
  const Count = ({ value }: { value: number | null }) => value === null
    ? <View style={styles.countPending} accessibilityLabel="Counting" />
    : <Text style={styles.count}>{value}</Text>;
  const Heading = ({ children }: { children: string }) => <Text style={styles.heading} accessibilityRole="header">{children}</Text>;
  const Line = () => <View style={styles.separator} />;

  return (
    <>
      <Pressable
        ref={ref}
        accessibilityRole="button"
        accessibilityLabel={`Show and sort: ${button.text}`}
        accessibilityState={{ expanded: open }}
        hitSlop={{ top: 8, bottom: 8 }}
        onPress={() => {
          if (open) return setOpen(false);
          void measureAnchor(ref).then((next) => { setAnchor(next); setOpen(true); });
        }}
        style={styles.slot}
      >
        {({ pressed }) => (
          <View style={[styles.box, button.filtered && styles.boxFiltered, pressed && styles.boxPressed]}>
            <HomeIcon name="filter" size={SHOW_MENU.glyph} color={colors.ink} />
            <Text style={styles.boxText} numberOfLines={1}>{button.text}</Text>
          </View>
        )}
      </Pressable>
      <Popover
        visible={open}
        anchor={anchor}
        align="right"
        width={SHOW_MENU.width}
        label="Show and sort"
        cardStyle={styles.card}
        onClose={() => setOpen(false)}
        onExited={() => {
          const next = pending.current;
          pending.current = null;
          if (next) onPick(next);
        }}
      >
        <Heading>Show</Heading>
        {HOME_VIEWS.map(([key, text]) => {
          const on = show.view === key && !show.label;
          return (
            <Row key={key} on={on} mark={on ? "✓" : ""} onPress={() => pick({ kind: "view", view: key })}>
              <Text style={[styles.text, on && styles.textOn]} numberOfLines={1}>{text}</Text>
              <Count value={viewCounts[key]} />
            </Row>
          );
        })}
        {labels.map(({ label, count }) => {
          const on = Boolean(show.label && show.label.toLowerCase() === label.toLowerCase());
          return (
            <Row key={`t:${label}`} on={on} mark={on ? "✓" : ""} onPress={() => pick({ kind: "label", label })}>
              <HomeIcon name="tag" size={11} color={on ? colors.ink : colors.inkSoft} />
              <Text style={[styles.text, styles.shrink, on && styles.textOn]} numberOfLines={1}>{label}</Text>
              <Text style={styles.count}>{count}</Text>
            </Row>
          );
        })}
        {projects.length ? (
          <>
            <Line />
            <Heading>Project</Heading>
            {projects.map(({ key, name, count }) => {
              const on = show.projects.includes(key);
              return (
                <Row key={`p:${key}`} on={on} mark={on ? "✓" : ""} onPress={() => pick({ kind: "project", key })}>
                  <Text style={[styles.text, styles.shrink, on && styles.textOn]} numberOfLines={1}>{name}</Text>
                  <Text style={styles.count}>{count}</Text>
                </Row>
              );
            })}
          </>
        ) : null}
        <Line />
        <Heading>Edited</Heading>
        {EDITED_RANGES.map(([key, text]) => {
          const on = show.edited === key;
          return (
            <Row key={`e:${key}`} on={on} mark={on ? "✓" : ""} onPress={() => pick({ kind: "edited", range: key })}>
              <Text style={[styles.text, on && styles.textOn]}>{text}</Text>
            </Row>
          );
        })}
        <Line />
        <Heading>Sort</Heading>
        {HOME_SORTS.map(([key, text]) => {
          const on = sort.key === key;
          return (
            <Row key={`s:${key}`} on={on} role="menuitem" mark={on ? (sort.dir === "asc" ? "↑" : "↓") : ""} onPress={() => pick({ kind: "sort", key })}>
              <Text style={[styles.text, on && styles.textOn]}>{text}</Text>
            </Row>
          );
        })}
        <Line />
        {LIST_SIZES.map(([key, text]) => {
          const on = size === key;
          return (
            <Row key={`d:${key}`} on={on} mark={on ? "✓" : ""} onPress={() => pick({ kind: "size", size: key })}>
              <Text style={[styles.text, on && styles.textOn]}>{text}</Text>
            </Row>
          );
        })}
        <Line />
        <Pressable
          accessibilityRole="menuitem"
          accessibilityState={{ disabled: !canExport }}
          disabled={!canExport}
          onPress={() => pick({ kind: "export" })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <Text style={[styles.text, !canExport && styles.textOff]}>Export list (CSV)</Text>
        </Pressable>
      </Popover>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  slot: {
    flexShrink: 1,
    minWidth: SHOW_MENU.slotMinWidth,
    maxWidth: SHOW_MENU.slotMaxWidth,
    height: 44,
    marginVertical: -8,
    justifyContent: "center",
  },
  box: {
    height: SHOW_MENU.boxHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SHOW_MENU.boxGap,
    paddingHorizontal: SHOW_MENU.boxPadX,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radii.control,
  },
  boxFiltered: { backgroundColor: colors.paperRaised2, borderColor: colors.paperRaised2 },
  boxPressed: { backgroundColor: colors.pressed },
  boxText: { flexShrink: 1, minWidth: 0, fontFamily: fonts.semibold, fontSize: 11, color: colors.ink },
  card: { padding: SHOW_MENU.padding },
  heading: { paddingTop: 8, paddingHorizontal: SHOW_MENU.rowPadX, paddingBottom: 4, fontFamily: fonts.semibold, fontSize: SHOW_MENU.heading, letterSpacing: 0.22, color: colors.inkMuted },
  row: {
    minHeight: SHOW_MENU.row,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: SHOW_MENU.rowPadX,
    borderRadius: SHOW_MENU.rowRadius,
  },
  rowOn: { backgroundColor: colors.paperRaised2 },
  rowLabel: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 },
  text: { fontFamily: fonts.regular, fontSize: SHOW_MENU.font, color: colors.ink },
  textOn: { fontFamily: fonts.bold },
  textOff: { color: colors.inkQuiet },
  shrink: { flexShrink: 1, minWidth: 0 },
  mark: { fontFamily: fonts.regular, fontSize: SHOW_MENU.font, color: colors.ink },
  count: { flexShrink: 0, fontFamily: fonts.regular, fontSize: 11, color: colors.inkMuted, fontVariant: ["tabular-nums"] },
  countPending: { width: 7, height: 8, borderRadius: 2, backgroundColor: colors.inkMuted, opacity: 0.25 },
  separator: { height: 1, marginVertical: 4, backgroundColor: colors.rule },
  pressed: { backgroundColor: colors.pressed },
}));
