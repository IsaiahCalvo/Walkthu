import { useState } from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import { Sheet } from "@/components/ui";
import { makeStyles, useTheme } from "@/appearance";
import type { TextFormatPatch } from "../../../../web/src/lib/text-format";
import { fontFace } from "./fontFace";
import { nativeTextLook, patchTextStyle, TEXT_FONT_CHOICES, TEXT_STYLE_FLAGS, type TextStyleFlag } from "./textStyle";
import { FadeSwap } from "./PlanControls";
import { ColorPicker } from "./ColorSheet";
import { COLOR_PRESETS } from "./colorMath";
import { eraserRadii, lineDashes, type DrawTool, type EraserMode, type EraserRadius } from "./marks";
import {
  HeadSample, LineSample, OpacityRow, ScaleSlider, SheetRow, SheetSection, SheetSegmented, SheetValue, SizeField, SwatchRow,
} from "./SheetControls";
import {
  arrowEnds, DEFAULT_ARROW_HEAD, fontSizes, HEADS, patterns, pixels, points, takesLineStyle, textFrameWidthPx, widthSteps, withArrowEnds,
  type ArrowEnds, type Ending, type PaintTool, type ToolPaint,
} from "./toolPaint";

export const TOOL_NAMES: Record<DrawTool, string> = {
  pen: "Pen", highlighter: "Highlighter", eraser: "Eraser", rectangle: "Rectangle", ellipse: "Ellipse",
  polygon: "Polygon", cloud: "Cloud", polyline: "Polyline", line: "Line", arrow: "Arrow", text: "Text box", callout: "Callout",
};

/** Which colour the picker is on: the line (or a callout's border), the fill, or a callout's words. */
export type ColorChannel = "stroke" | "fill" | "text";
export type ToolSheetPanel = "settings" | ColorChannel;

export function canFill(tool: DrawTool) {
  return tool === "rectangle" || tool === "ellipse" || tool === "polygon" || tool === "cloud" || tool === "callout";
}

/**
 * The colour a channel shows. A callout's border is its words' colour until
 * it is given its own; a text box's border (its frame on the plan engine) is
 * none until it is given one.
 */
export function channelColor(tool: PaintTool, paint: ToolPaint, channel: ColorChannel): string | null {
  if (channel === "fill") return paint.fillColor ?? null;
  if (channel === "stroke" && tool === "callout") return paint.borderColor ?? paint.color;
  if (channel === "stroke" && tool === "text") return paint.borderColor ?? null;
  return paint.color;
}
/** The opacity a channel shows, or undefined when it has none (words). */
export function channelOpacity(tool: PaintTool, paint: ToolPaint, channel: ColorChannel): number | undefined {
  // The web keeps no opacity on a text box's frame or fill.
  if (tool === "text") return undefined;
  if (channel === "fill") return paint.fillColor ? paint.fillOpacity ?? 1 : undefined;
  if (channel === "text") return undefined;
  return paint.opacity ?? 1;
}
/** The paint with a channel's colour set. A fill picked when there was none shows at full strength. */
export function withChannelColor(tool: PaintTool, paint: ToolPaint, channel: ColorChannel, color: string | null): ToolPaint {
  if (channel === "fill") {
    if (!color) {
      const next = { ...paint };
      delete next.fillColor;
      delete next.fillOpacity;
      return next;
    }
    return { ...paint, fillColor: color, fillOpacity: paint.fillColor && paint.fillOpacity ? paint.fillOpacity : 1 };
  }
  if (channel === "stroke" && tool === "text") {
    if (color) return { ...paint, borderColor: color };
    const next = { ...paint };
    delete next.borderColor;
    return next;
  }
  if (!color) return paint;
  if (channel === "stroke" && tool === "callout") return { ...paint, borderColor: color };
  return { ...paint, color };
}
export function withChannelOpacity(paint: ToolPaint, channel: ColorChannel, opacity: number): ToolPaint {
  return channel === "fill" ? { ...paint, fillOpacity: opacity } : { ...paint, opacity };
}

/**
 * Survey's "<Tool>" settings sheet (MobileActiveToolProperties): the "…" at
 * the end of the strip opens it for the armed tool or the picked mark. Its
 * title is the tool's name; no Done and no X (a swipe or a tap outside
 * closes it). A callout has Shape and Text sides. The colour picker opens in
 * the same sheet, titled Color, with a Done that comes back here; the dim
 * never changes.
 */
