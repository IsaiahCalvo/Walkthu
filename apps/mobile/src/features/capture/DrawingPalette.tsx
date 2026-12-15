import { useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SurveyIcon } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import type { Pin } from "./PinnedTools";
import type { DrawTool, EraserRadius } from "./marks";
import { fontSizes, highlightSwatches, opacitySteps, patterns, paintFor, samePaint, pixels, points, swatches, widthSteps, type PaintTool, type ToolPaint, type ToolPaints } from "./toolPaint";

export function PaintStrip({ tool, paint, change }: { tool: PaintTool; paint: ToolPaint; change: (value: ToolPaint) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [menu, setMenu] = useState<"color" | "width" | "font" | "opacity" | "fill" | "fillOpacity" | "pattern" | null>(null);
  const canFill = ["rectangle", "ellipse", "polygon", "cloud"].includes(tool);
  const palette = tool === "highlighter" ? highlightSwatches : swatches;
  const apply = (value: Partial<ToolPaint>) => { change({ ...paint, ...value }); setMenu(null); };

  function choices(key: "width" | "font" | "opacity" | "fillOpacity", title: string, selected: number, options: number[]) {
    const percent = key === "opacity" || key === "fillOpacity";
    const label = (value: number) => percent ? Math.round(value * 100) + "%" : value + " pt";
    const expanded = menu === key;
    return <>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityValue={{ text: label(selected) }}
        accessibilityState={{ expanded }} style={styles.width} hitSlop={{ top: 8, bottom: 8 }}
        onPress={() => setMenu(expanded ? null : key)}>
        {key === "fillOpacity" && <Text style={styles.value}>Fill</Text>}
        {key === "font" && <Text style={styles.value}>Aa</Text>}
        <Text style={styles.value}>{label(selected)}</Text><SurveyIcon name="down" size={12} color={colors.ink} />
      </Pressable>
      {expanded && options.map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={label(value)}
        accessibilityState={{ selected: value === selected }} style={[styles.choice, value === selected && styles.active]}
        onPress={() => apply(key === "width" ? { widthPx: pixels(value) } : key === "font" ? { fontSizePx: pixels(value) } : { [key]: value })}>
        <Text style={styles.value}>{percent ? label(value) : value}</Text>
      </Pressable>)}
    </>;
  }

  return <>
    {(!menu || menu === "color") && <Pressable accessibilityRole="button" accessibilityLabel="Stroke color"
      accessibilityState={{ expanded: menu === "color" }} style={styles.choice}
      onPress={() => setMenu(menu ? null : "color")}>
      <View style={[styles.dot, { borderColor: paint.color, backgroundColor: "#fff" }]} />
    </Pressable>}
    {menu === "color" && Object.entries(palette).map(([name, color]) =>
      <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
        accessibilityState={{ selected: paint.color === color }} onPress={() => apply({ color })} style={styles.choice}>
        <View style={[styles.dot, { backgroundColor: color }, color === paint.color && styles.chosen]} />
      </Pressable>)}
    {canFill && (!menu || menu === "fill") && <Pressable accessibilityRole="button" accessibilityLabel="Fill color"
      accessibilityState={{ expanded: menu === "fill" }} style={styles.choice} onPress={() => setMenu(menu ? null : "fill")}>
      {paint.fillColor ? <View style={[styles.fill, { backgroundColor: paint.fillColor }]} /> : <Text style={styles.value}>Fill</Text>}
    </Pressable>}
    {menu === "fill" && Object.entries({ None: "none", ...swatches }).map(([name, color]) =>
      <Pressable key={name} accessibilityRole="button" accessibilityLabel={"Fill " + name}
        accessibilityState={{ selected: (paint.fillColor ?? "none") === color }} style={styles.choice}
        onPress={() => apply({ fillColor: color === "none" ? undefined : color, fillOpacity: paint.fillOpacity || 1 })}>
        {color === "none" ? <Text style={styles.value}>None</Text> : <View style={[styles.fill, { backgroundColor: color }]} />}
      </Pressable>)}
    {tool !== "text" && (!menu || menu === "width") && choices("width", "Stroke width", points(paint.widthPx), widthSteps(tool))}
    {paint.fontSizePx !== undefined && (!menu || menu === "font") && choices("font", "Font size", points(paint.fontSizePx), fontSizes)}
    {tool !== "text" && tool !== "callout" && tool !== "cloud" && (!menu || menu === "pattern") &&
      <Pressable accessibilityRole="button" accessibilityLabel="Line style" accessibilityState={{ expanded: menu === "pattern" }}
        onPress={() => setMenu(menu ? null : "pattern")} style={styles.choice}>
        <Text style={styles.value}>{patterns.find(([key]) => key === paint.lineStyle)?.[1] ?? "Solid"}</Text>
      </Pressable>}
    {menu === "pattern" && patterns.map(([lineStyle, label]) =>
      <Pressable key={lineStyle} accessibilityRole="button" accessibilityLabel={"Line style " + label}
        accessibilityState={{ selected: (paint.lineStyle ?? "solid") === lineStyle }} style={styles.choice}
        onPress={() => apply({ lineStyle })}><Text style={styles.value}>{label}</Text></Pressable>)}
    {canFill && paint.fillColor && (!menu || menu === "fillOpacity") &&
      choices("fillOpacity", "Fill opacity", paint.fillOpacity ?? 1, [0, ...opacitySteps])}
    {tool !== "text" && tool !== "callout" && (!menu || menu === "opacity") &&
      choices("opacity", "Stroke opacity", paint.opacity ?? 1, opacitySteps)}
  </>;
}

