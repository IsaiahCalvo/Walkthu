import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { safeHttpsUrl } from "@/lib/safe-https-url";
import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";
import type { FloorRecord } from "@/lib/walkthroughs";
import { saveBlob } from "./export-download";
import { usePdfExport } from "./use-pdf-export";
import { CloudRowIcon, DownloadRowIcon } from "./share-menu-icons";

const SaveDialog = dynamic(() => import("@/components/upload/onedrive-save-dialog").then((module) => module.OneDriveSaveDialog), { ssr: false });
const item = "menu-row flex h-9 w-full items-center rounded-[4px] text-left text-[var(--ink)]";

export function PowerPointMenuItems({ walkthroughId, title, floors, activeFloorId, onDone }: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  onDone: () => void;
}) {
  const cloud = useWebFeatureOn("onedrive");
  const pdf = usePdfExport({ walkthroughId, title, floors, activeFloorId });
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deck, setDeck] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [saved, setSaved] = useState<{ name: string; webUrl: string | null } | null>(null);

  async function make(saveOnline: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setSaved(null);
    try {
      const { buildPowerPoint, renderPowerPointPlan, renderPowerPointImage, PPTX_CONTENT_TYPE } = await import("@/lib/pptx-export");
      const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list?format=summary`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the node summary.");
      const nodes = await response.json();
      const plans: Awaited<ReturnType<typeof renderPowerPointPlan>> = [];
      for (const floor of floors) {
        const asset = floor.floor_assets.find((candidate) => candidate.id === floor.active_asset_id);
        if (!asset) continue;
        if (asset.format === "pdf") {
          const built = await pdf.exportActiveFloor("build", floor.id);
          if (!built) throw new Error(`Could not export ${floor.name}.`);
          plans.push(...await renderPowerPointPlan(built.blob, floor.name));
        } else {
          const heic = asset.format === "heic" || asset.format === "heif";
          plans.push(await renderPowerPointImage(floorAssetFileProxyUrl(asset), floor.name, heic));
        }
      }
      const bytes = await buildPowerPoint(title, plans, nodes);
      // eslint-disable-next-line no-control-regex -- Remove characters Office filenames cannot contain.
      const name = `${title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "Walkthrough"}.pptx`;
      if (saveOnline) setDeck({ bytes, name });
      else {
        saveBlob(new Blob([new Uint8Array(bytes)], { type: PPTX_CONTENT_TYPE }), name);
        onDone();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not export PowerPoint.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const savedUrl = safeHttpsUrl(saved?.webUrl);
  return (
    <>
      <button type="button" role="menuitem" className={item} disabled={busy || Boolean(deck)} onClick={() => void make(false)}><DownloadRowIcon />Download PowerPoint (.pptx)</button>
      {cloud ? <button type="button" role="menuitem" className={item} disabled={busy || Boolean(deck)} onClick={() => void make(true)}><CloudRowIcon />Save PowerPoint to OneDrive / SharePoint</button> : null}
      {busy ? <p role="status" className="px-2.5 text-xs">Making PowerPoint…</p> : null}
      {error ? <p role="alert" className="px-2.5 text-xs">{error}</p> : null}
      {saved ? <p className="px-2.5 text-xs">Saved {savedUrl ? <a href={savedUrl} target="_blank" rel="noreferrer">{saved.name}</a> : saved.name}</p> : null}
      {deck ? <SaveDialog heading="Save PowerPoint to OneDrive / SharePoint" defaultName={deck.name} bytes={deck.bytes}
        onSaved={setSaved} onClose={() => setDeck(null)} /> : null}
    </>
  );
}
