"use client";
// Stub — full implementation in Task 2 of Plan 03-04.
// This file exists so the index.ts barrel compiles during Task 1.
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import type { ToolId } from "../viewer-toolbar";

export type PinLayerProps = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  pageCount: Record<string, number>;
  activeTool: ToolId;
};

export function PinLayer(_props: PinLayerProps): null {
  return null;
}
