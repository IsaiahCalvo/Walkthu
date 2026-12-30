import type { WalkPackageGoneNode } from "./walk-package";
import { namedByFirst } from "./walk-package";
import type { WalkPackageZipInput } from "./walk-package-zip";

/**
 * What another app knows a walk's things by, where that isn't their own id: the
 * job page a plan came from, the photo's id in that job, and in a duplicated walk
 * the first walk's ids. The viewer needs none of it, so it isn't in the walk's
 * details; a walk kept on a device has it beside them (kept-walks.ts), or the job
 * file made there with no internet would bring the photos in twice (KAL-1055).
 */
export type WalkNames = {
  copiedFrom?: string;
  floors: Record<string, { clientId?: string; copiedFrom?: string }>;
  nodes: Record<string, { copiedFrom?: string; createdAt?: string }>;
  marks: Record<string, string>;
  media: Record<string, string>;
  categories: Record<string, string>;
  goneNodes: WalkPackageGoneNode[];
};

type Named = Pick<WalkPackageZipInput, "walk" | "floors" | "nodes" | "goneNodes" | "marks" | "media" | "categories">;

/** A device named after another Node may be a copy of one that is gone. */
export const hasCopiedNodes = (nodes: readonly { id: string; suiteDeviceId?: string | null }[]) =>
  nodes.some((node) => node.suiteDeviceId && node.suiteDeviceId !== node.id);

/** The walk as the server's own job file reads it. `gone`: deleted on this device since. */
export function withNames<T extends Named>(input: T, names: WalkNames, gone: readonly WalkPackageGoneNode[] = []): T {
  const here = new Set(input.nodes.map((node) => node.id));
  const nameOf = <N extends { id: string }>(node: N) => ({ ...node, ...names.nodes[node.id] });
  const goneNodes = new Map([...names.goneNodes, ...gone.map(nameOf)].filter(({ id }) => !here.has(id)).map((node) => [node.id, node]));
  return {
    ...input,
    walk: { ...input.walk, copiedFrom: names.copiedFrom },
    floors: input.floors.map((floor) => ({ ...floor, client_id: names.floors[floor.id]?.clientId, copied_from: names.floors[floor.id]?.copiedFrom })),
    nodes: input.nodes.map(nameOf),
    goneNodes: [...goneNodes.values()],
    // Oldest first, as the server reads them: of two copies of one mark the older has its name.
    marks: namedByFirst(
      (input.marks ?? []).map((mark) => ({ ...mark, copied_from: names.marks[mark.id] }))
        .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id)),
    ),
    media: input.media?.map((media) => ({ ...media, clientId: names.media[media.id] ?? media.clientId })),
    categories: input.categories.map((category) => ({ ...category, libraryEntryId: names.categories[category.id] ?? category.libraryEntryId })),
  };
}
