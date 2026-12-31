import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/spinner";
import type { FloorRecord } from "@/lib/walkthroughs";
import { saveBlob } from "./export-download";
import { isExportRunning, startRunningExport, tellExportFailed, useIsExportRunning } from "./running-exports";
import { PowerPointRowIcon, SHARE_MENU_ROW, ShareRowWords } from "./share-menu-icons";
import { useWalkFiles } from "./use-walk-files";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";

export function ExportPowerPointItem({ walkthroughId, title, floors, activeFloorId, onDone }: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  /** Closes the menu. The deck still arrives when the menu was closed before it was made. */
  onDone: () => void;
}) {
  const files = useWalkFiles({ walkthroughId, title, floors, activeFloorId, finishWhenClosed: true });
  const runningKey = `pptx:${walkthroughId}`;
  const busy = useIsExportRunning(runningKey);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [error, setError] = useState("");

  async function run() {
    if (isExportRunning(runningKey)) return;
    const over = startRunningExport(runningKey);
    setError("");
    try {
      const { bytes, name, contentType } = await files.make("pptx");
      saveBlob(new Blob([new Uint8Array(bytes)], { type: contentType }), name);
      showToast(`Exported ${name}`, "success");
      if (mounted.current) onDone();
    } catch (caught) {
      const words = failureWords("Could not export PowerPoint.", caught);
      if (mounted.current) setError(words);
      else tellExportFailed(words);
    } finally {
      over();
    }
  }

  return (
    <>
      <button type="button" role="menuitem" className={SHARE_MENU_ROW} disabled={busy} aria-busy={busy} onClick={() => void run()}>
        {busy ? <Spinner className="shrink-0" /> : <PowerPointRowIcon />}
        <ShareRowWords words="Export PowerPoint (.pptx)" short="PowerPoint" />
      </button>
      {error ? <p role="alert" className="px-2.5 pb-1 text-xs text-[var(--danger-text)]">{error}</p> : null}
    </>
  );
}
