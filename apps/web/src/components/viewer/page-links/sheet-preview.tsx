"use client";

import { useEffect, useRef, useState } from "react";
import type { SheetEntry } from "../floor-rail-model";
import type { PagePreview, PagePreviewSession } from "./page-preview-session";

/** An inert raster, never a second AssetCanvas or PDF renderer registration. */
export function SheetPreview({ sheet, assetId, thumbnail, session, onSize }: {
  sheet: SheetEntry; assetId: string; thumbnail: boolean; session: PagePreviewSession;
  onSize: (key: string, width: number, height: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(!thumbnail);
  const [state, setState] = useState<{ identity: string; preview?: PagePreview; error?: string } | null>(null);
  const identity = `${assetId}:${sheet.key}:${sheet.signedUrl}:${thumbnail}`;
  useEffect(() => {
    if (!thumbnail || !root.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [thumbnail]);
  useEffect(() => {
    if (!visible) return;
    const abort = new AbortController();
    session.request(sheet, thumbnail, abort.signal).then(preview => {
      if (abort.signal.aborted) return;
      setState({ identity, preview });
      onSize(sheet.key, preview.width, preview.height);
    }).catch(error => {
      if (!abort.signal.aborted) setState({ identity, error: error instanceof Error ? error.message : "Preview unavailable" });
    });
    return () => abort.abort();
  }, [identity, onSize, session, sheet, thumbnail, visible]);
  const current = state?.identity === identity ? state : null;
  return <div ref={root} className="plh-preview" data-preview-state={current?.error ? "error" : current?.preview ? "ready" : "loading"}>
    {current?.preview ?
      /* Signed URLs cannot use next/image's cached loader. PDF data URLs stay local. */
      /* eslint-disable-next-line @next/next/no-img-element */
      <img src={current.preview.src} alt={`Page ${sheet.sheetNumber} preview`} draggable={false} /> :
      <span role={thumbnail ? undefined : "status"}>{current?.error ?? "Loading page…"}</span>}
  </div>;
}
