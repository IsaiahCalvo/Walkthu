// The photo and video viewer wears Survey's photo viewer look (KAL-925,
// Survey src/projectPhotos/ProjectPhotosPanel.jsx PhotoViewer): the shared
// dialog card on the scrim under an 8px blur, "Photo 2 of 9" as its 16px bold
// title with the shared close beside it, and the photo on a ground-grey stage
// with 8px corners. Prev and next are Survey's icon buttons on the stage: a
// 24px panel plate (44px to a finger) whose 16px chevron brightens and grows
// under the mouse and shrinks while pressed, so nothing around it moves.
// Colours are the shared tokens only; the keyboard ring is the global one.
import { DIALOG_BODY, DIALOG_HEAD, DIALOG_NATIVE, DIALOG_TITLE, buttonClass } from "../../dialog-look";

/** Survey opens its viewer at up to 980px wide. */
export const LIGHTBOX_DIALOG_CLASS = `w-[980px] ${DIALOG_NATIVE}`;

export const LIGHTBOX_HEAD_CLASS = DIALOG_HEAD;

/** The counter is the title, as Survey's "Photo 2 of 9". */
export const LIGHTBOX_TITLE_CLASS = `${DIALOG_TITLE} tabular-nums`;

export const LIGHTBOX_BODY_CLASS = `flex flex-col gap-2.5 ${DIALOG_BODY}`;

/**
 * One fixed height for every item, so flipping between a tall photo and a
 * wide one never resizes the card under the pointer.
 */
export const LIGHTBOX_STAGE_CLASS =
  "relative flex h-[min(520px,calc(100dvh-170px))] min-h-[200px] items-center justify-center overflow-hidden rounded-[8px] bg-[var(--bg-canvas-deep)]";

/** With a mouse, prev and next stand beside the picture, never half over its edge. */
export const LIGHTBOX_STAGE_GUTTERS_CLASS = "pointer-fine:not-phone:px-10";

export const LIGHTBOX_IMAGE_CLASS = "block max-h-full max-w-full object-contain";

export const LIGHTBOX_VIDEO_CLASS = "block max-h-full max-w-full object-contain";

const NAV_SHAPE =
  "absolute top-1/2 z-10 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[6px] bg-[var(--paper)] text-[var(--ink-muted)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11 phone:h-11 phone:w-11 [&>svg]:transition-transform [&>svg]:duration-[var(--motion-state)] [&>svg]:ease-[var(--ease-state)] hover:[&>svg]:scale-[1.12] active:[&>svg]:scale-[0.88] motion-reduce:[&>svg]:transition-none";

export const LIGHTBOX_PREV_CLASS = `${NAV_SHAPE} left-2`;
export const LIGHTBOX_NEXT_CLASS = `${NAV_SHAPE} right-2`;

/** Play, pause and the speed: the shared ghost button, 44px to a finger. */
export const LIGHTBOX_VIDEO_BUTTON_CLASS = `${buttonClass("ghost", "xs")} tabular-nums`;

export const LIGHTBOX_VIDEO_ROW_CLASS = "flex items-center gap-2";

/** The scrubber's hit area is taller than its 4px track. */
export const LIGHTBOX_SCRUBBER_CLASS =
  "relative flex h-6 flex-1 cursor-pointer items-center rounded-full pointer-coarse:h-11 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)]";

export const LIGHTBOX_TRACK_CLASS = "relative h-1 w-full overflow-hidden rounded-full bg-[var(--bg-elev-3)]";

export const LIGHTBOX_TRACK_FILL_CLASS = "absolute inset-y-0 left-0 rounded-full bg-[var(--ink)]";

/**
 * 03.5-09j: a checkerboard behind the photo so a see-through image (SVG, PNG
 * with alpha) stays legible on the dark stage. It sits on the img itself, so
 * it covers the picture and nothing around it.
 */
export const CHECKERBOARD_STYLE = {
  backgroundImage:
    "linear-gradient(45deg, var(--border-2) 25%, transparent 25%), linear-gradient(-45deg, var(--border-2) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--border-2) 75%), linear-gradient(-45deg, transparent 75%, var(--border-2) 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
  backgroundColor: "var(--bg-elev-2)",
} as const;
