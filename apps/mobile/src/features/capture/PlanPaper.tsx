import { StyleSheet } from "react-native";
import Svg, { Path } from "react-native-svg";

export type PaperGuide = "Plain" | "Graph" | "Ruled";

// The cache holds a raster, so use relative spacing without claiming physical
// units. Cap subdivisions on unusually long sheets. The page handles zoom.
export function PlanPaper({ paper, width, height }: { paper: PaperGuide; width: number; height: number }) {
  if (paper === "Plain" || !(width > 0 && height > 0 && Number.isFinite(width + height))) return null;
  const step = Math.max(Math.min(width, height) / 24, Math.max(width, height) / 120);
  const lines: string[] = [];
  for (let i = 1; i < 120 && i * step < height; i++) lines.push(`M0,${i * step}H${width}`);
  if (paper === "Graph") {
    for (let i = 1; i < 120 && i * step < width; i++) lines.push(`M${i * step},0V${height}`);
  }
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Path d={lines.join(" ")} stroke="#427bc4" strokeOpacity={0.38} strokeWidth={0.6} fill="none" />
    </Svg>
  );
}
