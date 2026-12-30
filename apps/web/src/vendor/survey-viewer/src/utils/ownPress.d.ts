import type { MouseEvent, PointerEvent } from "react";

export const ownPressOnly: Readonly<{
  onPointerDownCapture: (event?: PointerEvent) => void;
  onClickCapture: (event: MouseEvent) => void;
}>;
