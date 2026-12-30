"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { updateAccountSettingsAction } from "@/app/actions/account-actions";
import { refreshSavedSettings } from "@/lib/account-settings-sync";
import { orUnreachable, refusalWords } from "@/lib/server-reach";
import type { UserPreferences } from "@/lib/user-preferences";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { SettingsUser } from "./home-types";

/**
 * A setting takes hold when you pick it, as Survey's do: it shows at once and
 * saves on its own, with no Save bar. A save that fails puts the old choice
 * back and says why. Saves go one after the other, each with only what changed,
 * so another tab's settings stay as saved (#565).
 */
export function useSavedPreferences(user: SettingsUser, onSaved?: (preferences: UserPreferences) => void) {
  const [prefs, setPrefs] = useState(user.preferences);
  const [error, setError] = useState<string | null>(null);
  const saved = useRef(user.preferences);
  const queue = useRef(Promise.resolve());
  const turns = useRef(0);
  const router = useRouter();

  function save(patch: Partial<UserPreferences>) {
    const turn = (turns.current += 1);
    setError(null);
    setPrefs((current) => ({ ...current, ...patch }));
    queue.current = queue.current.then(async () => {
      const result = await orUnreachable(updateAccountSettingsAction({ preferences: patch }));
      if (result.ok) {
        saved.current = result.preferences;
        onSaved?.(result.preferences);
        dispatchWalkthroughEvent("walkthrough.preferences.updated", { preferences: result.preferences });
        await refreshSavedSettings();
        router.refresh();
      } else {
        setError(refusalWords("Couldn’t save that setting", result));
      }
      // A newer pick is still on its way: leave what it shows alone.
      if (turn === turns.current) setPrefs(saved.current);
    });
  }

  return { prefs, error, save };
}
