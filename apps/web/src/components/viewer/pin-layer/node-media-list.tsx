"use client";

import { useMemo } from "react";
import type { MediaRecord, NodeRecord } from "@/lib/walkthroughs";
import { MissingPicture } from "./missing-picture";
import { useMediaLink } from "./use-media-link";

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export type NodeMediaListProps = {
  nodes: ReadonlyArray<NodeRecord>;
  nodeMedia: Record<string, MediaRecord[]>;
  /** Goes to the Node on the plan. */
  onShowNode: (node: NodeRecord) => void;
};

/** Every Node's photos and videos in one place, each with its Node's name. */
export function NodeMediaList({ nodes, nodeMedia, onShowNode }: NodeMediaListProps) {
  const shots = useMemo(
    () =>
      [...nodes]
        .filter((node) => nodeMedia[node.id]?.length)
        .sort((a, b) => byName.compare(a.title, b.title))
        .flatMap((node) => nodeMedia[node.id]!.map((item) => ({ node, item }))),
    [nodeMedia, nodes],
  );
  if (shots.length === 0) return null;
  return (
    <section
      data-testid="node-media-list"
      className="rounded-[2px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3"
    >
      <h3 className="mb-3 text-[12px] font-semibold text-[var(--text-muted)]">On Nodes</h3>
      <ul className="grid grid-cols-3 gap-2">
        {shots.map(({ node, item }) => {
          const name = node.title || "Untitled node";
          const video = item.kind === "video";
          return (
            <li key={item.id} className="min-w-0">
              <button
                type="button"
                aria-label={`${name}, ${video ? "video" : "photo"}. Go to it on the plan.`}
                onClick={() => onShowNode(node)}
                className="block w-full cursor-pointer rounded-md p-1 text-left hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)]"
              >
                <Shot item={item} />
                <span className="mt-1 block truncate text-[12px] text-[var(--text-primary)]">{name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SHOT_CLASS = "h-full w-full object-cover";

function Shot({ item }: { item: MediaRecord }) {
  const { link, broken, tries, onError } = useMediaLink(item);
  const hide = broken ? { display: "none" } : undefined;
  return (
    <span className="relative block aspect-square overflow-hidden rounded-[4px] bg-[var(--surface-section)]">
      {broken ? <MissingPicture video={item.kind === "video"} className="h-full w-full" /> : null}
      {!link ? null : item.kind === "video" ? (
        <video key={tries} src={link} onError={onError} style={hide} className={SHOT_CLASS} muted playsInline preload="metadata" />
      ) : (
        <img key={tries} src={link} onError={onError} style={hide} alt="" className={SHOT_CLASS} loading="lazy" decoding="async" />
      )}
      {item.kind === "video" && !broken ? (
        <span className="absolute inset-0 grid place-items-center text-white">
          {/* The dark circle keeps the triangle in sight on a bright frame. */}
          <span className="grid h-8 w-8 place-items-center rounded-full bg-black/60">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>
          </span>
        </span>
      ) : null}
    </span>
  );
}
