"use client";

import { useEffect, useState, useTransition } from "react";
import { renameWalkthroughAction } from "@/app/actions";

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
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();

  // Reset name when initialName changes (e.g., after a successful save in the parent state).
  useEffect(() => {
    setName(initialName);
  }, [initialName]);

  function commit() {
    setEditing(false);
    const next = name.trim();
    if (!next) {
      setName(initialName);
      return;
    }
    if (next === initialName.trim()) return;

    startTransition(async () => {
      const result = await renameWalkthroughAction({
        walkthroughId,
        name: next,
      });
      if (!result.ok) {
        onError(result.reason);
        setName(initialName);
        return;
      }
      onSaved(next, Date.now());
      // Update tab pill cached name (Plan 03 tab shell listens for this).
      window.dispatchEvent(
        new CustomEvent("walkthrough.renamed", {
          detail: { walkthroughId, name: next },
        }),
      );
    });
  }

  if (editing) {
    return (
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
        className="w-full bg-transparent text-[15px] font-semibold text-[var(--text-primary)] outline-none border-b border-[var(--accent)] py-0.5"
      />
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
