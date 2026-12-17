import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { PanResponder, Pressable, Text, TextInput, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "@/appearance";
import { Button } from "@/components/ui";
import { SurveyIcon } from "@/components/SurveyIcon";
import { Copy, MessageSquare, Trash2 } from "lucide-react-native";
import type { PopoverAnchor } from "./PlanPopover";
import { adjustmentGrips, closestGrip, handlePosition, dragMark, quickBarPlace, twoTouchFrame, type Grip, type MarkView } from "./adjustMarkGeometry";
import { turnPoint } from "@/lib/planLayout";
import { degrees, rotateMark, rotationPosition, rotationCenter } from "./markRotation";
import type { MarkStroke } from "./marks";

import { LONG_PRESS_MS, LONG_PRESS_SLOP, SELECTION_BLUE } from "./selectionStyle";
const TAP_SLOP = 8;

type Transform = { x: number; y: number; scale: number };
type Frame = { width: number; height: number };
type Anchor = ReturnType<typeof adjustmentGrips>[number];
type Props = {
  stroke: MarkStroke;
  view: MarkView;
  zoom: { value: Transform; get(): Transform };
  page: Frame;
  box: Frame;
  preview: (stroke: MarkStroke) => void;
};
type DragState = { start: () => void; end: () => void; commit: (stroke: MarkStroke) => void };
const labels: Partial<Record<Grip, string>> = {
  tip: "Leader tip", bend: "Leader bend", move: "Move markup",
  tl: "Top left corner", tr: "Top right corner", bl: "Bottom left corner", br: "Bottom right corner",
  t: "Top edge", b: "Bottom edge", l: "Left edge", r: "Right edge",
};

// The grips are siblings of the transformed page. Only their positions
// depend on zoom. Their visible dots and touch areas stay in screen points.
function Handle({ anchor, others, drag: dragState, ...props }: Props & { anchor: Anchor; others: Anchor[]; drag: DragState }) {
  const { page, zoom, box } = props;
  const { id } = anchor;
  const latest = useRef({ ...props, anchor, others, dragState });
  latest.current = { ...props, anchor, others, dragState };
  const origin = useRef<{ stroke: MarkStroke; transform: Transform; view: MarkView; grip: Grip } | null>(null);
  const handlers = useMemo(() => {
    const cancel = () => {
      if (origin.current) latest.current.preview(origin.current.stroke);
      origin.current = null;
      latest.current.dragState.end();
    };
    function drag(dx: number, dy: number, touches: number) {
      const start = origin.current;
      if (!start) return null;
      const now = latest.current.zoom.get();
      if (touches > 1 || start.transform.scale !== now.scale || start.transform.x !== now.x || start.transform.y !== now.y ||
          start.view.width !== latest.current.view.width || start.view.height !== latest.current.view.height) {
        cancel();
        return null;
      }
      const next = dragMark(start.stroke, start.grip, dx, dy, now.scale, start.view);
      latest.current.preview(next);
      return next;
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const p = latest.current;
        const transform = p.zoom.get();
        const { locationX, locationY } = e.nativeEvent;
        const grip = closestGrip(p.anchor, p.others, locationX - 22, locationY - 22, transform, p.page, p.box);
        origin.current = { stroke: p.stroke, view: p.view, transform, grip };
        p.dragState.start();
      },
      onPanResponderMove: (_, g) => { drag(g.dx, g.dy, g.numberActiveTouches); },
      // A drag commits as the finger lifts (Survey's selection), no Done step.
      onPanResponderRelease: (_, g) => {
        const moved = Math.hypot(g.dx, g.dy) > 0 ? drag(g.dx, g.dy, g.numberActiveTouches) : null;
        const start = origin.current;
        origin.current = null;
        latest.current.dragState.end();
        if (moved && start && moved !== start.stroke) latest.current.dragState.commit(moved);
      },
      onPanResponderTerminationRequest: () => true,
      onPanResponderTerminate: cancel,
    });
  }, []);

  const position = useAnimatedStyle(() => {
    const p = handlePosition(anchor, others, zoom.value, page, box);
    return { display: p.hidden ? "none" : "flex", left: p.x - 22, top: p.y - 22 };
  });
  return (
    <Animated.View accessibilityLabel={labels[id] ?? `Vertex ${Number(id.slice(7)) + 1}`} accessible {...handlers.panHandlers}
      style={[{ position: "absolute", width: 44, height: 44, alignItems: "center", justifyContent: "center" }, position]}>
      <View pointerEvents="none" style={{ width: 10, height: 10, borderRadius: 5,
        backgroundColor: "#ffffff", borderColor: SELECTION_BLUE, borderWidth: 1.5 }} />
    </Animated.View>
  );
}

