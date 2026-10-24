import type { ComponentType } from "react";
declare const PdfjsTextLayer: ComponentType<{
  pdf: object; pageNumber: number; scale: number; rotation?: number;
  interactive?: boolean; panHover?: boolean; onTextAvailability?: (hasText: boolean) => void;
}>;
export default PdfjsTextLayer;
