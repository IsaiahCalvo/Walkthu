// Carousel chrome — slide-deck with chevron buttons + pagination counter.
// Used by MediaCarousel and AudioCarousel.
// Thumb sizes: 56×56px (compact — popup) / 80×80px (full — sidebar). UI-SPEC §Spacing.

export const CAROUSEL_VIEWPORT_CLASS =
  "relative flex items-center justify-center";

export const CAROUSEL_THUMB_COMPACT_CLASS =
  "h-[56px] w-[56px] rounded-md object-cover bg-[var(--surface-section)]";

/** A file that failed: a small tile, with its reason beside it. */
export const MEDIA_TILE_FAILED_CLASS =
  "h-[72px] w-[72px] rounded-md object-cover bg-[var(--surface-section)]";
/** A photo or video, three to a row in the Node pop-up and in the panels. */
export const MEDIA_TILE_CLASS =
  "aspect-square h-auto w-full rounded-md object-cover bg-[var(--surface-section)]";

export const CAROUSEL_CHEVRON_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:pointer-events-none transition-colors border border-[var(--divider-on-surface)] shadow-[0_1px_3px_rgba(0,0,0,0.1)]";

export const CAROUSEL_CHEVRON_PREV_CLASS = "absolute left-1";

export const CAROUSEL_CHEVRON_NEXT_CLASS = "absolute right-1";

/** The arrows under a media strip: 28px to look at, 44px to a finger. */
export const CAROUSEL_STEP_BUTTON_CLASS =
  "relative inline-flex h-7 w-7 items-center justify-center text-[18px] leading-none text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-['']";

export const CAROUSEL_PAGINATION_CLASS =
  "text-center text-[12px] text-[var(--text-on-surface-muted)] mt-1";

// Shows on hover with a mouse. A finger can't hover, so on touch (a no-hover
// screen, or the last press was a finger) it always shows and grows to 24px
// (#584). Tabbing onto the photo shows it too.
// It sits on the photo, which looks the same in light and dark, so its colours
// are fixed and match the walk badge beside it (walkthrough-session-badge.tsx).
export const CAROUSEL_THUMB_DELETE_X_CLASS =
  "absolute top-1 right-1 hidden group-hover:flex group-focus-within:flex [@media(hover:none)]:flex [:root[data-input-kind=touch]_&]:flex h-4 w-4 [@media(hover:none)]:h-6 [@media(hover:none)]:w-6 [:root[data-input-kind=touch]_&]:h-6 [:root[data-input-kind=touch]_&]:w-6 items-center justify-center rounded-full border border-white/60 bg-black/65 text-[12px] leading-none text-white hover:bg-black/80 active:bg-black transition-colors cursor-pointer pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2.5 pointer-coarse:after:-right-2.5 pointer-coarse:after:left-0 pointer-coarse:after:content-['']";

// Audio-specific controls (play/pause button + scrub bar + duration label).
// UI-SPEC §Color: audio play button and scrub thumb use var(--accent).

export const AUDIO_PLAY_BTN_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] flex-shrink-0";

export const AUDIO_SCRUB_BAR_CLASS =
  "relative flex-1 h-1 rounded-full bg-[var(--divider-on-surface)] overflow-hidden";

// The fill grows with scaleX from its left edge, never width (SUITE-RULES
// Motion: animate colour, opacity and transform only). Set its scale as
// style={{ transform: `scaleX(${fraction})` }}.
export const AUDIO_SCRUB_FILL_CLASS =
  "absolute inset-0 origin-left bg-[var(--accent)] transition-transform duration-[var(--motion-state)] ease-[var(--ease-state)]";

export const AUDIO_DURATION_LABEL_CLASS =
  "text-[12px] text-[var(--text-on-surface-muted)] tabular-nums flex-shrink-0";
