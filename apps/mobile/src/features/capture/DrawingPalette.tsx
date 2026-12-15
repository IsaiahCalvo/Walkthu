import { useRef, useState, type ComponentRef } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ArrowUpRight, ChevronDown, ChevronRight, Circle, Cloud, Eraser, Highlighter, MessageSquareText, Minus,
  Pentagon, PencilLine, Plus, Square, Spline, Type } from "lucide-react-native";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import type { DrawTool } from "./marks";
import { paintFor, points, type PaintTool, type ToolPaint, type ToolPaints } from "./toolPaint";

const icons = { arrow: ArrowUpRight, pen: PencilLine, highlighter: Highlighter, line: Minus, eraser: Eraser,
  polygon: Pentagon, polyline: Spline, rectangle: Square, ellipse: Circle, cloud: Cloud, text: Type, callout: MessageSquareText };
const swatches = { Red: "#ff0000", Blue: "#3388ff", Green: "#00b878", Yellow: "#ffff00", Black: "#000000", White: "#ffffff", Crimson: "#c42747" };

export function PaintStrip({ tool, paint, change }: { tool: PaintTool; paint: ToolPaint; change: (value: ToolPaint) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [menu, setMenu] = useState<"color" | "width" | null>(null);
  const width = points(paint.widthPx);
  const widths = tool === "highlighter" ? [5, 10, 15, 20, 25, 30] : [0.5, 1, 2, 2.5, 3, 5, 8];
  const apply = (value: Partial<ToolPaint>) => { change({ ...paint, ...value }); setMenu(null); };
  return <>
    {menu !== "width" && <Pressable accessibilityRole="button" accessibilityLabel="Stroke color"
      accessibilityState={{ expanded: menu === "color" }} style={styles.choice}
      onPress={() => setMenu(menu ? null : "color")}>
      <View style={[styles.dot, { borderColor: paint.color, backgroundColor: "#fff" }]} />
    </Pressable>}
    {menu === "color" ? Object.entries(swatches).map(([name, color]) =>
      <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
        accessibilityState={{ selected: paint.color === color }} onPress={() => apply({ color })} style={styles.choice}>
        <View style={[styles.dot, { backgroundColor: color }, color === paint.color && styles.chosen]} />
      </Pressable>) : tool !== "text" && <>
      <Pressable accessibilityRole="button" accessibilityLabel="Stroke width" accessibilityValue={{ text: width + " pt" }}
        accessibilityState={{ expanded: menu === "width" }} style={styles.width} onPress={() => setMenu(menu ? null : "width")}>
        <Text style={styles.value}>{width} pt</Text><ChevronDown size={12} color={colors.ink} />
      </Pressable>
      {menu === "width" && widths.map(pt => <Pressable key={pt} accessibilityRole="button" accessibilityLabel={pt + " pt"}
        accessibilityState={{ selected: pt === width }} style={[styles.choice, width === pt && styles.active]}
        onPress={() => apply({ widthPx: Number((pt * 96 / 72).toFixed(3)) })}><Text style={styles.value}>{pt}</Text></Pressable>)}
    </>}
  </>;
}

export function DrawingPalette({ tool, tools, paints, pick, raised }: {
  tool?: DrawTool; tools: readonly DrawTool[]; paints: ToolPaints; pick: (entry: DrawTool) => void; raised: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [available, setAvailable] = useState(0);
  const [offset, setOffset] = useState(0);
  // Align the end of the visible row with a complete tool at each phone width.
  const overflow = available < tools.length * 44;
  const count = Math.max(1, Math.min(tools.length, Math.floor((available - (overflow ? 44 : 0)) / 44)));
  const step = count * 44;
  const atEnd = offset >= (tools.length - count) * 44 - 1;
  return <View onLayout={event => setAvailable(event.nativeEvent.layout.width - 8)} pointerEvents="box-none" style={[styles.overlay, raised && { bottom: 56 }]}>
    <View style={styles.bar}>
      {(tool || expanded) && <ScrollView key={tools[0]} ref={scroll} horizontal showsHorizontalScrollIndicator={false}
        onScroll={event => setOffset(event.nativeEvent.contentOffset.x)} scrollEventThrottle={80}
        snapToInterval={44} decelerationRate="fast"
        style={{ width: step, flexShrink: 1, flexGrow: 0 }} contentContainerStyle={{ alignItems: "center" }}>
        {tools.map(entry => {
          const Icon = icons[entry];
          const paint = entry === "eraser" ? undefined : paintFor(entry, paints);
          return <Pressable key={entry} accessibilityRole="button" accessibilityLabel={entry}
            accessibilityState={{ selected: tool === entry }} onPress={() => pick(entry)}
            style={[styles.slot, tool === entry && styles.active]}>
            <Text style={styles.caption}>{paint?.widthPx ? points(paint.widthPx) : ""}</Text>
            <Icon size={17} strokeWidth={1.8} color={!paint || paint.color === "#000000" ? colors.ink : paint.color} />
          </Pressable>;
        })}
      </ScrollView>}
      {tool && overflow && <Pressable accessibilityRole="button" accessibilityLabel={atEnd ? "First tools" : "More drawing tools"}
        style={styles.slot} onPress={() => scroll.current?.scrollTo({ x: atEnd ? 0 : Math.min(offset + step, (tools.length - count) * 44) })}>
        <ChevronRight size={17} color={colors.inkSoft} style={atEnd ? { transform: [{ rotate: "180deg" }] } : undefined} />
      </Pressable>}
      {!tool && <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "Hide drawing tools" : "Show drawing tools"}
        style={styles.slot} onPress={() => setExpanded(!expanded)}>
        <Plus size={18} color={colors.ink} style={expanded ? { transform: [{ rotate: "45deg" }] } : undefined} />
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
  width: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.paperRaised2, paddingHorizontal: 9, height: 24, borderRadius: 12 },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.ruleStrong },
  chosen: { borderColor: colors.ink },
  value: { fontFamily: fonts.semibold, color: colors.ink, fontSize: 12 },
}));
