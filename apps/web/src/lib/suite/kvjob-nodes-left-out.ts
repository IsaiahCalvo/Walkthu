export const KVJOB_NODES_LEFT_OUT_HEADER = "X-Kvjob-Nodes-Left-Out";
/** `?copy=whole` asks for a copy to open again in Walkthru, with the Nodes that have no Category. */
export const COPY_PARAM = "copy";

export function nodesLeftOutWarning(value: string | null): string | null {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  return count === 1
    ? "1 Node has no Category, so it was left out of the job file. Set a Category in Walkthru to send it too."
    : `${count} Nodes have no Category, so they were left out of the job file. Set their Categories in Walkthru to send them too.`;
}
