export function textRowLook(step: string | number): { step: string; tight: boolean; foldVertical: boolean; foldAlign: boolean; shortFont: boolean; foldStyle: boolean; oneColour: boolean; caption: boolean };
export function planTextRowStep(span: number, options?: { verticalAlign?: boolean }): { step: string; index: number; width: number; fits: boolean };

export function slotDefinition(id:string):{id:string;label:string;keep:number}|null;
export function placeUnderOpenerAvoiding(input: {
  anchorRect: { left: number; top: number; bottom: number; width: number };
  popoverWidth: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  avoidRect?: { left: number; top: number; width: number; height: number };
  gap?: number;
  margin?: number;
}): { left: number; top: number; placement: 'below' | 'above' } | null;
