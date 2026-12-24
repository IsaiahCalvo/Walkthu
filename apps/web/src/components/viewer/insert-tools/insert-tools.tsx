"use client";

import { useEffect, useMemo, type ComponentType, type RefObject } from "react";
import type { LinkPages } from "@/lib/link-marks";
import type { MarkAudio, MarkLink } from "@/lib/survey-tool-marks";
import AudioNoteHostJsx from "@/vendor/survey-viewer/src/components/AudioNoteHost.jsx";
import SignatureCardJsx, { setSignatureCardOpen } from "@/vendor/survey-viewer/src/components/SignatureCard.jsx";
import SnapshotToolJsx from "@/vendor/survey-viewer/src/components/SnapshotTool.jsx";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip.jsx";
import { useMarkupsSnapshot } from "../markups/markups-store";
import type { SheetDocument } from "../survey-engine/sheet-document";
import type { useEngineNavigation } from "../survey-engine/use-engine-navigation";
import { getDraggedMark, useHeldMark } from "../stroke-layer/held-mark";
import { usePhoneWidth } from "../use-phone-width";
import type { ToolId } from "../viewer-toolbar";
import { LinkTool } from "./link-tool";
import { snapshotPages, type SnapshotPages } from "./page-snapshot";
import "./insert-tools.css";

type PickedAudio = { id: string } & MarkAudio;
const AudioNoteHost = AudioNoteHostJsx as unknown as ComponentType<{ isActive: boolean; selectedAudio: PickedAudio | null }>;
const SignatureCard = SignatureCardJsx as unknown as ComponentType<{
  enabled: boolean;
  phone: boolean;
  tip: (words: string, side?: string) => Record<string, unknown>;
}>;
const SnapshotTool = SnapshotToolJsx as unknown as ComponentType<{
  active: boolean;
  wrapperRef: RefObject<HTMLElement | null>;
  pdfDoc: SnapshotPages | null;
}>;

/** How much of the window a link's area fills when it opens, as Survey's. */
const LINK_AREA_FILL = { fill: 0.92 };

const placeOf = (pageKey: string) => {
  const at = pageKey.lastIndexOf(":");
  return { floorId: pageKey.slice(0, at), pageIndex: Number(pageKey.slice(at + 1)) };
};

/** The Insert row's tools that are more than a mark: Hyperlink, Audio note, Copy area as image and Signature. */
export function InsertTools({
  walkthroughId,
  isActive,
  activeTool,
  onToolChange,
  sheet,
  pageSizeOf,
  viewportRef,
  nav,
}: {
  walkthroughId: string;
  isActive: boolean;
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  sheet: SheetDocument | null;
  /** A page's size in points, as the viewer boxes it. */
  pageSizeOf: (pageKey: string) => { width: number; height: number } | null;
  viewportRef: RefObject<HTMLElement | null>;
  nav: Pick<ReturnType<typeof useEngineNavigation>, "handleGlideJump" | "handleJumpToMark">;
}) {
  const phone = usePhoneWidth();
  const tip = useTooltip();
  const { annotationsByPage, selectedIds } = useMarkupsSnapshot(walkthroughId);
  const selectedAudio = useMemo((): PickedAudio | null => {
    if (selectedIds.size !== 1) return null;
    const picked = Object.values(annotationsByPage).flat().find(({ id }) => selectedIds.has(id));
    return picked?.stroke.audio ? { id: picked.id, ...picked.stroke.audio } : null;
  }, [annotationsByPage, selectedIds]);
  const pages = useMemo((): LinkPages & { numberOfKey: (pageKey: string) => number } => {
    const numberOfKey = (pageKey: string) => sheet?.pageNumberOf(pageKey) ?? 0;
    const keyAt = (page: number) => sheet?.pageKeyAt(page) ?? null;
    return {
      numberOfKey,
      numberOf: (floorId, pageIndex) => numberOfKey(`${floorId}:${pageIndex}`),
      placeAt(page) {
        const key = keyAt(page);
        return key ? placeOf(key) : null;
      },
      sizeOf(page) {
        const key = keyAt(page);
        return key ? pageSizeOf(key) : null;
      },
    };
  }, [pageSizeOf, sheet]);
  const pdfDoc = useMemo(() => (sheet ? snapshotPages(sheet) : null), [sheet]);

  // A picture or signature waiting on the pointer puts Select on, as in
  // Survey: once it is down, its handles can be grabbed at once.
  const held = useHeldMark();
  const holdsPicture = isActive && held?.kind === "image" && held !== getDraggedMark();
  useEffect(() => {
    if (holdsPicture) onToolChange("select");
  }, [holdsPicture, onToolChange]);

  // The card belongs to the walk on screen.
  useEffect(() => {
    if (isActive) return () => setSignatureCardOpen(false);
  }, [isActive]);

  const follow = (link: MarkLink) => {
    if (link.kind === "url") {
      window.open(link.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (!pages.numberOf(link.floorId, link.pageIndex)) return;
    if (link.kind === "page") {
      nav.handleGlideJump(link.floorId, link.pageIndex);
      return;
    }
    const { x, y, width, height } = link.rect;
    nav.handleJumpToMark(link.floorId, link.pageIndex, { xPct: x, yPct: y, wPct: width, hPct: height }, LINK_AREA_FILL);
  };

  return (
    <>
      <LinkTool
        walkthroughId={walkthroughId}
        isActive={isActive}
        activeTool={activeTool}
        onToolChange={onToolChange}
        numPages={sheet?.numPages ?? 0}
        pages={pages}
        onFollow={follow}
      />
      <SnapshotTool active={isActive && activeTool === "snapshot"} wrapperRef={viewportRef} pdfDoc={pdfDoc} />
      <AudioNoteHost isActive={isActive} selectedAudio={selectedAudio} />
      {isActive ? <SignatureCard enabled phone={phone} tip={tip} /> : null}
    </>
  );
}
