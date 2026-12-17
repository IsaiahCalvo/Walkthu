// Slide a Home row to act on it (KAL-907 round 5): Survey's SwipeActionsRow
// on React Native, with Survey's rules (swipeActions.ts) and numbers.
//
//   slide left:   [ row ......... ][  Delete  ]
//   slide right:  [  Share  ][ row ......... ]
//
// One action per side. Let go past half the 76px block and the row sits
// open; less and it shuts. Past ~56% of the row (a short buzz on Android)
// the block takes the whole strip and letting go runs it; a hard flick does
// the same. No-bounce springs: 0.26s open / shut, 0.4s slide away. Delete
// slides the row out, folds it shut, then runs the list's delete (Archive
// with Undo); if the row stays, it comes back. One row is open at a time;
// a scroll, a swipe on another row or a tap on the open row shuts it.
// Reduce motion: the row jumps open or shut and goes without folding.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, PanResponder, Platform, Pressable, Vibration, View, type LayoutChangeEvent } from "react-native";
import { fonts } from "@/theme";
import { makeStyles } from "@/appearance";
import { HomeIcon } from "@/components/homeIcons";
import {
  SWIPE_ACTION_WIDTH,
  SWIPE_FULL_HYSTERESIS,
  SWIPE_INTENT_SLOP,
  SWIPE_SPRING,
  canFullSwipe,
  fullSwipeThreshold,
  layerFrame,
  releaseVelocity,
  settleSwipe,
  splitSwipeSides,
  springAt,
  swipeOffset,
  swipeSide,
  type SwipeActions,
  type SwipeSide,
} from "./swipeActions";

const FOLD_DELAY_MS = 120;
const FOLD_MS = 400;
/** The phone's own back gesture starts this close to the screen's left edge. */
const EDGE_BACK_PX = 24;
/** Survey's neutral block: text at 78% over the panel; its words in ground. */
const NEUTRAL_FILL = "#bbbab7";
const NEUTRAL_INK = "#131315";
/** Survey's --danger-fill with --on-danger. */
const DANGER_FILL = "#dc2626";
const DANGER_INK = "#ffffff";

let closeOpenRow: (() => void) | null = null;
/** Shuts whichever row sits open (the list calls this as it starts to scroll). */
export function closeOpenSwipeRow() {
  closeOpenRow?.();
}

let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled?.().then((on) => { reduceMotion = on; }).catch(() => {});
AccessibilityInfo.addEventListener?.("reduceMotionChanged", (on: boolean) => { reduceMotion = on; });

type Spring = {
  get: () => number;
  jump: (v: number) => void;
  stop: () => void;
  to: (target: number, options: { duration: number; velocity?: number; onComplete?: () => void }) => void;
};

