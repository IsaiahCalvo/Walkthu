// Walkthru's types for Survey's LassoChoices.jsx (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { JSX } from "react";
type Operation = "replace" | "add" | "subtract";
type LassoMode = "window" | "crossing" | "fence";
export default function LassoChoices(props: {
  operation: Operation;
  mode: LassoMode;
  onOperation: (next: Operation) => void;
  onMode: (next: LassoMode) => void;
}): JSX.Element;
