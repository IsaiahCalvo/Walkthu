export const KVJOB_NODES_LEFT_OUT_HEADER = "X-Kvjob-Nodes-Left-Out";

export function nodesLeftOutWarning(value: string | null): string | null {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  return count === 1
    ? "1 Node has no category, so it was left out of the job file. Set a Category in Walkthru to send it to Plot."
    : `${count} Nodes have no category, so they were left out of the job file. Set their Categories in Walkthru to send them to Plot.`;
}
