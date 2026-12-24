import { useRef, useState } from "react";
import { Spinner } from "@/components/spinner";
import type { FloorRecord } from "@/lib/walkthroughs";
import { saveBlob } from "./export-download";
import { PresentationRowIcon, SHARE_MENU_ROW } from "./share-menu-icons";
import { useWalkFiles } from "./use-walk-files";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

export function ExportPowerPointItem({ walkthroughId, title, floors, activeFloorId, onDone }: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  onDone: (fileName: string) => void;
}) {
  const files = useWalkFiles({ walkthroughId, title, floors, activeFloorId });
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const { bytes, name, contentType } = await files.make("pptx");
      saveBlob(new Blob([new Uint8Array(bytes)], { type: contentType }), name);
      onDone(name);
    } catch (caught) {
      setError(failureWords("Could not export PowerPoint.", caught));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" role="menuitem" className={SHARE_MENU_ROW} disabled={busy} aria-busy={busy} onClick={() => void run()}>
        {busy ? <Spinner className="shrink-0" /> : <PresentationRowIcon />}
        Export PowerPoint (.pptx)
      </button>
      {error ? <p role="alert" className="px-2.5 pb-1 text-xs text-[var(--danger-text)]">{error}</p> : null}
    </>
  );
}