export function ToolSettingsSheet({ tool, panel, setPanel, paint, change, eraserRadius, changeEraser, eraserMode = "entire", changeEraserMode, onClose, bottomInset, exitPicker, textFrame = false, measure = false }: {
  tool: DrawTool | null; panel: ToolSheetPanel; setPanel: (panel: ToolSheetPanel) => void;
  paint: ToolPaint | null; change: (paint: ToolPaint) => void;
  eraserRadius: EraserRadius; changeEraser: (radius: EraserRadius) => void; onClose: () => void;
  /** The plan's dock, which the sheet stands on. */
  bottomInset?: number;
  /** Done in the colour picker: back to the settings, or closed when the picker was opened straight from the strip. */
  exitPicker?: () => void;
  /** The Text box tool on the plan engine: a Shape side for its frame, as a callout's. */
  textFrame?: boolean;
  /** The eraser's Full | Partial, on the plan engine (the strip's switch). */
  eraserMode?: EraserMode; changeEraserMode?: (mode: EraserMode) => void;
  /** The Measure strip's line on the plan engine: a Line sheet with no ends (a measure draws its own). */
  measure?: boolean;
}) {
  const visible = tool !== null;
  const picking = panel !== "settings" && tool !== null && tool !== "eraser" && paint !== null;
  const title = !tool ? "Tool" : picking ? "Color" : TOOL_NAMES[tool];
  return <Sheet visible={visible} title={title} hideDone={!picking} closeButton={false} bottomInset={bottomInset}
    onClose={onClose} onDone={exitPicker ?? (() => setPanel("settings"))}>
    {tool ? <FadeSwap swapKey={picking ? panel : "settings"}>
      {picking ? <ChannelPicker tool={tool as PaintTool} paint={paint!} channel={panel as ColorChannel} change={change}
        setChannel={setPanel} /> :
        <SettingsBody tool={tool} paint={paint} change={change} eraserRadius={eraserRadius} changeEraser={changeEraser} setPanel={setPanel}
          textFrame={textFrame} eraserMode={eraserMode} changeEraserMode={changeEraserMode} measure={measure} />}
    </FadeSwap> : null}
  </Sheet>;
}

/** The colour picker on one channel, with Fill / Border tabs on a two-colour tool. */
function ChannelPicker({ tool, paint, channel, change, setChannel }: {
  tool: PaintTool; paint: ToolPaint; channel: ColorChannel; change: (paint: ToolPaint) => void; setChannel: (channel: ColorChannel) => void;
}) {
  const tabs = (canFill(tool) || tool === "text") && channel !== "text"
    ? { active: channel as "fill" | "stroke", strokeLabel: "Border", select: (next: "fill" | "stroke") => setChannel(next) }
    : undefined;
  const opacity = channelOpacity(tool, paint, channel);
  return <ColorPicker key={channel} tabs={tabs} color={channelColor(tool, paint, channel)} allowNone={channel === "fill" || (tool === "text" && channel === "stroke")}
    opacity={opacity} opacityMin={channel === "fill" ? 0 : 0.05} onOpacity={opacity === undefined && (channel !== "fill" || tool === "text") ? undefined : value => change(withChannelOpacity(paint, channel, value))}
    onColor={color => change(withChannelColor(tool, paint, channel, color))} />;
}

function SettingsBody({ tool, paint, change, eraserRadius, changeEraser, setPanel, textFrame, eraserMode, changeEraserMode, measure = false }: {
  tool: DrawTool; paint: ToolPaint | null; change: (paint: ToolPaint) => void;
  eraserRadius: EraserRadius; changeEraser: (radius: EraserRadius) => void; setPanel: (panel: ToolSheetPanel) => void;
  textFrame: boolean; eraserMode: EraserMode; changeEraserMode?: (mode: EraserMode) => void; measure?: boolean;
}) {
  const [side, setSide] = useState<"shape" | "text">("shape");
  const [channel, setChannel] = useState<"fill" | "stroke">("stroke");
  if (tool === "eraser" || !paint) {
    const sizes = eraserRadii.map(radius => radius * 2);
    return <View>
      <Preview tool="eraser" paint={null} diameter={eraserRadius * 2} />
      <SheetSection first>
        {changeEraserMode ? <SheetRow label="Mode">
          <SheetSegmented<EraserMode> label="Eraser mode" value={eraserMode} onChange={changeEraserMode}
            options={[{ value: "entire", label: "Full" }, { value: "partial", label: "Partial" }]} />
        </SheetRow> : <SheetRow label="Mode"><SheetValue>Whole mark</SheetValue></SheetRow>}
        <SheetRow label="Size" value={<SheetValue>{eraserRadius * 2}</SheetValue>}>
          <ScaleSlider label="Eraser size" stops={sizes} value={eraserRadius * 2}
            onRelease={diameter => changeEraser((diameter / 2) as EraserRadius)} />
        </SheetRow>
      </SheetSection>
    </View>;
  }
  const paintTool = tool as PaintTool;
  const sided = tool === "callout" || (tool === "text" && textFrame);
  // A text box with a frame (the plan engine) has a Shape side like a callout's.
  const showText = sided ? side === "text" : tool === "text";
  return <View>
    {sided ? <View style={{ marginBottom: 12 }}>
      <SheetSegmented label="Annotation settings section" value={side} onChange={setSide}
        options={[{ value: "shape", label: "Shape" }, { value: "text", label: "Text" }]} />
    </View> : null}
    <Preview tool={tool} paint={paint} text={showText} />
    {showText ? <TextSide paint={paint} change={change} setPanel={setPanel} /> :
      <ShapeSide tool={paintTool} paint={paint} change={change} setPanel={setPanel} channel={channel} setChannel={setChannel} ends={!measure} />}
  </View>;
}

