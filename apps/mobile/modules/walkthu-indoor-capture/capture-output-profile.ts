/** Processing budgets only; neither profile qualifies a camera model or tracking. */
export const NATIVE_CAPTURE_OUTPUT_PROFILES = {
  "diagnostic-160x120": { maxWidth: 160, maxHeight: 120, maxPixels: 19_200, maxBase64Characters: 25_600 },
  "tracking-320x240": { maxWidth: 320, maxHeight: 240, maxPixels: 76_800, maxBase64Characters: 102_400 },
} as const;
export type NativeCaptureOutputProfile = keyof typeof NATIVE_CAPTURE_OUTPUT_PROFILES;
export const DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE: NativeCaptureOutputProfile = "diagnostic-160x120";
export function isNativeCaptureOutputProfile(value: unknown): value is NativeCaptureOutputProfile {
  return value === "diagnostic-160x120" || value === "tracking-320x240";
}
