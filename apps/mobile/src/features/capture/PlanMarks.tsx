import { markupBands } from "./markupBands";
import { measurementLabel, type PaperSize } from "./pageMeasure";
import { useReducer } from "react";
import { StyleSheet, Text as NativeText, View } from "react-native";
import Svg, { Circle, G, Path, Text } from "react-native-svg";
import { markLines } from "./markLines";
import { fontFace } from "./fontFace";
import { dashCap, isClosedShape } from "../../../../web/src/lib/line-dash";
import { acceptMarkLines, calloutFrame, lineAnchor, lineDashes, markFill, markTextLayout, measureMarkLine, textDecorations, type MarkPoint, type MarkStroke } from "./marks";

type Props = { paperSize?: PaperSize; strokes: MarkStroke[]; width: number; height: number; onMeasured?: (stroke: MarkStroke) => void };

export function PlanMarks(props: Props) {
  const [, refresh] = useReducer((revision: number) => revision + 1, 0);
  return <PlanMarksLayer {...props} refresh={refresh} />;
}

export function PlanMarksLayer({ strokes: source, width, height, paperSize, refresh, onMeasured }: Props & { refresh: () => void }) {
  // Keep the same stable back-to-front order as web without mutating the cache.
  const strokes = source.some((s) => s.stackOrder)
    ? [...source].sort((a, b) => (a.stackOrder ?? 0) - (b.stackOrder ?? 0))
    : source;
  const layouts = strokes.map((stroke) => markTextLayout(stroke, width, height));
  const pathData = (points: MarkPoint[]) => points.map(({ xPct, yPct }, i) => (
    `${i === 0 ? "M" : "L"}${xPct * width},${yPct * height}`
  )).join(" ");
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width={width} height={height}>
      {strokes.map((stroke, index) => {
        if (stroke.textMarkup) return <G key={index}>
          {markupBands(stroke.textMarkup, width, height, paperSize && width / paperSize.width).map(({ points, thickness }, i) =>
            <Path key={i} d={pathData(points)} opacity={stroke.opacity} strokeLinejoin="round"
              stroke={thickness ? stroke.color : "none"} strokeWidth={thickness}
              fill={thickness ? "none" : stroke.color} />)}
        </G>;
        const first = stroke.points[0];
        if (!first) return null;
        const frame = calloutFrame(stroke);
        const layout = layouts[index];
        const measurement = paperSize && stroke.measure ? measurementLabel(stroke, paperSize) : null;
        const labelX = measurement && paperSize ? measurement.x * width / paperSize.width : 0;
        const labelY = measurement && paperSize ? measurement.y * height / paperSize.height : 0;
        const border = frame?.border;
        const paint = markFill(stroke);
        const { paths, heads } = markLines(stroke, width, height);
        const d = (layout?.leaders ?? paths).map(pathData).join(" ");
        return <G key={index}>
          {d ? <Path d={d} fill={paint?.fill ?? "none"} fillOpacity={paint?.fillOpacity}
            stroke={border?.color ?? stroke.color} opacity={paint ? undefined : border?.opacity ?? stroke.opacity}
            strokeOpacity={paint ? stroke.opacity : undefined}
            strokeWidth={border?.width ?? stroke.widthPx} strokeDasharray={border?.dashArray ?? lineDashes(stroke.lineStyle, stroke.widthPx)}
            strokeLinecap={dashCap(stroke.lineStyle, isClosedShape(stroke.shape?.kind))} strokeLinejoin="round" /> : null}
          {heads.map(({ points, closed, filled, circle }, i) => (
            circle ? <Circle key={i} {...circle} stroke={stroke.color} opacity={stroke.opacity}
              strokeWidth={stroke.widthPx} fill="none" /> :
              <Path key={i} d={pathData(points) + (closed ? " Z" : "")} stroke={stroke.color}
                strokeWidth={stroke.widthPx} opacity={stroke.opacity} fill={filled ? stroke.color : "none"}
                strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {frame && (border || frame.fill !== "none") ? (
            <Path d={pathData(layout?.frame ?? frame.ring) + " Z"} fill={frame.fill} fillOpacity={frame.fillOpacity}
              stroke={border?.color ?? "none"} strokeWidth={border?.width ?? 0}
              strokeOpacity={border?.opacity} strokeDasharray={border?.dashArray}
              strokeLinecap={border?.dashArray ? "butt" : "round"} strokeLinejoin="round" />
          ) : null}
          {measurement ? <Text x={labelX} y={labelY - 4} fill={stroke.color} fontSize={12} textAnchor="middle"
            transform={`rotate(${measurement.angle} ${labelX} ${labelY})`}>{measurement.text}</Text> : null}
          {layout?.lines.map((line) => (
            <Text key={line.index} {...lineAnchor(layout)} y={line.baseline} fill={stroke.color} fontSize={layout.size}
              fontFamily={fontFace(layout.look.font)} fontWeight={layout.look.fontWeight} fontStyle={layout.look.fontStyle}
              transform={layout.angle ? `rotate(${layout.angle} ${layout.x} ${layout.y})` : undefined}
              onLayout={({ nativeEvent: { layout: bounds } }) =>
                measureMarkLine(layout, line, bounds.width, bounds.height)}>
              {line.text}
            </Text>
          ))}
          {layout ? textDecorations(layout).map((rule) => (
            <Path key={`${rule.kind}:${rule.index}`} d={`M${rule.x1},${rule.y} L${rule.x2},${rule.y}`} stroke={stroke.color}
              strokeWidth={rule.thickness} fill="none"
              transform={layout.angle ? `rotate(${layout.angle} ${layout.x} ${layout.y})` : undefined} />
          )) : null}
        </G>;
      })}
    </Svg>
    {/* Ask the platform for real word breaks without changing the plan size. */}
    {layouts.map((layout, index) => {
      const stroke = strokes[index]!;
      if (!layout?.pending || !stroke.text?.value) return null;
      return <NativeText key={`${index}:${layout.key}`} accessible={false} accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants" allowFontScaling={false}
        style={{ position: "absolute", left: 0, top: 0, opacity: 0, width: layout.inner, fontSize: layout.size,
          fontFamily: fontFace(layout.look.font), fontWeight: layout.look.fontWeight, fontStyle: layout.look.fontStyle }}
        onTextLayout={({ nativeEvent: { lines } }) => {
          if (acceptMarkLines(stroke, layout, lines)) {
            refresh();
            onMeasured?.(stroke);
          }
        }}>{stroke.text.value}</NativeText>;
    })}
  </View>;
}
