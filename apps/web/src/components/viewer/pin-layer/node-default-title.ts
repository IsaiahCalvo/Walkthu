import type { NodeRecord } from "@/lib/walkthroughs";

const DEFAULT_TITLE = /^Node ([0-9]{1,9})$/;

export function nextDefaultNodeTitleFromCount(nodeCount: number): string {
  return `Node ${nodeCount + 1}`;
}

/**
 * One past the larger of the Node count and the highest "Node N" in use, so a
 * new Node never repeats a live name after one is deleted. Matches the
 * server's create_node_with_auto_name.
 */
export function nextDefaultNodeTitle(nodes: readonly Pick<NodeRecord, "title">[]): string {
  let highest = 0;
  for (const node of nodes) {
    const match = DEFAULT_TITLE.exec(node.title ?? "");
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return nextDefaultNodeTitleFromCount(Math.max(nodes.length, highest));
}
