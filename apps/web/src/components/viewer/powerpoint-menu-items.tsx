import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { safeHttpsUrl } from "@/lib/safe-https-url";
import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";
import type { FloorRecord } from "@/lib/walkthroughs";
import { planDisplayName } from "@/lib/plan-display-name";
import type { ExportNodePhoto, NodePhotoClient } from "@/lib/node-photo-export";
import type { WalkNoteClient } from "@/lib/walk-note";
import { sendWorkFirst } from "@/lib/send-work-first";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { saveBlob } from "./export-download";
import { isExportRunning, startRunningExport, tellExportFailed, useIsExportRunning } from "./running-exports";
import { usePdfExport } from "./use-pdf-export";
import { CloudRowIcon, DownloadRowIcon } from "./share-menu-icons";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

const SaveDialog = dynamic(() => import("@/components/upload/onedrive-save-dialog").then((module) => module.OneDriveSaveDialog), { ssr: false });
const item = "menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)]";

/** Each Node's photos as slide pictures. Photos are a bonus: a failure leaves them out. */
async function loadSlidePhotos<T>(
  walkthroughId: string,
  nodeIds: string[],
  toSlide: (photo: ExportNodePhoto) => T,
): Promise<{ photos: Map<string, T[]>; leftOut: Map<string, number> }> {
  try {
    const [{ loadNodeExportPhotos }, { createClient }] = await Promise.all([
      import("@/lib/node-photo-export"),
      import("@/utils/supabase/client"),
    ]);
    const loaded = await loadNodeExportPhotos({
      client: createClient() as unknown as NodePhotoClient,
      walkthroughId,
      nodeIds,
    });
    return {
      photos: new Map([...loaded.photos].map(([id, list]) => [id, list.map(toSlide)])),
      leftOut: loaded.leftOut,
    };
  } catch (caught) {
    console.warn("[pptx-export] Node photos left out:", caught);
    return { photos: new Map(), leftOut: new Map() };
  }
}

/** The walk's own note. A note that can't be read is left out, as in the PDF. */
async function loadSlideWalkNote(walkthroughId: string) {
  try {
    const [{ loadWalkNote }, { createClient }] = await Promise.all([
      import("@/lib/walk-note"),
      import("@/utils/supabase/client"),
    ]);
    return await loadWalkNote(createClient() as unknown as WalkNoteClient, walkthroughId);
  } catch (caught) {
    console.warn("[pptx-export] Walk note left out:", caught);
    return "";
  }
}

export function PowerPointMenuItems({ walkthroughId, title, floors, activeFloorId, onDone }: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  onDone: () => void;
}) {
  const cloud = useCloudFilesOn();
  const pdf = usePdfExport({ walkthroughId, title, floors, activeFloorId, finishWhenClosed: true });
  // Closing the menu unmounts this; the deck still arrives, and a menu opened
  // again finds it still being made.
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
  const [deck, setDeck] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [saved, setSaved] = useState<{ name: string; webUrl: string | null } | null>(null);

  async function make(saveOnline: boolean) {
    if (isExportRunning(runningKey)) return;
    const over = startRunningExport(runningKey);
    setError("");
    setSaved(null);
    try {
      const notSent = await sendWorkFirst(walkthroughId);
      const { buildPowerPoint, renderPowerPointPlan, renderPowerPointImage, photoSlideImage, PPTX_CONTENT_TYPE } = await import("@/lib/pptx-export");
      const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list?format=summary`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the node summary.");
      const nodes: Parameters<typeof buildPowerPoint>[2] = await response.json();
      const nodePhotos = await loadSlidePhotos(walkthroughId, nodes.flatMap((node) => (node.id ? [node.id] : [])), photoSlideImage);
      const walkNote = await loadSlideWalkNote(walkthroughId);
      const plans: Awaited<ReturnType<typeof renderPowerPointPlan>> = [];
      for (const floor of floors) {
        const asset = floor.floor_assets.find((candidate) => candidate.id === floor.active_asset_id);
        if (!asset) continue;
        const planName = planDisplayName(title, floors, floor);
        if (asset.format === "pdf") {
          const built = await pdf.exportActiveFloor("slides", floor.id);
          if (!built) throw new Error(`Could not export ${floor.name}.`);
          plans.push(...await renderPowerPointPlan(built.blob, planName));
        } else {
          const heic = asset.format === "heic" || asset.format === "heif";
          plans.push(await renderPowerPointImage(floorAssetFileProxyUrl(asset), planName, heic));
        }
      }
      const bytes = await buildPowerPoint(title, plans, nodes, nodePhotos.photos, nodePhotos.leftOut, walkNote);
      // eslint-disable-next-line no-control-regex -- Remove characters Office filenames cannot contain.
      const name = `${title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "Walkthrough"}.pptx`;
      if (notSent) showToast(notSent, "warn");
      if (saveOnline) {
        // The Save window belongs to this menu.
        if (mounted.current) setDeck({ bytes, name });
        else tellExportFailed("PowerPoint not saved. Keep the Share menu open until the Save window opens.");
      } else {
        saveBlob(new Blob([new Uint8Array(bytes)], { type: PPTX_CONTENT_TYPE }), name);
        if (mounted.current) onDone();
      }
    } catch (caught) {
      const message = failureWords("Could not export PowerPoint.", caught);
      setError(message);
      if (!mounted.current) tellExportFailed(message);
    } finally {
      over();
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
