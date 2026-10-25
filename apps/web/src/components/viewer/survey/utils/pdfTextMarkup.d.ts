type Quad={x1:number;y1:number;x2:number;y2:number;x3:number;y3:number;x4:number;y4:number};
export function mergeLineQuads(quads:Quad[],tolerance?:number):Quad[];
export function computeTextMarkupPickerPosition(
  selectionRect: { left: number; top: number; width: number; height: number } | undefined,
  options?: { viewportWidth: number; viewportHeight: number; hostBottom?: number; pickerWidth?: number; pickerHeight?: number; margin?: number; gap?: number },
): { left: number; top: number };
