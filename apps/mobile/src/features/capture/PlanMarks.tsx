import { StyleSheet, View } from "react-native";
import Svg, { G, Path, Text } from "react-native-svg";
import type { MarkStroke } from "./marks";

export function PlanMarks({ strokes, width, height }: { strokes: MarkStroke[]; width: number; height: number }) {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width={width} height={height}>
      {strokes.map((stroke, index) => {
        const first = stroke.points[0];
        if (!first) return null;
        const paths = stroke.text ? stroke.geometry?.segments.slice(1) ?? [] : stroke.geometry?.segments ?? [stroke.points];
        let d = paths.map((points) => points.map(({ xPct, yPct }, i) => (
          `${i === 0 ? "M" : "L"}${xPct * width},${yPct * height}`
        )).join(" ")).join(" ");
        const tip = stroke.points[1];
        if (stroke.shape?.kind === "arrow" && tip) {
          const x = tip.xPct * width;
          const y = tip.yPct * height;
          const angle = Math.atan2(y - first.yPct * height, x - first.xPct * width);
          d += ` M${x - 12 * Math.cos(angle - 0.5)},${y - 12 * Math.sin(angle - 0.5)} L${x},${y} L${x - 12 * Math.cos(angle + 0.5)},${y - 12 * Math.sin(angle + 0.5)}`;
        }
        return <G key={index}>
          {d ? <Path d={d} fill="none" stroke={stroke.color} opacity={stroke.opacity}
            strokeWidth={stroke.widthPx} strokeLinecap="round" strokeLinejoin="round" /> : null}
          {stroke.text ? <Text x={first.xPct * width} y={first.yPct * height}
          dy={stroke.text.fontSizePx} fill={stroke.color} fontSize={stroke.text.fontSizePx}>
          {stroke.text.value}
        </Text> : null}
        </G>;
      })}
    </Svg>
  </View>;
}
