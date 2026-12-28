"use client";

/**
 * Survey's second row for words: the four marks with their colour dots, a
 * link and Redact, for the words picked on a sheet or for a picked text mark
 * (Survey src/components/TextSelectionActionBar.jsx, which it shows).
 */

import { useEffect, useMemo, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { LINK_FILL, numberedLink, savedLink, type LinkPages } from "@/lib/link-marks";
import type { MarkLink } from "@/lib/survey-tool-marks";
import { TEXT_MARKUP_KINDS, rectFromQuad, textTurnOf, type SavedTextMarkupKind, type TextMarkup, type TextMarkupKind } from "@/lib/text-markup";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import TextSelectionActionBarJsx from "@/vendor/survey-viewer/src/components/TextSelectionActionBar.jsx";
import { normalizeTextLinkUrl } from "@/vendor/survey-viewer/src/utils/pdfTextMarkup.js";
import { linkRequests, redactionRequests } from "../insert-tools/insert-requests";
import { ptToPagePx } from "../markup-units";
import type { TextMarkPaint } from "../stroke-layer/stroke-style-store";
import { focusTextMark, openTextMarkPicker, setWordsPicked, useTextMarkFocus } from "./text-mark-focus";
import type { PageTextPick } from "./text-selection-marks";
import { TextSelectionQuickMenu } from "./text-selection-quick-menu";
import { useLiveTextPick } from "./use-live-text-pick";

type Action = SavedTextMarkupKind | "link";
type LinkMode = "web" | "page";

const TextSelectionActionBar = TextSelectionActionBarJsx as unknown as ComponentType<{
  selection: { pages: readonly unknown[]; pendingRedaction?: boolean } | null;
  activeMarkupTypes: readonly Action[];
  paintByMark: Record<TextMarkupKind, { color: string }>;
  focusedPaintMark: TextMarkupKind;
  linkEditorOpen: boolean;
  linkMode: LinkMode;
  linkValue: string;
  linkError: string;
  onAction: (action: Action) => void;
  onFocusPaint: (kind: TextMarkupKind) => void;
  onLinkModeChange: (mode: LinkMode) => void;
  onLinkValueChange: (value: string) => void;
  onLinkSubmit: () => void;
  onLinkOpen: () => void;
  onLinkRemove: () => void;
  onLinkCancel: () => void;
}>;

/** Survey's link on words: a thin blue line under them, no box and no fill. */
const TEXT_LINK = { color: "#2563eb", widthPt: 1.2 } as const;

/** The link marks that lay `link` over the picked words, one for each line. */
export function textLinkStrokes(pick: PageTextPick, link: MarkLink): AnnotationStroke[] {
  const turn = pick.turn ?? 0;
  return pick.rects.map(({ left, top, right, bottom }) => {
    const box = [
      { xPct: left, yPct: top },
      { xPct: right, yPct: top },
      { xPct: right, yPct: bottom },
      { xPct: left, yPct: bottom },
    ];
    // Round from the words' own top left: the line goes under them on a sideways one too.
    const points = [0, 1, 2, 3, 4].map((index) => box[(index + turn / 90) % 4]!);
    return {
      ...(turn ? { rotationDeg: turn } : {}),
      points,
      geometry: { type: "centerline" as const, segments: [points] },
      color: TEXT_LINK.color,
      opacity: 1,
      widthPx: ptToPagePx(TEXT_LINK.widthPt),
      shape: { kind: "rect" as const, ...LINK_FILL, fillOpacity: 0 },
      link: { ...link, style: "underline" as const },
    };
  });
}

export type LinkEditor = { mode: LinkMode; value: string; error: string } | null;

type RowProps = {
  walkthroughId: string;
  /** The picked text mark, when there is one. */
  picked: AnnotationRecord | null;
  paints: Record<TextMarkupKind, TextMarkPaint>;
  /** The marks of one kind that lie on all of a page's picked words. */
  marksOn: (kind: Action, pick: PageTextPick) => readonly AnnotationRecord[];
  linkPages: LinkPages;
  numPages: number;
  /** Adds the mark, or takes it off words that have it. */
  onMark: (kind: TextMarkupKind, picks: readonly PageTextPick[]) => void;
  onRemove: (marks: readonly AnnotationRecord[]) => void;
  /** Puts a link on the words, in place of the ones they have. */
  onLink: (strokes: readonly { pageKey: string; stroke: AnnotationStroke }[], replaced: readonly AnnotationRecord[]) => void;
  onPick: (mark: AnnotationRecord) => void;
};

const pickUnder = (mark: AnnotationRecord, markup: TextMarkup): PageTextPick => ({
  pageKey: `${mark.floor_id}:${mark.pageIndex}`,
  text: markup.text,
  rects: markup.quads.map(rectFromQuad),
  // Level words carry no turn, as a fresh pick of them doesn't.
  ...(textTurnOf(mark.stroke) ? { turn: textTurnOf(mark.stroke) } : {}),
});

/** The row and the small menu, for the words picked now or those under a picked text mark. */
export function TextWordTools({
  words,
  dragging,
  ...row
}: RowProps & {
  /** Text Select or a tool that rides the words is on. */
  words: boolean;
  /** Letting go of the drag does the tool's work, so the small menu stays away. */
  dragging: boolean;
}) {
  const { walkthroughId, picked, paints, marksOn, onMark } = row;
  const live = useLiveTextPick(words ? walkthroughId : "");
  const [linking, setLinking] = useState(false);
  const anyWords = words && live.picks.length > 0;
  useEffect(() => {
    setWordsPicked(anyWords);
    return () => setWordsPicked(false);
  }, [anyWords]);
  const markup = picked?.stroke.textMarkup;
  const under = useMemo(() => (picked && markup ? [pickUnder(picked, markup)] : null), [markup, picked]);
  return (
    <>
      <TextActionRow {...row} picks={under ?? live.picks} onEditorChange={setLinking} />
      {words && !dragging ? (
        <TextSelectionQuickMenu
          owner={walkthroughId}
          live={live}
          quiet={linking || Boolean(under)}
          paints={paints}
          activeKinds={(picks) => TEXT_MARKUP_KINDS.filter((kind) => picks.every((pick) => marksOn(kind, pick).length > 0))}
          onMark={onMark}
        />
      ) : null}
    </>
  );
}

function TextActionRow({
  walkthroughId,
  picks,
  picked,
  paints,
  marksOn,
  linkPages,
  numPages,
  onMark,
  onRemove,
  onLink,
  onPick,
  onEditorChange,
}: RowProps & {
  /** The words: the live ones, or those under the picked mark. */
  picks: readonly PageTextPick[];
  onEditorChange: (open: boolean) => void;
}) {
  const { kind: focus, slot } = useTextMarkFocus();
  const [editor, setEditor] = useState<LinkEditor>(null);
  const wordsKey = picked?.id ?? picks.map(({ pageKey, text }) => `${pageKey}:${text}`).join("|");
  const [editorFor, setEditorFor] = useState(wordsKey);
  if (editorFor !== wordsKey) {
    setEditorFor(wordsKey);
    setEditor(null);
  }
  const editing = editor !== null;
  useEffect(() => onEditorChange(editing), [editing, onEditorChange]);
  const pickedKind = picked?.stroke.textMarkup?.kind;
  useEffect(() => {
    if (pickedKind && pickedKind !== "redact") focusTextMark(pickedKind);
  }, [picked?.id, pickedKind]);
  if (!slot || picks.length === 0) return null;

  const on = (kind: Action) => picks.every((pick) => marksOn(kind, pick).length > 0);
  const all = (kind: Action) => picks.flatMap((pick) => marksOn(kind, pick));
  const pendingRedaction = pickedKind === "redact";
  const paintOf = (kind: TextMarkupKind) => {
    const mark = picked?.stroke.textMarkup?.kind === kind ? picked : picked ? all(kind)[0] : undefined;
    return mark ? { color: mark.stroke.color } : paints[kind];
  };
  const links = all("link");
  const firstLink = links[0]?.stroke.link;

  const act = (action: Action) => {
    if (action === "link") {
      const link = firstLink ? numberedLink(firstLink, linkPages) : null;
      setEditor((open) => {
        if (open) return null;
        return link && link.kind !== "url"
          ? { mode: "page", value: String(link.page), error: "" }
          : { mode: "web", value: link?.href ?? "", error: "" };
      });
      return;
    }
    if (action !== "redact") {
      onMark(action, picks);
      return;
    }
    if (!pendingRedaction && on("redact")) {
      onRemove(all("redact"));
      return;
    }
    // Nothing is saved: the card asks first.
    redactionRequests.send({
      walkthroughId,
      marks: picks.map(({ pageKey, rects }) => ({ id: picked && pendingRedaction ? picked.id : crypto.randomUUID(), pageKey, rects })),
    });
  };

  const submitLink = () => {
    if (!editor) return;
    let link: MarkLink | null = null;
    if (editor.mode === "web") {
      const href = normalizeTextLinkUrl(editor.value);
      if (href) link = { kind: "url", href };
      else return setEditor({ ...editor, error: "Enter a valid web or email link." });
    } else {
      const page = Math.trunc(Number(editor.value));
      if (page >= 1 && page <= numPages) link = savedLink({ kind: "page", page }, undefined, linkPages);
      if (!link) return setEditor({ ...editor, error: `Enter a page from 1 to ${numPages}.` });
    }
    setEditor(null);
    const goal = link;
    onLink(
      picks.flatMap((pick) => textLinkStrokes(pick, goal).map((stroke) => ({ pageKey: pick.pageKey, stroke }))),
      links,
    );
  };

  return createPortal(
    <TextSelectionActionBar
      selection={{ pages: picks, pendingRedaction }}
      activeMarkupTypes={[...TEXT_MARKUP_KINDS, "link" as const, "redact" as const].filter(on)}
      paintByMark={{
        highlight: paintOf("highlight"),
        underline: paintOf("underline"),
        squiggly: paintOf("squiggly"),
        strikeout: paintOf("strikeout"),
      }}
      focusedPaintMark={focus}
      linkEditorOpen={editing}
      linkMode={editor?.mode ?? "web"}
      linkValue={editor?.value ?? ""}
      linkError={editor?.error ?? ""}
      onAction={act}
      onFocusPaint={(kind) => {
        const dot = slot.querySelector<HTMLElement>(`[data-text-mark-control="${kind}"] button:last-of-type`);
        const mark = all(kind)[0];
        if (mark && mark.id !== picked?.id) onPick(mark);
        if (dot) openTextMarkPicker(kind, dot);
      }}
      onLinkModeChange={(mode) => setEditor({ mode, value: mode === "page" ? "1" : "", error: "" })}
      onLinkValueChange={(value) => setEditor((open) => open && { ...open, value, error: "" })}
      onLinkSubmit={submitLink}
      onLinkOpen={() => {
        if (firstLink) linkRequests.send({ walkthroughId, kind: "follow", link: firstLink });
      }}
      onLinkRemove={() => {
        onRemove(links);
        setEditor(null);
      }}
      onLinkCancel={() => setEditor(null)}
    />,
    slot,
  );
}
