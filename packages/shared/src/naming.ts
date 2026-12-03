type DeriveWalkthroughNameInput = {
  fileName: string | null | undefined;
};

const DEFAULT_NODE_TITLE = /^Node ([0-9]{1,9})$/;

export function deriveWalkthroughName(input: DeriveWalkthroughNameInput) {
  const fileName = input.fileName?.trim();

  if (!fileName) {
    return "Untitled walkthrough";
  }

  const withoutExtension = fileName.replace(/\.[^/.]+$/, "").trim();

  return withoutExtension || "Untitled walkthrough";
}

export function nextDefaultNodeTitleFromCount(nodeCount: number): string {
  return `Node ${nodeCount + 1}`;
}

/**
 * One past the larger of the Node count and the highest "Node N" in use, so a
 * new Node never repeats a live name after one is deleted. Matches the
 * server's create_node_with_auto_name and web's node-default-title.ts.
 */
export function nextDefaultNodeTitle(
  nodes: readonly { title?: string | null }[],
): string {
  let highest = 0;
  for (const node of nodes) {
    const match = DEFAULT_NODE_TITLE.exec(node.title ?? "");
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return nextDefaultNodeTitleFromCount(Math.max(nodes.length, highest));
}
