import { useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { measureAnchor, Popover, type PopoverAnchor } from "./PlanPopover";
import { SurveyIcon } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import type { Pin } from "./PinnedTools";
import { eraserRadii, type DrawTool, type EraserMode, type EraserRadius } from "./marks";
import { fontSizes, paintFor, patterns, samePaint, pixels, points, takesLineStyle, textFrameWidthPx, twoColours, widthSteps, type PaintTool, type ToolPaint, type ToolPaints } from "./toolPaint";
import { checkInk, COLOUR_NAMES, HIGHLIGHT_QUICK_COLOURS, needsHairline, QUICK_COLOURS, sameColour } from "./colorMath";
import { LineSample, RainbowRing } from "./SheetControls";

type Option = {
  label: string; value?: string; sample?: ReactNode; selected: boolean; choose: () => void;
};

// Survey's strip dropdowns: a 72pt pill opens a popover menu just below it,
// on the suite's menu motion (100ms in, 80ms out, an 8pt slide), with 44pt
// rows. The strip and its controls stay where they are while it is open.
function PropertyMenu({ title, value, options, children, compact = false, wide = false }: {
  title: string; value: string; options: Option[]; children: ReactNode; compact?: boolean;
  /** Survey's 92pt line style pill. */
  wide?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const { width, height } = useWindowDimensions();
  const [anchor, setAnchor] = useState<PopoverAnchor | null>(null);
  const close = () => setAnchor(null);
  useLayoutEffect(() => setAnchor(null), [width, height]);
  return <>
    <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={title} accessibilityValue={{ text: value }}
      accessibilityState={{ expanded: !!anchor }} style={({ pressed }) => [compact ? styles.choice : styles.width, wide && { width: 92 }, pressed && styles.pressed]}
      hitSlop={{ top: 12, bottom: 12 }} onPress={() => measureAnchor(trigger, setAnchor)}>
      {children}
      {!compact && <SurveyIcon name="down" size={10} color={colors.inkSoft} />}
    </Pressable>
    <Popover anchor={anchor} label={title} width={176} onClose={close}>
      <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.6 }}>
        {options.map(option => <Pressable key={option.label} accessibilityRole="button" accessibilityLabel={option.label}
          accessibilityState={{ selected: option.selected }} style={({ pressed }) => [styles.option, pressed && styles.pressed]}
          onPress={() => { close(); option.choose(); }}>
          {option.sample}
          <Text style={[styles.optionText, { flex: 1 }]}>{option.value ?? option.label}</Text>
          {option.selected && <SurveyIcon name="check" size={16} color={colors.ink} />}
        </Pressable>)}
      </ScrollView>
    </Popover>
  </>;
}

// Survey's eraser strip leads with its Full | Partial switch (eraser-look,
// MobileStripSegmented): one 100 by 20 well, the chosen half raised-2 with
// its words in text-1. The plan engine can cut a mark; the older plan only
// takes whole marks, so without `changeMode` the strip says so instead.
const eraserModes = [
  { value: "entire", label: "Full", name: "Full eraser", icon: "eraserFull" },
  { value: "partial", label: "Partial", name: "Partial eraser", icon: "eraserPartial" },
] as const;

export function EraserStrip({ radius, change, mode = "entire", changeMode }: {
  radius: EraserRadius; change: (value: EraserRadius) => void;
  mode?: EraserMode; changeMode?: (value: EraserMode) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const nib = <View style={styles.nib} />;
  return <>
    {changeMode ? <View accessibilityRole="radiogroup" accessibilityLabel="Eraser mode" style={styles.modes}>
      {eraserModes.map(option => {
        const chosen = option.value === mode;
        return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.name}
          accessibilityState={{ selected: chosen, checked: chosen }} hitSlop={{ top: 12, bottom: 12 }}
          onPress={() => { if (!chosen) changeMode(option.value); }}
          style={({ pressed }) => [styles.mode, chosen && styles.active, pressed && !chosen && styles.pressed]}>
          <SurveyIcon name={option.icon} size={12} color={chosen ? colors.ink : colors.inkSoft} />
          <Text style={[styles.modeWord, chosen && styles.modeChosen]}>{option.label}</Text>
        </Pressable>;
      })}
    </View> : <Text style={styles.value}>Whole mark</Text>}
    <View style={styles.divider} />
    <PropertyMenu title="Eraser size" value={String(radius * 2)} options={eraserRadii.map(size => ({
      label: "Eraser diameter " + size * 2 + " points", value: String(size * 2), sample: nib,
      selected: size === radius, choose: () => change(size),
    }))}>
      {nib}<Text style={styles.value}>{radius * 2}</Text>
    </PropertyMenu>
  </>;
}