function TextSide({ paint, change, setPanel }: { paint: ToolPaint; change: (paint: ToolPaint) => void; setPanel: (panel: ToolSheetPanel) => void }) {
  const size = points(paint.fontSizePx ?? pixels(12));
  const setSize = (pt: number) => change({ ...paint, fontSizePx: pixels(pt) });
  const look = nativeTextLook(paint.textStyle);
  // One change to the words' look is one write (and one Undo step on a picked mark).
  const setStyle = (patch: TextFormatPatch) => change({ ...paint, textStyle: patchTextStyle(paint.textStyle, patch) });
  const flags = TEXT_STYLE_FLAGS.filter(flag => paint.textStyle?.[flag]);
  return <>
    <SheetSection label="Color" first>
      <SwatchRow presets={COLOR_PRESETS} value={paint.color} label="Text color"
        onPick={color => change({ ...paint, color })} onCustom={() => setPanel("text")} />
    </SheetSection>
    <SheetSection>
      <SheetRow label="Font" tall>
        <SheetSegmented label="Font" value={look.font} columns={3} onChange={fontFamily => setStyle({ fontFamily })}
          options={TEXT_FONT_CHOICES.map(({ value, label }) => ({ value, label,
            labelStyle: { fontFamily: fontFace(value) } }))} />
      </SheetRow>
      <SheetRow label="Style">
        <SheetSegmented<TextStyleFlag> label="Text formatting" value={null} toggles={flags}
          onChange={flag => setStyle({ [flag]: !paint.textStyle?.[flag] })}
          options={TEXT_STYLE_FLAGS.map(flag => ({ value: flag, label: FLAG_NAMES[flag], preview: <FormatGlyph flag={flag} />, hideLabel: true }))} />
      </SheetRow>
      <SheetRow label="Size" value={<SizeField label="Text size" value={size} min={6} max={144} onCommit={setSize} />}>
        <ScaleSlider label="Text size" stops={fontSizes} value={size} unit="pt" onRelease={setSize} />
      </SheetRow>
    </SheetSection>
    <SheetSection>
      <SheetRow label="Align">
        <SheetSegmented label="Text alignment" value={look.align} onChange={textAlign => setStyle({ textAlign })}
          options={(["left", "center", "right"] as const).map(align => ({ value: align, label: `Align ${align}`,
            preview: <AlignSample align={align} />, hideLabel: true }))} />
      </SheetRow>
      <SheetRow label="Vertical">
        <SheetSegmented label="Vertical text alignment" value={look.vertical} onChange={verticalAlign => setStyle({ verticalAlign })}
          options={[
            { value: "top", label: "Words at top", preview: <VerticalSample y={3} />, hideLabel: true },
            { value: "middle", label: "Words in middle", preview: <VerticalSample y={6.5} />, hideLabel: true },
            { value: "bottom", label: "Words at bottom", preview: <VerticalSample y={10} />, hideLabel: true },
          ]} />
      </SheetRow>
    </SheetSection>
  </>;
}

const FLAG_NAMES: Record<TextStyleFlag, string> = { bold: "Bold", italic: "Italic", underline: "Underline", strike: "Strikethrough" };

/** The B, I, U and S glyphs, each drawn in its own look (the web's FormatGlyph). */
function FormatGlyph({ flag }: { flag: TextStyleFlag }) {
  const { colors } = useTheme();
  const look = flag === "bold" ? { fontWeight: "800" as const }
    : flag === "italic" ? { fontStyle: "italic" as const, fontFamily: fontFace("Georgia") }
      : flag === "underline" ? { textDecorationLine: "underline" as const } : { textDecorationLine: "line-through" as const };
  return <Text style={[{ fontSize: 14, lineHeight: 16, color: colors.inkSoft }, look]}>
    {flag === "bold" ? "B" : flag === "italic" ? "I" : flag === "underline" ? "U" : "S"}
  </Text>;
}

