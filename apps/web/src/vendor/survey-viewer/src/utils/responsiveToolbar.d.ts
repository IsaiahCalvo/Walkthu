export function widestSubtoolsWidth(toolGap?: number, tools?: number): number;
export function planTopBar(input: {
  barWidth: number;
  startRight: number;
  leftBlockWidth?: number;
  exportLeft: number;
  clusterWidth: number;
  loadoutReserve?: number;
  spanLeft?: number;
  spanRight?: number;
  clusterNaturalLeft?: number;
  edgeClearance?: number;
}): { anchor: "center" | "start"; shift: number; clusterLeft: number };
