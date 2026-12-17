import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { toast } from "@/components/toastStore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTheme } from "@/appearance";
import { Button, IconButton, Sheet } from "@/components/ui";
import { SurveyIcon } from "@/components/SurveyIcon";
import { eraserRadii, type DrawTool, type EraserRadius } from "./marks";
import { validTextStyle } from "./textStyle";
import { paintFor, patterns, points, samePaint, type PaintTool, type ToolPaint, type ToolPaints } from "./toolPaint";

export type Pin = { tool: PaintTool; paint: ToolPaint } | { tool: "eraser"; radius: EraserRadius };
export function preset(tool: DrawTool, paints: ToolPaints, radius: EraserRadius): Pin {
  return tool === "eraser" ? { tool, radius } : { tool, paint: paintFor(tool, paints) };
}
export const pinLabel = (pin: Pin) => pin.tool === "eraser" ? "Eraser " + pin.radius * 2 + " pt" :
  (pin.tool === "text" ? "Text box" : pin.tool[0]!.toUpperCase() + pin.tool.slice(1)) + " " +
  points(pin.paint.fontSizePx ?? pin.paint.widthPx) + " pt";

const color = (value: unknown) => typeof value === "string" && /^#[a-f\d]{6}$/i.test(value);
const between = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function validPin(value: unknown): value is Pin {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const pin = value as Pin;
  if (pin.tool === "eraser") return eraserRadii.includes(pin.radius);
  if (!["pen", "highlighter", "rectangle", "ellipse", "polygon", "polyline", "cloud", "arrow", "line", "text", "callout"].includes(pin.tool)) return false;
  const p = pin.paint;
  if (!p || !color(p.color) || !between(p.widthPx, 0, 200)) return false;
  // Text uses zero as a placeholder. Callout frames and ordinary strokes
  // have different minimum widths in the saved annotation format.
  if (pin.tool === "callout" ? p.widthPx < 1 : pin.tool !== "text" && p.widthPx <= 0) return false;
  const text = pin.tool === "text" || pin.tool === "callout";
  const shape = ["rectangle", "ellipse", "polygon", "cloud"].includes(pin.tool);
  if (p.fontSizePx !== undefined && (!text || !between(p.fontSizePx, 6, 200))) return false;
  if (p.fillColor !== undefined && (!shape || !color(p.fillColor))) return false;
  if (p.fillOpacity !== undefined && (!shape || !between(p.fillOpacity, 0, 1))) return false;
  if (p.opacity !== undefined && !between(p.opacity, 0.05, 1)) return false;
  if (p.textStyle !== undefined && (!text || !validTextStyle(p.textStyle))) return false;
  return p.lineStyle === undefined || (!text && pin.tool !== "cloud" && patterns.some(([style]) => style === p.lineStyle));
}

export function samePin(a: Pin, b: Pin) {
  if (a.tool === "eraser" || b.tool === "eraser") {
    return a.tool === "eraser" && b.tool === "eraser" && a.radius === b.radius;
  }
  return a.tool === b.tool && samePaint(a.paint, b.paint);
}

export function usePins(owner: string) {
  const key = "walkthru.pins." + owner;
  const [state, setState] = useState<{ key: string; pins: Pin[] }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    async function read() {
      try {
        const rows = JSON.parse(await AsyncStorage.getItem(key) ?? "[]");
        if (!Array.isArray(rows) || !rows.every(validPin)) throw Error();
        // Older presets predate opacity and font size. Restore the tool's
        // default for those fields so the caption and the saved mark agree.
        if (live) setState({ key, pins: rows.map(pin => pin.tool === "eraser" ? pin :
          { tool: pin.tool, paint: paintFor(pin.tool, { [pin.tool]: pin.paint }) }) });
      } catch { if (live) setFailed(true); }
    }
    void read();
    return () => { live = false; };
  }, [key, attempt]);
  const pins = state?.key === key ? state.pins : undefined;
  async function save(next: Pin[]) {
    if (busy || !pins) return;
    if (!next.every(validPin)) {
      toast.error("Couldn’t save pinned tools. Choose a valid tool style and try again.");
      return;
    }
    setBusy(true);
    try {
      await AsyncStorage.setItem(key, JSON.stringify(next));
      setState(prev => prev?.key === key ? { key, pins: next } : prev);
    } catch { toast.error("Couldn’t save pinned tools. Try again. Your saved tools haven’t changed."); }
    finally { setBusy(false); }
  }
  return { pins, busy, failed, retry: () => retry(n => n + 1), save };
}

export function PinnedTools({ store, current, close, choose, visible = true, bottomInset }: {
  /** Kept mounted so the sheet slides away before it unmounts. */
  visible?: boolean;
  /** The plan's dock, which the sheet stands on. */
  bottomInset?: number;
  store: ReturnType<typeof usePins>; current?: Pin; close: () => void; choose: (pin: Pin) => void;
}) {
  const { colors, type } = useTheme();
  const { pins, busy, failed, retry, save } = store;
  const exists = current && pins?.some(pin => samePin(pin, current));
  return <Sheet visible={visible} title="Pinned tools" onClose={close} bottomInset={bottomInset}>
    <Text style={type.meta}>Saved on this device for your account.</Text>
    {failed ? <Button label="Couldn’t load tools · Retry" onPress={retry} /> : pins && <>
      {current ? <Button disabled={busy || exists} kind="primary" label={exists ? "Already pinned" : "Pin current tool"}
        onPress={() => void save([...pins, current])} /> : <Text style={type.body}>Choose a drawing tool to pin its style.</Text>}
      {pins.map((pin, index) => <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Button label={pinLabel(pin)} onPress={() => choose(pin)} style={{ flex: 1 }}
          icon={<SurveyIcon name={pin.tool === "text" ? "textBox" : pin.tool} size={16}
            color={pin.tool === "eraser" ? colors.ink : pin.paint.color} />} />
        {([-1, 1] as const).map(delta => <IconButton key={delta} label={"Move " + pinLabel(pin) + (delta < 0 ? " up" : " down")}
          disabled={busy || !pins[index + delta]} onPress={() => {
            const next = [...pins];
            next.splice(index, 1);
            next.splice(index + delta, 0, pin);
            void save(next);
          }}>
          <View style={{ transform: [{ rotate: delta < 0 ? "180deg" : "0deg" }] }}>
            <SurveyIcon name="down" size={15} color={colors.ink} />
          </View>
        </IconButton>)}
        <IconButton label={"Unpin " + pinLabel(pin)} disabled={busy} onPress={() => void save(pins.filter(item => item !== pin))}>
          <SurveyIcon name="close" size={15} color={colors.ink} />
        </IconButton>
      </View>)}
    </>}
  </Sheet>;
}