/** A value moved by Survey's no-bounce spring, one frame at a time. */
function makeSpring(apply: () => void): Spring {
  let value = 0;
  let frame = 0;
  const stop = () => { if (frame) cancelAnimationFrame(frame); frame = 0; };
  return {
    get: () => value,
    jump(v) { stop(); value = v; apply(); },
    stop,
    to(target, { duration, velocity = 0, onComplete }) {
      stop();
      if (reduceMotion || Math.abs(target - value) < 0.5) {
        value = target;
        apply();
        onComplete?.();
        return;
      }
      const from = value;
      const start = Date.now();
      const step = () => {
        const s = springAt({ from, to: target, velocity, duration, t: (Date.now() - start) / 1000 });
        if (Math.abs(s.value - target) < 0.5 && Math.abs(s.velocity) < 10) {
          value = target;
          frame = 0;
          apply();
          onComplete?.();
          return;
        }
        value = s.value;
        apply();
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
  };
}

type LayerValues = { layerX: Animated.Value; anchorX: Animated.Value; icon: Animated.Value; iconScale: Animated.Value; label: Animated.Value };
const layerValues = (): LayerValues => ({
  layerX: new Animated.Value(0), anchorX: new Animated.Value(0), icon: new Animated.Value(0),
  iconScale: new Animated.Value(0.6), label: new Animated.Value(0),
});

export function SwipeRow({
  actions,
  label,
  disabled = false,
  children,
}: {
  actions: SwipeActions;
  /** The row's name, for each action's spoken label ("Share Level 2"). */
  label: string;
  /** Select mode: no swipe. */
  disabled?: boolean;
  children: ReactNode;
}) {
  const styles = useStyles();
  const sides = splitSwipeSides(actions);
  const sidesRef = useRef(sides);
  sidesRef.current = sides;
  const off = disabled || sides.leading.length + sides.trailing.length === 0;
  const [revealed, setRevealed] = useState(false);
  const [open, setOpen] = useState(false);
  const [folding, setFolding] = useState(false);
  const width = useRef(320);
  const height = useRef(0);
  const contentX = useRef(new Animated.Value(0)).current;
  const fold = useRef(new Animated.Value(1)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const layers = useRef({ leading: layerValues(), trailing: layerValues() }).current;

  const engine = useMemo(() => {
    let armed = false;
    let coverSide: SwipeSide | null = null;
    let isOpen = false;
    let removing = false;
    let shown = false;
    let mounted = true;
    let foldTimer: ReturnType<typeof setTimeout> | null = null;
    const list = (side: SwipeSide) => (side === "leading" ? sidesRef.current.leading : sidesRef.current.trailing);

    const paint = () => {
      const x = xs.get();
      const c = cs.get();
      contentX.setValue(x);
      const nowShown = x !== 0;
      if (nowShown !== shown) {
        shown = nowShown;
        if (mounted) setRevealed(nowShown);
      }
      for (const side of ["leading", "trailing"] as const) {
        if (!list(side).length) continue;
        const f = layerFrame({ x, side, rank: 0, count: 1, coverRank: coverSide === side ? 0 : null, cover: c });
        const v = layers[side];
        v.layerX.setValue(f.layerX);
        v.anchorX.setValue(f.anchorX);
        v.icon.setValue(f.iconOpacity);
        v.iconScale.setValue(f.iconScale);
        v.label.setValue(f.labelOpacity);
      }
    };
    const xs = makeSpring(paint);
    const cs = makeSpring(paint);
    const setCover = (on: boolean) => {
      if (reduceMotion) cs.jump(on ? 1 : 0);
      else cs.to(on ? 1 : 0, { duration: SWIPE_SPRING.morph });
    };

    function settle(target: number, velocity = 0) {
      if (armed || (target !== 0 && cs.get() !== 0)) setCover(false);
      armed = false;
      const x = xs.get();
      // Coming back from the far side, a hard flick is capped.
      const v = target === 0 && Math.sign(velocity) === -Math.sign(x)
        ? Math.sign(velocity) * Math.min(Math.abs(velocity), Math.abs(x) * 12)
        : velocity;
      xs.to(target, {
        duration: target === 0 ? SWIPE_SPRING.smooth : SWIPE_SPRING.snappy,
        velocity: v,
        onComplete: () => { if (target === 0) { cs.jump(0); coverSide = null; } },
      });
      const nowOpen = target !== 0;
      if (nowOpen) {
        if (closeOpenRow && closeOpenRow !== close) closeOpenRow();
        closeOpenRow = close;
      } else if (closeOpenRow === close) closeOpenRow = null;
      if (nowOpen !== isOpen) { isOpen = nowOpen; if (mounted) setOpen(nowOpen); }
    }
    function close() { if (!removing) settle(0); }

    /** Run a side's action: Delete slides the row away and folds it; the
     * other runs and the row slides home. */
    function run(side: SwipeSide, velocity = 0) {
      const action = list(side)[0];
      if (!action || removing) return;
      const dir = side === "leading" ? 1 : -1;
      armed = false;
      coverSide = side;
      setCover(true);
      if (!action.danger) {
        action.onSelect();
        settle(0, velocity);
        return;
      }
      removing = true;
      if (closeOpenRow === close) closeOpenRow = null;
      const restore = () => {
        removing = false;
        if (!mounted) return;
        fold.setValue(1);
        fade.setValue(1);
        setFolding(false);
        settle(0);
      };
      const finish = async () => {
        try { await action.onSelect(); } finally { setTimeout(restore, 60); }
      };
      if (reduceMotion) { void finish(); return; }
      xs.to(dir * (width.current + 2), { duration: SWIPE_SPRING.smooth, velocity: Math.sign(velocity) === dir ? velocity : 0 });
      foldTimer = setTimeout(() => {
        if (!mounted) return;
        setFolding(true);
        Animated.parallel([
          Animated.timing(fold, { toValue: 0, duration: FOLD_MS, easing: Easing.bezier(0.16, 1, 0.3, 1), useNativeDriver: false }),
          Animated.timing(fade, { toValue: 0, duration: 120, delay: 220, easing: Easing.linear, useNativeDriver: false }),
        ]).start();
        foldTimer = setTimeout(() => void finish(), FOLD_MS);
      }, FOLD_DELAY_MS);
    }

    /** Arm (or disarm) the full swipe as the row passes the line. */
    function track(x: number) {
      const side = swipeSide(x);
      const acts = side ? list(side) : [];
      const line = side ? fullSwipeThreshold(acts.length, width.current) : Infinity;
      const next = Boolean(side) && canFullSwipe(acts) && Math.abs(x) > (armed ? line - SWIPE_FULL_HYSTERESIS : line);
      if (next === armed || !side) {
        if (!side && armed) { armed = false; setCover(false); }
        return;
      }
      armed = next;
      if (next) {
        coverSide = side;
        if (Platform.OS === "android") Vibration.vibrate(8);
      }
      setCover(next);
    }

    return {
      xs, settle, close, run, track,
      get isOpen() { return isOpen; },
      get removing() { return removing; },
      get armed() { return armed; },
      dispose() {
        mounted = false;
        xs.stop();
        cs.stop();
        if (foldTimer) clearTimeout(foldTimer);
        if (closeOpenRow === close) closeOpenRow = null;
      },
    };
  }, [contentX, fold, fade, layers]);

  useEffect(() => () => engine.dispose(), [engine]);
  // Select mode turns the swipe off: the row sits shut.
  useEffect(() => { if (off && engine.isOpen) engine.settle(0); }, [off, engine]);

  const gesture = useRef<{ origin: number; samples: Array<[number, number]>; x0: number } | null>(null);
  const responder = useMemo(() => PanResponder.create({
    // A tap on the open row only shuts it: no open, no menu.
    onStartShouldSetPanResponderCapture: () => !off && engine.isOpen && !engine.removing,
    onMoveShouldSetPanResponderCapture: (event, g) => {
      if (off || engine.removing) return false;
      if (Math.hypot(g.dx, g.dy) < SWIPE_INTENT_SLOP || Math.abs(g.dy) >= Math.abs(g.dx)) return false;
      if (!engine.isOpen && engine.xs.get() === 0) {
        const side = g.dx > 0 ? sidesRef.current.leading : sidesRef.current.trailing;
        if (!side.length) return false;
        // Rightward from the screen's edge is the phone's back gesture.
        if (g.dx > 0 && event.nativeEvent.pageX - g.dx < EDGE_BACK_PX) return false;
      }
      return true;
    },
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      engine.xs.stop();
      gesture.current = { origin: engine.xs.get(), samples: [[Date.now(), event.nativeEvent.pageX]], x0: event.nativeEvent.pageX };
    },
    onPanResponderMove: (event, g) => {
      const now = gesture.current;
      if (!now) return;
      if (!g.dx && !g.dy) return;
      if (closeOpenRow && closeOpenRow !== engine.close) closeOpenRow();
      const x = swipeOffset(now.origin + g.dx, { ...sidesRef.current, rowWidth: width.current });
      engine.xs.jump(x);
      now.samples.push([Date.now(), event.nativeEvent.pageX]);
      if (now.samples.length > 12) now.samples.shift();
      engine.track(x);
    },
    onPanResponderRelease: (event, g) => {
      const now = gesture.current;
      gesture.current = null;
      if (!now) return;
      if (Math.hypot(g.dx, g.dy) < SWIPE_INTENT_SLOP) {
        engine.settle(0);
        return;
      }
      now.samples.push([Date.now(), event.nativeEvent.pageX]);
      const x = engine.xs.get();
      const side = swipeSide(x);
      const acts = side ? (side === "leading" ? sidesRef.current.leading : sidesRef.current.trailing) : [];
      const velocity = releaseVelocity(now.samples);
      const verdict = settleSwipe({ offset: x, velocity, count: acts.length, rowWidth: width.current, full: canFullSwipe(acts), armed: engine.armed });
      if (verdict === "full" && side) engine.run(side, velocity);
      else engine.settle(verdict === "open" ? Math.sign(x) * acts.length * SWIPE_ACTION_WIDTH : 0, velocity);
    },
    onPanResponderTerminate: () => {
      gesture.current = null;
      engine.settle(0);
    },
  }), [engine, off]);

  const onLayout = (event: LayoutChangeEvent) => {
    width.current = event.nativeEvent.layout.width || 320;
    if (!folding) height.current = event.nativeEvent.layout.height;
  };

  const layer = (side: SwipeSide) => {
    const action = (side === "leading" ? sides.leading : sides.trailing)[0];
    if (!action) return null;
    const v = layers[side];
    const danger = action.danger;
    const ink = danger ? DANGER_INK : NEUTRAL_INK;
    return (
      <Animated.View
        key={side}
        style={[styles.layer, side === "trailing" ? styles.trailing : styles.leading,
          { backgroundColor: danger ? DANGER_FILL : NEUTRAL_FILL, transform: [{ translateX: v.layerX }] }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label ? `${action.label} ${label}` : action.label}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? "auto" : "no-hide-descendants"}
          onPress={() => engine.run(side)}
          style={styles.fill}
        >
          <Animated.View style={[styles.anchor, side === "trailing" ? styles.anchorTrailing : styles.anchorLeading, { transform: [{ translateX: v.anchorX }] }]}>
            <View style={styles.glyph} pointerEvents="none">
              <Animated.View style={{ opacity: v.icon, transform: [{ scale: v.iconScale }] }}>
                <HomeIcon name={action.icon === "trash" ? "trash" : "share"} size={20} color={ink} />
              </Animated.View>
              <Animated.Text style={[styles.label, { color: ink, opacity: v.label }]} numberOfLines={1}>{action.label}</Animated.Text>
            </View>
          </Animated.View>
        </Pressable>
      </Animated.View>
    );
  };

  if (off) return <View onLayout={onLayout}>{children}</View>;
  return (
    <Animated.View
      onLayout={onLayout}
      style={[
        (revealed || folding) && styles.clip,
        folding && {
          height: fold.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(1, height.current)] }),
          opacity: fade,
        },
      ]}
      {...responder.panHandlers}
    >
      {revealed ? layer("leading") : null}
      {revealed ? layer("trailing") : null}
      <Animated.View style={[revealed && styles.contentRevealed, { transform: [{ translateX: contentX }] }]}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  clip: { overflow: "hidden" },
  layer: { position: "absolute", top: 0, bottom: 0, width: "100%" },
  trailing: { left: "100%" },
  leading: { right: "100%" },
  fill: { flex: 1 },
  anchor: { position: "absolute", top: 0, bottom: 0, width: 0 },
  anchorTrailing: { left: 0 },
  anchorLeading: { right: 0 },
  glyph: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: -SWIPE_ACTION_WIDTH / 2,
    width: SWIPE_ACTION_WIDTH,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  label: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 13 },
  // Above the blocks only while moved, on the panel's own fill.
  contentRevealed: { zIndex: 10, backgroundColor: colors.paper },
}));

export type { SwipeActions } from "./swipeActions";
