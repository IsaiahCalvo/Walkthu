"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { isTextLink } from "@/lib/link-marks";
import type { MarkAudio } from "@/lib/survey-tool-marks";
import TextMarkupLinkLayerJsx, { isLinkTap } from "@/vendor/survey-viewer/src/components/TextMarkupLinkLayer.jsx";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip.jsx";
import { linkRequests } from "./insert-requests";

const TextMarkupLinkLayer = TextMarkupLinkLayerJsx as unknown as ComponentType<{
  annotations: readonly unknown[];
  pageSize: { width: number; height: number };
  interactionMode: "open" | "disabled";
  onPageNavigate: () => void;
}>;

// The marks keep fractions of the page.
const WHOLE_PAGE = { width: 1, height: 1 };

type Box = { left: number; top: number; right: number; bottom: number };

/** An audio note in a walk that is only to look at: a click plays it, the next one stops it. */
function AudioNoteButton({ audio, box }: { audio: MarkAudio; box: Box }) {
  const tip = useTooltip();
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => player.current?.pause(), []);
  const words = playing ? "Stop" : `Play ${audio.name}`;
  const press = useRef({ x: 0, y: 0, tapped: false });
  const toggle = () => {
    if (playing) {
      player.current?.pause();
      setPlaying(false);
      return;
    }
    const sound = new Audio(audio.src);
    sound.onended = () => setPlaying(false);
    player.current = sound;
    setPlaying(true);
    sound.play().catch(() => setPlaying(false));
  };
  return (
    <button
      type="button"
      aria-label={words}
      {...tip(words, "below")}
      onPointerDown={(event) => {
        event.stopPropagation();
        press.current = { x: event.clientX, y: event.clientY, tapped: false };
      }}
      // The page takes a finger's touch for panning, so no click follows a tap.
      onPointerUp={(event) => {
        const { x, y } = press.current;
        if (event.pointerType === "mouse" || !isLinkTap({ x, y }, event)) return;
        press.current.tapped = true;
        toggle();
      }}
      onClick={() => {
        if (press.current.tapped) press.current.tapped = false;
        else toggle();
      }}
      style={{
        position: "absolute",
        left: `${box.left * 100}%`,
        top: `${box.top * 100}%`,
        width: `${(box.right - box.left) * 100}%`,
        height: `${(box.bottom - box.top) * 100}%`,
        pointerEvents: "auto",
        cursor: "pointer",
        padding: 0,
        border: 0,
        background: "transparent",
      }}
    />
  );
}

/**
 * Survey's link layer: a click with Pan, or Ctrl/Cmd and a click with any tool,
 * opens a link on words. In a walk that is only to look at nothing can be
 * picked, so there every link opens, and every audio note plays, with a click.
 */
export function MarkLinks({
  walkthroughId,
  annotations,
  readonly,
  pan,
  pageNumberOf,
}: {
  walkthroughId: string;
  annotations: readonly AnnotationRecord[];
  readonly: boolean;
  pan: boolean;
  pageNumberOf: (pageKey: string) => number;
}) {
  const links = annotations.filter(({ stroke }) => stroke.link && (readonly || isTextLink(stroke)));
  const notes = readonly ? annotations.filter(({ stroke }) => stroke.audio) : [];
  if (links.length === 0 && notes.length === 0) return null;
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 57, pointerEvents: "none" }}>
      {links.map(({ id, stroke }) => {
        const link = stroke.link!;
        const [a, b, c, d] = stroke.points;
        if (!a || !b || !c || !d) return null;
        return (
          <TextMarkupLinkLayer
            key={id}
            annotations={[{
              id,
              data: {
                type: "text-markup",
                markupType: "link",
                linkUrl: link.kind === "url" ? link.href : undefined,
                linkPageNumber: link.kind === "url" ? undefined : pageNumberOf(`${link.floorId}:${link.pageIndex}`),
                quads: [{ x1: a.xPct, y1: a.yPct, x2: b.xPct, y2: b.yPct, x3: c.xPct, y3: c.yPct, x4: d.xPct, y4: d.yPct }],
              },
            }]}
            pageSize={WHOLE_PAGE}
            interactionMode={pan ? "open" : "disabled"}
            onPageNavigate={() => linkRequests.send({ walkthroughId, kind: "follow", link })}
          />
        );
      })}
      {notes.map(({ id, stroke }) => {
        const xs = stroke.points.map(({ xPct }) => xPct);
        const ys = stroke.points.map(({ yPct }) => yPct);
        return (
          <AudioNoteButton
            key={id}
            audio={stroke.audio!}
            box={{ left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }}
          />
        );
      })}
    </div>
  );
}
