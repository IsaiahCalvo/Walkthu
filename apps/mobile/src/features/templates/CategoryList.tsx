// A template's Categories on the phone: Survey's entity rows (grip, the Node
// pin, the name, ⋯), with swipe actions, long-press for the menu, Select mode
// ticks and drag to reorder on the grip. The drag follows the suite's rules:
// hold the grip, the row lifts (the selected fill, a soft shadow, 6px
// corners, no scale), its neighbours slide apart over 200ms to open the gap,
// and the row glides into it when let go.
import { useEffect, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, Text, View } from "react-native";
import { Check, Ellipsis, GripVertical } from "lucide-react-native";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { EASE_OUT, MOTION_SLIDE_MS, useReduceMotion } from "@/lib/motion";
import { ICON_STROKE, SHEET } from "@/phoneLayout";
import type { CategoryView } from "@/lib/templateOutbox";
import { NodePin, lookOf } from "./NodePin";
import { SwipeRow, shutSwipeRows, type SwipeAction } from "./SwipeRow";
import { dragTarget, moveItem, neighbourShift } from "./templatesModel";

export const CATEGORY_ROW = SHEET.row;
const LIFT_MS = 200;

type Drag = { id: string; from: number; to: number };

function CategoryRow({
  category,
  index,
  last,
  readOnly,
  canReorder,
  selectMode,
  selected,
  dragging,
  shift,
  dragY,
  onOpen,
  onMenu,
  onToggle,
  swipeActions,
  onLift,
  onMove,
  onDrop,
}: {
  category: CategoryView;
  index: number;
  last: boolean;
  readOnly: boolean;
  canReorder: boolean;
  selectMode: boolean;
  selected: boolean;
  dragging: boolean;
  shift: Animated.Value;
  dragY: Animated.Value;
  onOpen: () => void;
  onMenu: () => void;
  onToggle: () => void;
  swipeActions: SwipeAction[];
  onLift: (index: number) => void;
  onMove: (dy: number) => void;
  onDrop: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const handlers = useRef({ onLift, onMove, onDrop, index });
  useEffect(() => {
    handlers.current = { onLift, onMove, onDrop, index };
  });
  const lifted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const grip = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      lifted.current = false;
      timer.current = setTimeout(() => {
        lifted.current = true;
        shutSwipeRows();
        handlers.current.onLift(handlers.current.index);
      }, LIFT_MS);
    },
    onPanResponderMove: (_, g) => {
      if (!lifted.current) {
        if (Math.abs(g.dy) > 6 || Math.abs(g.dx) > 6) {
          if (timer.current) clearTimeout(timer.current);
        }
        return;
      }
      handlers.current.onMove(g.dy);
    },
    onPanResponderRelease: () => {
      if (timer.current) clearTimeout(timer.current);
      if (lifted.current) handlers.current.onDrop();
      lifted.current = false;
    },
    onPanResponderTerminate: () => {
      if (timer.current) clearTimeout(timer.current);
      if (lifted.current) handlers.current.onDrop();
      lifted.current = false;
    },
    // Once lifted, the list may not take the finger to scroll.
    onPanResponderTerminationRequest: () => !lifted.current,
  })).current;

  const row = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={selectMode ? `${category.name}, ${selected ? "selected" : "not selected"}` : `${category.name}, Node look`}
      accessibilityState={selectMode ? { selected } : undefined}
      onPress={selectMode ? onToggle : onOpen}
      onLongPress={selectMode || readOnly ? undefined : onMenu}
      delayLongPress={500}
      style={({ pressed }) => [styles.row, (selected || dragging) && styles.selected, dragging && styles.liftedRow, pressed && !dragging && styles.pressed]}
    >
      {selectMode ? (
        <View style={styles.lead}>
          <View style={[styles.check, selected && styles.checked]}>{selected ? <Check size={11} color={colors.onAccent} strokeWidth={2.2} /> : null}</View>
        </View>
      ) : canReorder ? (
        <View {...grip.panHandlers} style={styles.lead} accessibilityLabel={`Drag to reorder ${category.name}`} accessibilityRole="adjustable">
          <GripVertical size={14} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
        </View>
      ) : <View style={styles.leadPad} />}
      <NodePin look={lookOf(category)} size={26} />
      <Text style={styles.name} numberOfLines={1}>{category.name}</Text>
      {selectMode || readOnly ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel={`More for ${category.name}`} onPress={onMenu}
          style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
          <Ellipsis size={14} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
        </Pressable>
      )}
      {last ? null : <View style={styles.rule} />}
    </Pressable>
  );
  return (
    <Animated.View
      style={[
        { transform: [{ translateY: dragging ? dragY : shift }] },
        dragging && styles.lifted,
      ]}
    >
      {/* Always inside the same SwipeRow, so a lift never remounts the grip under the finger. */}
      <SwipeRow actions={readOnly || selectMode ? [] : swipeActions} disabled={dragging}>{row}</SwipeRow>
    </Animated.View>
  );
}

