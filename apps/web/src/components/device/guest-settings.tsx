"use client";

import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { DialogExitHost } from "@/components/dialog-presence";
import type { SettingsSection } from "@/components/upload/home/settings-section-from";
import { OverWalk } from "@/components/home-over-walk";
import { SettingsView } from "@/components/upload/home/settings-view";
import { useExitPresence } from "@/components/viewer/use-exit-presence";
import { goSignIn } from "./sign-in-link";

/** Settings with no account, over the page or the walk it was asked for from. */
export function GuestSettings({ open, section, overWalk, onClose }: {
  open: boolean;
  /** The page asked for, if one was. */
  section: SettingsSection | null;
  overWalk: boolean;
  onClose: () => void;
}) {
  const [shown] = useExitPresence(open, DIALOG_EXIT_MS);
  if (!shown) return null;
  return (
    <OverWalk on={overWalk}>
      <DialogExitHost>
        <SettingsView leaving={!open} user={null} section={section} overWalk={overWalk} onSignIn={goSignIn} onClose={onClose} />
      </DialogExitHost>
    </OverWalk>
  );
}
