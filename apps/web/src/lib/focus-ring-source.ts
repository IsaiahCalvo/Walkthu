/**
 * Draws the keyboard focus ring only while the user is moving focus with the
 * keyboard (docs/suite/SUITE-RULES.md, "One look for every control"). The rule
 * is Survey's own code (vendor/survey-viewer/src/utils/focusRingSource.js):
 * change it in Survey, then sync. globals.css reads the
 * <html data-focus-ring="pointer|keyboard"> it writes.
 */
export {
  LATE_FOCUS_MS,
  focusSourceFromKey,
  installFocusRingSource,
} from "@/vendor/survey-viewer/src/utils/focusRingSource.js";