/** The screen box round the selection's grips, at least 44pt each way. */
function selectionBox(anchors: Anchor[], t: Transform, page: Frame) {
  "worklet";
  const w = t.scale * page.width, h = t.scale * page.height;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const a of anchors) {
    if (a.id === "move") continue;
    left = Math.min(left, a.x * w + t.x); right = Math.max(right, a.x * w + t.x);
    top = Math.min(top, a.y * h + t.y); bottom = Math.max(bottom, a.y * h + t.y);
  }
  if (!Number.isFinite(left)) {
    const move = anchors.find(a => a.id === "move");
    const x = (move?.x ?? 0.5) * w + t.x, y = (move?.y ?? 0.5) * h + t.y;
    left = right = x; top = bottom = y;
  }
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  const width = Math.max(44, right - left), height = Math.max(44, bottom - top);
  return { left: cx - width / 2, top: cy - height / 2, width, height };
}

/** What the plan lends the selection box, so touches that are not for the mark still work on the plan. */
export type PlanPassThrough = {
  /** True when a canvas point lands on the selected mark itself. */
  hits: (x: number, y: number) => boolean;
  /** A still tap off the mark: pick the mark underneath, or clear the selection, as a tap on the page does. */
  tapAt: (x: number, y: number) => void;
  /** A drag or pinch that is not for the mark moves the plan instead. */
  pan: (dx: number, dy: number) => void;
  pinch: (from: { x: number; y: number; scale: number }, to: { x: number; y: number; scale: number }) => void;
  settle: () => void;
};

