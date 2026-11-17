// Suite rules (KAL-657): the chosen item takes the app's one selected fill and
// still shows a press; everything else hovers and presses with the state
// tints. Shared by the Home index, its side menu and Settings.
export const PICK_ON =
  "cursor-default bg-[var(--accent-bg)] text-[var(--ink)] active:bg-[var(--accent-bg-hover)]";
export const PICK_OFF =
  "cursor-pointer text-[var(--ink-muted)] hover:bg-[var(--state-hover)] hover:text-[var(--ink)] active:bg-[var(--state-pressed)]";
export const GHOST =
  "cursor-pointer hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)] disabled:cursor-not-allowed disabled:hover:bg-transparent";
