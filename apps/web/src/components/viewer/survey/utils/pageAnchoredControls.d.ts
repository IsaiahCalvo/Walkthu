export type ControlRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width?: number;
  height?: number;
};
export function placeBesideMark(options: {
  mark: ControlRect;
  width: number;
  height: number;
  gap?: number;
  area?: ControlRect | null;
  avoid?: Array<{ a: { x: number; y: number }; b: { x: number; y: number } }>;
  avoidClearance?: number;
  keepSide?: string | null;
}): {
  left: number;
  top: number;
  side: string;
  span: { left: number; width: number } | null;
};
export function visibleAreaInHost(
  host: HTMLElement | null,
  margin?: number,
): ControlRect | null;