// Drag the mark itself to move it (no move puck). A still tap passes on (a
// second tap on a text mark opens its editor); a 380ms hold opens the menu.
// The box is a sibling of the plan's gesture detector, so it hands on what
// is not for the mark: a touch off the stroke taps or pans the plan, and a
// second finger anywhere pinches it (review 2, item 4).
function MoveArea({ anchors, drag: dragState, onTap, onHold, plan, ...props }: Props & {
  anchors: Anchor[]; drag: DragState; onTap: () => void; onHold: (at?: PopoverAnchor) => void; plan?: PlanPassThrough;
}) {
  const { zoom, page } = props;
  const latest = useRef({ ...props, anchors, dragState, onTap, onHold, plan });
  latest.current = { ...props, anchors, dragState, onTap, onHold, plan };
  const handlers = useMemo(() => {
    let origin: { stroke: MarkStroke; transform: Transform; view: MarkView } | null = null;
    let moving = false;
    let held = false;
    let onMark = true;
    let navigating = false;
    let point = { x: 0, y: 0 };
    let offset = { x: 0, y: 0 };
    let travel = { dx: 0, dy: 0 };
    let pinchFrom: { x: number; y: number; scale: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { clearTimeout(timer); timer = undefined; };
    const dropMarkDrag = () => {
      if (origin && moving) latest.current.preview(origin.stroke);
      if (origin && moving) latest.current.dragState.end();
      origin = null;
      moving = false;
    };
    const cancel = () => {
      stop();
      dropMarkDrag();
      if (navigating) latest.current.plan?.settle();
      navigating = false;
      pinchFrom = null;
    };
    function drag(dx: number, dy: number, touches: number) {
      if (!origin) return null;
      const now = latest.current.zoom.get();
      if (touches > 1 || origin.transform.scale !== now.scale || origin.transform.x !== now.x || origin.transform.y !== now.y) {
        dropMarkDrag();
        return null;
      }
      const next = dragMark(origin.stroke, "move", dx, dy, now.scale, origin.view);
      latest.current.preview(next);
      return next;
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const p = latest.current;
        const transform = p.zoom.get();
        const frame = selectionBox(p.anchors, transform, p.page);
        const { locationX = 0, locationY = 0, pageX = 0, pageY = 0, touches } = e.nativeEvent ?? {};
        point = { x: frame.left + locationX, y: frame.top + locationY };
        offset = { x: pageX - point.x, y: pageY - point.y };
        onMark = !p.plan || ((touches?.length ?? 1) <= 1 && p.plan.hits(point.x, point.y));
        origin = onMark ? { stroke: p.stroke, view: p.view, transform } : null;
        moving = false;
        held = false;
        navigating = false;
        pinchFrom = null;
        travel = { dx: 0, dy: 0 };
        stop();
        // The menu opens where the finger is held, as Survey's long press.
        const at = { x: pageX, y: pageY - 22, width: 0, height: 44 };
        if (onMark) timer = setTimeout(() => { held = true; latest.current.onHold(at); }, LONG_PRESS_MS);
      },
      onPanResponderMove: (e, g) => {
        if (held) return;
        const plan = latest.current.plan;
        const pair = g.numberActiveTouches > 1 ? twoTouchFrame(e.nativeEvent?.touches ?? [], offset) : null;
        if (pair && plan) {
          // A second finger: the mark is left where it was and the plan pinches.
          stop();
          dropMarkDrag();
          navigating = true;
          if (pinchFrom) plan.pinch(pinchFrom, pair);
          pinchFrom = pair;
          return;
        }
        if (pinchFrom) return;
        const distance = Math.hypot(g.dx, g.dy);
        if (distance > LONG_PRESS_SLOP || g.numberActiveTouches > 1) stop();
        if (!onMark) {
          if (!plan || (!navigating && distance <= TAP_SLOP)) return;
          navigating = true;
          plan.pan(g.dx - travel.dx, g.dy - travel.dy);
          travel = { dx: g.dx, dy: g.dy };
          return;
        }
        if (!moving && distance > TAP_SLOP) { moving = true; latest.current.dragState.start(); }
        if (moving) drag(g.dx, g.dy, g.numberActiveTouches);
      },
      onPanResponderRelease: (_, g) => {
        stop();
        const start = origin;
        if (navigating) { cancel(); return; }
        if (!onMark) { origin = null; latest.current.plan?.tapAt(point.x, point.y); return; }
        if (held || !start) { origin = null; return; }
        if (!moving) { origin = null; latest.current.onTap(); return; }
        const moved = drag(g.dx, g.dy, g.numberActiveTouches);
        origin = null;
        moving = false;
        latest.current.dragState.end();
        if (moved && moved !== start.stroke) latest.current.dragState.commit(moved);
      },
      onPanResponderTerminationRequest: () => !moving && !navigating,
      onPanResponderTerminate: cancel,
    });
  }, []);
  const frame = useAnimatedStyle(() => selectionBox(anchors, zoom.value, page));
  return <Animated.View accessible accessibilityLabel="Move markup" accessibilityHint="Drag to move. Hold for actions."
    onAccessibilityTap={() => onHold()} {...handlers.panHandlers} style={[{ position: "absolute" }, frame]} />;
}

function RotateGlyph() {
  return <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={SELECTION_BLUE} strokeWidth={2}
    strokeLinecap="round" strokeLinejoin="round">
    <Path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <Path d="M20 4v5h-5" />
  </Svg>;
}

