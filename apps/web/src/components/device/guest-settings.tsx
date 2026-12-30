"use client";

import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { DialogExitHost } from "@/components/dialog-presence";
import { OverWalk } from "@/components/home-over-walk";
import { SettingsView } from "@/components/upload/home/settings-view";
import { useExitPresence } from "@/components/viewer/use-exit-presence";
import { goSignIn } from "./sign-in-link";

/** Settings with no account, over the page or the walk it was asked for from. */
export function GuestSettings({ open, overWalk, onClose }: { open: boolean; overWalk: boolean; onClose: () => void }) {
  const [shown] = useExitPresence(open, DIALOG_EXIT_MS);
  if (!shown) return null;
  return (
    <OverWalk on={overWalk}>
      <DialogExitHost onBack={open ? onClose : undefined}>
        <SettingsView leaving={!open} user={null} workspace={null} onSignIn={goSignIn} onClose={onClose} />
      </DialogExitHost>
    </OverWalk>
  );
}
