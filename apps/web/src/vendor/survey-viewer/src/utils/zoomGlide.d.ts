export const ZOOM_GLIDE_MS: number;
export const ZOOM_CHASE_TAU_MS: number;
export const ZOOM_GLIDE_DONE_LOG: number;
export type ZoomGlide = {
  mode: "chase" | "tween";
  durationMs: number;
  from: number;
  shown: number;
  target: number;
  slope: number;
  velocity: number;
  t0: number;
  lastT: number;
  done: boolean;
};
export function easeOutCubic(u: number): number;
export function createZoomGlide(options: { from: number; to: number; now?: number; mode?: "chase" | "tween"; durationMs?: number }): ZoomGlide;
export function retargetZoomGlide(glide: ZoomGlide | null, options: { to: number; now?: number; mode?: "chase" | "tween" }): ZoomGlide;
export function stepZoomGlide(glide: ZoomGlide, now: number): ZoomGlide;
