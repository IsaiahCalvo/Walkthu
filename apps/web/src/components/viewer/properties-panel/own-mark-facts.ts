import { boxTurnOf } from "@/lib/text-markup";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { counterPinColor, patchedCounter } from "@/lib/counter-marks";
import { markupKindLabel } from "../markups/markups-model";
import { ptToPagePx } from "../markup-units";
import { colourKey, paintColours, recolourPatch } from "../selection/mark-colours";
import type { PickedMarkFacts, PickEdit } from "../selection/pick-move";
import { restyledMark } from "../selection/quick-bar-pick";
import { selectionBBox, transformStroke } from "../selection/stroke-selection-model";
import { withMarkWords } from "@/lib/mark-words";
import { textBoxFrame } from "@/lib/text-format";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { markBounds } from "../stroke-layer/mark-clipboard";
import type { PageSizePt } from "../stroke-layer/measure-tool";

const isCallout = (stroke: CanonicalAnnotationStroke) => stroke.text?.kind === "callout";

/** A box, an ellipse, a picture, a text box or a stamp: marks with a width and a height of their own. */
const isSizable = ({ counter, image, measure, shape, text }: CanonicalAnnotationStroke) =>
  !counter && Boolean(image || (text && text.kind !== "callout") || (!measure && (shape?.kind === "rect" || shape?.kind === "ellipse")));

/** Pen and highlighter ink, whose width is part of its size: a flat stroke is not 0 tall. */
const isInk = ({ image, measure, shape, text, textMarkup }: CanonicalAnnotationStroke) =>
  !image && !measure && !shape && !text && !textMarkup;

/** The mark before its turn, in page px. */
function ownBox(stroke: CanonicalAnnotationStroke, page: PageSizePt) {
  return selectionBBox(stroke, ptToPagePx(page.width), ptToPagePx(page.height), 1, { halfWidth: isInk(stroke) });
}

function coloursOf(stroke: CanonicalAnnotationStroke): string[] {
  if (stroke.image || isCallout(stroke)) return [];
  if (stroke.counter) return [stroke.color, counterPinColor(stroke)];
  if (stroke.text?.format) {
    const { border, fill } = textBoxFrame(stroke.text.kind, stroke.color, stroke.text.format);
    return [stroke.color, ...(border ? [border.color] : []), ...paintColours({ fillColor: fill?.color, fillOpacity: fill?.opacity })];
  }
  return paintColours(stroke.shape && !stroke.measure ? { ...stroke.shape, color: stroke.color } : { color: stroke.color });
}

/** What the Properties panel reads of a mark drawn here, or null when its page's size isn't known. */
export function ownMarkFacts(annotation: AnnotationRecord, page: PageSizePt | undefined): PickedMarkFacts | null {
  if (!page || !(page.width > 0) || !(page.height > 0)) return null;
  const stroke = annotation.stroke as CanonicalAnnotationStroke;
  const line = markBounds(stroke);
  if (!line) return null;
  const reach = isInk(stroke) && stroke.geometry?.type !== "outline" ? stroke.widthPx / 2 : 0;
  const [acrossPct, downPct] = [reach / ptToPagePx(page.width), reach / ptToPagePx(page.height)];
  const outer = {
    left: line.left - acrossPct,
    right: line.right + acrossPct,
    top: line.top - downPct,
    bottom: line.bottom + downPct,
  };
  const own = isCallout(stroke) ? null : ownBox(stroke, page);
  const locked = Boolean(stroke.locked);
  const movable = !locked && !stroke.textMarkup;
  return {
    id: annotation.id,
    kind: markupKindLabel(annotation),
    locked,
    movable,
    box: outer,
    width: own ? own.width / ptToPagePx(page.width) : outer.right - outer.left,
    height: own ? own.height / ptToPagePx(page.height) : outer.bottom - outer.top,
    turn: boxTurnOf(stroke),
    sizable: movable && isSizable(stroke),
    turnable: movable && !isCallout(stroke) && !stroke.counter,
    colours: coloursOf(stroke),
    // Survey keeps none on a callout.
    takesWords: !isCallout(stroke),
    subject: stroke.subject,
    note: stroke.note,
    author: annotation.authorId ?? null,
    created: annotation.createdAt ?? null,
  };
}

/** A mark drawn here after a change from the Properties panel, or null when it takes none. */
export function editedOwnMark(
  stroke: CanonicalAnnotationStroke,
  change: PickEdit,
  page: PageSizePt,
): CanonicalAnnotationStroke | null {
  if (stroke.locked) return null;
  switch (change.kind) {
    case "words": {
      const next = withMarkWords(stroke, change.words);
      return next === stroke || isCallout(stroke) ? null : next;
    }
    case "recolour": {
      const listed = new Set(coloursOf(stroke).map(colourKey));
      if (!listed.has(colourKey(change.from))) return null;
      if (stroke.text?.format) {
        const { border, fill } = textBoxFrame(stroke.text.kind, stroke.color, stroke.text.format);
        const words = recolourPatch({ color: stroke.color }, change.from, change.to);
        const box = recolourPatch({ color: border?.color, fillColor: fill?.color }, change.from, change.to);
        return restyledMark(stroke, {
          ...words,
          textFormat: {
            ...(box?.color ? { borderColor: box.color, borderOpacity: border!.opacity } : {}),
            ...(box?.fillColor ? { fillColor: box.fillColor } : {}),
          },
        }, undefined) as CanonicalAnnotationStroke;
      }
      const patch = recolourPatch({ color: stroke.color, fillColor: stroke.shape?.fillColor }, change.from, change.to);
      if (patch && stroke.counter) return patchedCounter(stroke, { numberColor: patch.color, pinColor: patch.fillColor });
      return patch && (restyledMark(stroke, patch, undefined) as CanonicalAnnotationStroke);
    }
    case "size": {
      const box = isSizable(stroke) ? ownBox(stroke, page) : null;
      if (!box || !(box.width > 0) || !(box.height > 0)) return null;
      const across = change.field === "w" ? (change.value * ptToPagePx(page.width)) / box.width : 1;
      const down = change.field === "h" ? (change.value * ptToPagePx(page.height)) / box.height : 1;
      const angle = stroke.rotationDeg ?? 0;
      const turn = (angle * Math.PI) / 180;
      const x = -box.width / 2;
      const y = -box.height / 2;
      // Its own top left corner stays where it sits on the page, turned or not.
      return transformStroke(
        stroke,
        {
          kind: "resize",
          anchorX: box.left - x + x * Math.cos(turn) - y * Math.sin(turn),
          anchorY: box.top - y + x * Math.sin(turn) + y * Math.cos(turn),
          scaleX: across,
          scaleY: down,
          frameAngle: angle,
        },
        ptToPagePx(page.width),
        ptToPagePx(page.height),
      );
    }
    case "turn": {
      const box = isCallout(stroke) || stroke.textMarkup ? null : ownBox(stroke, page);
      const by = change.angle - (stroke.rotationDeg ?? 0);
      return box && transformStroke(
        stroke,
        { kind: "rotate", angleDeg: by, cx: box.left + box.width / 2, cy: box.top + box.height / 2 },
        ptToPagePx(page.width),
        ptToPagePx(page.height),
      );
    }
  }
}
