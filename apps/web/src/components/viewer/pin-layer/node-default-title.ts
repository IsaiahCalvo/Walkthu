import type { NodeRecord } from "@/lib/walkthroughs";

export function nextDefaultNodeTitle(nodes: readonly Pick<NodeRecord, "id">[]): string {
  return `Node ${nodes.length + 1}`;
}
