// One document on Home's phone list (KAL-907 round 5): Survey's phone row
// (DocumentsLedger renderMobileCard) as a line in the list panel. ⋮ (or the
// check box in Select mode) on the left, the name cut in the middle so its
// end shows, the meta line (project · date · size), up to three label chips,
// and the plan's first page on the right. It slides for Share and Delete.
// Tiles are Survey's phone tiles: two to a row, the page over the name.
import { useRef, type ComponentRef } from "react";
import { Pressable, Text, View } from "react-native";
import { fonts, radii } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { HomeIcon } from "@/components/homeIcons";
import { measureAnchor, type Anchor } from "@/components/popover";
import { HOME_CARD, LABEL_CHIP, hitPad } from "@/phoneLayout";
import { PlanThumb } from "./PlanThumb";
import { SwipeRow } from "./SwipeRow";
import { splitFileNameMiddle } from "./fileNameDisplay";
import { rowMeta, type HomeRow, type HomeSortKey } from "./homeLibrary";
import type { SwipeActions } from "./swipeActions";

type RowProps = {
  row: HomeRow;
  sortKey: HomeSortKey;
  siblings: readonly string[];
  selecting: boolean;
  checked: boolean;
  last: boolean;
  swipe: SwipeActions;
  disabled?: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onMore: (anchor: Anchor | null) => void;
};

/** Survey's phone check box: an edge-only square, the accent with a check when picked. */
export function CheckBox({ checked, size = HOME_CARD.check }: { checked: boolean; size?: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.check, { width: size, height: size }, checked && styles.checkOn]}>
      {checked ? <HomeIcon name="check" size={11} color={colors.onAccent} strokeWidth={2} /> : null}
    </View>
  );
}

/** The name with its middle cut: the head shrinks, the end stays whole. */
export function MiddleName({ name, siblings, style, lines = 1 }: {
  name: string;
  siblings: readonly string[];
  style: object;
  lines?: number;
}) {
  const styles = useStyles();
  const { head, tail } = splitFileNameMiddle(name, siblings);
  if (!tail || lines > 1) return <Text style={style} numberOfLines={lines} ellipsizeMode="middle">{name}</Text>;
  return (
    <View style={styles.nameLine} accessible accessibilityLabel={name}>
      <Text style={[style, styles.nameHead]} numberOfLines={1} ellipsizeMode="tail">{head}</Text>
      <Text style={[style, styles.nameTail]} numberOfLines={1} ellipsizeMode="tail">{tail}</Text>
    </View>
  );
}

export function LabelChips({ labels, max = LABEL_CHIP.max }: { labels: readonly string[]; max?: number }) {
  const styles = useStyles();
  if (!labels.length) return null;
  return (
    <View style={styles.chips}>
      {labels.slice(0, max).map((label) => (
        <Text key={label} style={styles.chip} numberOfLines={1}>{label}</Text>
      ))}
    </View>
  );
}

export function DocumentRow({ row, sortKey, siblings, selecting, checked, last, swipe, disabled, onOpen, onToggle, onMore }: RowProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const more = useRef<ComponentRef<typeof View> | null>(null);
  const name = row.doc.name;
  return (
    <SwipeRow actions={swipe} label={name} disabled={selecting || disabled}>
      <Pressable
        disabled={disabled}
        accessibilityRole={selecting ? "checkbox" : "button"}
        accessibilityState={selecting ? { checked } : undefined}
        accessibilityLabel={name}
        accessibilityHint={selecting ? undefined : "Opens the document"}
        onPress={() => (selecting ? onToggle() : onOpen())}
        onLongPress={() => { if (!selecting) onToggle(); }}
        style={({ pressed }) => [styles.row, !last && styles.rowLine, selecting && checked && styles.rowPicked, pressed && styles.pressed]}
      >
        <View style={styles.lead}>
          {selecting ? <CheckBox checked={checked} /> : (
            <Pressable
              ref={more}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`More for ${name}`}
              hitSlop={hitPad(28)}
              onPress={() => void measureAnchor(more).then(onMore)}
              style={({ pressed }) => [styles.more, pressed && styles.morePressed]}
            >
              <HomeIcon name="more" size={HOME_CARD.more} color={colors.inkMuted} />
            </Pressable>
          )}
        </View>
        <View style={styles.text}>
          <MiddleName name={name} siblings={siblings} style={styles.title} />
          <Text style={styles.meta} numberOfLines={1}>{rowMeta(row, sortKey)}</Text>
          <LabelChips labels={row.labels} />
        </View>
        <PlanThumb floorId={row.doc.default_floor_id} />
      </Pressable>
    </SwipeRow>
  );
}

