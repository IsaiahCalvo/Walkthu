import type { NodeRecord } from "@/lib/walkthroughs";

export function nextDefaultNodeTitleFromCount(nodeCount: number): string {
  return `Node ${nodeCount + 1}`;
}

export function nextDefaultNodeTitle(nodes: readonly Pick<NodeRecord, "id">[]): string {
  return nextDefaultNodeTitleFromCount(nodes.length);
}
