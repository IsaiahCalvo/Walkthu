export type PanMomentumConfig = Partial<Record<"decayTauMs" | "minStartSpeed" | "minRestSpeed" | "minFrameMs" | "maxFrameMs" | "minFirstFrameMs" | "velocityWindowMs" | "releaseGraceMs" | "releaseIdleMs" | "flickBoostKnee" | "flickBoostPower" | "flickMaxSpeed" | "stallEpsilonPx" | "externalScrollEpsilonPx", number>>;
export function createPanVelocityTracker(config?: PanMomentumConfig): {
  readonly active: boolean;
  start(x: number, y: number, at: number): void;
  move(x: number, y: number, at: number): { dx: number; dy: number };
  release(at: number): { vx: number; vy: number };
  reset(): void;
};
export function createPanMomentumRunner(options: {
  getScroll: () => { left: number; top: number };
  scrollBy: (dx: number, dy: number) => void;
  onFrame?: (frame: { left: number; top: number; vx: number; vy: number }) => void;
  onSettle?: (reason?: string) => void;
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (id: number) => void;
  now?: () => number;
  config?: PanMomentumConfig;
}): { isRunning(): boolean; start(vx: number, vy: number): boolean; cancel(reason?: string): boolean };
