import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { MarkLink } from "@/lib/survey-tool-marks";
import type { PctRect } from "@/lib/text-markup";

/** A part of a page, as fractions of it. */
export type PageBox = { x: number; y: number; width: number; height: number };

/** What an Insert tool asks of the marks layer, which saves it as one Undo step. */
export type MarkRequest = { walkthroughId: string } & (
  | { kind: "place"; pageKey: string; stroke: AnnotationStroke }
  | { kind: "link"; annotationId: string; link: MarkLink; color?: string }
);

/** What the page and the selection bar ask of the Hyperlink tool. */
export type LinkRequest = { walkthroughId: string } & (
  | { kind: "box"; pageKey: string; box: PageBox }
  | { kind: "follow"; link: MarkLink }
  | { kind: "edit"; annotationId: string; link: MarkLink; color: string }
);

/** Boxes the user wants cut out of a copy of the PDF for good, after the card says yes. */
export type RedactionRequest = {
  walkthroughId: string;
  marks: readonly { id: string; pageKey: string; rects: readonly PctRect[] }[];
  /** A box drawn for this ask: Cancel takes it off the page again. */
  newBoxId?: string;
};

/** What the card shows: the ask, with every other box shown on the plan. */
export type RedactionCardRequest = RedactionRequest & { onCancel: () => void };

function channel<T extends { walkthroughId: string }>(name: string) {
  return {
    send: (detail: T) => void window.dispatchEvent(new CustomEvent(name, { detail })),
    listen(walkthroughId: string, hear: (request: T) => void) {
      const onEvent = (event: Event) => {
        const { detail } = event as CustomEvent<T>;
        if (detail.walkthroughId === walkthroughId) hear(detail);
      };
      window.addEventListener(name, onEvent);
      return () => window.removeEventListener(name, onEvent);
    },
  };
}

export const markRequests = channel<MarkRequest>("walkthru:mark-request");
export const linkRequests = channel<LinkRequest>("walkthru:link-request");
export const redactionRequests = channel<RedactionRequest>("walkthru:redaction-request");
export const redactionCards = channel<RedactionCardRequest>("walkthru:redaction-card");