export function CategoryList({
  categories,
  readOnly,
  canReorder,
  selectMode,
  selectedIds,
  onToggle,
  onOpen,
  onMenu,
  swipeActions,
  onReorder,
  onDragging,
}: {
  categories: CategoryView[];
  readOnly: boolean;
  canReorder: boolean;
  selectMode: boolean;
  selectedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpen: (category: CategoryView) => void;
  onMenu: (category: CategoryView) => void;
  swipeActions: (category: CategoryView) => SwipeAction[];
  onReorder: (ids: string[]) => void;
  /** True while a row is lifted, so the list stops scrolling. */
  onDragging: (on: boolean) => void;
}) {
  const reduceMotion = useReduceMotion();
  const shifts = useRef(new Map<string, Animated.Value>()).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const shiftOf = (id: string) => {
    let value = shifts.get(id);
    if (!value) {
      value = new Animated.Value(0);
      shifts.set(id, value);
    }
    return value;
  };

  function glide(value: Animated.Value, to: number, then?: () => void) {
    Animated.timing(value, { toValue: to, duration: reduceMotion ? 0 : MOTION_SLIDE_MS, easing: EASE_OUT, useNativeDriver: true })
      .start(({ finished }) => finished && then?.());
  }

  function lift(index: number) {
    const category = categories[index];
    if (!category) return;
    const next = { id: category.id, from: index, to: index };
    dragRef.current = next;
    dragY.setValue(0);
    setDrag(next);
    onDragging(true);
  }

  function move(dy: number) {
    const current = dragRef.current;
    if (!current) return;
    dragY.setValue(dy);
    const to = dragTarget(current.from, dy, CATEGORY_ROW, categories.length);
    if (to === current.to) return;
    dragRef.current = { ...current, to };
    categories.forEach((category, index) => {
      if (category.id !== current.id) glide(shiftOf(category.id), neighbourShift(index, current.from, to, CATEGORY_ROW));
    });
  }

  function drop() {
    const current = dragRef.current;
    if (!current) return;
    // The row glides into its gap, then the list takes the new order.
    glide(dragY, (current.to - current.from) * CATEGORY_ROW, () => {
      dragRef.current = null;
      for (const value of shifts.values()) value.setValue(0);
      dragY.setValue(0);
      setDrag(null);
      onDragging(false);
      if (current.to !== current.from) onReorder(moveItem(categories, current.from, current.to).map((category) => category.id));
    });
  }

  return (
    <View>
      {categories.map((category, index) => (
        <CategoryRow
          key={category.id}
          category={category}
          index={index}
          last={index === categories.length - 1}
          readOnly={readOnly}
          canReorder={canReorder && !readOnly}
          selectMode={selectMode}
          selected={selectedIds.has(category.id)}
          dragging={drag?.id === category.id}
          shift={shiftOf(category.id)}
          dragY={dragY}
          onOpen={() => onOpen(category)}
          onMenu={() => onMenu(category)}
          onToggle={() => onToggle(category.id)}
          swipeActions={swipeActions(category)}
          onLift={lift}
          onMove={move}
          onDrop={drop}
        />
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  row: {
    height: CATEGORY_ROW,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingRight: 4,
    backgroundColor: colors.paper,
  },
  rule: { position: "absolute", left: 10, right: 0, bottom: 0, height: 1, backgroundColor: colors.rule },
  selected: { backgroundColor: colors.paperRaised2 },
  liftedRow: { borderRadius: 6 },
  pressed: { backgroundColor: colors.pressed },
  lead: { width: 36, height: CATEGORY_ROW, alignItems: "center", justifyContent: "center" },
  leadPad: { width: 2 },
  check: {
    width: 17, height: 17, borderRadius: 4, borderWidth: 1.4, borderColor: colors.edge,
    alignItems: "center", justifyContent: "center",
  },
  checked: { backgroundColor: colors.accent, borderColor: colors.accent },
  name: { flex: 1, minWidth: 0, fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  more: { width: 44, height: CATEGORY_ROW, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  lifted: {
    zIndex: 10,
    elevation: 8,
    borderRadius: 6,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    backgroundColor: colors.paperRaised2,
  },
}));
