"use client";

import { useState, type DragEvent, type ReactNode, type RefObject } from "react";
import { FileDropVeil } from "@/components/upload/home/file-drop-veil";

type Drag = DragEvent<HTMLElement>;
type DropProps = Partial<Record<"onDragEnter" | "onDragOver" | "onDragLeave" | "onDrop", (event: Drag) => void>>;

/**
 * Photos and videos from the computer dropped on a Node (its pop-up or its
 * side panel) or on the Media panel are added there, as Survey's marker takes
 * them. They go in through the same hidden file field as the Add button, so
 * the same rules and words hold. Without this the walk behind took the drop
 * and opened each photo as a walk of its own.
 *
 * Put `veil` last in the same box, which must be positioned.
 */
export function useMediaDrop({
  inputRef,
  enabled,
  label,
  onDropped,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  enabled: boolean;
  label: string;
  onDropped?: () => void;
}): { dropProps: DropProps; veil: ReactNode } {
  const [over, setOver] = useState(false);
  if (!enabled) return { dropProps: {}, veil: null };

  const hold = (event: Drag) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    // The notes take a picture themselves, at the spot it is dropped.
    if (event.nativeEvent.defaultPrevented) {
      setOver(false);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setOver(true);
  };
  return {
    dropProps: {
      onDragEnter: hold,
      onDragOver: hold,
      onDragLeave: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (event) => {
        setOver(false);
        const input = inputRef.current;
        if (!input || !event.dataTransfer.files.length || event.nativeEvent.defaultPrevented) return;
        event.preventDefault();
        input.files = event.dataTransfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        onDropped?.();
      },
    },
    veil: over ? <FileDropVeil label={label} hint="Photos and videos" /> : null,
  };
}