// Survey's strip (mobilePdfViewer.css, MobileActiveToolProperties): centred,
// never scrolls; every control is 20pt with 11pt words and 4pt gaps. Order:
// colour, a divider, the line's controls (width, line style), a divider,
// "…". A one-colour tool leads with three quick colours and a rainbow disc
// for any other; a two-colour tool (a shape, a callout) with ONE swatch, its
// fill in the centre and its border as a ring. Opacity and fill live in the
// "…" settings sheet. On the plan engine a text box is Survey's board 5:
// the box's swatch, its frame's width and line style, then the words' size.
export function PaintStrip({ tool, paint, change, openColor, openSettings, settingsOpen = false, textFrame = false }: {
  tool: PaintTool; paint: ToolPaint; change: (value: ToolPaint) => void;
  /** Open the colour picker on the line (or border), the fill or a callout's words. */
  openColor: (channel: "stroke" | "fill" | "text") => void;
  openSettings: () => void; settingsOpen?: boolean;
  /** The Text box tool on the plan engine, which draws a text box's frame and fill. */
  textFrame?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const apply = (value: Partial<ToolPaint>) => change({ ...paint, ...value });

  function choices(key: "width" | "font", title: string, selected: number, options: number[]) {
    const label = (value: number) => value + " pt";
    const sample = (value: number) => key === "width" &&
      <View style={[styles.stroke, { height: Math.min(10, Math.max(1, pixels(value))) }]} />;
    const list = options.includes(selected) ? options : [selected, ...options];
    return <PropertyMenu title={title} value={label(selected)} options={list.map(value => ({
      label: label(value), selected: value === selected, sample: sample(value),
      choose: () => apply(key === "width" ? { widthPx: pixels(value) } : { fontSizePx: pixels(value) }),
    }))}>
      {key === "font" && <Text style={styles.value}>Aa</Text>}
      <Text style={styles.value} numberOfLines={1}>{label(selected)}</Text>
    </PropertyMenu>;
  }

  const frame = tool === "text" && textFrame;
  const two = twoColours(tool) || frame;
  const quick = tool === "highlighter" ? HIGHLIGHT_QUICK_COLOURS : QUICK_COLOURS;
  const custom = !quick.some(color => sameColour(color, paint.color));
  const style = paint.lineStyle ?? "solid";
  const border = tool === "callout" ? paint.borderColor ?? paint.color : frame ? paint.borderColor : paint.color;
  return <>
    {two ? <Pressable accessibilityRole="button" accessibilityLabel="Border and fill colors"
      accessibilityValue={{ text: (border ?? "no border") + (paint.fillColor ? ", fill " + paint.fillColor : ", no fill") }}
      hitSlop={11} onPress={() => openColor("stroke")} style={({ pressed }) => [styles.choice, pressed && styles.pressed]}>
      <View style={[styles.ring, border ? { borderColor: border, opacity: frame ? 1 : Math.max(0.35, paint.opacity ?? 1) } : styles.noBorder]}>
        <View style={[styles.centre, paint.fillColor ? { backgroundColor: paint.fillColor, opacity: Math.max(0.2, paint.fillOpacity ?? 1) } : styles.noFill]} />
      </View>
    </Pressable> : <View accessibilityRole="radiogroup" accessibilityLabel="Quick colors" style={styles.quick}>
      {quick.map(color => {
        const chosen = sameColour(color, paint.color);
        return <Pressable key={color} accessibilityRole="radio" accessibilityLabel={COLOUR_NAMES[color] ?? color}
          accessibilityState={{ selected: chosen, checked: chosen }} hitSlop={{ top: 11, bottom: 11, left: 2, right: 2 }}
          onPress={() => apply({ color })} style={styles.choice}>
          <View style={[styles.quickRing, chosen && { borderColor: needsHairline(color) ? colors.inkSoft : color }]}>
            <View style={[styles.quickDot, { backgroundColor: color }, needsHairline(color) && styles.hairline]}>
              {chosen ? <SurveyIcon name="check" size={10} color={checkInk(color)} /> : null}
            </View>
          </View>
        </Pressable>;
      })}
      <Pressable accessibilityRole="button" accessibilityLabel="Open color picker" accessibilityValue={{ text: paint.color }}
        accessibilityState={{ selected: custom }} hitSlop={{ top: 11, bottom: 11, left: 2, right: 2 }}
        onPress={() => openColor(tool === "text" ? "text" : "stroke")} style={styles.choice}>
        {custom ? <View style={[styles.quickRing, { borderColor: needsHairline(paint.color) ? colors.inkSoft : paint.color }]}>
          <View style={[styles.quickDot, { backgroundColor: paint.color }, needsHairline(paint.color) && styles.hairline]}>
            <SurveyIcon name="check" size={10} color={checkInk(paint.color)} />
          </View>
        </View> : <RainbowRing size={16} plusSize={10} />}
      </Pressable>
    </View>}
    <View style={styles.divider} />
    {paint.fontSizePx !== undefined && !frame && choices("font", "Font size", points(paint.fontSizePx), fontSizes)}
    {(tool !== "text" || frame) && choices("width", "Line width", points(frame ? textFrameWidthPx(paint) : paint.widthPx), widthSteps(tool))}
    {(takesLineStyle(tool) && tool !== "callout") || frame ? <PropertyMenu title="Line style" value={patterns.find(([key]) => key === style)?.[1] ?? "Solid"}
      wide options={patterns.map(([value, label]) => ({
        label, selected: value === style, sample: <LineSample style={value} width={24} />, choose: () => apply({ lineStyle: value }),
      }))}>
      <LineSample style={style} width={18} color={colors.ink} />
      <Text style={styles.value} numberOfLines={1}>{patterns.find(([key]) => key === style)?.[1] ?? "Solid"}</Text>
    </PropertyMenu> : null}
    {frame && paint.fontSizePx !== undefined && choices("font", "Font size", points(paint.fontSizePx), fontSizes)}
    <View style={styles.divider} />
    <Pressable accessibilityRole="button" accessibilityLabel={"More " + toolName(tool) + " settings"}
      accessibilityState={{ expanded: settingsOpen }} hitSlop={11} onPress={openSettings}
      style={({ pressed }) => [styles.more, settingsOpen && styles.moreOpen, pressed && styles.pressed]}>
      <SurveyIcon name="moreHorizontal" size={15} color={settingsOpen ? colors.ink : colors.inkSoft} />
    </Pressable>
  </>;
}

function toolName(tool: PaintTool) {
  return tool === "text" ? "text box" : tool;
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
  // Survey's pinned dock: 8pt from the sides and the bottom, 4pt padding, 2pt
  // gap, 8pt corners, a line border, the panel fill and the popover shadow.
  overlay: { position: "absolute", left: 8, right: 8, bottom: 8, alignItems: "center" },
  bar: { flexDirection: "row", gap: 2, maxWidth: "100%", backgroundColor: colors.paper, padding: 4, borderRadius: 8,
    borderWidth: 1, borderColor: colors.rule, shadowColor: "#000", shadowOpacity: 0.36, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5 },
  slot: { width: 44, height: 44, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 6 },
  // The suite's one selected fill (raised-2), never a stronger grey.
  active: { backgroundColor: colors.paperRaised2 },
  caption: { fontFamily: fonts.semibold, fontSize: 9, color: colors.inkMuted },
  choice: { height: 22, width: 22, alignItems: "center", justifyContent: "center", borderRadius: 11 },
  width: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: 72,
    gap: 4, backgroundColor: colors.paperRaised2, paddingHorizontal: 7, height: 20, borderRadius: 10 },
  pressed: { backgroundColor: colors.pressed },
  nib: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ink },
  stroke: { width: 10, borderRadius: 3, backgroundColor: colors.ink },
  divider: { width: 1, height: 16, backgroundColor: colors.ruleStrong, marginHorizontal: 5 },
  quick: { flexDirection: "row", alignItems: "center", gap: 4 },
  quickRing: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  quickDot: { width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  hairline: { borderWidth: 1, borderColor: colors.ruleStrong },
  ring: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  centre: { width: 10, height: 10, borderRadius: 5 },
  noFill: { backgroundColor: "transparent" },
  // No border on a text box: the swatch's ring is a dashed edge, as the web's Box swatch.
  noBorder: { borderColor: colors.edge, borderStyle: "dashed", borderWidth: 1 },
  // Survey's "More settings" button: 22 by 20, 6pt corners (KAL-959).
  more: { width: 22, height: 20, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  moreOpen: { backgroundColor: colors.paperRaised2 },
  option: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, minHeight: 44 },
  optionText: { fontFamily: fonts.medium, color: colors.ink, fontSize: 13 },
  value: { fontFamily: fonts.semibold, color: colors.ink, fontSize: 11 },
  modes: { flexDirection: "row", width: 100, height: 20, padding: 2, borderRadius: 10, backgroundColor: colors.paperDeep },
  mode: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, borderRadius: 8 },
  modeWord: { fontFamily: fonts.semibold, color: colors.inkSoft, fontSize: 11 },
  modeChosen: { color: colors.ink },
}));
