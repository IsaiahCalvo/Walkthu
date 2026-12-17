export const ELASTIC_RUBBER_COEFFICIENT: number;
export const ELASTIC_ZOOM_OVER_MAX: number;
export const ELASTIC_ZOOM_UNDER_MIN: number;
export const ELASTIC_SPRING_OMEGA: number;
export const ELASTIC_ZOOM_EASE_MS: number;
export const ELASTIC_ZOOM_SPRING_DECAY: number;
export const ZOOM_NOTCH_OMEGA: number;
export const ZOOM_NOTCH_SHARE: number;
export const ZOOM_NOTCH_MAX_LOG: number;
export const ELASTIC_MAX_BOUNCE_FRACTION: number;
export function rubberBand(excess: number, dimension: number, coefficient?: number): number;
export function inverseRubberBand(offset: number, dimension: number, coefficient?: number): number;
export function rubberBandSlope(excess: number, dimension: number, coefficient?: number): number;
export function rubberClamp(value: number, min: number, max: number, dimension: number, coefficient?: number): number;
type RubberOptions = { coefficient?: number; overMax?: number; underMin?: number };
export function rubberScale(requestedScale: number, minScale: number, maxScale: number, options?: RubberOptions): number;
export function inverseRubberScale(shownScale: number, minScale: number, maxScale: number, options?: RubberOptions): number;
export function stepRubberScale(
  currentRawScale: number,
  factor: number,
  minScale: number,
  maxScale: number,
  options?: RubberOptions,
): { rawScale: number; shownScale: number };
export function zoomLimitSpring(
  z0: number,
  tx0: number,
  ty0: number,
  t: number,
  k?: number,
): { z: number; tx: number; ty: number; done: boolean };
export type ZoomNotchBounce = {
  kick(options?: { direction?: number; intensity?: number; now?: number }): void;
  frame(now: number): { z: number; active: boolean };
  active(): boolean;
  reset(): void;
};
export function createZoomNotchBounce(options?: { omega?: number }): ZoomNotchBounce;
export function criticallyDampedSpring(x0: number, v0: number, t: number, omega?: number): { x: number; v: number };
export function easeInOutSine(u: number): number;
export function capBounceVelocity(velocity: number, dimension: number, omega?: number): number;
export function prefersReducedMotion(): boolean;
export const WHEEL_OVERSCROLL_IDLE_MS: number;
export const WHEEL_OVERSCROLL_MAC_IDLE_MS: number;
export type WheelOverscroll = {
  wheel(
    axis: "x" | "y",
    input: { delta: number; room: number; dimension: number; notch?: boolean; cancelable?: boolean; now: number },
  ): { prevent: boolean; scrollBy: number };
  idle(now: number): void;
  release(now: number): void;
  frame(now: number): { x: number; y: number; active: boolean };
  active(): boolean;
  reset(): void;
};
export function createWheelOverscroll(options?: { omega?: number; mac?: boolean }): WheelOverscroll;
