import { useMemo, useRef, useState } from "react";
import { PanResponder, Text, TextInput, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useTheme } from "@/appearance";
import { Button } from "@/components/ui";
import { adjustmentGrips, closestGrip, handlePosition, dragMark, type Grip, type MarkView } from "./adjustMarkGeometry";
import { turnPoint } from "@/lib/planLayout";
import { degrees, rotateMark, rotationPosition, rotationCenter } from "./markRotation";
import type { MarkStroke } from "./marks";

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
const labels: Partial<Record<Grip, string>> = {
  tip: "Leader tip", bend: "Leader bend", move: "Move markup",
  tl: "Top left corner", tr: "Top right corner", bl: "Bottom left corner", br: "Bottom right corner",
  t: "Top edge", b: "Bottom edge", l: "Left edge", r: "Right edge",
};

// The grips are siblings of the transformed page. Only their positions
// depend on zoom. Their visible dots and touch areas stay in screen points.
function Handle({ anchor, others, ...props }: Props & { anchor: Anchor; others: Anchor[] }) {
  const { colors } = useTheme();
  const { page, zoom, box } = props;
  const { id } = anchor;
  const move = id === "move";
  const latest = useRef({ ...props, anchor, others });
  latest.current = { ...props, anchor, others };
  const origin = useRef<{ stroke: MarkStroke; transform: Transform; view: MarkView; grip: Grip } | null>(null);
  const handlers = useMemo(() => {
    const cancel = () => {
      if (origin.current) latest.current.preview(origin.current.stroke);
      origin.current = null;
    };
    function drag(dx: number, dy: number, touches: number) {
      const start = origin.current;
      if (!start) return;
      const now = latest.current.zoom.get();
      if (touches > 1 || start.transform.scale !== now.scale || start.transform.x !== now.x || start.transform.y !== now.y ||
          start.view.width !== latest.current.view.width || start.view.height !== latest.current.view.height) {
        cancel();
        return;
      }
      latest.current.preview(dragMark(start.stroke, start.grip, dx, dy, now.scale, start.view));
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const p = latest.current;
        const transform = p.zoom.get();
        const { locationX, locationY } = e.nativeEvent;
        const grip = closestGrip(p.anchor, p.others, locationX - 22, locationY - 22, transform, p.page, p.box);
        origin.current = { stroke: p.stroke, view: p.view, transform, grip };
      },
      onPanResponderMove: (_, g) => drag(g.dx, g.dy, g.numberActiveTouches),
      onPanResponderRelease: (_, g) => { drag(g.dx, g.dy, g.numberActiveTouches); origin.current = null; },
      onPanResponderTerminationRequest: () => true,
      onPanResponderTerminate: cancel,
    });
  }, []);

  const position = useAnimatedStyle(() => {
    const p = handlePosition(anchor, others, zoom.value, page, box);
    return { display: p.hidden ? "none" : "flex", left: p.x - 22, top: p.y - 22 };
  });
  const diameter = move ? 36 : 11;
  return (
    <Animated.View accessibilityLabel={labels[id] ?? `Vertex ${Number(id.slice(7)) + 1}`} accessible {...handlers.panHandlers}
      style={[{ position: "absolute", width: 44, height: 44, alignItems: "center", justifyContent: "center" }, position]}>
      <View pointerEvents="none" style={{ width: diameter, height: diameter, borderRadius: diameter / 2,
        alignItems: "center", justifyContent: "center", backgroundColor: colors.pageWhite,
        borderColor: colors.accent, borderWidth: 1.5 }}>
        {move ? [0, 90, 180, 270].map(angle => (
          <View key={angle} style={{ position: "absolute", width: 24, height: 24, transform: [{ rotate: angle + "deg" }] }}>
            <View style={{ position: "absolute", left: 11, top: 2, width: 2, height: 11, backgroundColor: colors.accent }} />
            <View style={{ position: "absolute", left: 8, top: 2, width: 8, height: 8, borderColor: colors.accent,
              borderLeftWidth: 2, borderTopWidth: 2, transform: [{ rotate: "45deg" }] }} />
          </View>
        )) : null}
      </View>
    </Animated.View>
  );
}

function RotationGrip({ stroke, view, zoom, page, box, input, setAngle }: Props & {
  input: string; setAngle: (s: string) => void;
}) {
  const { colors } = useTheme();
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
    <Text style={{ backgroundColor: colors.pageWhite, color: colors.accent, textAlign: "center",
      borderRadius: 16, borderColor: colors.accent, overflow: "hidden", borderWidth: 1.5,
      width: 32, height: 32, fontSize: 21, lineHeight: 28 }}>↻</Text>
  </Animated.View>;
}

export function MarkAdjustment({ save, close, changed, ...props }: Props & {
  changed: boolean;
  save: () => Promise<void>;
  close: () => void;
}) {
  const { colors } = useTheme();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [rotation, setRotation] = useState<{ base: MarkStroke; input: string } | null>(null);
  const [warning, warn] = useState("");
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
  async function apply() {
    if (pending.current || !changed || warning) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await save();
      close();
    } catch {
      setError("Could not save. Try again or cancel.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <>
    {!busy && rotation && <RotationGrip {...props} input={warning ? String(props.stroke.rotationDeg ?? 0) : rotation.input}
      setAngle={setAngle} />}
    {!busy && !rotation && anchors.map(anchor => <Handle key={anchor.id} anchor={anchor} others={anchors} {...props} />)}
    <View style={{ position: "absolute", bottom: 6, maxWidth: "100%", padding: 6, gap: 4,
      borderRadius: 10, backgroundColor: colors.paperDeep }}>
      {warning || error ? <Text accessibilityRole="alert" style={{ color: colors.ink }}>{warning || error}</Text> : null}
      {rotation ? <View style={{ flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: colors.ink }}>Angle (°)</Text>
        <TextInput accessibilityLabel="Angle in degrees" editable={!busy} selectTextOnFocus
          keyboardType="decimal-pad" value={rotation.input} onChangeText={setAngle} maxLength={8}
          style={{ minHeight: 44, minWidth: 80, color: colors.ink, backgroundColor: colors.paperDeep,
            borderColor: colors.accent, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8 }} />
      </View> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        {vertexCount > perPage && !rotation ? (
          <Button label={`Vertices ${firstVertex + 1}–${Math.min(firstVertex + perPage, vertexCount)} of ${vertexCount} ›`}
            disabled={busy} onPress={() => setFirstVertex(firstVertex + perPage < vertexCount ? firstVertex + perPage : 0)} />
        ) : null}
        <Button label="Cancel" disabled={busy} onPress={close} />
        {!props.stroke.text && (rotation ?
          <Button label="Back" disabled={busy} onPress={() => {
            if (warning) props.preview(rotation.base);
            setRotation(null); warn("");
          }} /> :
          <Button label="Rotate" disabled={busy} onPress={() => {
            setRotation({ base: props.stroke, input: String(degrees(props.stroke.rotationDeg ?? 0)) });
            setError("");
          }} />)}
        <Button label={busy ? "Saving…" : "Done"} kind="primary" disabled={busy || !changed || !!warning} onPress={() => void apply()} />
      </View>
    </View>
  </>;
}