function RotationGrip({ stroke, view, zoom, page, box, input, setAngle }: Props & {
  input: string; setAngle: (s: string) => void;
}) {
  const center = rotationCenter(stroke, view);
  const pivot = turnPoint(center.x / view.width, center.y / view.height, view.rotation);
  const angle = (stroke.rotationDeg ?? 0) + view.rotation;
  const latest = useRef({ input, setAngle, view, zoom, page, box, pivot, angle });
  latest.current = { input, setAngle, view, zoom, page, box, pivot, angle };
  type Position = ReturnType<typeof rotationPosition>;
  const [position, move] = useState<Position>(null);
  const handlers = useMemo(() => {
    let start: { handle: Position; transform: Transform; view: MarkView; input: string } | null = null;
    function cancel() {
      if (start) latest.current.setAngle(start.input);
      start = null;
      move(null);
    }
    function drag(dx: number, dy: number, count: number) {
      if (!start?.handle) return;
      const { x, y, cx, cy } = start.handle;
      const current = latest.current;
      const now = current.zoom.get();
      if (count > 1 || start.transform.x !== now.x || start.transform.y !== now.y || start.transform.scale !== now.scale ||
          start.view.rotation !== current.view.rotation ||
          start.view.width !== current.view.width || start.view.height !== current.view.height) return cancel();
      const u = x + dx - cx, v = y + dy - cy;
      if (Math.hypot(u, v) < 12) return;
      const turn = Math.atan2(v, u) - Math.atan2(y - cy, x - cx);
      current.setAngle(String(degrees(Number(start.input.replace(",", ".")) + Math.round(turn * 180 / Math.PI))));
      move({ x: x + dx, y: y + dy, cx, cy });
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        const data = latest.current;
        const transform = data.zoom.get();
        const handle = rotationPosition(data.pivot, data.angle, transform, data.page, data.box);
        start = { handle, transform, view: data.view, input: data.input };
      },
      onPanResponderMove: (_, g) => drag(g.dx, g.dy, g.numberActiveTouches),
      onPanResponderRelease: (_, g) => { drag(g.dx, g.dy, g.numberActiveTouches); start = null; move(null); },
      onPanResponderTerminationRequest: () => true,
      onPanResponderTerminate: cancel,
    });
  }, []);
  const style = useAnimatedStyle(() => {
    const p = position ?? rotationPosition(pivot, angle, zoom.value, page, box);
    return { display: p ? "flex" : "none", left: (p?.x ?? 0) - 22, top: (p?.y ?? 0) - 22 };
  });
  return <Animated.View accessible accessibilityLabel="Rotate markup" {...handlers.panHandlers}
    style={[{ position: "absolute", width: 44, height: 44, alignItems: "center", justifyContent: "center" }, style]}>
    <View pointerEvents="none" style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center",
      backgroundColor: "#ffffff", borderColor: SELECTION_BLUE, borderWidth: 1.5 }}><RotateGlyph /></View>
  </Animated.View>;
}

export type SelectionActions = {
  /** Start a comment thread on the mark (Survey's quick bar Comment). */
  comment?: () => void;
  duplicate?: () => void;
  remove?: () => void;
  /** The mark menu, anchored where it was asked for (the More button, or the held finger). */
  more: (at?: PopoverAnchor) => void;
  /** A still tap on the selected mark (a second tap edits a text mark). */
  tap: () => void;
};

