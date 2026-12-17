import type { LocalNode } from "@/storage/localDatabase";
import { pageCountFor } from "@/lib/planPages";

type PlanNode = Pick<LocalNode, "id" | "floor_id" | "page_index" | "deleted_at">;

export function capturePage<T extends PlanNode>(
  nodes: readonly T[], floorId: string | null, page: number, pictures: number, selection: string | null,
) {
  // Keep legacy floorless nodes visible, like the Nodes and Pages sheets.
  const floor = nodes.filter(node => !node.deleted_at && (!node.floor_id || node.floor_id === floorId));
  const pageNodes = floor.filter(node => node.page_index === page);
  return {
    pageNodes,
    pageCount: pageCountFor(pictures, floor),
    otherPageNodes: floor.length - pageNodes.length,
    selectedNode: pageNodes.find(node => node.id === selection) ?? null,
  };
}

export function noteSwitch(currentId: string | null, nextId: string | null, text: string, original: string, writing: boolean) {
  if (writing || (nextId !== null && currentId === nextId)) return "stay";
  return text.trim() === original.trim() ? "switch" : "confirm";
}

export function nodeEdits(saved: Pick<LocalNode, "title" | "location">, title: string, location: string) {
  const tag = title.trim();
  const room = location.trim() || null;
  if (!tag && saved.title.trim()) throw new Error("Enter a tag before leaving this node.");
  if (tag.length > 200) throw new Error("Use 200 characters or fewer for the tag.");
  return {
    ...(tag !== saved.title.trim() ? { title: tag } : {}),
    ...(room !== (saved.location ?? null) ? { location: room } : {}),
  };
}

export class NodeEditConflict extends Error {}

// A blur can still be saving B when the user reverts the tag to A and taps
// Done. Compare with the last completed write, even before React refreshes.
type Fields = Pick<LocalNode, "title" | "location">;
export function nodeFieldWriter(node: Fields, current?: () => Fields | undefined) {
  let saved = { title: node.title, location: node.location };
  let pending: { key: string; result: Promise<boolean> } | undefined;
  return (title: string, location: string, write: (changes: ReturnType<typeof nodeEdits>) => Promise<void>,
    onError: (error: unknown) => void) => {
    const key = JSON.stringify([title, location]);
    if (pending?.key === key) return pending.result;
    const previous = pending?.result;
    const result = (async () => {
      await previous;
      try {
        const changes = nodeEdits(saved, title, location);
        if (Object.keys(changes).length) {
          const latest = current?.();
          if (current && !latest) throw new NodeEditConflict("This node was removed on another device.");
          for (const field of ["title", "location"] as const) {
            if (latest && field in changes && latest[field] !== saved[field] && latest[field] !== changes[field]) {
              throw new NodeEditConflict(`The ${field === "title" ? "tag" : field} changed on another device. The latest value is “${latest[field] ?? ""}”.`);
            }
          }
          await write(changes);
          saved = { ...saved, ...changes };
        }
        return true;
      } catch (error) {
        onError(error);
        return false;
      }
    })();
    pending = { key, result };
    void result.finally(() => { if (pending?.result === result) pending = undefined; });
    return result;
  };
}

/**
 * The page a typed page field goes to, as a position from 0, or null to stay
 * put. Commits on return or on blur (iOS's number pad has no return key), as
 * Survey's handlePageInputBlur does; anything but digits is ignored.
 */
export function pageFieldTarget(text: string, pageCount: number, position: number): number | null {
  const digits = text.replace(/\D/g, "");
  if (!digits) return null;
  const page = Number(digits);
  if (!Number.isInteger(page) || page < 1 || page > pageCount || page - 1 === position) return null;
  return page - 1;
}
