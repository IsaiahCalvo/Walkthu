export const WHEEL_OVERSCROLL_IDLE_MS: number;
export const ELASTIC_ZOOM_EASE_MS: number;
export function rubberScale(scale: number, min: number, max: number): number;
export function easeInOutSine(progress: number): number;
export function prefersReducedMotion(): boolean;
export function createWheelOverscroll(options?: { omega?: number }): {
  wheel(axis: "x" | "y", input: { delta: number; room: number; dimension: number; notch: boolean; cancelable: boolean; now: number }): { prevent: boolean; scrollBy: number };
  frame(now: number): { x: number; y: number; active: boolean };
  idle(now: number): void;
  release(now: number): void;
  active(): boolean;
  reset(): void;
};
export function inverseRubberBand(offset: number, dimension: number): number;
export function resolveElasticPanStep(input: { scroll: number; max: number; excess: number; delta: number; dimension: number }): { scroll: number; excess: number; shown: number };
export function resolveEdgeRelease(input: { shown: number; excess: number; velocity: number; dimension: number; room: boolean; glideTauMs?: number }): { glide: number; spring: number };
export function createOffsetSpring(): {
  set(x: number, y: number): void;
  release(now: number, velocity?: { vx: number; vy: number }): void;
  frame(now: number): { x: number; y: number; active: boolean };
  active(): boolean;
  held(): boolean;
};
export function rubberBand(excess: number, dimension: number): number;
