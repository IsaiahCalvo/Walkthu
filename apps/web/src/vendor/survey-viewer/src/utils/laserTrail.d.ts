// Walkthru's types for Survey's laserTrail.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type LaserPoint = { x: number; y: number };
export const LASER_HOLD_MS: number;
export const LASER_FADE_MS: number;
export const LASER_COLOR: string;
export const LASER_WIDTH: number;
export const LASER_HEAD_RADIUS: number;
export const LASER_MIN_STEP: number;
export const LASER_MAX_POINTS: number;
export function addLaserPoint(points: readonly LaserPoint[], x: number, y: number): LaserPoint[];
export function laserPath(points: readonly LaserPoint[]): string;
export function laserOpacity(endedAt: number | null, now: number): number;
export function laserGone(endedAt: number | null, now: number): boolean;
