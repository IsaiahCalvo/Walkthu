import { useEffect, useState } from "react";
import { mobileSheet } from "@/lib/walkthrough-return-path";
import type { FloorRecord } from "@/lib/walkthroughs";
import { resolveActiveFloorAsset, type SheetEntry } from "./floor-rail-model";

type Props = {
  walkthroughId: string;
  entries: SheetEntry[];
  floors: FloorRecord[];
  counts: Record<string, number>;
  fitting: boolean;
  jump: (floorId: string, pageIndex: number, stillRequested: () => boolean) => Promise<boolean | undefined>;
};

export function MobileSheetHandoff({ walkthroughId, entries, floors, counts, fitting, jump }: Props) {
  // Native opens a browser URL. Read the active tab, not a cached shell
  // location that can lag behind history.replaceState after a handoff.
  const { pathname, search } = typeof window === "undefined" ? { pathname: "", search: "" } : window.location;
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const target = mobileSheet(new URLSearchParams(search));
    if (!target || pathname !== "/walkthroughs/" + encodeURIComponent(walkthroughId)) return;
    let cancelled = false;
    let timer: number;
    const events = ["pointerdown", "keydown", "wheel"];
    function stop() {
      cancelled = true;
      window.clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, consume, true);
    }
    function current() {
      const url = new URL(window.location.href);
      return !cancelled && url.pathname === pathname && mobileSheet(url.searchParams)?.value === target?.value;
    }
    function consume() {
      if (!current()) return;
      stop();
      const url = new URL(window.location.href);
      url.searchParams.delete("sheet");
      window.history.replaceState(window.history.state, "", url);
    }
    function missing() {
      if (!current()) return;
      consume();
      setUnavailable(true);
    }
    if (!current()) return;

    // Wait for page counts and centering. The first render includes a
    // placeholder page even for a PDF whose requested page is hidden.
    const index = floors.findIndex(floor => floor.id === target.floorId);
    const ready = !fitting && index >= 0 && floors.slice(0, index + 1).every(floor => {
      const asset = resolveActiveFloorAsset(floor);
      return !asset?.signedUrl || asset.format !== "pdf" || counts[floor.id] !== undefined;
    });
    const entry = entries.find(row => row.floorId === target.floorId && row.pageIndex === target.pageIndex);
    async function open(attempt: number) {
      if (!current() || !target) return;
      if (!entry?.signedUrl || (target.assetId && target.assetId !== entry.assetId)) return missing();
      try {
        if (await jump(entry.floorId, entry.pageIndex, current)) return consume();
      } catch { return missing(); }
      // The PDF renderer can register just after its page count arrives.
      if (current() && attempt < 4) timer = window.setTimeout(() => void open(attempt + 1), 100 * (attempt + 1));
      else missing();
    }
    if (ready) timer = window.setTimeout(() => void open(0), 0);
    else timer = window.setTimeout(missing, 30000);
    // Never take back control after the person has started navigating.
    for (const name of events) window.addEventListener(name, consume, true);
    return stop;
  }, [counts, entries, fitting, floors, jump, pathname, search, walkthroughId]);

  useEffect(() => {
    if (!unavailable) return;
    const timer = window.setTimeout(() => setUnavailable(false), 8000);
    return () => window.clearTimeout(timer);
  }, [unavailable]);

  return unavailable ? (
    <div role="status" className="pointer-events-none absolute inset-x-3 top-3 z-20 mx-auto w-fit rounded bg-[var(--bg-panel)] px-3 py-2 text-sm text-[var(--text-primary)] shadow">
      Couldn’t open the sheet from your phone. Choose a page from Pages.
    </div>
  ) : null;
}