// Survey's selection quick bar (SelectionQuickBar.css): 44 tall, 40pt buttons,
// the panel fill, a line border, 8pt corners and the popover shadow, above
// the selection (below it when there is no room). It hides while dragging.
function QuickBar({ anchors, zoom, page, box, actions, hidden }: Pick<Props, "zoom" | "page" | "box"> & {
  anchors: Anchor[]; actions: SelectionActions; hidden: boolean;
}) {
  const { colors } = useTheme();
  const moreButton = useRef<ComponentRef<typeof View>>(null);
  const count = 1 + (actions.comment ? 1 : 0) + (actions.duplicate ? 1 : 0) + (actions.remove ? 1 : 0);
  const width = count * 40 + 8;
  const place = useAnimatedStyle(() => ({
    opacity: hidden ? 0 : 1,
    ...quickBarPlace(selectionBox(anchors, zoom.value, page), width, box),
  }));
  const button = (label: string, icon: ReactNode, onPress: () => void, ref?: typeof moreButton) =>
    <Pressable ref={ref} key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={hidden}
      style={({ pressed }) => ({ width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 6,
        backgroundColor: pressed ? colors.pressed : "transparent" })}>
      {icon}
    </Pressable>;
  return <Animated.View pointerEvents={hidden ? "none" : "box-none"} style={[{ position: "absolute", width, height: 44,
    flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderRadius: 8,
    backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.rule, shadowColor: "#000", shadowOpacity: 0.36,
    shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 }, place]}>
    {actions.comment ? button("Comment", <MessageSquare size={18} color={colors.ink} strokeWidth={1.5} />, actions.comment) : null}
    {actions.duplicate ? button("Duplicate", <Copy size={18} color={colors.ink} strokeWidth={1.5} />, actions.duplicate) : null}
    {actions.remove ? button("Delete", <Trash2 size={18} color={colors.danger} strokeWidth={1.5} />, actions.remove) : null}
    {button("More", <SurveyIcon name="moreHorizontal" size={18} color={colors.ink} />, () => {
      const node = moreButton.current;
      if (!node?.measureInWindow) { actions.more(); return; }
      node.measureInWindow((x, y, width, height) => actions.more({ x, y, width, height }));
    }, moreButton)}
  </Animated.View>;
}

/**
 * A mark selected in place (Survey's selection): blue handles show at once,
 * dragging a handle or the mark commits on release, and the quick bar offers
 * Duplicate, Delete and More. `readOnly` shows the bar only. A new `rotate`
 * number turns on the angle grip and field, which save with Done.
 */