/** Survey's phone tile (homeLibrary.css .home-tile at phone size). */
export function DocumentTile({ row, sortKey, selecting, checked, disabled, onOpen, onToggle, onMore, width }: Omit<RowProps, "siblings" | "last" | "swipe"> & { width: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const more = useRef<ComponentRef<typeof View> | null>(null);
  return (
    <View style={[styles.tile, { width }, selecting && checked && styles.tilePicked]}>
      <Pressable
        disabled={disabled}
        accessibilityRole={selecting ? "checkbox" : "button"}
        accessibilityState={selecting ? { checked } : undefined}
        accessibilityLabel={row.doc.name}
        onPress={() => (selecting ? onToggle() : onOpen())}
        onLongPress={() => { if (!selecting) onToggle(); }}
        style={({ pressed }) => [styles.tileTrigger, pressed && styles.pressed]}
      >
        <View style={styles.tileThumb}><PlanThumb floorId={row.doc.default_floor_id} expanded height={130} /></View>
        <View style={styles.tileFoot}>
          <Text style={styles.tileName} numberOfLines={1} ellipsizeMode="middle">{row.doc.name}</Text>
          <Text style={styles.tileMeta} numberOfLines={1}>{rowMeta(row, sortKey)}</Text>
          <LabelChips labels={row.labels} max={2} />
        </View>
      </Pressable>
      <View style={styles.tileMore}>
        {selecting ? <View style={styles.tileCheck}><CheckBox checked={checked} /></View> : (
          <Pressable ref={more} disabled={disabled} accessibilityRole="button" accessibilityLabel={`More for ${row.doc.name}`}
            hitSlop={8} onPress={() => void measureAnchor(more).then(onMore)}
            style={({ pressed }) => [styles.tileMoreButton, pressed && styles.morePressed]}>
            <HomeIcon name="more" size={HOME_CARD.more} color={colors.inkMuted} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  row: {
    minHeight: HOME_CARD.minHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: HOME_CARD.gap,
    paddingTop: HOME_CARD.padTop,
    paddingBottom: HOME_CARD.padBottom,
    paddingLeft: HOME_CARD.padLeft,
    paddingRight: HOME_CARD.padRight,
    backgroundColor: colors.paper,
  },
  rowLine: { borderBottomWidth: 1, borderColor: colors.rule },
  // Survey: a picked row takes the one selected fill; its check is the accent.
  rowPicked: { backgroundColor: colors.paperRaised2 },
  pressed: { backgroundColor: colors.pressed },
  lead: { width: HOME_CARD.lead, alignItems: "center", justifyContent: "center" },
  more: { width: 28, height: 28, marginHorizontal: -3, alignItems: "center", justifyContent: "center", borderRadius: radii.control },
  morePressed: { backgroundColor: colors.pressed, transform: [{ scale: 0.92 }] },
  text: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: "row", alignItems: "baseline", minWidth: 0, overflow: "hidden" },
  nameHead: { flexShrink: 1, minWidth: 0 },
  nameTail: { flexShrink: 0, maxWidth: "92%" },
  title: { fontFamily: fonts.bold, fontSize: HOME_CARD.title, color: colors.ink },
  meta: { marginTop: 2, fontFamily: fonts.regular, fontSize: HOME_CARD.meta, lineHeight: 15, color: colors.inkMuted },
  chips: { flexDirection: "row", gap: 4, marginTop: 4, overflow: "hidden" },
  chip: {
    height: LABEL_CHIP.height,
    lineHeight: LABEL_CHIP.height - 2,
    paddingHorizontal: LABEL_CHIP.padX,
    borderRadius: LABEL_CHIP.radius,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperRaised2,
    overflow: "hidden",
    maxWidth: 120,
    fontFamily: fonts.medium,
    fontSize: LABEL_CHIP.font,
    color: colors.inkSoft,
  },
  check: {
    borderWidth: 1.4,
    borderColor: colors.edge,
    borderRadius: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  tile: {
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
    overflow: "hidden",
  },
  tilePicked: { backgroundColor: colors.paperRaised2, borderColor: colors.edge },
  tileTrigger: { flex: 1 },
  tileThumb: { height: 130, backgroundColor: colors.paperDeep, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  tileFoot: { paddingTop: 8, paddingBottom: 8, paddingLeft: 10, paddingRight: 34 },
  tileName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  tileMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  tileMore: { position: "absolute", top: 136, right: 4 },
  tileMoreButton: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radii.control },
  tileCheck: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
}));
