"use client";

import { useState } from "react";
import { WalkthroughViewer } from "@/components/viewer/walkthrough-viewer";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

const fixture: WalkthroughDetails = {
  id: "synthetic-page-link-host", name: "Synthetic PDF + image host", address: "", status: "active",
  updated_at: "2026-10-16T00:00:00Z", owner_id: "synthetic-owner",
  floors: [
    { id: "fixture-pdf", name: "Two-sheet upload", level_index: 0, active_asset_id: "fixture-pdf-v1",
      floor_assets: [{ id: "fixture-pdf-v1", kind: "floor_plan", format: "pdf", storage_path: "fixture", original_filename: "two-pages.pdf",
        width: null, height: null, signedUrl: "/dev-page-link-fixtures/two-pages.pdf" }] },
    { id: "fixture-image", name: "Image upload", level_index: 1, active_asset_id: "fixture-image-v1",
      floor_assets: [{ id: "fixture-image-v1", kind: "floor_plan", format: "png", storage_path: "fixture", original_filename: "image-page.png",
        width: 900, height: 600, signedUrl: "/dev-page-link-fixtures/image-page.png" }] },
  ],
  shares: [], nodes: [], nodeTypes: [], templates: [], mediaAssets: [], notes: [], audioRecordings: [],
  transcripts: [], transcriptCues: [], transcriptInsights: [], actionItems: [], nodeMedia: {}, nodeAudio: {},
  globalMedia: [], nodeNotes: {}, walkthroughNotes: null, activeRecording: null, latestCompletedRecording: null,
  hasCleanedTranscript: false, audioRanges: [], annotationsByPage: {},
};

/** Local assets and actual viewer only; never authenticates or loads customer records. */
export function PageLinkHostFixture() {
  const [readonly, setReadonly] = useState(false);
  const [revision, setRevision] = useState(false);
  const data = revision ? { ...fixture, floors: fixture.floors.map(floor => ({ ...floor,
    active_asset_id: `${floor.active_asset_id}-r2`, floor_assets: floor.floor_assets.map(asset => ({ ...asset, id: `${asset.id}-r2` })) })) } : fixture;
  return <div style={{ height: "100dvh", display: "flex", flexDirection: "column" }}>
    <div style={{ flex: "none", display: "flex", gap: 16, padding: 8 }}>
      <button onClick={() => setReadonly(value => !value)}>Toggle readonly fixture</button>
      <button onClick={() => setRevision(value => !value)}>Replace fixture revision</button>
    </div>
    <div style={{ flex: 1, minHeight: 0 }}><WalkthroughViewer initialData={data} mode={readonly ? "readonly" : "edit"} /></div>
  </div>;
}
