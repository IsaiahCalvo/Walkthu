"use client";

// Signed in, with files still kept on this device: Home says so over its list,
// with one press to put them in the account (Survey's strip, KAL-1018). Without
// it a file made before signing in was on no page of the signed-in Home.

import { useCallback, useEffect, useRef, useState } from "react";
import { HomeIcon } from "@/components/upload/home/home-icons";
import { Spinner } from "@/components/spinner";
import { useHomeToast } from "@/components/upload/home/home-toast";
import type { DeviceWalkthrough } from "@/lib/device-walkthrough/model";
import { moveToAccount } from "@/lib/device-walkthrough/move-to-account-client";
import { listDeviceWalkthroughs } from "@/lib/device-walkthrough/store";

const TOAST_KEY = "device-files-save";

export function DeviceFilesStrip({ onSaved }: { onSaved: () => void }) {
  const [files, setFiles] = useState<DeviceWalkthrough[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const { show } = useHomeToast();
  const refresh = useCallback(async () => setFiles(await listDeviceWalkthroughs()), []);
  useEffect(() => {
    let gone = false;
    void listDeviceWalkthroughs().then((list) => {
      if (!gone) setFiles(list);
    });
    return () => {
      gone = true;
    };
  }, []);

  if (files.length === 0) return null;

  // One after the other, and no further once one is refused: at the plan's
  // limit each next one would only say the same.
  const saveAll = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    let saved = 0;
    for (const file of files) {
      show({ text: `Saving ${file.name} to your account…`, duration: 0, replaces: TOAST_KEY });
      const result = await moveToAccount(file.id).catch(() => ({
        ok: false as const,
        reason: "Couldn’t save it to your account. It is still on this device.",
      }));
      if (!result.ok) {
        show({ text: result.reason, kind: "warn", replaces: TOAST_KEY });
        break;
      }
      saved += 1;
      show({ text: `${file.name} is saved to your account`, replaces: TOAST_KEY });
    }
    await refresh();
    savingRef.current = false;
    setSaving(false);
    if (saved > 0) onSaved();
  };

  const one = files.length === 1;
  return (
    <div role="note" data-testid="device-files-strip"
      className="m-2 flex items-center gap-2.5 rounded-[8px] border border-[var(--rule)] px-3 py-2 text-[12px] leading-[1.4]">
      <HomeIcon name="download" size={14} />
      <span className="min-w-0 flex-1 break-words">
        {one
          ? `“${files[0].name}” is only on this device. Save it to your account to keep it safe and use it anywhere.`
          : `${files.length} files are only on this device. Save them to your account to keep them safe and use them anywhere.`}
      </span>
      <button type="button" disabled={saving} aria-busy={saving || undefined} onClick={() => void saveAll()}
        className="relative flex h-7 shrink-0 cursor-pointer items-center rounded-[6px] border border-[var(--edge)] px-2 text-[11px] font-semibold leading-none hover:bg-[var(--bg-elev-2)] active:bg-[var(--pressed)] after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']">
        {/* The button keeps its size while it works. */}
        {saving ? <span className="absolute inset-0 grid place-items-center"><Spinner size={12} /></span> : null}
        <span className={saving ? "opacity-0" : undefined}>{one ? "Save to my account" : "Save all to my account"}</span>
      </button>
    </div>
  );
}
