import type { ComponentType, RefObject } from "react";
declare const DismissBarrier: ComponentType<{
  active?: boolean; onDismiss: () => void; insideRefs?: RefObject<HTMLElement | null>[];
  insideSelector?: string; passthroughSelector?: string; dismissOnEscape?: boolean;
  mode?: "light" | "typing" | "blocking"; menu?: boolean;
}>;
export default DismissBarrier;
