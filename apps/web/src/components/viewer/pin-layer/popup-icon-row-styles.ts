// Icon row under the header in the compact card: Notes, Audio, Photo.
export const ICON_ROW_CLASS =
  "flex h-9 items-center pointer-coarse:min-h-11 justify-evenly gap-0.5 px-0.5 border-t-[1px] border-[var(--divider-on-surface)]";

// Survey's quick bar button: 32px, 5px corners, shared hover and press tints;
// 44px on a touch screen, as the card's head buttons are (popup-styles.ts).
// The row grows to hold them.
export const ICON_BTN_CLASS =
  "flex h-8 w-8 items-center pointer-coarse:h-11 pointer-coarse:w-11 justify-center rounded-[5px] text-[var(--text-on-surface-muted)] hover:text-[var(--text-on-surface)] transition-colors";
