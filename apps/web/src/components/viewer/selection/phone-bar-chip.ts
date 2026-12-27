// The "No scale set" chip rests 100 to 160px over the window's foot on a phone,
// where the picked mark's bar can stand too. The bar says when it is there, and
// how high the chip must go to clear it (selection-quick-bar.css reads both).
// Survey: src/utils/phoneBarChip.js.
const CHIP_REACH_PX = 170;
const GAP_PX = 8;

export function liftScaleChipOverBar(bar: HTMLElement, top: number, windowHeight = window.innerHeight) {
  const over = String(top + bar.offsetHeight > windowHeight - CHIP_REACH_PX);
  if (bar.dataset.overChip !== over) bar.dataset.overChip = over;
  const lift = `${Math.round(windowHeight - top + GAP_PX)}px`;
  const root = document.documentElement.style;
  if (over === "true" && root.getPropertyValue("--over-phone-bar") !== lift) root.setProperty("--over-phone-bar", lift);
}
