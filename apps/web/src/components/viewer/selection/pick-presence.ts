"use client";

import { useEffect, useState } from "react";
import { recordPageSelection } from "@/vendor/survey-viewer/src/utils/pageSelectionPresence.js";

// Survey's engine asks "is anything picked?" before Left / Right turn the page
// (a pick keeps the arrows to be nudged). Survey counts picks per page; each
// layer here takes a page number of its own below zero.
let lastSlot = 0;

/** Tells the page engine what this layer of the viewer in front has picked. */
export function usePickPresence(ids: ReadonlySet<string>, inFront: boolean) {
  const [slot] = useState(() => (lastSlot -= 1));
  useEffect(() => {
    recordPageSelection(slot, inFront ? [...ids].map((id) => ({ id })) : []);
    return () => recordPageSelection(slot, []);
  }, [ids, inFront, slot]);
}