export function MarkAdjustment({ save, close, changed, readOnly = false, rotating = false, endRotation, actions, plan, barHidden = false, ...props }: Props & {
  changed: boolean;
  /** Survey hides the quick bar while a sheet is open over the selection. */
  barHidden?: boolean;
  /** Touches in the selection box that are not for the mark go to the plan. */
  plan?: PlanPassThrough;
  save: (stroke: MarkStroke) => Promise<void>;
  close: () => void;
  readOnly?: boolean;
  /** Show the angle grip and field (from the mark menu's Rotate). */
  rotating?: boolean;
  endRotation?: () => void;
  actions?: SelectionActions;
}) {
  const { colors } = useTheme();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const pending = useRef(false);
  // The change that failed to save, so Retry sends the same one again.
  const failed = useRef<{ stroke: MarkStroke; after?: () => void } | null>(null);
  const canTurn = !readOnly && !props.stroke.text;
  const [rotation, setRotation] = useState<{ base: MarkStroke; input: string } | null>(() =>
    rotating && canTurn ? { base: props.stroke, input: String(degrees(props.stroke.rotationDeg ?? 0)) } : null);
  const [warning, warn] = useState("");
  useEffect(() => {
    if (rotating && canTurn && !rotation) setRotation({ base: props.stroke, input: String(degrees(props.stroke.rotationDeg ?? 0)) });
  }, [rotating]); // eslint-disable-line react-hooks/exhaustive-deps
  function stopRotating() {
    setRotation(null);
    warn("");
    endRotation?.();
  }
  function setAngle(input: string) {
    if (!rotation || pending.current) return;
    setRotation({ base: rotation.base, input });
    const value = input.trim().replace(",", ".");
    const valid = /^[-+]?([0-9]+([.][0-9]{0,2})?|[.][0-9]{1,2})$/.test(value) && Math.abs(Number(value)) <= 360;
    const next = valid && rotateMark(rotation.base, Number(value), props.view);
    warn(!valid ? "Enter an angle from −360° to 360°." : !next ? "Move the mark away from the page edge first." : "");
    if (next) props.preview(next);
  }
  // A traced plan can contain thousands of points. Keep only a bounded
  // set of touch responders on screen, with access to every vertex.
  const [firstVertex, setFirstVertex] = useState(0);
  const grips = adjustmentGrips(props.stroke, props.view);
  const vertexCount = grips[0]?.id.startsWith("vertex:") ? grips.length - 1 : 0;
  const perPage = 32;
  const anchors = vertexCount > perPage
    ? [...grips.slice(firstVertex, Math.min(firstVertex + perPage, vertexCount)), grips[vertexCount]!]
    : grips;
  async function commit(stroke: MarkStroke, after?: () => void) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await save(stroke);
      failed.current = null;
      after?.();
    } catch {
      failed.current = { stroke, after };
      setError("Could not save. Try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const drag: DragState = {
    start: () => setDragging(true),
    end: () => setDragging(false),
    commit: stroke => void commit(stroke),
  };
  const editable = !readOnly && !busy;
  return <>
    {editable && !rotation && actions ? <MoveArea {...props} anchors={grips} drag={drag} onTap={actions.tap} onHold={actions.more} plan={plan} /> : null}
    {editable && rotation && <RotationGrip {...props} input={warning ? String(props.stroke.rotationDeg ?? 0) : rotation.input}
      setAngle={setAngle} />}
    {editable && !rotation && anchors.filter(anchor => anchor.id !== "move").map(anchor =>
      <Handle key={anchor.id} anchor={anchor} others={anchors} drag={drag} {...props} />)}
    {actions && !rotation ? <QuickBar anchors={grips} zoom={props.zoom} page={props.page} box={props.box} hidden={dragging || busy || changed || barHidden}
      actions={readOnly ? { more: actions.more, tap: actions.tap, duplicate: actions.duplicate, comment: actions.comment } : actions} /> : null}
    {rotation || error || (vertexCount > perPage && !readOnly) ? (
      <View style={{ position: "absolute", bottom: 6, maxWidth: "100%", padding: 6, gap: 4,
        borderRadius: 10, backgroundColor: colors.paperDeep }}>
        {warning || error ? <Text accessibilityRole="alert" style={{ color: colors.ink }}>{warning || error}</Text> : null}
        {rotation ? <View style={{ flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: colors.ink }}>Angle (°)</Text>
          <TextInput accessibilityLabel="Angle in degrees" editable={!busy} selectTextOnFocus
            keyboardType="decimal-pad" value={rotation.input} onChangeText={setAngle} maxLength={8}
            style={{ minHeight: 44, minWidth: 80, color: colors.ink, backgroundColor: colors.paperDeep,
              borderColor: SELECTION_BLUE, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8 }} />
        </View> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
          {vertexCount > perPage && !rotation ? (
            <Button label={`Vertices ${firstVertex + 1}–${Math.min(firstVertex + perPage, vertexCount)} of ${vertexCount} ›`}
              disabled={busy} onPress={() => setFirstVertex(firstVertex + perPage < vertexCount ? firstVertex + perPage : 0)} />
          ) : null}
          {rotation ? <>
            <Button label="Cancel" disabled={busy} onPress={() => { props.preview(rotation.base); stopRotating(); }} />
            <Button label={busy ? "Saving…" : "Done"} kind="primary" disabled={busy || !changed || !!warning}
              onPress={() => void commit(props.stroke, stopRotating)} />
          </> : error ? <>
            <Button label="Deselect" disabled={busy} onPress={close} />
            {failed.current ? <Button label="Retry" kind="primary" disabled={busy}
              onPress={() => { const last = failed.current; if (last) void commit(last.stroke, last.after); }} /> : null}
          </> : null}
        </View>
      </View>
    ) : null}
  </>;
}
