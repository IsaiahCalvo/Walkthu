"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { renameWalkthroughAction } from "@/app/actions/walkthrough-management-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { orUnreachable } from "@/lib/server-reach";

type Props = {
  walkthroughId: string;
  initialName: string;
  onSaved: (newName: string, savedAtMs: number) => void;
  onError: (reason: string) => void;
};

export function InlineTitle({
  walkthroughId,
  initialName,
  onSaved,
  onError,
}: Props) {
  const [name, setName] = useState(initialName);
  const [lastSeenInitial, setLastSeenInitial] = useState(initialName);
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const titleMeasureRef = useRef<HTMLSpanElement>(null);
  const [inputWidthPx, setInputWidthPx] = useState<number | null>(null);
  const measuredTitle = name || "Untitled walkthrough";

  useLayoutEffect(() => {
    if (!editing) return;
    const node = titleMeasureRef.current;
    if (!node) return;
    setInputWidthPx(Math.ceil(node.getBoundingClientRect().width) + 2);
  }, [editing, measuredTitle]);

  // React 19 idiomatic "reset state when prop changes" pattern: detect the
  // change during render and call setState immediately (React handles this as
  // a single render, not a cascade — see https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  // This replaces the previous useEffect(() => setName(initialName), [initialName])
  // which trips React 19's set-state-in-effect rule.
  if (initialName !== lastSeenInitial) {
    setLastSeenInitial(initialName);
    setName(initialName);
  }

  function commit() {
    setEditing(false);
    const next = name.trim();
    if (!next) {
      setName(initialName);
      return;
    }
    if (next === initialName.trim()) return;

    startTransition(async () => {
      const result = await orUnreachable(renameWalkthroughAction({
        walkthroughId,
        name: next,
      }));
      if (!result.ok) {
        onError(result.reason);
        setName(initialName);
        return;
      }
      onSaved(next, Date.now());
      // Update tab pill cached name (Plan 03 tab shell listens for this).
      dispatchWalkthroughEvent("walkthrough.renamed", {
        walkthroughId,
        name: next,
      });
    });
  }

  if (editing) {
    return (
      <>
        <span
          ref={titleMeasureRef}
          aria-hidden="true"
          className="fixed left-[-9999px] top-0 whitespace-pre text-[15px] font-semibold py-0.5"
        >
          {measuredTitle}
        </span>
        <input
          data-testid="inline-title"
          data-state="editing"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              (e.currentTarget as HTMLInputElement).blur();
            } else if (e.key === "Escape") {
              setName(initialName);
              setEditing(false);
            }
          }}
          placeholder="Untitled walkthrough"
          disabled={pending}
          className="max-w-full bg-transparent text-[15px] font-semibold text-[var(--text-primary)] outline-none border-b border-[var(--accent)] py-0.5"
          style={{ width: inputWidthPx ? `${inputWidthPx}px` : undefined }}
        />
      </>
    );
  }

  return (
    <button
      data-testid="inline-title"
      data-state="idle"
      type="button"
      onClick={() => setEditing(true)}
      className="text-left text-[15px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] cursor-text border-b border-transparent hover:border-[var(--border-2)] py-0.5"
      aria-label="Rename walkthrough"
    >
      {name || "Untitled walkthrough"}
    </button>
  );
}