const ALIGN_LINES = {
  left: [[2, 12], [2, 9], [2, 12], [2, 7]],
  center: [[2, 12], [4, 8], [2, 12], [5, 6]],
  right: [[2, 12], [5, 9], [2, 12], [7, 7]],
} as const;

/** Four lines set left, centred or right (the web's AlignSample). */
function AlignSample({ align }: { align: keyof typeof ALIGN_LINES }) {
  const { colors } = useTheme();
  return <Svg width={16} height={16} viewBox="0 0 14 14">
    {ALIGN_LINES[align].map(([x, w], index) => <Line key={index} x1={x} x2={x + w} y1={2.5 + index * 3} y2={2.5 + index * 3}
      stroke={colors.inkSoft} strokeWidth={1.4} strokeLinecap="round" />)}
  </Svg>;
}

/** A box with one line at its top, middle or bottom (the web's VerticalSample). */
function VerticalSample({ y }: { y: number }) {
  const { colors } = useTheme();
  return <Svg width={16} height={16} viewBox="0 0 14 14">
    <Rect x={1.5} y={1.5} width={11} height={11} rx={1.5} fill="none" stroke={colors.inkSoft} strokeOpacity={0.45} />
    <Line x1={4} x2={10} y1={y} y2={y} stroke={colors.inkSoft} strokeWidth={1.6} strokeLinecap="round" />
  </Svg>;
}

function ShapeSide({ tool, paint, change, setPanel, channel, setChannel, ends = true }: {
  tool: PaintTool; paint: ToolPaint; change: (paint: ToolPaint) => void; setPanel: (panel: ToolSheetPanel) => void;
  channel: "fill" | "stroke"; setChannel: (channel: "fill" | "stroke") => void;
  /** A line's Start and End heads (not on a measure). */
  ends?: boolean;
}) {
  const frame = tool === "text";
  const two = canFill(tool) || frame;
  const on: ColorChannel = two ? channel : "stroke";
  const word = two ? (on === "fill" ? "Fill" : "Border") : "";
  const color = channelColor(tool, paint, on);
  const opacity = channelOpacity(tool, paint, on);
  const width = points(frame ? textFrameWidthPx(paint) : paint.widthPx);
  const stops = widthSteps(tool);
  const setWidth = (pt: number) => change({ ...paint, widthPx: pixels(pt) });
  const style = paint.lineStyle ?? "solid";
  const lineTool = ends && (tool === "line" || tool === "polyline");
  const heads = HEADS.map(([value, label]) => ({ value, label, preview: <HeadSample head={value} />, hideLabel: true }));
  const head = paint.head ?? DEFAULT_ARROW_HEAD;
  return <>
    <SheetSection label="Color" first aside={two ? <SheetSegmented compact label="Shape color section" value={channel} onChange={setChannel}
      options={[{ value: "fill", label: "Fill" }, { value: "stroke", label: "Border" }]} /> : null}>
      <SwatchRow presets={COLOR_PRESETS} value={color} label={word ? word + " color" : "Color"}
        onPick={next => change(withChannelColor(tool, paint, on, next))} onCustom={() => setPanel(on)} />
      {opacity !== undefined ? <OpacityRow color={color ?? "#ffffff"} value={opacity} min={on === "fill" ? 0 : 0.05}
        onChange={value => change(withChannelOpacity(paint, on, value))} /> : null}
    </SheetSection>
    <SheetSection>
      <SheetRow label="Width" value={<SizeField label="Width" value={width} min={stops[0]!} max={72} onCommit={setWidth} />}>
        <ScaleSlider label="Line width" stops={stops} value={width} unit="pt" onRelease={setWidth} />
      </SheetRow>
      {takesLineStyle(tool) || frame ? <SheetRow label="Style">
        <SheetSegmented label="Stroke style" value={style} onChange={lineStyle => change({ ...paint, lineStyle })}
          options={patterns.map(([value, label]) => ({ value, label, preview: <LineSample style={value} />, hideLabel: true }))} />
      </SheetRow> : null}
    </SheetSection>
    {tool === "arrow" ? <SheetSection>
      <SheetRow label="Head">
        <SheetSegmented label="Arrowhead" value={head === "none" ? null : head} options={heads.filter(entry => entry.value !== "none")}
          onChange={next => change({ ...paint, head: next, ...(paint.startHead && paint.startHead !== "none" && { startHead: next }) })} />
      </SheetRow>
      <SheetRow label="Ends">
        <SheetSegmented<ArrowEnds> label="Arrow ends" value={arrowEnds(paint)} onChange={ends => change(withArrowEnds(paint, ends))}
          options={[{ value: "end", label: "End", preview: <HeadSample head="solidTriangle" size={12} /> },
            { value: "both", label: "Both", preview: <BothHeads /> },
            { value: "none", label: "None", preview: <HeadSample head="none" size={12} /> }]} />
      </SheetRow>
    </SheetSection> : null}
    {lineTool ? <SheetSection>
      <SheetRow label="Start">
        <SheetSegmented label="Start head" value={paint.startHead ?? "none"} onChange={(startHead: Ending) => change({ ...paint, startHead })}
          options={HEADS.map(([value, label]) => ({ value, label, preview: <HeadSample head={value} reverse />, hideLabel: true }))} />
      </SheetRow>
      <SheetRow label="End">
        <SheetSegmented label="End head" value={paint.head ?? "none"} onChange={(next: Ending) => change({ ...paint, head: next })} options={heads} />
      </SheetRow>
    </SheetSection> : null}
  </>;
}

