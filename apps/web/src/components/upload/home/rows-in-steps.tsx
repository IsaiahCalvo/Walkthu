"use client";

import { startTransition, useEffect, useMemo, useState, type ReactNode } from "react";

/** More rows than a tall screen shows, so the first step fills it. */
export const ROWS_A_STEP = 60;

/** How many of `total` rows to draw now: the first at once, the rest right after. */
export function useRowSteps(total: number): number {
  const [count, setCount] = useState(ROWS_A_STEP);
  const left = total - count;
  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => startTransition(() => setCount((drawn) => drawn + ROWS_A_STEP)), 0);
    return () => window.clearTimeout(timer);
  }, [left]);
  return count;
}

/**
 * Rows already made are kept until the list or its look changes, so a step
 * costs its own rows only.
 */
export function useMadeRows<T>(children: (row: T) => ReactNode): (row: T) => ReactNode {
  return useMemo(() => {
    const nodes = new Map<T, ReactNode>();
    return (row: T) => {
      if (!nodes.has(row)) nodes.set(row, children(row));
      return nodes.get(row);
    };
  }, [children]);
}

/**
 * A long list drawn a step at a time: the rows on screen at once, the rest
 * right after, in between what the person does. All at once, 860 documents
 * held Home still for 2 seconds in Chrome and 6 in Safari. `rowHeight` holds
 * the room of the rows still to come, so the scroll bar keeps its size.
 */
export function RowsInSteps<T>({
  rows,
  rowHeight = 0,
  children,
}: {
  rows: readonly T[];
  rowHeight?: number;
  children: (row: T) => ReactNode;
}) {
  const count = useRowSteps(rows.length);
  const left = rows.length - count;
  // One flat list: a sort moves a row, never remakes it.
  const made = useMadeRows(children);
  return (
    <>
      {(left > 0 ? rows.slice(0, count) : rows).map((row) => made(row))}
      {left > 0 && rowHeight ? <div aria-hidden="true" style={{ height: left * rowHeight }} /> : null}
    </>
  );
}
