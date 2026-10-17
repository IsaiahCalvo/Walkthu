export type ZoomGlide = {
  mode: "tween" | "chase"; from: number; shown: number; target: number;
  slope: number; velocity: number; t0: number; lastT: number; done: boolean;
};
export function createZoomGlide(options: { from: number; to: number; now?: number; mode?: "tween" | "chase" }): ZoomGlide;
export function retargetZoomGlide(glide: ZoomGlide, options: { to: number; now?: number; mode?: "tween" | "chase" }): ZoomGlide;
export function stepZoomGlide(glide: ZoomGlide, now: number): ZoomGlide;
