import { useEffect, useState, type RefObject } from "react";

const ATTRIBUTE = "data-active-page-key";

/**
 * The page the viewer counts as current, read from the viewport's
 * `data-active-page-key` (walkthrough-viewer.tsx and engine-walkthrough-viewer.tsx
 * set it from use-active-page-observer.ts). Null when the viewport has none,
 * as on the phone plan page.
 */
export function useViewportActivePageKey(viewportRef?: RefObject<HTMLElement | null>): string | null {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => {
    const viewport = viewportRef?.current;
    if (!viewport || typeof MutationObserver === "undefined") return;
    const read = () => setKey(viewport.getAttribute(ATTRIBUTE));
    read();
    const observer = new MutationObserver(read);
    observer.observe(viewport, { attributes: true, attributeFilter: [ATTRIBUTE] });
    return () => observer.disconnect();
  }, [viewportRef]);
  return key;
}
