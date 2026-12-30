import { useEffect, useState } from "react";
import { pickedTextByPage, type PageTextPick } from "./text-selection-marks";

const SETTLE_MS_FINE = 120;
const SETTLE_MS_COARSE = 320;

export const isCoarse = () => Boolean(window.matchMedia?.("(pointer: coarse), (hover: none)")?.matches);

/** The live selection, when it is in this walk's own text layers. */
export function ownRange(owner: string): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const layerOf = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-pdf-text-selection-layer]");
  const layer = layerOf(range.startContainer) ?? layerOf(range.endContainer);
  return layer?.dataset.pdfTextSelectionLayer === owner ? range : null;
}

const keyOf = (picks: readonly PageTextPick[]) =>
  picks
    .map(({ pageKey, rects }) => `${pageKey}:${rects.map((r) => [r.left, r.top, r.right, r.bottom].map((n) => n.toFixed(4))).join(";")}`)
    .join("|");

export type LiveTextPick = {
  picks: readonly PageTextPick[];
  /** Names the words; empty when none are picked. */
  key: string;
  /** False while the pick is still changing. */
  settled: boolean;
};

/** The words picked on the sheets, read once the pick has stopped changing for a beat. */
export function useLiveTextPick(owner: string): LiveTextPick {
  const [picks, setPicks] = useState<readonly PageTextPick[]>([]);
  const [settledKey, setSettledKey] = useState("");
  useEffect(() => {
    let timer = 0;
    const read = () => {
      const range = ownRange(owner);
      const next = range ? pickedTextByPage(range, owner) : [];
      setPicks(next);
      setSettledKey(keyOf(next));
    };
    const onChange = () => {
      window.clearTimeout(timer);
      setSettledKey("");
      timer = window.setTimeout(read, isCoarse() ? SETTLE_MS_COARSE : SETTLE_MS_FINE);
    };
    document.addEventListener("selectionchange", onChange);
    onChange();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [owner]);
  const key = keyOf(picks);
  return { picks, key, settled: key !== "" && settledKey === key };
}
