"use client";

import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import { NODE_LOCATION_MAX, formatSuiteLocation } from "@walkthrough/shared";
import { saveNodeChange } from "./node-change-outbox";
import { currentLocation, rememberSavedLocation, subscribeLocations } from "./node-location-overrides";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { NodeRecord } from "@/lib/walkthroughs";
import { useIsReadonly } from "../viewer-mode";

const ROW_CLASS =
  "flex flex-col gap-0.5 px-2 py-1 border-b-[1px] border-[var(--divider-on-surface)] text-[11px] text-[var(--text-on-surface-muted)]";
const INPUT_CLASS =
  "min-w-0 w-full rounded-sm bg-transparent py-0.5 pointer-coarse:min-h-11 text-[12px] text-[var(--text-on-surface)] outline-none placeholder:text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] disabled:cursor-default disabled:opacity-60";

export type NodeSuiteRowProps = {
  walkthroughId: string;
  node: Pick<NodeRecord, "id" | "location" | "building" | "wing" | "floorLabel">;
};

/**
 * Suite fields for one node (KAL-587, the `suite` flag): the node's
 * Location, plus the Building, Wing and Floor it takes from its page.
 */
export function NodeSuiteRow({ walkthroughId, node }: NodeSuiteRowProps) {
  const fromList = node.location ?? "";
  const read = () => currentLocation(walkthroughId, node.id, fromList);
  const known = useSyncExternalStore(subscribeLocations, read, read);
  const [value, setValue] = useState(known);
  const [lastSaved, setLastSaved] = useState(known);
  // Changed in the Node's other card or panel, or by someone else: show it,
  // unless something is being typed here.
  if (known !== lastSaved) {
    setLastSaved(known);
    if (value === lastSaved) setValue(known);
  }
  const [error, setError] = useState<string | null>(null);
  // Escape drops the edit: the blur it causes runs before the put-back value
  // lands, so it must not save what was typed (#972).
  const dropping = useRef(false);
  const [pending, startTransition] = useTransition();
  const readonly = useIsReadonly();
  const fromPage = formatSuiteLocation({
    building: node.building,
    wing: node.wing,
    floorLabel: node.floorLabel,
  });

  function save() {
    if (dropping.current) {
      dropping.current = false;
      return;
    }
    const next = value.trim();
    if (next === lastSaved.trim()) return;
    // Before the answer comes back: a press on Notes or Expand menu takes this
    // field away and draws a new one, which must show what was just typed.
    rememberSavedLocation(walkthroughId, node.id, fromList, next);
    startTransition(async () => {
      const result = await saveNodeChange(walkthroughId, node.id, { location: next });
      if (!result.ok) {
        rememberSavedLocation(walkthroughId, node.id, fromList, lastSaved);
        setError(result.reason);
        setValue(lastSaved);
        return;
      }
      setError(null);
      dispatchWalkthroughEvent("walkthrough.node.updated", {
        walkthroughId,
        nodeId: node.id,
        fields: { location: next || null },
      });
    });
  }

  // Someone who can only view gets no empty box to fill.
  const field = !readonly || value.trim() !== "";
  if (!field && !fromPage) return null;

  return (
    <div className={ROW_CLASS} data-testid="node-suite-row">
      {field ? <>
      <label className="sr-only" htmlFor={`node-location-${node.id}`}>
        Location
      </label>
      <input
        id={`node-location-${node.id}`}
        data-testid="node-location-input"
        value={value}
        maxLength={NODE_LOCATION_MAX}
        placeholder="Location (room or area)"
        onChange={(event) => setValue(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            dropping.current = true;
            setValue(lastSaved);
            event.currentTarget.blur();
          }
        }}
        disabled={pending || readonly}
        className={INPUT_CLASS}
      />
      </> : null}
      {/* Blank until the page has a place, as the phone app does. */}
      {fromPage ? <span data-testid="node-page-location">{fromPage}</span> : null}
      {error ? (
        <span role="alert" className="text-[var(--destructive)]">
          {error}
        </span>
      ) : null}
    </div>
  );
}