function BothHeads() {
  return <View style={{ flexDirection: "row" }}>
    <HeadSample head="solidTriangle" size={6} reverse />
    <HeadSample head="solidTriangle" size={6} />
  </View>;
}

/** Survey's live preview: 48pt on a soft grey, what the tool will draw. */
function Preview({ tool, paint, text = false, diameter = 0 }: { tool: DrawTool; paint: ToolPaint | null; text?: boolean; diameter?: number }) {
  const styles = useStyles();
  const width = paint ? Math.max(1, Math.min(18, paint.widthPx)) : 0;
  const dash = paint ? lineDashes(paint.lineStyle ?? "solid", width) : undefined;
  const size = Math.max(4, Math.min(44, diameter));
  return <View style={styles.preview} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {tool === "eraser" ? <Svg width={size} height={size}>
      <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} stroke="#6b7280" strokeWidth={1.5} fill="#ffffff" />
    </Svg> : !paint ? null : text ? <PreviewWords paint={paint} /> :
      <Svg width="100%" height="100%" viewBox="0 0 300 48">
        {canFill(tool) || tool === "text" ? <Rect x={90} y={9} width={120} height={30} rx={tool === "ellipse" ? 15 : 0}
          stroke={tool === "callout" ? paint.borderColor ?? paint.color : tool === "text" ? paint.borderColor ?? "none" : paint.color}
          strokeWidth={tool === "text" ? Math.max(1, Math.min(18, textFrameWidthPx(paint))) : width} strokeOpacity={tool === "text" ? 1 : paint.opacity ?? 1}
          fill={paint.fillColor ?? "none"} fillOpacity={paint.fillColor ? paint.fillOpacity ?? 1 : 0} strokeDasharray={dash} /> :
          tool === "line" || tool === "arrow" || tool === "polyline" ? <Path d={tool === "polyline" ? "M40 36 L120 14 L190 34 L260 12" : "M40 34 L260 14"}
            stroke={paint.color} strokeWidth={width} strokeOpacity={paint.opacity ?? 1} fill="none" strokeLinecap="round"
            strokeLinejoin="round" strokeDasharray={dash} /> :
          <Path d="M24 34 C 90 2, 150 50, 210 18 S 270 10, 276 22" stroke={paint.color} strokeWidth={width}
            strokeOpacity={paint.opacity ?? 1} fill="none" strokeLinecap="round" strokeDasharray={dash} />}
      </Svg>}
  </View>;
}

/** The text side's preview: "Aa" in the words' colour, size, font and B I U S (the web's sheetPreviewFor). */
function PreviewWords({ paint }: { paint: ToolPaint }) {
  const look = nativeTextLook(paint.textStyle);
  const lines = [look.underline ? "underline" : "", look.strike ? "line-through" : ""].filter(Boolean).join(" ");
  return <Text numberOfLines={1} style={{
    color: paint.color, fontSize: Math.min(28, Math.max(10, points(paint.fontSizePx ?? 16))),
    fontFamily: fontFace(look.font), fontWeight: look.fontWeight, fontStyle: look.fontStyle,
    textDecorationLine: (lines || "none") as "none" | "underline" | "line-through" | "underline line-through",
  }}>Aa</Text>;
}

const useStyles = makeStyles(() => ({
  // Survey's .mobile-tool-sheet__preview: a soft grey both inks read on.
  preview: { height: 48, marginBottom: 4, borderRadius: 8, backgroundColor: "#e4e6ea", alignItems: "center", justifyContent: "center", overflow: "hidden" },
}));
