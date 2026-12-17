// Survey's SwipeActionsRow on the phone (src/components/SwipeActionsRow.jsx,
// utils/swipeActions.js): swipe a row left to show its actions in 76px
// blocks, Delete last in red. Past half the blocks it stays open; a full
// swipe past 56% of the row runs the last action; a flick decides by its
// direction. One row is open at a time: scrolling, a tap or another swipe
// shuts it. Reduce motion: it jumps open and shut.
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, PanResponder, Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { useReduceMotion } from "@/lib/motion";
import { ICON_STROKE } from "@/phoneLayout";
import { haptics } from "@/lib/haptics";
import { ROW_SWIPE, fullSwipeArmed, swipeOutcome } from "./templatesModel";

const SPRING = Easing.bezier(0.32, 0.72, 0, 1);

export type SwipeAction = {
  key: string;
  label: string;
  Icon: LucideIcon;
  danger?: boolean;
  /** Shown dimmed: a tap says why it can't run (Survey keeps it in the row). */
  disabledReason?: string;
  run: () => void;
};

let shutOpenRow: (() => void) | null = null;

/** Shuts whichever row is open (a scroll or a tap elsewhere calls this). */
export function shutSwipeRows() {
  shutOpenRow?.();
  shutOpenRow = null;
}

export function SwipeRow({ actions, disabled = false, children }: { actions: SwipeAction[]; disabled?: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const x = useRef(new Animated.Value(0)).current;
  const rest = useRef(0);
  const rowWidth = useRef(0);
  const actionsWidth = actions.length * ROW_SWIPE.block;
  /** Past the full-swipe line right now: crossing it taps the phone once (Survey's 8ms tick). */
  const armed = useRef(false);
  const live = useRef({ actions, disabled, reduceMotion, actionsWidth });
  useEffect(() => {
    live.current = { actions, disabled, reduceMotion, actionsWidth };
  });

  const settle = useRef((to: number, ms: number = ROW_SWIPE.springMs, then?: () => void) => {
    rest.current = to;
    Animated.timing(x, { toValue: to, duration: live.current.reduceMotion ? 0 : ms, easing: SPRING, useNativeDriver: true })
      .start(({ finished }) => finished && then?.());
  }).current;
  const shut = useRef(() => settle(0)).current;
  useEffect(() => () => {
    if (shutOpenRow === shut) shutOpenRow = null;
  }, [shut]);

  const pan = useRef(PanResponder.create({
    // A tap on an open row shuts it instead of opening the row.
    onStartShouldSetPanResponderCapture: () => rest.current !== 0,
    // Capture: a sideways drag belongs to the row even when it began on a button in it.
    onMoveShouldSetPanResponderCapture: (_, g) => !live.current.disabled && live.current.actions.length > 0
      && Math.abs(g.dx) > ROW_SWIPE.slop && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
    onPanResponderGrant: () => {
      if (shutOpenRow && shutOpenRow !== shut) shutSwipeRows();
      x.stopAnimation();
      armed.current = false;
    },
    onPanResponderMove: (_, g) => {
      const next = rest.current + g.dx;
      const lastAction = live.current.actions[live.current.actions.length - 1];
      const past = fullSwipeArmed(next, rowWidth.current, Boolean(lastAction && !lastAction.disabledReason), armed.current);
      if (past && !armed.current) haptics.light();
      armed.current = past;
      // Past shut it resists, as an iOS list does.
      x.setValue(next > 0 ? next * 0.3 : next);
    },
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) < ROW_SWIPE.slop) {
        settle(0);
        if (shutOpenRow === shut) shutOpenRow = null;
        return;
      }
      const offset = rest.current + g.dx;
      const lastAction = live.current.actions[live.current.actions.length - 1];
      // A full swipe never runs an action that can't run here.
      const outcome = swipeOutcome(offset, g.vx, live.current.actionsWidth, rowWidth.current, Boolean(lastAction && !lastAction.disabledReason));
      if (outcome === "full") {
        const last = live.current.actions[live.current.actions.length - 1];
        settle(-rowWidth.current, ROW_SWIPE.slideAwayMs, () => {
          last?.run();
          settle(0, 0);
        });
        shutOpenRow = null;
        return;
      }
      if (outcome === "open") {
        settle(-live.current.actionsWidth);
        shutOpenRow = shut;
      } else {
        settle(0);
        if (shutOpenRow === shut) shutOpenRow = null;
      }
    },
    onPanResponderTerminate: () => settle(rest.current),
    onPanResponderTerminationRequest: () => false,
  })).current;

  return (
    <View style={styles.wrap} onLayout={(event: LayoutChangeEvent) => { rowWidth.current = event.nativeEvent.layout.width; }}>
      <View style={[styles.actions, { width: actionsWidth }]}>
        {actions.map(({ key, label, Icon, danger, disabledReason, run }) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: Boolean(disabledReason) }}
            accessibilityHint={disabledReason}
            onPress={() => {
              settle(0);
              shutOpenRow = null;
              run();
            }}
            style={({ pressed }) => [styles.block, danger ? styles.danger : styles.plain, pressed && (danger ? styles.dangerPressed : styles.pressed)]}
          >
            <View style={[styles.blockInner, disabledReason ? styles.off : null]}>
              <Icon size={16} color={danger ? colors.onAccent : colors.ink} strokeWidth={ICON_STROKE} />
              <Text style={[styles.label, danger && { color: colors.onAccent }]}>{label}</Text>
            </View>
          </Pressable>
        ))}
      </View>
      <Animated.View
        {...pan.panHandlers}
        style={[styles.front, { transform: [{ translateX: x }] }]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { overflow: "hidden" },
  actions: { position: "absolute", top: 0, bottom: 0, right: 0, flexDirection: "row" },
  block: { width: ROW_SWIPE.block, alignItems: "center", justifyContent: "center" },
  blockInner: { alignItems: "center", justifyContent: "center", gap: 4 },
  off: { opacity: 0.45 },
  plain: { backgroundColor: colors.paperRaised2 },
  pressed: { backgroundColor: colors.pressed },
  danger: { backgroundColor: colors.danger },
  dangerPressed: { backgroundColor: colors.dangerText },
  label: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ink },
  front: { backgroundColor: colors.paper },
}));