export function DrawingPalette({ tool, tools, paints, pick, raised, pins = [], choosePin, manage, eraserRadius }: {
  eraserRadius: EraserRadius;
  pins?: Pin[]; choosePin: (pin: Pin) => void; manage: () => void;
  tool?: DrawTool; tools: readonly DrawTool[]; paints: ToolPaints; pick: (entry: DrawTool) => void; raised: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [tray, setTray] = useState<"pins" | "tools" | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [available, setAvailable] = useState(0);
  const [offset, setOffset] = useState(0);
  // Align the end of the visible row with a complete tool at each phone width.
  // In Pan keep pinned tools one tap away. Entering a tool group must
  // still open that entire group even when there are saved presets.
  const hasPins = pins.length > 0;
  const showPins = hasPins && (tray ? tray === "pins" : !tool);
  const length = showPins ? pins.length : tools.length;
  const controls = hasPins ? 2 : 1;
  const overflow = available < (length + controls) * 44;
  const pageButton = !showPins && (tool || hasPins) && overflow;
  const count = Math.max(1, Math.min(length, Math.floor(available / 44) - controls - (pageButton ? 1 : 0)));
  const step = count * 44;
  // Switching groups remounts the scroll view. Restore the selected tool
  // rather than leaving e.g. Arrow offscreen when Shapes opens at slot 1.
  const active = showPins ? pins.findIndex(pin => pin.tool === tool &&
    (pin.tool === "eraser" ? pin.radius === eraserRadius : samePaint(pin.paint, paintFor(pin.tool, paints))))
    : tool ? tools.indexOf(tool) : -1;
  useLayoutEffect(() => {
    if (!available) return;
    const x = Math.max(0, active - count + 1) * 44;
    setOffset(x);
    scroll.current?.scrollTo?.({ x, animated: false });
  }, [active, available, count, tools[0], showPins]);
  const pinSizes = pins.map(pin => pin.tool === "eraser" ? pin.radius * 2 : points(pin.paint.fontSizePx ?? pin.paint.widthPx));
  const atEnd = offset >= (tools.length - count) * 44 - 1;
  return <View onLayout={event => setAvailable(event.nativeEvent.layout.width - 8)} pointerEvents="box-none" style={[styles.overlay, raised && { bottom: 56 }]}>
    <View style={styles.bar}>
      {showPins && <ScrollView horizontal ref={scroll} showsHorizontalScrollIndicator={false}
        style={{ width: step, flexShrink: 1, flexGrow: 0 }} contentContainerStyle={{ alignItems: "center" }}>
        {pins.map((pin, index) => {
          const paint = pin.tool === "eraser" ? undefined : pin.paint;
          const size = pinSizes[index]!;
          const ambiguous = paint && pins.some((other, i) => i !== index && other.tool === pin.tool && pinSizes[i] === size);
          const opacity = Math.round(100 * (paint?.opacity ?? 1)) + "%";
          const detail = ambiguous ? ", " + paint.color + ", " + opacity + " opacity, preset " + (index + 1) : "";
          return <Pressable key={index} accessibilityRole="button" accessibilityLabel={"Use pinned " + pin.tool + " " + size + " pt" + detail}
            accessibilityState={{ selected: active === index }} onPress={() => { setTray(null); choosePin(pin); }} onLongPress={manage}
            style={[styles.slot, active === index && styles.active]}>
            <Text style={styles.caption} numberOfLines={1} adjustsFontSizeToFit>
              {ambiguous ? size + " · " + opacity : size}
            </Text>
            <SurveyIcon name={pin.tool === "text" ? "textBox" : pin.tool} size={17}
              color={!paint || paint.color === "#000000" ? colors.ink : paint.color} />
          </Pressable>;
        })}
      </ScrollView>}
      {!showPins && (tool || expanded || hasPins) && <ScrollView key={tools[0]} ref={scroll} horizontal showsHorizontalScrollIndicator={false}
        onScroll={event => setOffset(event.nativeEvent.contentOffset.x)} scrollEventThrottle={80}
        snapToInterval={44} decelerationRate="fast"
        style={{ width: step, flexShrink: 1, flexGrow: 0 }} contentContainerStyle={{ alignItems: "center" }}>
        {tools.map(entry => {
          const paint = entry === "eraser" ? undefined : paintFor(entry, paints);
          return <Pressable key={entry} accessibilityRole="button" accessibilityLabel={entry}
            accessibilityState={{ selected: tool === entry }} onPress={() => { setTray(null); pick(entry); }}
            style={[styles.slot, tool === entry && styles.active]}>
            <Text style={styles.caption}>{paint ? points(paint.fontSizePx ?? paint.widthPx) : ""}</Text>
            <SurveyIcon name={entry === "text" ? "textBox" : entry} size={17} color={!paint || paint.color === "#000000" ? colors.ink : paint.color} />
          </Pressable>;
        })}
      </ScrollView>}
      {pageButton && <Pressable accessibilityRole="button" accessibilityLabel={atEnd ? "First tools" : "More drawing tools"}
        style={styles.slot} onPress={() => scroll.current?.scrollTo({ x: atEnd ? 0 : Math.min(offset + step, (tools.length - count) * 44) })}>
        <SurveyIcon name={atEnd ? "previous" : "next"} size={17} color={colors.inkSoft} />
      </Pressable>}
      {hasPins && <Pressable accessibilityRole="button" accessibilityLabel={showPins ? "Show all tools" : "Show pinned tools"}
        onPress={() => setTray(showPins ? "tools" : "pins")} style={styles.slot}>
        <Text style={styles.value}>{showPins ? "All" : "Pins"}</Text>
      </Pressable>}
      {(tool || hasPins) && <Pressable accessibilityRole="button" accessibilityLabel="Pinned tools" style={styles.slot} onPress={manage}>
        <SurveyIcon name="plus" size={18} color={colors.ink} />
      </Pressable>}
      {!tool && !hasPins && <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "Hide drawing tools" : "Show drawing tools"}
        style={styles.slot} onPress={() => setExpanded(!expanded)}>
        <SurveyIcon name={expanded ? "close" : "plus"} size={18} color={colors.ink} />
      </Pressable>}
    </View>
  </View>;
}

const useStyles = makeStyles(colors => ({
  overlay: { position: "absolute", left: 10, right: 10, bottom: 10, alignItems: "center" },
  bar: { flexDirection: "row", maxWidth: "100%", backgroundColor: colors.paper, padding: 3, borderRadius: 9,
    borderWidth: 1, borderColor: colors.rule, shadowColor: "#000", shadowOpacity: 0.24, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
  slot: { width: 44, height: 44, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 6 },
  active: { backgroundColor: colors.ruleStrong },
  caption: { fontFamily: fonts.semibold, fontSize: 9, color: colors.inkMuted },
  choice: { height: 36, minWidth: 36, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  width: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.paperRaised2, paddingHorizontal: 9, height: 24, borderRadius: 12 },
  fill: { width: 18, height: 18, borderWidth: 1, borderRadius: 3, borderColor: colors.ruleStrong },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.ruleStrong },
  chosen: { borderColor: colors.ink },
  value: { fontFamily: fonts.semibold, color: colors.ink, fontSize: 12 },
}));
