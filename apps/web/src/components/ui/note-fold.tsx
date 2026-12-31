"use client";

import { useState, type ReactNode } from "react";
import { Expander } from "./expander";

/**
 * Words that come and go in a section (a failure, "Saved"): they fold open and
 * shut, as Survey's Settings do, so what stands under them glides out of the
 * way. The last words stay while they fold shut.
 */
export function NoteFold<T extends string | object>({ note, children }: {
  note: T | null | undefined;
  children: (note: T) => ReactNode;
}) {
  const [last, setLast] = useState<T | null>(note || null);
  if (note && note !== last) setLast(note);
  return <Expander open={Boolean(note)}>{last ? children(note || last) : null}</Expander>;
}
