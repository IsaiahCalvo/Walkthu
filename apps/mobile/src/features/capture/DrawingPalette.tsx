import { useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { SurveyIcon } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import type { Pin } from "./PinnedTools";
import { eraserRadii, type DrawTool, type EraserRadius } from "./marks";
import { fontSizes, highlightSwatches, opacitySteps, patterns, paintFor, samePaint, pixels, points, swatches, widthSteps, type PaintTool, type ToolPaint, type ToolPaints } from "./toolPaint";

type Option = {
  label: string; value?: string; sample?: ReactNode; selected: boolean; choose: () => void;
};

// Keep the strip and all of its controls in place while choosing a value.
// Render outside the horizontal scroll view so even a long list can scroll
// vertically, without moving the document or losing the active setting.
function PropertyMenu({ title, value, options, children, compact = false }: {
  title: string; value: string; options: Option[]; children: ReactNode; compact?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const trigger = useRef<ComponentRef<typeof Pressable>>(null);
  const { width, height } = useWindowDimensions();
  const [anchor, setAnchor] = useState<{ top: number; center: number } | null>(null);
  const close = () => setAnchor(null);
  const open = () => {
    if (!trigger.current) return setAnchor({ top: 100, center: width / 2 });
    trigger.current.measureInWindow((x, y, w, h) => setAnchor({ top: y + h + 6, center: x + w / 2 }));
  };
  useLayoutEffect(() => setAnchor(null), [width, height]);
  return <>
    <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={title} accessibilityValue={{ text: value }}
      accessibilityState={{ expanded: !!anchor }} style={compact ? styles.choice : styles.width}
      hitSlop={{ top: 6, bottom: 6 }} onPress={open}>
      {children}
      {!compact && <SurveyIcon name="down" size={12} color={colors.inkSoft} />}
    </Pressable>
    {anchor && <Modal visible transparent animationType="none" onRequestClose={close}
      supportedOrientations={["portrait", "portrait-upside-down", "landscape"]}>
      <View style={{ flex: 1 }} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Pressable accessibilityRole="button" accessibilityLabel={"Close " + title} onPress={close} style={{ flex: 1 }} />
        <View style={[styles.menu, {
          left: Math.max(8, Math.min(anchor.center - 78, width - 164)), top: anchor.top, maxHeight: height - anchor.top - 40,
        }]}>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
            {options.map(option => <Pressable key={option.label} accessibilityRole="button" accessibilityLabel={option.label}
              accessibilityState={{ selected: option.selected }} style={[styles.option, option.selected && styles.active]}
              onPress={() => { close(); option.choose(); }}>
              {option.sample}
              <Text style={[styles.value, { flex: 1 }]}>{option.value ?? option.label}</Text>
              {option.selected && <SurveyIcon name="check" size={15} color={colors.ink} />}
            </Pressable>)}
          </ScrollView>
        </View>
      </View>
    </Modal>}
  </>;
}

export function EraserStrip({ radius, change }: { radius: EraserRadius; change: (value: EraserRadius) => void }) {
  const styles = useStyles();
  const nib = <View style={styles.nib} />;
  return <>
    <Text style={styles.value}>Whole mark</Text>
    <View style={styles.divider} />
    <PropertyMenu title="Eraser size" value={String(radius * 2)} options={eraserRadii.map(size => ({
      label: "Eraser diameter " + size * 2 + " points", value: String(size * 2), sample: nib,
      selected: size === radius, choose: () => change(size),
    }))}>
      {nib}<Text style={styles.value}>{radius * 2}</Text>
    </PropertyMenu>
  </>;
}

export function PaintStrip({ tool, paint, change }: { tool: PaintTool; paint: ToolPaint; change: (value: ToolPaint) => void }) {
  const styles = useStyles();
  const canFill = ["rectangle", "ellipse", "polygon", "cloud"].includes(tool);
  const palette = tool === "highlighter" ? highlightSwatches : swatches;
  const apply = (value: Partial<ToolPaint>) => change({ ...paint, ...value });

  function choices(key: "width" | "font" | "opacity" | "fillOpacity", title: string, selected: number, options: number[]) {
    const percent = key === "opacity" || key === "fillOpacity";
    const label = (value: number) => percent ? Math.round(value * 100) + "%" : value + " pt";
    const sample = (value: number) => key === "width" &&
      <View style={[styles.stroke, { height: Math.min(12, Math.max(1, pixels(value))) }]} />;
    return <PropertyMenu title={title} value={label(selected)} options={options.map(value => ({
      label: label(value), selected: value === selected, sample: sample(value),
      choose: () => apply(key === "width" ? { widthPx: pixels(value) } : key === "font" ? { fontSizePx: pixels(value) } : { [key]: value }),
    }))}>
      {sample(selected)}
      {key === "fillOpacity" && <Text style={styles.value}>Fill</Text>}
      {key === "font" && <Text style={styles.value}>Aa</Text>}
      <Text style={styles.value}>{label(selected)}</Text>
    </PropertyMenu>;
  }

  const pattern = patterns.find(([key]) => key === paint.lineStyle)?.[1] ?? "Solid";
  return <>
    <PropertyMenu compact title="Stroke color" value={paint.color} options={Object.entries(palette).map(([name, color]) => ({
      label: name, selected: paint.color === color, sample: <View style={[styles.dot, { backgroundColor: color }]} />,
      choose: () => apply({ color }),
    }))}>
      <View style={[styles.dot, { borderColor: paint.color, backgroundColor: "#fff" }]} />
    </PropertyMenu>
    {canFill && <PropertyMenu compact title="Fill color" value={paint.fillColor ?? "None"}
      options={Object.entries({ None: "none", ...swatches }).map(([name, color]) => ({
        label: "Fill " + name, value: name, selected: (paint.fillColor ?? "none") === color,
        sample: <View style={[styles.fill, { backgroundColor: color === "none" ? "transparent" : color }]} />,
        choose: () => apply({ fillColor: color === "none" ? undefined : color, fillOpacity: paint.fillOpacity ?? 1 }),
      }))}>
      {paint.fillColor ? <View style={[styles.fill, { backgroundColor: paint.fillColor }]} /> : <Text style={styles.value}>Fill</Text>}
    </PropertyMenu>}
    {tool !== "text" && choices("width", "Stroke width", points(paint.widthPx), widthSteps(tool))}
    {paint.fontSizePx !== undefined && choices("font", "Font size", points(paint.fontSizePx), fontSizes)}
    {tool !== "text" && tool !== "callout" && tool !== "cloud" &&
      <PropertyMenu title="Line style" value={pattern} options={patterns.map(([lineStyle, label]) => ({
        label: "Line style " + label, value: label, selected: (paint.lineStyle ?? "solid") === lineStyle,
        choose: () => apply({ lineStyle }),
      }))}>
        <Text style={styles.value}>{pattern}</Text>
      </PropertyMenu>}
    {canFill && paint.fillColor && choices("fillOpacity", "Fill opacity", paint.fillOpacity ?? 1, [0, ...opacitySteps])}
    {tool !== "text" && tool !== "callout" && choices("opacity", "Stroke opacity", paint.opacity ?? 1, opacitySteps)}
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
  const showingTools = !!tool || expanded || hasPins;
  const pageButton = showingTools && available > 0 && available < (length + controls) * 44;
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
  }, [active, available, count, tools[0], showPins, showingTools]);
  const pinSizes = pins.map(pin => pin.tool === "eraser" ? pin.radius * 2 : points(pin.paint.fontSizePx ?? pin.paint.widthPx));
  const maxOffset = (length - count) * 44;
  const atEnd = offset >= maxOffset - 1;
  return <View onLayout={event => setAvailable(event.nativeEvent.layout.width - 8)} pointerEvents="box-none" style={[styles.overlay, raised && { bottom: 56 }]}>
    <View style={styles.bar}>
      {showingTools && <ScrollView key={showPins ? "pins" : tools[0]} ref={scroll} horizontal showsHorizontalScrollIndicator={false}
        onScroll={event => setOffset(event.nativeEvent.contentOffset.x)} scrollEventThrottle={80}
        snapToInterval={44} decelerationRate="fast"
        style={{ width: step, flexShrink: 1, flexGrow: 0 }} contentContainerStyle={{ alignItems: "center" }}>
        {showPins ? pins.map((pin, index) => {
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
        }) : tools.map(entry => {
          const paint = entry === "eraser" ? undefined : paintFor(entry, paints);
          const size = paint ? points(paint.fontSizePx ?? paint.widthPx) : eraserRadius * 2;
          return <Pressable key={entry} accessibilityValue={{ text: size + " pt" }} accessibilityRole="button" accessibilityLabel={entry}
            accessibilityState={{ selected: tool === entry }} onPress={() => { setTray(null); pick(entry); }}
            style={[styles.slot, tool === entry && styles.active]}>
            <Text style={styles.caption} numberOfLines={1} adjustsFontSizeToFit>{size}</Text>
            <SurveyIcon name={entry === "text" ? "textBox" : entry} size={17} color={!paint || paint.color === "#000000" ? colors.ink : paint.color} />
          </Pressable>;
        })}
      </ScrollView>}
      {pageButton && <Pressable accessibilityRole="button" accessibilityLabel={atEnd ? "First tools" : showPins ? "More pinned tools" : "More drawing tools"}
        style={styles.slot} onPress={() => scroll.current?.scrollTo({ x: atEnd ? 0 : Math.min(Math.max(offset, 0) + step, maxOffset) })}>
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
  width: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minWidth: 72,
    gap: 5, backgroundColor: colors.paperRaised2, paddingHorizontal: 8, height: 24, borderRadius: 12 },
  nib: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ink },
  stroke: { width: 12, borderRadius: 3, backgroundColor: colors.ink },
  divider: { width: 1, height: 16, backgroundColor: colors.ruleStrong, marginHorizontal: 5 },
  menu: { position: "absolute", width: 156, backgroundColor: colors.paperRaised2, padding: 4,
    borderWidth: 1, borderColor: colors.ruleStrong, borderRadius: 12, elevation: 6, shadowColor: "#000",
    shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  option: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, minHeight: 44, borderRadius: 8 },
  fill: { width: 18, height: 18, borderWidth: 1, borderRadius: 3, borderColor: colors.ruleStrong },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.ruleStrong },
  value: { fontFamily: fonts.semibold, color: colors.ink, fontSize: 12 },
}));
