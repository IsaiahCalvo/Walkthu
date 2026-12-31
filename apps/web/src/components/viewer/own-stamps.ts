"use client";

import { useState } from "react";
import { saveCustomStampsAction } from "@/app/actions/account-actions";
import { refreshSavedSettings } from "@/lib/account-settings-sync";
import { MAX_CUSTOM_STAMPS, normalizeCustomStamps } from "@/lib/user-preferences";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { setCustomStamps, useCustomStamps } from "./stroke-layer/stamp-tool";
import { useIsDeviceFile } from "./viewer-mode";

/** The user's own stamp words, for the Stamp card and the phone's Stamp drawer. */
export function useOwnStamps() {
  const words = useCustomStamps();
  const deviceFile = useIsDeviceFile();
  const [problem, setProblem] = useState<string | null>(null);

  // The list shows at once; the account save follows and is undone if it fails.
  const save = (next: string[]) => {
    const before = [...words];
    setCustomStamps(next);
    setProblem(null);
    // With no account the words last until this tab closes.
    if (deviceFile) return;
    void saveCustomStampsAction(next)
      .catch(() => ({ ok: false as const, reason: "Connection interrupted." }))
      .then((result) => {
        if (result.ok) {
          dispatchWalkthroughEvent("walkthrough.preferences.updated", { preferences: result.preferences });
          void refreshSavedSettings();
        } else {
          setCustomStamps(before);
          setProblem("Couldn’t save your stamps. Try again.");
        }
      });
  };

  return {
    words,
    problem,
    full: words.length >= MAX_CUSTOM_STAMPS,
    /** Adds the words and answers with them as kept, or null when there are none. */
    add(draft: string) {
      const word = draft.replace(/\s+/g, " ").trim();
      if (!word) return null;
      const next = normalizeCustomStamps([...words, word]);
      if (next.length !== words.length) save(next);
      return word;
    },
    remove: (word: string) => save(words.filter((one) => one !== word)),
  };
}
