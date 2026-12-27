import type { DragEvent } from "react";
import type { FileDropTarget } from "../utils/fileDrop.js";

export type FileDropOverlayState = {
  label: string;
  hint: string;
  accept: boolean;
  rect: { left: number; top: number; width: number; height: number } | null;
  kind: string | null;
};
type DragHandler = (event: DragEvent<HTMLElement>) => void;
export default function useFileDropZone(options: {
  enabled?: boolean;
  resolveTarget: (event: DragEvent<HTMLElement>) => FileDropTarget | null;
  onDropFiles: (files: File[], target: FileDropTarget) => void;
}): {
  dropProps: { onDragEnter?: DragHandler; onDragOver?: DragHandler; onDragLeave?: DragHandler; onDrop?: DragHandler };
  overlay: FileDropOverlayState | null;
  hoveredKey: string | null;
};
