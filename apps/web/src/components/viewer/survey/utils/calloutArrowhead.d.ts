type Attributes = Record<string, string | number>;
export function buildArrowheadRenderSpec(style: string, tipX: number, tipY: number, angle: number, color: string, width: number): { kind: string; polygon?: Attributes; circle?: Attributes; polyline?: Attributes; line?: Attributes };
