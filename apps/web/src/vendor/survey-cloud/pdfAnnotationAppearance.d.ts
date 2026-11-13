export type CloudCommand = ["M", number, number] | ["L", number, number] | ["C", number, number, number, number, number, number] | ["Z"];
export function buildCloudRenderPaths(
  points: Array<{ x: number; y: number }>,
  intensity?: number,
  strokeWidth?: number,
  unitScale?: number,
  kind?: string,
  options?: { fill?: boolean; vertexState?: unknown } | null,
): { outline: CloudCommand[]; outlineRuns: CloudCommand[][]; fill: CloudCommand[] | null } | null;
export function cloudCommandsToPathData(commands: CloudCommand[]): string;
export function ellipseCloudPoints(left: number, top: number, width: number, height: number): Array<{ x: number; y: number }>;
export function cloudRadiusForIntensity(intensity?: number, strokeWidth?: number, unitScale?: number): number;
