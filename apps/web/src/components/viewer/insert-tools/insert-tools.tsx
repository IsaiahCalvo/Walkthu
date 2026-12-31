"use client";

import { useEffect, useMemo, type ComponentType, type RefObject } from "react";
import { accountName } from "@/lib/account-face";
import type { LinkPages } from "@/lib/link-marks";
import type { FloorRecord } from "@/lib/walkthroughs";
import { useOwnUserId } from "@/lib/own-account";
import type { MarkAudio } from "@/lib/survey-tool-marks";
import AudioNoteHostJsx from "@/vendor/survey-viewer/src/components/AudioNoteHost.jsx";
import SignatureCardJsx from "@/vendor/survey-viewer/src/components/SignatureCard.jsx";
import { setSignatureCardOpen } from "@/vendor/survey-viewer/src/components/insertCardStore.js";
import SnapshotToolJsx from "@/vendor/survey-viewer/src/components/SnapshotTool.jsx";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip.jsx";
import { useMarkupsSnapshot } from "../markups/markups-store";
import type { SheetDocument } from "../survey-engine/sheet-document";
import { getDraggedMark, useHeldMark } from "../stroke-layer/held-mark";
import { useWalkFrame } from "../phone-walk-frame";
import { usePhoneWidth } from "../use-phone-width";
import type { ToolId } from "../viewer-toolbar";
import { LinkTool } from "./link-tool";
import { RedactionCard } from "./redaction-card";
import { snapshotPages, type SnapshotPages } from "./page-snapshot";
import "./insert-tools.css";

type PickedAudio = { id: string } & MarkAudio;
const AudioNoteHost = AudioNoteHostJsx as unknown as ComponentType<{ isActive: boolean; selectedAudio: PickedAudio | null }>;
const SignatureCard = SignatureCardJsx as unknown as ComponentType<{
  enabled: boolean;
  phone: boolean;
  tip: (words: string, side?: string) => Record<string, unknown>;
  /** Each account has its own saved signatures. */
  userId: string | null;
  /** What Type starts with. */
  userName: string;
}>;
const SnapshotTool = SnapshotToolJsx as unknown as ComponentType<{
  active: boolean;
  wrapperRef: RefObject<HTMLElement | null>;
  pdfDoc: SnapshotPages | null;
}>;

const placeOf = (pageKey: string) => {
  const at = pageKey.lastIndexOf(":");
  return { floorId: pageKey.slice(0, at), pageIndex: Number(pageKey.slice(at + 1)) };
};

/** The tools that are more than a mark: Hyperlink, Audio note, Copy area as image, Signature, and the two Redact tools' card. */
export function InsertTools({
  walkthroughId,
  title,
  floors,
  isActive,
  activeTool,
  onToolChange,
  sheet,
  pageSizeOf,
  viewportRef,
}: {
  walkthroughId: string;
  title: string;
  floors: readonly FloorRecord[];
  isActive: boolean;
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  sheet: SheetDocument | null;
  /** A page's size in points, as the viewer boxes it. */
  pageSizeOf: (pageKey: string) => { width: number; height: number } | null;
  viewportRef: RefObject<HTMLElement | null>;
}) {
  const phone = usePhoneWidth();
  const tip = useTooltip();
  const userId = useOwnUserId();
  const walkPerson = useWalkFrame()?.user;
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

  return (
    <>
      <LinkTool
        walkthroughId={walkthroughId}
        isActive={isActive}
        activeTool={activeTool}
        onToolChange={onToolChange}
        numPages={sheet?.numPages ?? 0}
        pages={pages}
      />
      <SnapshotTool active={isActive && activeTool === "snapshot"} wrapperRef={viewportRef} pdfDoc={pdfDoc} />
      <AudioNoteHost isActive={isActive} selectedAudio={selectedAudio} />
      <RedactionCard walkthroughId={walkthroughId} isActive={isActive} floors={floors} title={title} />
      {isActive && userId !== undefined ? (
        <SignatureCard
          enabled
          phone={phone}
          tip={tip}
          userId={userId}
          userName={walkPerson ? accountName(walkPerson) : ""}
        />
      ) : null}
    </>
  );
}
